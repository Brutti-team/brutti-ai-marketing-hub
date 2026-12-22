// Shared Calendar Planner (Michelle, 4 Dec 2026): one planner for every device.
// Pure functions used by both the app and the Cloudflare Worker: no window, no storage.
// Each task is stored by id with an updatedAt time; a delete is kept as a tombstone, so
// a device that never had a task (or has an empty list) can never remove it from the
// shared copy. Newer updatedAt wins, item by item. Prices are never stored.

export const PLANNER_DOC_VERSION = 1
export const MAX_SHARED_PLANS = 3000
export const MAX_CHANGES_PER_REQUEST = 3000
export const TOMBSTONE_TTL_MS = 120 * 24 * 3600 * 1000
export const MAX_FUTURE_SKEW_MS = 24 * 3600 * 1000
const MAX_STRING = 20000
const MAX_ARRAY = 200
const MAX_DEPTH = 4
const MAX_KEYS = 60

const SENSITIVE_KEY = /^(price|prices|unitprice|unitprices|cost|costs|unitcost|costnote|rate|rates|fee|salary|kos)(_|$)/i
const DROP_KEYS = new Set(['imageDataUrl', 'baseProduct', 'updatedAt', '__proto__', 'constructor', 'prototype'])

export function isSensitivePlanKey(key) {
  const name = String(key || '').trim()
  if (!name || DROP_KEYS.has(name)) return true
  if (SENSITIVE_KEY.test(name.replace(/[\s-]+/g, ''))) return true
  return /price/i.test(name) || /internal.*cost|cost.*internal/i.test(name)
}

function cleanValue(value, depth) {
  if (value == null) return value
  if (typeof value === 'string') return value.length > MAX_STRING ? value.slice(0, MAX_STRING) : value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value
  if (depth >= MAX_DEPTH) return undefined
  if (Array.isArray(value)) return value.slice(0, MAX_ARRAY).map((item) => cleanValue(item, depth + 1)).filter((item) => item !== undefined)
  if (typeof value === 'object') {
    const out = {}
    let count = 0
    for (const [key, item] of Object.entries(value)) {
      if (count >= MAX_KEYS) break
      if (isSensitivePlanKey(key)) continue
      const clean = cleanValue(item, depth + 1)
      if (clean === undefined) continue
      out[key] = clean
      count += 1
    }
    return out
  }
  return undefined
}

export const planIdKey = (id) => (id == null ? '' : String(id).trim().slice(0, 120))

// The full task (title, date, notes, checklist…) minus prices and local-only fields.
export function sanitizePlannerPlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return null
  if (!planIdKey(plan.id)) return null
  const clean = cleanValue(plan, 0)
  return clean && typeof clean === 'object' ? clean : null
}

// Stable text form of a task for "did it change?" checks (key order and updatedAt ignored).
export function planCanon(plan) {
  const clean = sanitizePlannerPlan(plan)
  if (!clean) return ''
  const sort = (value) => {
    if (Array.isArray(value)) return value.map(sort)
    if (value && typeof value === 'object') return Object.keys(value).sort().reduce((out, key) => { out[key] = sort(value[key]); return out }, {})
    return value
  }
  return JSON.stringify(sort(clean))
}

export function emptyPlannerDoc() {
  return { v: PLANNER_DOC_VERSION, rev: 0, updatedAt: '', tz: '', tzOffsetMinutes: null, items: {} }
}

export function normalizePlannerDoc(doc) {
  const base = emptyPlannerDoc()
  if (!doc || typeof doc !== 'object' || !doc.items || typeof doc.items !== 'object') return base
  return { ...base, ...doc, rev: Number(doc.rev) || 0, items: { ...doc.items } }
}

// One incoming change: { id, updatedAt, deleted?, plan? } → a clean entry, or null if invalid.
export function cleanChange(change, now = Date.now()) {
  if (!change || typeof change !== 'object') return null
  const id = planIdKey(change.id ?? change.plan?.id)
  let updatedAt = Number(change.updatedAt)
  if (!id || !Number.isFinite(updatedAt) || updatedAt <= 0) return null
  // A device with a clock far in the future must not lock a task forever.
  if (updatedAt > now + MAX_FUTURE_SKEW_MS) updatedAt = now
  updatedAt = Math.round(updatedAt)
  if (change.deleted === true) return { id, updatedAt, deleted: true }
  const plan = sanitizePlannerPlan(change.plan)
  if (!plan || planIdKey(plan.id) !== id) return null
  return { id, updatedAt, plan }
}

// Merge changes into the shared doc, item by item. Returns { doc, changed, accepted, rejected }.
export function mergePlannerChanges(docInput, changes, now = Date.now()) {
  const doc = normalizePlannerDoc(docInput)
  const items = doc.items
  let accepted = 0
  let rejected = 0
  for (const raw of (Array.isArray(changes) ? changes : []).slice(0, MAX_CHANGES_PER_REQUEST)) {
    const change = cleanChange(raw, now)
    if (!change) { rejected += 1; continue }
    const existing = items[change.id]
    if (existing && Number(existing.updatedAt) >= change.updatedAt) continue
    if (!change.deleted && !existing && liveCount(items) >= MAX_SHARED_PLANS) { rejected += 1; continue }
    items[change.id] = change
    accepted += 1
  }
  // Forget very old tombstones (a device offline that long simply re-syncs from the shared copy).
  let pruned = 0
  for (const [id, entry] of Object.entries(items)) {
    if (entry?.deleted && now - Number(entry.updatedAt) > TOMBSTONE_TTL_MS) { delete items[id]; pruned += 1 }
  }
  const changed = accepted > 0 || pruned > 0
  if (changed) {
    doc.rev += 1
    doc.updatedAt = new Date(now).toISOString()
  }
  return { doc, changed, accepted, rejected }
}

function liveCount(items) {
  let n = 0
  for (const entry of Object.values(items)) if (entry && !entry.deleted) n += 1
  return n
}

// Live tasks of the shared doc, oldest date first.
export function livePlannerPlans(docInput) {
  const doc = normalizePlannerDoc(docInput)
  return Object.values(doc.items)
    .filter((entry) => entry && !entry.deleted && entry.plan)
    .map((entry) => entry.plan)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
}
