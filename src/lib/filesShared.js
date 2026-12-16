// Shared Files Hub (laptop + phone). Pure merge used by the app and the Worker.
// Each folder or file is stored by id with an updatedAt time. Deletes are tombstones,
// so an empty phone can never wipe folders the laptop already saved.

export const FILES_DOC_VERSION = 1
export const MAX_SHARED_FILES = 2000
export const MAX_CHANGES_PER_REQUEST = 400
export const TOMBSTONE_TTL_MS = 120 * 24 * 3600 * 1000
export const MAX_FUTURE_SKEW_MS = 24 * 3600 * 1000
export const MAX_NAME = 80
export const MAX_PARENT = 120

export const fileIdKey = (id) => (id == null ? '' : String(id).trim().slice(0, 120))

export function sanitizeFilesItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const id = fileIdKey(item.id)
  const kind = item.kind === 'folder' ? 'folder' : item.kind === 'file' ? 'file' : ''
  if (!id || !kind) return null
  const name = String(item.name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
  if (kind === 'folder' && !name) return null
  const parentId = String(item.parentId || '').trim().slice(0, MAX_PARENT)
  const createdAt = String(item.createdAt || '').slice(0, 40)
  if (kind === 'folder') return { id, kind, name, parentId, createdAt }
  const mimeType = String(item.mimeType || 'image/webp').slice(0, 80)
  const bytes = Number(item.bytes)
  return {
    id,
    kind,
    name: name || 'image.webp',
    parentId,
    createdAt,
    mimeType,
    bytes: Number.isFinite(bytes) && bytes >= 0 ? bytes : 0,
  }
}

export function filesCanon(item) {
  const clean = sanitizeFilesItem(item)
  if (!clean) return ''
  const keys = Object.keys(clean).sort()
  const sorted = {}
  for (const key of keys) sorted[key] = clean[key]
  return JSON.stringify(sorted)
}

export function emptyFilesDoc() {
  return { v: FILES_DOC_VERSION, rev: 0, updatedAt: '', items: {} }
}

export function normalizeFilesDoc(doc) {
  const base = emptyFilesDoc()
  if (!doc || typeof doc !== 'object' || !doc.items || typeof doc.items !== 'object') return base
  return { ...base, ...doc, v: FILES_DOC_VERSION, rev: Number(doc.rev) || 0, items: { ...doc.items } }
}

export function cleanFilesChange(change, now = Date.now()) {
  if (!change || typeof change !== 'object') return null
  const id = fileIdKey(change.id ?? change.item?.id)
  let updatedAt = Number(change.updatedAt)
  if (!id || !Number.isFinite(updatedAt) || updatedAt <= 0) return null
  if (updatedAt > now + MAX_FUTURE_SKEW_MS) updatedAt = now
  updatedAt = Math.round(updatedAt)
  if (change.deleted === true) return { id, updatedAt, deleted: true }
  const item = sanitizeFilesItem({ ...change.item, id })
  if (!item || fileIdKey(item.id) !== id) return null
  return { id, updatedAt, item }
}

function liveCount(items) {
  let n = 0
  for (const entry of Object.values(items)) if (entry && !entry.deleted) n += 1
  return n
}

export function mergeFilesChanges(docInput, changes, now = Date.now()) {
  const doc = normalizeFilesDoc(docInput)
  const items = doc.items
  let accepted = 0
  let rejected = 0
  const photos = []
  for (const raw of (Array.isArray(changes) ? changes : []).slice(0, MAX_CHANGES_PER_REQUEST)) {
    const change = cleanFilesChange(raw, now)
    if (!change) { rejected += 1; continue }
    const existing = items[change.id]
    if (existing && Number(existing.updatedAt) >= change.updatedAt) continue
    if (!change.deleted && !existing && liveCount(items) >= MAX_SHARED_FILES) { rejected += 1; continue }
    items[change.id] = change
    accepted += 1
    if (!change.deleted && change.item?.kind === 'file' && typeof raw?.photo === 'string' && raw.photo.startsWith('data:')) {
      photos.push({ id: change.id, photo: raw.photo })
    }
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
  return { doc, changed, accepted, rejected, photos }
}

export function liveFilesItems(docInput) {
  const doc = normalizeFilesDoc(docInput)
  return Object.values(doc.items)
    .filter((entry) => entry && !entry.deleted && entry.item)
    .map((entry) => entry.item)
}

export function publicFilesDoc(doc, exists) {
  const items = Object.values(doc.items).map((entry) => (
    entry.deleted
      ? { id: entry.id, updatedAt: entry.updatedAt, deleted: true }
      : { id: entry.id, updatedAt: entry.updatedAt, item: entry.item }
  ))
  return { ok: true, exists, rev: doc.rev, updatedAt: doc.updatedAt, items }
}
