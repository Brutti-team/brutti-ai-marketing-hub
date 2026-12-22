// Keeps the bell's "Mark read" list the same on every device (laptop and phone).
// The list still lives in localStorage so marking read is instant; this module merges it with the
// shared copy in the Worker's private KV (same Worker URL + workspace key as the planner sync):
//   - pull on open, on focus and every 60 s; push right after a change,
//   - read marks are only added (union), so nothing can bring a cleared notification back,
//   - offline or an older Worker (404): the local list keeps working and the next sync catches up.
import { readGithubSaveSettings } from './githubAutosave.js'
import { cleanReadMap, mergeReadMaps } from './notificationReadShared.js'
import { createSyncBackoff } from './syncBackoff.js'

export const READ_KEY = 'brutti-action-center-read-v1'
export const READ_AT_KEY = 'brutti-action-center-read-at-v1'
export const READ_SYNC_EVENT = 'brutti:notification-read-sync'
export const READ_PULL_INTERVAL_MS = 15 * 1000
export const READ_UNSUPPORTED_RETRY_MS = 60 * 1000

export function createNotificationReadSync({ storage, fetchImpl, settings, now = () => Date.now(), notify = () => {} }) {
  let running = null
  let again = false
  let unsupportedAt = 0
  const backoff = createSyncBackoff({ now })

  function readLocal() {
    let keys = []
    let at = {}
    try { const v = JSON.parse(storage.getItem(READ_KEY) || '[]'); keys = Array.isArray(v) ? v : [] } catch { keys = [] }
    try { const v = JSON.parse(storage.getItem(READ_AT_KEY) || '{}'); at = v && typeof v === 'object' ? v : {} } catch { at = {} }
    const stamp = now()
    const map = {}
    for (const key of keys) map[key] = Number(at[key]) > 0 ? Number(at[key]) : stamp
    return cleanReadMap(map, stamp)
  }

  function writeLocal(map) {
    try {
      storage.setItem(READ_KEY, JSON.stringify(Object.keys(map)))
      storage.setItem(READ_AT_KEY, JSON.stringify(map))
    } catch { /* storage full or blocked */ }
  }

  const configured = () => {
    const { url, key } = settings() || {}
    return /^https:\/\//i.test(String(url || '')) && Boolean(key)
  }

  async function request(method, body) {
    const { url, key } = settings()
    const response = await fetchImpl(`${String(url).replace(/\/+$/, '')}/v1/data/notification-read`, {
      method,
      headers: { 'X-Brutti-Workspace-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const error = new Error(data.error || `Notification sync failed (${response.status}).`)
      error.status = response.status
      throw error
    }
    return data
  }

  // Call after marking one or more alerts read on this device.
  function noteRead(keys) {
    const t = now()
    const map = readLocal()
    for (const key of keys) if (key && !map[key]) map[key] = t
    writeLocal(mergeReadMaps(map, {}, t))
    return sync()
  }

  async function runOnce({ force = false } = {}) {
    if (!configured()) return { skipped: 'not-configured' }
    if (backoff.blocked(force)) return { skipped: 'backoff' }
    if (!force && unsupportedAt && now() - unsupportedAt < READ_UNSUPPORTED_RETRY_MS) return { skipped: 'unsupported' }
    let remote
    try {
      remote = await request('GET')
    } catch (error) {
      if (error.status === 404) unsupportedAt = now()
      else backoff.fail(error)
      return { error: error.message }
    }
    unsupportedAt = 0
    const local = readLocal()
    const remoteItems = cleanReadMap(remote.items, now())
    const missing = {}
    for (const [key, at] of Object.entries(local)) if (!remoteItems[key]) missing[key] = at
    let shared = remoteItems
    if (Object.keys(missing).length) {
      try { shared = cleanReadMap((await request('PUT', { items: missing })).items, now()) } catch (error) { backoff.fail(error); return { error: error.message } }
    }
    const merged = mergeReadMaps(local, shared, now())
    const changed = Object.keys(merged).some((key) => !local[key])
    writeLocal(merged)
    if (changed) notify()
    backoff.ok()
    return { changed, pushed: Object.keys(missing).length }
  }

  // One sync at a time; a request that arrives meanwhile runs once more afterwards.
  let forceNext = false
  function sync({ force = false } = {}) {
    if (force) forceNext = true
    if (running) { again = true; return running }
    running = (async () => {
      let result
      do { const f = forceNext; again = false; forceNext = false; result = await runOnce({ force: f }) } while (again)
      return result
    })().finally(() => { running = null })
    return running
  }

  return { sync, noteRead, readLocal }
}

let instance = null
function browserSync() {
  if (!instance) {
    instance = createNotificationReadSync({
      storage: window.localStorage,
      fetchImpl: (...args) => window.fetch(...args),
      settings: readGithubSaveSettings,
      notify: () => { try { window.dispatchEvent(new CustomEvent(READ_SYNC_EVENT)) } catch { /* no window */ } },
    })
  }
  return instance
}

export const syncNotificationRead = (options) => browserSync().sync(options)
export const noteNotificationRead = (keys) => browserSync().noteRead(keys)

export function startNotificationReadSync() {
  const run = () => { syncNotificationRead().catch(() => {}) }
  run()
  const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') run() }, READ_PULL_INTERVAL_MS)
  window.addEventListener('pageshow', run)
  const onVisible = () => { if (document.visibilityState !== 'hidden') run() }
  window.addEventListener('focus', run)
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', run)
    window.removeEventListener('pageshow', run)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
