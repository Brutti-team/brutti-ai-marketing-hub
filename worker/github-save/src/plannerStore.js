// Shared Calendar Planner storage in the Worker's private KV (REMINDERS_KV).
// Never in the public brutti-hub-data repo. Item-by-item merge; deletes are tombstones,
// so an empty or out-of-date device can never wipe tasks another device saved.
import { livePlannerPlans, mergePlannerChanges, normalizePlannerDoc } from '../../../src/lib/plannerShared.js'
import { normalizeOffset } from '../../../src/lib/reminderSchedule.js'

export const SHARED_PLANNER_KEY = 'planner:shared'
const MAX_DOC_BYTES = 8 * 1024 * 1024

function fail(message, status) {
  const error = new Error(message)
  error.status = status
  return error
}

function store(env) {
  if (!env.REMINDERS_KV) throw fail('Planner storage is not configured.', 503)
  return env.REMINDERS_KV
}

export async function readSharedPlanner(kv) {
  // A failed read (e.g. KV daily limit) must be an error, not "empty": an empty answer
  // makes every device re-upload all its data (write storm, 22 Dec 2026).
  const raw = await kv.get(SHARED_PLANNER_KEY, 'json')
  return raw ? normalizePlannerDoc(raw) : null
}

function publicDoc(doc, exists) {
  const items = Object.values(doc.items).map((entry) => (entry.deleted ? { id: entry.id, updatedAt: entry.updatedAt, deleted: true } : { id: entry.id, updatedAt: entry.updatedAt, plan: entry.plan }))
  return { ok: true, exists, rev: doc.rev, updatedAt: doc.updatedAt, items, plans: livePlannerPlans(doc).length }
}

export async function handlePlannerGet(env) {
  const kv = store(env)
  const doc = await readSharedPlanner(kv)
  return publicDoc(doc || normalizePlannerDoc(null), Boolean(doc))
}

// Body: { changes: [{ id, updatedAt, deleted?, plan? }], tz?, tzOffsetMinutes? }
export async function handlePlannerMerge(env, body, now = Date.now()) {
  const kv = store(env)
  const changes = Array.isArray(body?.changes) ? body.changes : []
  const current = await readSharedPlanner(kv)
  const result = mergePlannerChanges(current, changes, now)
  const doc = result.doc
  let zoneChanged = false
  if (body && body.tzOffsetMinutes != null && Number.isFinite(Number(body.tzOffsetMinutes))) {
    const offset = normalizeOffset(body.tzOffsetMinutes)
    const tz = String(body.tz || '').slice(0, 64)
    if (offset !== doc.tzOffsetMinutes || (tz && tz !== doc.tz)) { doc.tzOffsetMinutes = offset; if (tz) doc.tz = tz; zoneChanged = true }
  }
  if (result.changed || zoneChanged) {
    if (!result.changed) { doc.rev += 1; doc.updatedAt = new Date(now).toISOString() }
    const text = JSON.stringify(doc)
    if (text.length > MAX_DOC_BYTES) throw fail('Planner is too large to save.', 413)
    await kv.put(SHARED_PLANNER_KEY, text)
  }
  return { ...publicDoc(doc, Boolean(current) || result.changed || zoneChanged), accepted: result.accepted, rejected: result.rejected }
}
