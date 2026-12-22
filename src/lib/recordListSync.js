// Shared record-list sync engine for Content Studio and Idea Vault (22 Dec 2026).
// Mirrors the proven planner/campaign sync:
//   - first sync: every local record is offered to the shared copy (nothing is lost),
//   - pull on open, focus, pageshow, visibility and every 15 s while visible;
//     push edits ~1.5 s after a change,
//   - a delete is sent only for a record this device had synced and then removed; an
//     empty or reset list never wipes the shared copy.
import { readGithubSaveSettings } from './githubAutosave.js'
import { USE_GITHUB_AUTOSAVE } from './dataSource.js'
import { mergeSharedIntoLocal, recordCanon, recordIdKey, sanitizeRecord } from './recordListShared.js'
import { createSyncBackoff } from './syncBackoff.js'

export const PUSH_DELAY_MS = 1500
export const PULL_INTERVAL_MS = 15 * 1000
export const UNSUPPORTED_RETRY_MS = 60 * 1000
const RECHECK_MS = 15 * 60 * 1000

export function createRecordListSync({
  storage,
  fetchImpl,
  settings,
  path,
  stateKey,
  eventName,
  now = () => Date.now(),
  demoRecords = [],
  massDeleteLimit = 3,
  online = () => true,
}) {
  const emptyState = () => ({ joined: false, rev: 0, known: {}, pending: {}, recent: {}, unsupportedAt: 0, lastSyncAt: '', lastError: '' })
  const backoff = createSyncBackoff({ now })
  let state = load()
  let running = null
  let again = false
  let pushTimer = 0
  let hooks = { getItems: () => [], applyItems: () => {} }
  const demo = new Map(demoRecords.map((row) => [recordIdKey(row.id), row.title]))
  const isDemo = (row) => { const id = recordIdKey(row?.id); return demo.has(id) && demo.get(id) === row?.title }
  const fingerprint = (row) => recordCanon(row)

  function load() {
    try {
      const raw = JSON.parse(storage.getItem(stateKey) || 'null')
      if (raw && typeof raw === 'object') return { ...emptyState(), ...raw, known: { ...(raw.known || {}) }, pending: { ...(raw.pending || {}) }, recent: { ...(raw.recent || {}) } }
    } catch { /* start fresh */ }
    return emptyState()
  }
  function save() {
    try { storage.setItem(stateKey, JSON.stringify(state)) } catch { /* storage full or blocked */ }
  }
  function announce() {
    try { window.dispatchEvent(new CustomEvent(eventName)) } catch { /* no window */ }
  }
  const configured = () => {
    const { url, key } = settings() || {}
    return /^https:\/\//i.test(String(url || '')) && Boolean(key)
  }
  const unsupported = () => Boolean(state.unsupportedAt) && now() - state.unsupportedAt < UNSUPPORTED_RETRY_MS
  const nextTime = (previous, t) => Math.max(t, (Number(previous?.updatedAt) || 0) + 1)

  function noteLocalChange(items, { inferDeletes = true } = {}) {
    const list = Array.isArray(items) ? items : []
    const t = now()
    const seen = new Set()
    let changed = 0
    // Before the first sync finishes, still remember new/edited records (they must not be
    // lost if the user saves while the first request is in flight), but never infer deletes.
    const deletesAllowed = state.joined && inferDeletes
    for (const row of list) {
      const id = recordIdKey(row?.id)
      if (!id) continue
      seen.add(id)
      if (isDemo(row) && !state.known[id]) continue // built-in demo rows stay out
      const print = fingerprint(row)
      if (!print) continue
      const pend = state.pending[id]
      const base = pend ? (pend.deleted ? null : pend.print) : state.known[id]
      if (base === print) continue
      state.pending[id] = { id, updatedAt: nextTime(pend, t), item: sanitizeRecord(row), print }
      changed += 1
    }
    let blocked = false
    if (deletesAllowed) {
      const tracked = new Set([...Object.keys(state.known), ...Object.keys(state.pending).filter((id) => !state.pending[id].deleted)])
      const gone = [...tracked].filter((id) => !seen.has(id))
      blocked = gone.length >= massDeleteLimit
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

  // First sync on this device: offer every local record. Oldest possible time, so a newer
  // edit or delete from another device still wins.
  function joinLocal() {
    for (const row of hooks.getItems() || []) {
      const id = recordIdKey(row?.id)
      if (!id || state.pending[id]) continue
      if (isDemo(row)) continue
      const clean = sanitizeRecord(row)
      if (!clean) continue
      state.pending[id] = { id, updatedAt: 1, item: clean, print: fingerprint(row) }
    }
    save()
  }

  async function request(method, body) {
    const { url, key } = settings()
    const response = await fetchImpl(`${String(url).replace(/\/+$/, '')}${path}`, {
      method,
      headers: { 'X-Brutti-Workspace-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const error = new Error(data.error || `Sync failed (${response.status}).`)
      error.status = response.status
      throw error
    }
    return data
  }

  function applyDoc(doc, { force = false } = {}) {
    if (!doc || !Array.isArray(doc.items)) return { applied: false }
    const rev = Number(doc.rev) || 0
    if (!force && state.joined && doc.exists && rev < state.rev) return { applied: false, stale: true }
    const server = new Map()
    for (const entry of doc.items) if (entry && entry.id != null) server.set(String(entry.id), entry)
    const t = now()
    for (const [id, sent] of Object.entries(state.recent)) {
      const entry = server.get(id)
      if (entry && Number(entry.updatedAt) >= Number(sent.updatedAt)) { if (t - sent.sentAt > RECHECK_MS) delete state.recent[id]; continue }
      if (!state.pending[id] || Number(state.pending[id].updatedAt) < Number(sent.updatedAt)) state.pending[id] = sent.change
      delete state.recent[id]
    }
    for (const [id, pend] of Object.entries(state.pending)) {
      const entry = server.get(id)
      if (entry && Number(entry.updatedAt) >= Number(pend.updatedAt)) {
        if (Number(entry.updatedAt) === Number(pend.updatedAt) && Number(pend.updatedAt) > 1) state.recent[id] = { updatedAt: pend.updatedAt, sentAt: t, change: pend }
        delete state.pending[id]
      }
    }
    const knownBefore = state.known
    const known = {}
    for (const [id, entry] of server) if (!entry.deleted && entry.item) known[id] = fingerprint(entry.item)
    state.known = known
    state.rev = rev
    state.joined = true
    state.lastSyncAt = new Date(now()).toISOString()
    save()
    const pending = state.pending
    hooks.applyItems({ server, pending, knownBefore, isDemo })
    announce()
    return { applied: true, rev }
  }

  async function syncOnce({ force = false } = {}) {
    if (!configured()) { announce(); return { skipped: 'not-configured' } }
    if (backoff.blocked(force)) return { skipped: 'backoff' }
    if (!force && unsupported()) return { skipped: 'unsupported' }
    if (!online()) return { skipped: 'offline' }
    if (!state.joined) joinLocal()
    else noteLocalChange(hooks.getItems() || [])
    const pendingRows = Object.values(state.pending)
    let doc
    try {
      doc = pendingRows.length
        ? await request('PUT', { changes: pendingRows.map(({ id, updatedAt, deleted, item }) => (deleted ? { id, updatedAt, deleted: true } : { id, updatedAt, item })) })
        : await request('GET')
    } catch (error) {
      if (error.status === 404 || error.status === 405) { state.unsupportedAt = Math.max(now(), 1); state.lastError = ''; save(); announce(); return { skipped: 'unsupported' } }
      state.lastError = error.message || 'Sync failed.'
      save()
      announce()
      throw error
    }
    if (state.unsupportedAt) state.unsupportedAt = 0
    if (state.lastError) state.lastError = ''
    if (doc && doc.exists === false && state.joined && Object.keys(state.known).length) {
      state = { ...emptyState() }
      joinLocal()
      return syncOnce()
    }
    // Records saved while this request was in flight: remember them before applying.
    noteLocalChange(hooks.getItems() || [], { inferDeletes: false }) // saves made while the request was in flight
    return { ...applyDoc(doc, { force }), sent: pendingRows.length }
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

  function start({ getItems, applyItems }) {
    hooks = { getItems, applyItems }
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
    isConfigured: configured,
    isActive: () => state.joined && !unsupported() && configured(),
    pendingCount: () => Object.keys(state.pending).length,
    state: () => JSON.parse(JSON.stringify(state)),
  }
}

function browserSync(cache, options) {
  if (!cache.instance) {
    cache.instance = createRecordListSync({
      storage: window.localStorage,
      fetchImpl: (...args) => window.fetch(...args),
      settings: () => (USE_GITHUB_AUTOSAVE ? readGithubSaveSettings() : {}),
      online: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      ...options,
    })
  }
  return cache.instance
}

export const CONTENT_SYNC_STATE_KEY = 'brutti-content-sync-v1'
export const CONTENT_SYNC_EVENT = 'brutti:content-sync'
export const IDEA_SYNC_STATE_KEY = 'brutti-idea-vault-sync-v1'
export const IDEA_SYNC_EVENT = 'brutti:idea-vault-sync'
export const IDEAS_KEY = 'brutti-idea-vault-v1'
export const IDEAS_CHANGED_EVENT = 'brutti:idea-vault-changed'

const contentCache = {}
export function contentSync(demoRecords = []) {
  return browserSync(contentCache, { path: '/v1/data/content', stateKey: CONTENT_SYNC_STATE_KEY, eventName: CONTENT_SYNC_EVENT, demoRecords, massDeleteLimit: 3 })
}

const ideaCache = {}
export function ideaSync() {
  return browserSync(ideaCache, { path: '/v1/data/idea-vault', stateKey: IDEA_SYNC_STATE_KEY, eventName: IDEA_SYNC_EVENT, massDeleteLimit: 3 })
}

export function readLocalIdeas() {
  try {
    const value = JSON.parse(window.localStorage.getItem(IDEAS_KEY) || '[]')
    return Array.isArray(value) ? value : []
  } catch { return [] }
}

export function applyIdeaShared({ server, pending, knownBefore, isDemo }) {
  const current = readLocalIdeas()
  const next = mergeSharedIntoLocal(current, { server, pending, knownBefore, isDemo })
  if (JSON.stringify(next) === JSON.stringify(current)) return
  try { window.localStorage.setItem(IDEAS_KEY, JSON.stringify(next.slice(0, 250))) } catch { /* storage full */ }
  try { window.dispatchEvent(new CustomEvent(IDEAS_CHANGED_EVENT, { detail: { source: 'sync' } })) } catch { /* no window */ }
}
