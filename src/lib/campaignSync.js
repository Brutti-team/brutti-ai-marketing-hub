// Shared Marketing Tools campaign sync: the same Notes, Checklist, and Picture
// on laptop and phone. Uses the existing Worker URL + workspace key from Settings.
// localStorage (and IndexedDB extras) on this device is still the working copy;
// this module keeps it in step with the shared copy in the Worker's private KV.
import { readGithubSaveSettings } from './githubAutosave.js'
import { USE_GITHUB_AUTOSAVE } from './dataSource.js'
import { campaignCanon, campaignIdKey, campaignPhotoIds, sanitizeCampaignItem } from './campaignShared.js'
import { listStoredCampaignPhotoIds } from './marketingToolsStore.js'
import { createSyncBackoff } from './syncBackoff.js'

export const CAMPAIGN_SYNC_STATE_KEY = 'brutti-campaign-sync-v1'
export const CAMPAIGN_SYNC_EVENT = 'brutti:campaign-sync'
export const PUSH_DELAY_MS = 1500
export const PULL_INTERVAL_MS = 15 * 1000
export const UNSUPPORTED_RETRY_MS = 60 * 1000
export const MASS_DELETE_LIMIT = 8

function fingerprint(item) {
  return campaignCanon(item)
}

const emptyState = () => ({ joined: false, rev: 0, known: {}, pending: {}, recent: {}, unsupportedAt: 0, lastSyncAt: '', lastError: '', blobs: {} })
const RECHECK_MS = 15 * 60 * 1000

export function createCampaignSync({
  storage,
  fetchImpl,
  settings,
  now = () => Date.now(),
  online = () => true,
  readPhotos = async () => [],
  storedIds = null,
}) {
  const backoff = createSyncBackoff({ now })
  let state = load()
  let running = null
  let again = false
  let pushTimer = 0
  let hooks = { getItems: async () => [], applyShared: async () => {}, readPhotos }

  function load() {
    try {
      const raw = JSON.parse(storage.getItem(CAMPAIGN_SYNC_STATE_KEY) || 'null')
      if (raw && typeof raw === 'object') {
        return { ...emptyState(), ...raw, known: { ...(raw.known || {}) }, pending: { ...(raw.pending || {}) }, recent: { ...(raw.recent || {}) } }
      }
    } catch { /* start fresh */ }
    return emptyState()
  }
  function save() {
    try { storage.setItem(CAMPAIGN_SYNC_STATE_KEY, JSON.stringify(state)) } catch { /* storage full or blocked */ }
  }
  function announce() {
    try { window.dispatchEvent(new CustomEvent(CAMPAIGN_SYNC_EVENT)) } catch { /* no window */ }
  }
  const configured = () => {
    const { url, key } = settings() || {}
    return /^https:\/\//i.test(String(url || '')) && Boolean(key)
  }
  const unsupported = () => Boolean(state.unsupportedAt) && now() - state.unsupportedAt < UNSUPPORTED_RETRY_MS
  const nextTime = (previous, t) => Math.max(t, (Number(previous?.updatedAt) || 0) + 1)

  function noteLocalChange(items, { inferDeletes = true } = {}) {
    // Before the first sync finishes, still remember new/edited items so a save made while
    // the first request is in flight is not dropped. Deletes are only inferred after joining.
    const deletesAllowed = state.joined && inferDeletes
    const list = Array.isArray(items) ? items : []
    const t = now()
    const seen = new Set()
    let changed = 0
    for (const raw of list) {
      const item = sanitizeCampaignItem(raw)
      if (!item) continue
      const id = campaignIdKey(item.id)
      seen.add(id)
      const print = fingerprint(item)
      if (!print) continue
      const pend = state.pending[id]
      const base = pend ? (pend.deleted ? null : pend.print) : state.known[id]
      if (base === print) continue
      state.pending[id] = { id, updatedAt: nextTime(pend, t), item, print }
      changed += 1
    }
    let blocked = false
    if (deletesAllowed) {
      const tracked = new Set([...Object.keys(state.known), ...Object.keys(state.pending).filter((id) => !state.pending[id].deleted)])
      const gone = [...tracked].filter((id) => !seen.has(id))
      blocked = gone.length >= MASS_DELETE_LIMIT
      if (!blocked) {
        for (const id of gone) {
          state.pending[id] = { id, updatedAt: nextTime(state.pending[id], t), deleted: true }
          changed += 1
        }
      }
    }
    if (changed || blocked) save()
    if (changed) schedulePush()
    if (blocked) schedulePush(0)
    return { tracked: true, changed, blocked }
  }

  async function joinLocal() {
    const items = await hooks.getItems()
    for (const raw of items || []) {
      const item = sanitizeCampaignItem(raw)
      if (!item || state.pending[item.id]) continue
      state.pending[item.id] = { id: item.id, updatedAt: 1, item, print: fingerprint(item) }
    }
    save()
  }

  async function request(method, path, body) {
    const { url, key } = settings()
    const response = await fetchImpl(`${String(url).replace(/\/+$/, '')}${path}`, {
      method,
      headers: { 'X-Brutti-Workspace-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    })
    if (path.includes('/blob/') && method === 'GET') {
      if (response.status === 404) return null
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        const error = new Error(data.error || `Campaign sync failed (${response.status}).`)
        error.status = response.status
        throw error
      }
      const mime = response.headers.get('content-type') || 'image/webp'
      const buffer = await response.arrayBuffer()
      return { mime, buffer }
    }
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const error = new Error(data.error || `Campaign sync failed (${response.status}).`)
      error.status = response.status
      throw error
    }
    return data
  }

  async function changesWithPhotos(pending) {
    const out = []
    for (const row of pending) {
      if (row.deleted) {
        out.push({ id: row.id, updatedAt: row.updatedAt, deleted: true })
        continue
      }
      const change = { id: row.id, updatedAt: row.updatedAt, item: row.item }
      const photos = await (hooks.readPhotos || readPhotos)(row.item)
      if (Array.isArray(photos) && photos.length) change.photos = photos.filter((row) => row?.id && typeof row.photo === 'string')
      out.push(change)
    }
    return out
  }

  async function applyDoc(doc, { force = false } = {}) {
    if (!doc || !Array.isArray(doc.items)) return { applied: false }
    const rev = Number(doc.rev) || 0
    if (!force && state.joined && doc.exists && rev < state.rev) return { applied: false, stale: true }
    const unchanged = state.joined && doc.exists !== false && rev === state.rev
    const server = new Map()
    for (const entry of doc.items) if (entry && entry.id != null) server.set(String(entry.id), entry)
    const t = now()
    for (const [id, sent] of Object.entries(state.recent)) {
      const entry = server.get(id)
      if (entry && Number(entry.updatedAt) >= Number(sent.updatedAt)) {
        if (t - sent.sentAt > RECHECK_MS) delete state.recent[id]
        continue
      }
      if (!state.pending[id] || Number(state.pending[id].updatedAt) < Number(sent.updatedAt)) state.pending[id] = sent.change
      delete state.recent[id]
    }
    for (const [id, pend] of Object.entries(state.pending)) {
      const entry = server.get(id)
      if (entry && Number(entry.updatedAt) >= Number(pend.updatedAt)) {
        if (Number(entry.updatedAt) === Number(pend.updatedAt) && Number(pend.updatedAt) > 1) {
          state.recent[id] = { updatedAt: pend.updatedAt, sentAt: t, change: pend }
        }
        delete state.pending[id]
      }
    }
    const knownBefore = { ...(state.known || {}) }
    const pendingBefore = JSON.stringify(state.pending)
    const known = {}
    for (const [id, entry] of server) if (!entry.deleted && entry.item) known[id] = fingerprint(entry.item)
    state.known = known
    state.rev = rev
    state.joined = true
    state.lastSyncAt = new Date(now()).toISOString()
    save()
    const pending = state.pending
    const pendingChanged = JSON.stringify(pending) !== pendingBefore
    const blobs = {}
    // Download a campaign photo only when this device does not have it, or the shared campaign
    // changed since this device last saw it (22 Dec 2026).
    const stored = await localStoredIds()
    const blobState = { ...(state.blobs || {}) }
    let blobFailure = null
    for (const [id, entry] of server) {
      if (entry.deleted || pending[id]) continue
      const stamp = Number(entry.updatedAt) || 0
      for (const photoId of campaignPhotoIds(entry.item)) {
        if (blobs[photoId]) continue
        const have = stored ? stored.has(photoId) : blobState[photoId] != null
        if (have && blobState[photoId] === stamp) continue
        if (have && blobState[photoId] == null && knownBefore[id] != null && knownBefore[id] === known[id]) {
          blobState[photoId] = stamp
          continue
        }
        try {
          const blob = await request('GET', `/v1/data/campaigns/blob/${encodeURIComponent(photoId)}`)
          if (blob?.buffer) { blobs[photoId] = blob; blobState[photoId] = stamp }
        } catch (error) { blobFailure = error /* retried on the next sync, with back-off */ }
      }
    }
    state.blobs = blobState
    save()
    // Nothing new on the shared copy and no new photo arrived: leave this device's campaigns as they are.
    if (!(unchanged && !Object.keys(blobs).length && !pendingChanged)) await hooks.applyShared({
      server,
      pending,
      blobs,
      getItems: () => hooks.getItems() || [],
    })
    announce()
    if (blobFailure) throw blobFailure
    return { applied: true, rev }
  }

  async function localStoredIds() {
    const fn = hooks.storedIds || storedIds
    if (typeof fn !== 'function') return null
    try { const ids = await fn(); return ids ? new Set([...ids].map(String)) : null } catch { return null }
  }

  async function syncOnce({ force = false } = {}) {
    if (!configured()) return { skipped: 'not-configured' }
    if (backoff.blocked(force)) return { skipped: 'backoff' }
    if (!force && unsupported()) return { skipped: 'unsupported' }
    if (!online()) return { skipped: 'offline' }
    if (!state.joined) await joinLocal()
    const pendingRows = Object.values(state.pending)
    let doc
    try {
      doc = pendingRows.length
        ? await request('PUT', '/v1/data/campaigns', { changes: await changesWithPhotos(pendingRows) })
        : await request('GET', '/v1/data/campaigns')
    } catch (error) {
      if (error.status === 404 || error.status === 405) { state.unsupportedAt = Math.max(now(), 1); state.lastError = ''; save(); announce(); return { skipped: 'unsupported' } }
      state.lastError = error.message || 'Campaign sync failed.'
      save()
      announce()
      throw error
    }
    if (state.unsupportedAt) state.unsupportedAt = 0
    if (state.lastError) state.lastError = ''
    if (doc && doc.exists === false && state.joined && Object.keys(state.known).length) {
      state = { ...emptyState() }
      await joinLocal()
      return syncOnce()
    }
    noteLocalChange((await hooks.getItems()) || [], { inferDeletes: false }) // saves made while the request was in flight
    return { ...await applyDoc(doc, { force }), sent: pendingRows.length }
  }

  let forceAgain = false
  function sync({ force = false } = {}) {
    if (running) { again = true; if (force) forceAgain = true; return running }
    running = (async () => {
      try {
        const result = await syncOnce({ force })
        backoff.ok()
        return result
      } catch (error) {
        backoff.fail(error)
        throw error
      } finally {
        running = null
        if (again) { const nextForce = forceAgain; again = false; forceAgain = false; schedulePush(nextForce ? 0 : 200) }
      }
    })()
    return running
  }

  function schedulePush(delay = PUSH_DELAY_MS) {
    if (typeof setTimeout !== 'function') return
    clearTimeout(pushTimer)
    pushTimer = setTimeout(() => { sync().catch(() => {}) }, delay)
  }

  function start({ getItems, applyShared, readPhotos: nextReadPhotos, storedIds: nextStoredIds }) {
    hooks = { getItems, applyShared, readPhotos: nextReadPhotos || hooks.readPhotos || readPhotos, storedIds: nextStoredIds || hooks.storedIds || storedIds }
    if (typeof window === 'undefined') return () => {}
    const run = () => { sync().catch(() => {}) }
    const onVisible = () => { if (document.visibilityState === 'visible') run() }
    window.addEventListener('focus', run)
    window.addEventListener('online', run)
    window.addEventListener('pageshow', run)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') run() }, PULL_INTERVAL_MS)
    run()
    return () => {
      window.removeEventListener('focus', run)
      window.removeEventListener('online', run)
      window.removeEventListener('pageshow', run)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
      clearTimeout(pushTimer)
    }
  }

  return {
    start,
    sync,
    noteLocalChange,
    setHooks: (next) => { hooks = { ...hooks, ...next } },
    isActive: () => state.joined && !unsupported() && configured(),
    pendingCount: () => Object.keys(state.pending).length,
    state: () => JSON.parse(JSON.stringify(state)),
  }
}

let shared = null
export function campaignSync() {
  if (!shared) {
    shared = createCampaignSync({
      storage: window.localStorage,
      fetchImpl: (...args) => window.fetch(...args),
      settings: () => (USE_GITHUB_AUTOSAVE ? readGithubSaveSettings() : {}),
      online: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      storedIds: listStoredCampaignPhotoIds,
    })
  }
  return shared
}

export function sharedCampaignsActive() {
  try { return typeof window !== 'undefined' && Boolean(window.localStorage) && campaignSync().isActive() } catch { return false }
}
