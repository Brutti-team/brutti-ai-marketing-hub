// Marketing Tools campaign storage.
// Uses the "Marketing Tools" Google Sheet (via Apps Script) when the Google
// workspace is connected; falls back to browser localStorage otherwise.
// The API client is loaded lazily so this module stays importable in Node checks.
import { dataUrl } from './dataSource.js'
import { blobToDataUrl, getGalleryImage, normalizeExtraImageIds, readKolExtraImages, saveGalleryImage, writeKolExtraImages } from './productImageStore.js'
import { coverBlobId, sanitizeExtraImageIds } from './campaignShared.js'
const api = () => import('./googleWorkspace.js')

export const MARKETING_TOOLS = ['Bunting', 'Billboard', 'KOL']
export const MARKETING_TOOL_STATUSES = ['Idea', 'In Progress', 'Live', 'Done']
export const MARKETING_TOOLS_STORAGE_KEY = 'brutti-marketing-tools-v1'

export const blankMarketingCampaign = () => ({ id: '', name: '', tool: 'Bunting', brand: 'Brutti', location: '', startDate: '', endDate: '', cost: '', costNote: '', status: 'Idea', notes: '', tiktok: '', instagram: '', facebook: '', youtube: '', phone: '', kolName: '', collab: '', eventDate: '', eventTime: '', place: '', imageUrl: '', imageFileId: '' })

export const KOL_CONTACT_FIELDS = [['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube']]

const storage = () => (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null)

const DRIVE_IMAGE_HOST = /(?:drive\.google\.com|drive\.usercontent\.google\.com|lh3\.googleusercontent\.com)/i

export function campaignImageNeedsGithubBackfill(imageUrl) {
  const value = String(imageUrl || '').trim()
  if (!value) return true
  if (DRIVE_IMAGE_HOST.test(value)) return true
  if (/^(https?:|data:|blob:)/i.test(value) || value.startsWith('/')) return false
  return true
}

export function resolveCampaignImageUrl(imageUrl) {
  return dataUrl(String(imageUrl || ''))
}

export function backfillLocalCampaignImages(localList, githubList) {
  const byId = new Map()
  const byName = new Map()
  for (const item of Array.isArray(githubList) ? githubList : []) {
    const imageUrl = resolveCampaignImageUrl(item?.imageUrl)
    if (!imageUrl || campaignImageNeedsGithubBackfill(imageUrl)) continue
    const id = String(item?.id || '')
    const name = String(item?.name || '').trim().toLowerCase()
    if (id && !byId.has(id)) byId.set(id, imageUrl)
    if (name && !byName.has(name)) byName.set(name, imageUrl)
  }
  let changed = false
  const next = (Array.isArray(localList) ? localList : []).map((item) => {
    if (!campaignImageNeedsGithubBackfill(item?.imageUrl)) return item
    const imageUrl = byId.get(String(item?.id || '')) || byName.get(String(item?.name || '').trim().toLowerCase()) || ''
    if (!imageUrl) return item
    changed = true
    return { ...item, imageUrl }
  })
  return changed ? next : localList
}

function campaignExtras(item) {
  if (Array.isArray(item?.extraImageIds) && item.extraImageIds.length) return normalizeExtraImageIds(item.extraImageIds)
  return readKolExtraImages(item?.id)
}

export function loadMarketingCampaigns() {
  try {
    const parsed = JSON.parse(storage()?.getItem(MARKETING_TOOLS_STORAGE_KEY) || '[]')
    return Array.isArray(parsed)
      ? parsed.filter((item) => MARKETING_TOOLS.includes(item?.tool)).map((item) => ({
        ...item,
        imageUrl: resolveCampaignImageUrl(item?.imageUrl),
        extraImageIds: campaignExtras(item),
      }))
      : []
  } catch {
    return []
  }
}

function persist(list, { skipSync } = {}) {
  storage()?.setItem(MARKETING_TOOLS_STORAGE_KEY, JSON.stringify(list))
  for (const item of Array.isArray(list) ? list : []) {
    if (item?.id) writeKolExtraImages(item.id, item.extraImageIds)
  }
  if (!skipSync) {
    queueMicrotask(() => {
      import('./campaignSync.js').then((mod) => mod.campaignSync().noteLocalChange(list)).catch(() => {})
    })
  }
  return list
}

function blobPackedToDataUrl(packed) {
  if (!packed?.buffer) return ''
  const mime = packed.mime || 'image/webp'
  const bytes = new Uint8Array(packed.buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
  return `data:${mime};base64,${btoa(binary)}`
}

async function hydrateSharedCampaign(item, blobs, previous) {
  const extras = []
  for (const extra of sanitizeExtraImageIds(item?.extraImageIds)) {
    const packed = blobs?.[extra.id]
    if (packed?.buffer && typeof window !== 'undefined' && window.indexedDB) {
      try {
        const blob = new Blob([packed.buffer], { type: packed.mime || 'image/webp' })
        await saveGalleryImage({ id: extra.id, blob, name: extra.name || 'photo.jpg', mimeType: blob.type })
      } catch { /* gallery may be blocked */ }
    }
    extras.push(extra)
  }
  let imageUrl = item?.imageUrl || previous?.imageUrl || ''
  if (item?.coverBlob) {
    const packed = blobs?.[coverBlobId(item.id)]
    if (packed?.buffer) imageUrl = blobPackedToDataUrl(packed)
    else if (/^data:/i.test(previous?.imageUrl || '')) imageUrl = previous.imageUrl
  }
  const { coverBlob: _cover, ...rest } = item || {}
  void _cover
  return { ...blankMarketingCampaign(), ...rest, extraImageIds: extras, imageUrl, cost: Number(rest.cost) || 0 }
}

export async function applyCampaignShared({ server, pending, blobs }) {
  const current = loadMarketingCampaigns()
  const byId = new Map(current.map((row) => [String(row.id), row]))
  const next = []
  const used = new Set()
  for (const row of current) {
    const id = String(row.id)
    if (pending?.[id]) {
      if (!pending[id].deleted) { next.push(row); used.add(id) }
      continue
    }
    const entry = server?.get?.(id)
    if (entry && !entry.deleted && entry.item) {
      next.push(await hydrateSharedCampaign(entry.item, blobs, byId.get(id)))
      used.add(id)
    }
  }
  for (const [id, entry] of server || []) {
    if (used.has(id) || entry.deleted || !entry.item || pending?.[id]?.deleted) continue
    next.push(await hydrateSharedCampaign(entry.item, blobs, byId.get(id)))
  }
  persist(next, { skipSync: true })
}

export async function readCampaignPhotos(item) {
  const photos = []
  const url = String(item?.imageDataUrl || item?.imageUrl || '')
  if (/^data:/i.test(url) && item?.id) photos.push({ id: coverBlobId(item.id), photo: url })
  const extras = campaignExtras(item)
  for (const extra of extras) {
    try {
      const record = await getGalleryImage(extra.id)
      if (record?.blob) photos.push({ id: extra.id, photo: await blobToDataUrl(record.blob) })
    } catch { /* skip missing extras */ }
  }
  return photos
}

// Photo ids (covers + extra pictures) whose bytes are stored on this device.
export async function listStoredCampaignPhotoIds() {
  const ids = []
  for (const item of loadMarketingCampaigns()) {
    const url = String(item?.imageDataUrl || item?.imageUrl || '')
    if (/^data:/i.test(url) && item?.id) ids.push(coverBlobId(item.id))
    for (const extra of campaignExtras(item)) {
      try { const record = await getGalleryImage(extra.id); if (record?.blob) ids.push(String(extra.id)) } catch { /* missing */ }
    }
  }
  return ids
}

const cleanCampaign = (record) => {
  const clean = { ...blankMarketingCampaign(), ...record, cost: Number(record.cost) || 0, costNote: String(record.costNote || '').trim(), brand: String(record.brand || '').trim() || 'Brutti' }
  for (const field of ['tiktok', 'instagram', 'facebook', 'youtube', 'phone', 'kolName', 'collab', 'eventDate', 'eventTime', 'place']) clean[field] = String(record[field] || '').trim()
  if (!clean.status) clean.status = 'Idea'
  if (!MARKETING_TOOLS.includes(clean.tool)) throw new Error('Unsupported tool')
  if (!MARKETING_TOOL_STATUSES.includes(clean.status)) throw new Error('Unsupported status')
  // Optional KOL image. imageDataUrl / imageName / removeImage are one-shot upload fields.
  clean.imageDataUrl = clean.tool === 'KOL' ? String(record.imageDataUrl || '') : ''
  clean.imageName = clean.imageDataUrl ? String(record.imageName || '') : ''
  clean.removeImage = Boolean(record.removeImage) && !clean.imageDataUrl
  clean.imageUrl = String(record.imageUrl || '')
  clean.imageFileId = String(record.imageFileId || '')
  clean.extraImageIds = clean.tool === 'KOL' ? normalizeExtraImageIds(record.extraImageIds) : []
  return clean
}

// Local-only mode: keep the (already shrunk) data URL as the record's imageUrl.
const localCampaign = (clean) => {
  const { imageDataUrl, removeImage, imageName, ...rest } = clean
  void imageName
  if (!rest.extraImageIds?.length) delete rest.extraImageIds
  if (imageDataUrl) return { ...rest, imageUrl: imageDataUrl, imageFileId: '' }
  if (removeImage) return { ...rest, imageUrl: '', imageFileId: '' }
  return rest
}

// Remote mode: send upload fields only when they carry something.
const remoteCampaign = (clean) => {
  const out = { ...clean }
  if (!out.imageDataUrl) { delete out.imageDataUrl; delete out.imageName }
  if (!out.removeImage) delete out.removeImage
  // Extra gallery photos stay in this browser (IndexedDB + id sidecar). The sheet still holds one image.
  delete out.extraImageIds
  return out
}

export function saveMarketingCampaign(list, record) {
  const clean = localCampaign(cleanCampaign(record))
  if (clean.id) return persist(list.map((item) => (item.id === clean.id ? clean : item)))
  return persist([...list, { ...clean, id: `mt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }])
}

export function deleteMarketingCampaign(list, id) {
  return persist(list.filter((item) => item.id !== id))
}

// GitHub data mode: fill this device once from the shared marketing-tools.json
// when it has no campaigns saved yet. If campaigns already exist, only fill in
// a missing or unusable poster URL. Other local fields and extra photos stay.
export async function seedMarketingCampaignsFromGitHub() {
  const store = storage()
  if (!store) return null
  const { loadGitHubMarketingTools } = await import('./dataSource.js')
  const list = (await loadGitHubMarketingTools()).filter((item) => MARKETING_TOOLS.includes(item?.tool))
  if (store.getItem(MARKETING_TOOLS_STORAGE_KEY) === null) {
    if (store.getItem(MARKETING_TOOLS_STORAGE_KEY) !== null) return null
    return persist(list)
  }
  const local = loadMarketingCampaigns()
  const next = backfillLocalCampaignImages(local, list)
  if (next === local) return local
  return persist(next)
}

export function clearLocalMarketingCampaigns() {
  storage()?.removeItem(MARKETING_TOOLS_STORAGE_KEY)
}

// --- Google Sheet backend (used when the workspace is connected) ---
export async function loadRemoteMarketingCampaigns() {
  const list = await (await api()).listGoogleMarketingTools()
  const rows = Array.isArray(list) ? list.filter((item) => MARKETING_TOOLS.includes(item?.tool)) : []
  return rows.map((item) => (item.tool === 'KOL' ? { ...item, extraImageIds: readKolExtraImages(item.id) } : item))
}

export async function saveRemoteMarketingCampaign(list, record) {
  const clean = cleanCampaign(record)
  const extras = clean.extraImageIds
  if (clean.id) {
    const saved = await (await api()).updateGoogleMarketingTool(remoteCampaign(clean))
    writeKolExtraImages(saved.id, extras)
    return list.map((item) => (item.id === saved.id ? { ...saved, extraImageIds: extras } : item))
  }
  const saved = await (await api()).createGoogleMarketingTool(remoteCampaign(clean))
  writeKolExtraImages(saved.id, extras)
  return [...list, { ...saved, extraImageIds: extras }]
}

export async function deleteRemoteMarketingCampaign(list, id) {
  await (await api()).deleteGoogleMarketingTool(id)
  return list.filter((item) => item.id !== id)
}

// One-time move of local records into the Sheet. Keeps local IDs so a retry
// skips anything already moved. Returns the refreshed remote list.
export async function moveLocalCampaignsToSheet() {
  const local = loadMarketingCampaigns()
  const remoteIds = new Set((await loadRemoteMarketingCampaigns()).map((item) => item.id))
  for (const item of local) {
    if (remoteIds.has(item.id)) continue
    // A local image is a data URL; upload it to Drive with the record.
    const localImage = /^data:image\//i.test(item.imageUrl || '') ? item.imageUrl : ''
    const record = { ...item, imageUrl: localImage ? '' : item.imageUrl, imageDataUrl: localImage, imageName: localImage ? `kol-${item.id}.jpg` : '' }
    await (await api()).createGoogleMarketingTool(remoteCampaign(cleanCampaign(record)))
  }
  clearLocalMarketingCampaigns()
  return loadRemoteMarketingCampaigns()
}

export const filterMarketingCampaigns = (list, tool) => (tool === 'All' ? list : list.filter((item) => item.tool === tool))
export const totalMarketingCost = (list) => list.reduce((sum, item) => sum + (Number(item.cost) || 0), 0)
