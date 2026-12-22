// Shared Content Studio records and Idea Vault ideas (laptop + phone), 22 Dec 2026.
// Same rules as the shared Calendar Planner: each record is stored by id with an
// updatedAt time; a delete is kept as a tombstone, so an empty or out-of-date device
// can never remove a record another device saved. Newer updatedAt wins, item by item.
// Prices and inline image data are never stored in the shared copy.

export const RECORD_DOC_VERSION = 1
export const MAX_SHARED_RECORDS = 3000
export const MAX_CHANGES_PER_REQUEST = 3000
export const TOMBSTONE_TTL_MS = 120 * 24 * 3600 * 1000
export const MAX_FUTURE_SKEW_MS = 24 * 3600 * 1000
const MAX_STRING = 40000
const MAX_ARRAY = 200
const MAX_DEPTH = 5
const MAX_KEYS = 80

const SENSITIVE_KEY = /^(price|prices|unitprice|unitprices|cost|costs|unitcost|costnote|rate|rates|fee|salary|kos)(_|$)/i
const DROP_KEYS = new Set(['imageDataUrl', 'baseProduct', '__proto__', 'constructor', 'prototype'])

function isDroppedKey(key) {
  const name = String(key || '').trim()
  if (!name || DROP_KEYS.has(name)) return true
  if (SENSITIVE_KEY.test(name.replace(/[\s-]+/g, ''))) return true
  return /price/i.test(name) || /internal.*cost|cost.*internal/i.test(name)
}

function cleanValue(value, depth) {
  if (value == null) return value
  if (typeof value === 'string') {
    if (/^data:/i.test(value.trim())) return undefined // inline images stay on the device
    return value.length > MAX_STRING ? value.slice(0, MAX_STRING) : value
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value
  if (depth >= MAX_DEPTH) return undefined
  if (Array.isArray(value)) return value.slice(0, MAX_ARRAY).map((item) => cleanValue(item, depth + 1)).filter((item) => item !== undefined)
  if (typeof value === 'object') {
    const out = {}
    let count = 0
    for (const [key, item] of Object.entries(value)) {
      if (count >= MAX_KEYS) break
      if (isDroppedKey(key)) continue
      const clean = cleanValue(item, depth + 1)
      if (clean === undefined) continue
      out[key] = clean
      count += 1
    }
    return out
  }
  return undefined
}

export const recordIdKey = (id) => (id == null ? '' : String(id).trim().slice(0, 120))

export function sanitizeRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null
  if (!recordIdKey(record.id)) return null
  const clean = cleanValue(record, 0)
  return clean && typeof clean === 'object' && !Array.isArray(clean) ? clean : null
}

// Stable text form of a record for "did it change?" checks (key order ignored).
export function recordCanon(record) {
  const clean = sanitizeRecord(record)
  if (!clean) return ''
  const sort = (value) => {
    if (Array.isArray(value)) return value.map(sort)
    if (value && typeof value === 'object') return Object.keys(value).sort().reduce((out, key) => { out[key] = sort(value[key]); return out }, {})
    return value
  }
  return JSON.stringify(sort(clean))
}

export function emptyRecordDoc() {
  return { v: RECORD_DOC_VERSION, rev: 0, updatedAt: '', items: {} }
}

export function normalizeRecordDoc(doc) {
  const base = emptyRecordDoc()
  if (!doc || typeof doc !== 'object' || !doc.items || typeof doc.items !== 'object') return base
  return { ...base, ...doc, v: RECORD_DOC_VERSION, rev: Number(doc.rev) || 0, items: { ...doc.items } }
}

export function cleanRecordChange(change, now = Date.now()) {
  if (!change || typeof change !== 'object') return null
  const id = recordIdKey(change.id ?? change.item?.id)
  let updatedAt = Number(change.updatedAt)
  if (!id || !Number.isFinite(updatedAt) || updatedAt <= 0) return null
  if (updatedAt > now + MAX_FUTURE_SKEW_MS) updatedAt = now
  updatedAt = Math.round(updatedAt)
  if (change.deleted === true) return { id, updatedAt, deleted: true }
  const item = sanitizeRecord({ ...change.item, id: change.item?.id ?? id })
  if (!item || recordIdKey(item.id) !== id) return null
  return { id, updatedAt, item }
}

function liveCount(items) {
  let n = 0
  for (const entry of Object.values(items)) if (entry && !entry.deleted) n += 1
  return n
}

export function mergeRecordChanges(docInput, changes, now = Date.now()) {
  const doc = normalizeRecordDoc(docInput)
  const items = doc.items
  let accepted = 0
  let rejected = 0
  for (const raw of (Array.isArray(changes) ? changes : []).slice(0, MAX_CHANGES_PER_REQUEST)) {
    const change = cleanRecordChange(raw, now)
    if (!change) { rejected += 1; continue }
    const existing = items[change.id]
    if (existing && Number(existing.updatedAt) >= change.updatedAt) continue
    if (!change.deleted && !existing && liveCount(items) >= MAX_SHARED_RECORDS) { rejected += 1; continue }
    items[change.id] = change
    accepted += 1
  }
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

export function publicRecordDoc(doc, exists) {
  const items = Object.values(doc.items).map((entry) => (
    entry.deleted
      ? { id: entry.id, updatedAt: entry.updatedAt, deleted: true }
      : { id: entry.id, updatedAt: entry.updatedAt, item: entry.item }
  ))
  return { ok: true, exists, rev: doc.rev, updatedAt: doc.updatedAt, items }
}

// Merge a shared document into this device's list (same rules as the planner):
//  - a record waiting to be sent from this device keeps the local copy,
//  - a record on the shared copy replaces the local copy,
//  - a record that is neither is kept only if this device never synced it (added
//    locally and not yet tracked) — otherwise it was deleted on another device.
export function mergeSharedIntoLocal(current, { server, pending, knownBefore = {}, isDemo = () => false }) {
  const list = Array.isArray(current) ? current : []
  const out = []
  const used = new Set()
  for (const row of list) {
    const id = recordIdKey(row?.id)
    if (!id) { out.push(row); continue }
    if (used.has(id)) continue
    const pend = pending?.[id]
    if (pend) { if (!pend.deleted) { out.push(row); used.add(id) } continue }
    const entry = server.get(id)
    if (entry && !entry.deleted && entry.item) {
      // Keep fields this device has that the shared copy never stores (inline images, prices).
      const merged = { ...entry.item }
      for (const [key, value] of Object.entries(row && typeof row === 'object' ? row : {})) {
        if (!(key in merged)) merged[key] = value
      }
      const same = Object.keys(merged).length === Object.keys(row || {}).length && recordCanon(merged) === recordCanon(row)
      out.push(same ? row : merged)
      used.add(id)
      continue
    }
    if (entry && entry.deleted) continue
    if (isDemo(row) || !knownBefore[id]) { out.push(row); used.add(id) }
  }
  for (const [id, entry] of server) {
    if (used.has(id) || entry.deleted || !entry.item || pending?.[id]?.deleted) continue
    out.push(entry.item)
    used.add(id)
  }
  return out
}
