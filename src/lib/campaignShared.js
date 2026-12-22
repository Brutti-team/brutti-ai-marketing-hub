// Shared Marketing Tools campaigns (laptop + phone). Same merge as Files Hub:
// each campaign is stored by id with updatedAt. Deletes are tombstones so an
// empty phone cannot wipe notes or pictures the laptop already saved.

export const CAMPAIGN_DOC_VERSION = 1
export const MAX_SHARED_CAMPAIGNS = 400
export const MAX_CHANGES_PER_REQUEST = 80
export const TOMBSTONE_TTL_MS = 120 * 24 * 3600 * 1000
export const MAX_FUTURE_SKEW_MS = 24 * 3600 * 1000
export const MAX_NOTES = 12000
export const MAX_NAME = 160
export const MAX_TEXT = 240

export const campaignIdKey = (id) => (id == null ? '' : String(id).trim().slice(0, 120))
export const coverBlobId = (id) => `cover:${campaignIdKey(id)}`

const TOOLS = new Set(['Bunting', 'Billboard', 'KOL'])
const TEXT_FIELDS = ['brand', 'location', 'startDate', 'endDate', 'costNote', 'status', 'notes', 'tiktok', 'instagram', 'facebook', 'youtube', 'phone', 'kolName', 'collab', 'eventDate', 'eventTime', 'place']

export function sanitizeExtraImageIds(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const row of value) {
    const id = String(typeof row === 'string' ? row : row?.id || '').trim().slice(0, 120)
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({ id, name: String(typeof row === 'object' ? row?.name || '' : '').slice(0, 80) })
    if (out.length >= 5) break
  }
  return out
}

export function sanitizeCampaignItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const id = campaignIdKey(item.id)
  const tool = TOOLS.has(item.tool) ? item.tool : ''
  const name = String(item.name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
  if (!id || !tool || !name) return null
  const imageUrl = String(item.imageUrl || '').trim()
  const isData = /^data:/i.test(imageUrl)
  const out = { id, name, tool, cost: Number(item.cost) || 0 }
  for (const field of TEXT_FIELDS) {
    const limit = field === 'notes' ? MAX_NOTES : MAX_TEXT
    out[field] = String(item[field] || '').slice(0, limit)
  }
  out.imageUrl = isData ? '' : imageUrl.slice(0, 500)
  out.coverBlob = Boolean(item.coverBlob) || isData
  out.extraImageIds = sanitizeExtraImageIds(item.extraImageIds)
  return out
}

export function campaignCanon(item) {
  const clean = sanitizeCampaignItem(item)
  if (!clean) return ''
  const keys = Object.keys(clean).sort()
  const sorted = {}
  for (const key of keys) sorted[key] = clean[key]
  return JSON.stringify(sorted)
}

export function campaignPhotoIds(item) {
  const clean = sanitizeCampaignItem(item)
  if (!clean) return []
  const ids = []
  if (clean.coverBlob) ids.push(coverBlobId(clean.id))
  for (const extra of clean.extraImageIds) ids.push(extra.id)
  return ids
}

export function emptyCampaignsDoc() {
  return { v: CAMPAIGN_DOC_VERSION, rev: 0, updatedAt: '', items: {} }
}

export function normalizeCampaignsDoc(doc) {
  const base = emptyCampaignsDoc()
  if (!doc || typeof doc !== 'object' || !doc.items || typeof doc.items !== 'object') return base
  return { ...base, ...doc, v: CAMPAIGN_DOC_VERSION, rev: Number(doc.rev) || 0, items: { ...doc.items } }
}

export function cleanCampaignChange(change, now = Date.now()) {
  if (!change || typeof change !== 'object') return null
  const id = campaignIdKey(change.id ?? change.item?.id)
  let updatedAt = Number(change.updatedAt)
  if (!id || !Number.isFinite(updatedAt) || updatedAt <= 0) return null
  if (updatedAt > now + MAX_FUTURE_SKEW_MS) updatedAt = now
  updatedAt = Math.round(updatedAt)
  if (change.deleted === true) return { id, updatedAt, deleted: true }
  const item = sanitizeCampaignItem({ ...change.item, id })
  if (!item || campaignIdKey(item.id) !== id) return null
  return { id, updatedAt, item }
}

function liveCount(items) {
  let n = 0
  for (const entry of Object.values(items)) if (entry && !entry.deleted) n += 1
  return n
}

export function mergeCampaignChanges(docInput, changes, now = Date.now()) {
  const doc = normalizeCampaignsDoc(docInput)
  const items = doc.items
  let accepted = 0
  let rejected = 0
  const photos = []
  for (const raw of (Array.isArray(changes) ? changes : []).slice(0, MAX_CHANGES_PER_REQUEST)) {
    const change = cleanCampaignChange(raw, now)
    if (!change) { rejected += 1; continue }
    const existing = items[change.id]
    if (existing && Number(existing.updatedAt) >= change.updatedAt) continue
    if (!change.deleted && !existing && liveCount(items) >= MAX_SHARED_CAMPAIGNS) { rejected += 1; continue }
    items[change.id] = change
    accepted += 1
    const packed = Array.isArray(raw?.photos) ? raw.photos : (typeof raw?.photo === 'string' ? [{ id: coverBlobId(change.id), photo: raw.photo }] : [])
    for (const row of packed) {
      const photoId = String(row?.id || '').trim()
      const photo = typeof row?.photo === 'string' ? row.photo : ''
      if (photoId && photo.startsWith('data:')) photos.push({ id: photoId, photo })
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

export function liveCampaignItems(docInput) {
  const doc = normalizeCampaignsDoc(docInput)
  return Object.values(doc.items)
    .filter((entry) => entry && !entry.deleted && entry.item)
    .map((entry) => entry.item)
}

export function publicCampaignsDoc(doc, exists) {
  const items = Object.values(doc.items).map((entry) => (
    entry.deleted
      ? { id: entry.id, updatedAt: entry.updatedAt, deleted: true }
      : { id: entry.id, updatedAt: entry.updatedAt, item: entry.item }
  ))
  return { ok: true, exists, rev: doc.rev, updatedAt: doc.updatedAt, items }
}
