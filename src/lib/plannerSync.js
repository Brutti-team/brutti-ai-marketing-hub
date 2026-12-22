// Shared Calendar Planner sync (Michelle, 4 Dec 2026): the same tasks on every device.
// Uses the existing Worker URL + workspace key from Settings → "Save edits to GitHub".
// The planner UI still reads and writes localStorage 'brutti-plans-v2'; this module keeps
// that list in step with the shared copy in the Worker's private KV:
//   - first sync: every local task is merged in (nothing is lost),
//   - pull on open, on focus and every 60 s; push edits ~1.5 s after a change,
//   - edits made offline wait in a queue on this device until the Worker accepts them,
//   - a delete is sent only for a task this device had synced and then removed; an empty or
//     reset list never wipes the shared planner.
import { readGithubSaveSettings } from './githubAutosave.js'
import { USE_GITHUB_AUTOSAVE } from './dataSource.js'
import { planCanon, planIdKey, sanitizePlannerPlan } from './plannerShared.js'
import { createSyncBackoff } from './syncBackoff.js'

export const PLANNER_SYNC_STATE_KEY = 'brutti-planner-sync-v1'
export const PLANNER_SYNC_EVENT = 'brutti:planner-sync'
export const PUSH_DELAY_MS = 1500
export const PULL_INTERVAL_MS = 15 * 1000
// After a 404 (Worker not yet updated), retry quickly so a deploy is picked up
// without waiting half an hour. Reloading the app still respects this short gap.
export const UNSUPPORTED_RETRY_MS = 60 * 1000
// Removing this many tasks in one step is a reset or a wiped list, never a normal delete.
export const MASS_DELETE_LIMIT = 3

// Short fingerprint of a task so the sync state stays small.
function fingerprint(plan) {
  const text = planCanon(plan)
  if (!text) return ''
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0
  }
  return `${text.length.toString(36)}.${h1.toString(36)}.${h2.toString(36)}`
}

const emptyState = () => ({ joined: false, rev: 0, known: {}, pending: {}, recent: {}, unsupportedAt: 0, lastSyncAt: '', lastError: '' })
// Sent edits are re-checked on later pulls for this long, in case two devices saved at the
// same moment and one write was overwritten on the Worker.
const RECHECK_MS = 15 * 60 * 1000

export function createPlannerSync({ storage, fetchImpl, settings, now = () => Date.now(), demoPlans = [], online = () => true, zone = () => ({}) }) {
  const backoff = createSyncBackoff({ now })
  let state = load()
  let running = null
  let again = false
  let pushTimer = 0
  let hooks = { getPlans: () => [], applyPlans: () => {} }
  const demo = new Map(demoPlans.map((plan) => [planIdKey(plan.id), plan.title]))
  const isDemo = (plan) => { const id = planIdKey(plan?.id); return demo.has(id) && demo.get(id) === plan?.title }

  function load() {
    try {
      const raw = JSON.parse(storage.getItem(PLANNER_SYNC_STATE_KEY) || 'null')
      if (raw && typeof raw === 'object') return { ...emptyState(), ...raw, known: { ...(raw.known || {}) }, pending: { ...(raw.pending || {}) }, recent: { ...(raw.recent || {}) } }
    } catch { /* start fresh */ }
    return emptyState()
  }
  function save() {
    try { storage.setItem(PLANNER_SYNC_STATE_KEY, JSON.stringify(state)) } catch { /* storage full or blocked */ }
  }
  function announce() {
    try { window.dispatchEvent(new CustomEvent(PLANNER_SYNC_EVENT)) } catch { /* no window */ }
  }
  const configured = () => {
    const { url, key } = settings() || {}
    return /^https:\/\//i.test(String(url || '')) && Boolean(key)
  }
  const unsupported = () => Boolean(state.unsupportedAt) && now() - state.unsupportedAt < UNSUPPORTED_RETRY_MS
  const nextTime = (previous, t) => Math.max(t, (Number(previous?.updatedAt) || 0) + 1)

  // Called whenever the local planner list changes (after every save/delete/pull).
  function noteLocalChange(plans, { inferDeletes = true } = {}) {
    // Before the first sync finishes, still remember new/edited items so a save made while
    // the first request is in flight is not dropped. Deletes are only inferred after joining.
    const deletesAllowed = state.joined && inferDeletes
    const list = Array.isArray(plans) ? plans : []
    const t = now()
    const seen = new Set()
    let changed = 0
    for (const plan of list) {
      const id = planIdKey(plan?.id)
      if (!id) continue
      seen.add(id)
      if (isDemo(plan) && !state.known[id]) continue // built-in demo rows stay out
      const print = fingerprint(plan)
      if (!print) continue
      const pend = state.pending[id]
      const base = pend ? (pend.deleted ? null : pend.print) : state.known[id]
      if (base === print) continue
      state.pending[id] = { id, updatedAt: nextTime(pend, t), plan: sanitizePlannerPlan(plan), print }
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
    // A wiped list: send no deletes, pull the shared copy back instead.
    if (blocked) schedulePush(0)
    return { tracked: true, changed, blocked }
  }

  // First sync on this device: offer every local task to the shared copy. They go in with
  // the oldest possible time, so a newer edit or delete from another device still wins.
  function joinLocal() {
    for (const plan of hooks.getPlans() || []) {
      const id = planIdKey(plan?.id)
      if (!id || state.pending[id]) continue
      if (isDemo(plan)) continue // built-in demo rows stay out
      const clean = sanitizePlannerPlan(plan)
      if (!clean) continue
      state.pending[id] = { id, updatedAt: 1, plan: clean, print: fingerprint(plan) }
    }
    save()
  }

  async function request(method, body) {
    const { url, key } = settings()
    const response = await fetchImpl(`${String(url).replace(/\/+$/, '')}/v1/data/planner`, {
      method,
      headers: { 'X-Brutti-Workspace-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const error = new Error(data.error || `Planner sync failed (${response.status}).`)
      error.status = response.status
      throw error
    }
    return data
  }

  function applyDoc(doc, { force = false } = {}) {
    if (!doc || !Array.isArray(doc.items)) return { applied: false }
    const rev = Number(doc.rev) || 0
    // A slower copy of the shared planner (KV can lag ~60 s between regions): keep what we have unless forced.
    if (!force && state.joined && doc.exists && rev < state.rev) return { applied: false, stale: true }
    const server = new Map()
    for (const entry of doc.items) if (entry && entry.id != null) server.set(String(entry.id), entry)
    const t = now()
    for (const [id, sent] of Object.entries(state.recent)) {
      const entry = server.get(id)
      if (entry && Number(entry.updatedAt) >= Number(sent.updatedAt)) { if (t - sent.sentAt > RECHECK_MS) delete state.recent[id]; continue }
      // The Worker lost this edit (another device's save overwrote it): send it again.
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
    const known = {}
    for (const [id, entry] of server) if (!entry.deleted && entry.plan) known[id] = fingerprint(entry.plan)
    state.known = known
    state.rev = rev
    state.joined = true
    state.lastSyncAt = new Date(now()).toISOString()
    save()
    const pending = state.pending
    hooks.applyPlans((current) => {
      const list = Array.isArray(current) ? current : []
      const out = []
      const used = new Set()
      for (const plan of list) {
        const id = planIdKey(plan?.id)
        if (!id) { out.push(plan); continue }
        if (used.has(id)) continue
        const pend = pending[id]
        if (pend) { if (!pend.deleted) { out.push(plan); used.add(id) } continue }
        const entry = server.get(id)
        if (entry && !entry.deleted && entry.plan) {
          out.push(known[id] === fingerprint(plan) ? plan : entry.plan)
          used.add(id)
        }
        // Not on the shared planner and not waiting to be sent: deleted on another device.
      }
      for (const [id, entry] of server) {
        if (used.has(id) || entry.deleted || !entry.plan || pending[id]?.deleted) continue
        out.push(entry.plan)
        used.add(id)
      }
      const same = out.length === list.length && out.every((plan, index) => plan === list[index])
      return same ? list : out
    })
    announce()
    return { applied: true, rev }
  }

  async function syncOnce({ force = false } = {}) {
    if (!configured()) return { skipped: 'not-configured' }
    if (backoff.blocked(force)) return { skipped: 'backoff' }
    if (!force && unsupported()) return { skipped: 'unsupported' }
    if (!online()) return { skipped: 'offline' }
    if (!state.joined) joinLocal()
    const changes = Object.values(state.pending).map(({ id, updatedAt, deleted, plan }) => (deleted ? { id, updatedAt, deleted: true } : { id, updatedAt, plan }))
    let doc
    try {
      doc = changes.length ? await request('PUT', { changes, ...zone() }) : await request('GET')
    } catch (error) {
      if (error.status === 404) { state.unsupportedAt = Math.max(now(), 1); state.lastError = ''; save(); announce(); return { skipped: 'unsupported' } }
      state.lastError = error.message || 'Planner sync failed.'
      save()
      announce()
      throw error
    }
    if (state.unsupportedAt) state.unsupportedAt = 0
    if (state.lastError) state.lastError = ''
    // The shared copy was emptied (storage reset): offer this device's tasks again.
    if (doc && doc.exists === false && state.joined && Object.keys(state.known).length) {
      state = { ...emptyState() }
      joinLocal()
      return syncOnce()
    }
    noteLocalChange(hooks.getPlans() || [], { inferDeletes: false }) // saves made while the request was in flight
    return { ...applyDoc(doc, { force }), sent: changes.length }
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

  function start({ getPlans, applyPlans }) {
    hooks = { getPlans, applyPlans }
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
function deviceZone() {
  try { return { tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kuching', tzOffsetMinutes: -new Date().getTimezoneOffset() } } catch { return {} }
}
// The app's single planner sync (browser only).
export function plannerSync(demoPlans) {
  if (!shared) {
    shared = createPlannerSync({
      storage: window.localStorage,
      fetchImpl: (...args) => window.fetch(...args),
      settings: () => (USE_GITHUB_AUTOSAVE ? readGithubSaveSettings() : {}),
      demoPlans: demoPlans || [],
      online: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      zone: deviceZone,
    })
  }
  return shared
}

// True once this device syncs with the shared planner (the Worker supports it).
export function sharedPlannerActive() {
  try { return typeof window !== 'undefined' && Boolean(window.localStorage) && plannerSync().isActive() } catch { return false }
}
