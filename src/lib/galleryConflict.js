// Pure helpers for stale gallery jobs. Price is never read or written here.
import { normalizePhotoPath } from './sharedProductSync.js'

export function nameKey(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s\u00a0]+/g, ' ')
}

export function galleryState(row = {}) {
  return {
    cover: normalizePhotoPath(row.imageUrl || row.cover || ''),
    extras: (row.extraImageUrls || row.extras || []).map((url) => normalizePhotoPath(url)).filter(Boolean),
  }
}

export function sameGallery(a, b) {
  return JSON.stringify(galleryState(a)) === JSON.stringify(galleryState(b))
}

export function jobDesiredGallery(job = {}) {
  if (job.gallery && (typeof job.gallery.cover === 'string' || Array.isArray(job.gallery.extras))) {
    return galleryState({ imageUrl: job.gallery.cover, extraImageUrls: job.gallery.extras })
  }
  const product = job.product || {}
  return galleryState(product)
}

export function findCatalogRow(shared = [], job = {}) {
  const rows = (shared || []).filter(Boolean)
  const id = String(job.product?.id || job.id || '')
  if (id) {
    const byId = rows.find((row) => String(row.id) === id)
    if (byId) return byId
  }
  const name = nameKey(job.product?.name || job.name || '')
  if (!name) return null
  return rows.find((row) => nameKey(row.name) === name) || null
}

// Drop a parked photo edit only when the catalog already has the desired photos.
// A real user edit whose photos still differ stays queued for review.
export function shouldDropStaleGalleryJob(job, catalogRow) {
  if (!job || !catalogRow) return false
  // New photo bytes are not represented in the URL gallery yet, so this is not stale.
  if (jobHasPhotoPayload(job)) return false
  return sameGallery(jobDesiredGallery(job), catalogRow)
}

export function jobHasPhotoPayload(job) {
  return (job?.photos || []).some((photo) => photo && (photo.dataUrl || photo.dataURL || photo.blob || photo.bytes))
}

export function catalogGalleryIsEmpty(catalogRow) {
  if (!catalogRow) return true
  const state = galleryState(catalogRow)
  return !state.cover && !state.extras.length
}

// Rebase (and retry) only when this device still has unsaved photo bytes, or
// when GitHub still has no photos and the edit wants to add some. URL-only
// edits that disagree with an existing GitHub gallery stay archived/stale so
// an older parked change cannot overwrite a newer save.
// A job that already used its rebase is not abandoned: when `retryAfterMs` is given,
// a parked photo job (it still holds unsaved photo bytes) gets one more rebase
// onto the latest gallery once that long has passed since the last attempt.
export function shouldRebaseGalleryJob(job, catalogRow, { catalogAvailable = true, maxRebases = 1, retryAfterMs = 0, now = Date.now() } = {}) {
  if (!job || job.type === 'delete' || job.type === 'kol') return false
  if (!catalogAvailable) return false
  if ((Number(job.rebaseCount) || 0) >= maxRebases) {
    const lastAttempt = Number(job.lastRebaseAt) || 0
    if (!(retryAfterMs > 0) || !jobHasPhotoPayload(job) || now - lastAttempt < retryAfterMs) return false
  }
  if (catalogRow && shouldDropStaleGalleryJob(job, catalogRow)) return false
  const desired = jobDesiredGallery(job)
  const hasDesired = Boolean(desired.cover || desired.extras.length)
  const hasPayload = jobHasPhotoPayload(job)
  if (!hasDesired && !hasPayload) return false
  const jobId = String(job.product?.id || job.id || '')
  const sameId = !jobId || !catalogRow?.id || String(catalogRow.id) === jobId
  // A name-only catalog match can be a different product (for example two
  // "Panel" rows). Never apply a URL-only gallery onto that row.
  if (!sameId) return false
  if (hasPayload) return true
  return Boolean(catalogRow) && catalogGalleryIsEmpty(catalogRow)
}

export function rebaseGalleryJob(job, catalogRow) {
  const current = galleryState(catalogRow || {})
  const desired = jobDesiredGallery(job)
  const gallery = job?.gallery && typeof job.gallery.cover === 'string' && Array.isArray(job.gallery.extras)
    ? { cover: job.gallery.cover, extras: [...job.gallery.extras] }
    : { cover: desired.cover, extras: [...desired.extras] }
  return {
    ...job,
    galleryConflict: false,
    protectedUpdate: true,
    rebaseCount: (Number(job.rebaseCount) || 0) + 1,
    lastRebaseAt: Date.now(),
    baseGallery: { cover: current.cover, extras: [...current.extras] },
    gallery,
  }
}

export function isAutoArchivedGalleryJob(row) {
  return Boolean(row?.job) && row.reason === 'auto-archived-gallery-conflict'
}

// Every id that points at the same product as this job: its own local id, the
// canonical id a past receipt mapped it to, and the catalog row it matches.
export function jobProductIds(job, receipts = [], catalogRow = null) {
  const localId = String(job?.product?.id || job?.id || '')
  const ids = new Set(localId ? [localId] : [])
  for (const receipt of receipts || []) {
    if (receipt && localId && String(receipt.localId) === localId && receipt.id) ids.add(String(receipt.id))
  }
  if (catalogRow?.id) ids.add(String(catalogRow.id))
  return ids
}

// A parked photo edit is obsolete once the same product (same id, same
// spelling-insensitive name, or the same GitHub row even after a rename) was
// saved successfully after that edit was queued.
export function isSupersededByReceipt(job, receipts = [], catalogRow = null) {
  if (!job || job.type === 'delete' || job.type === 'kol') return false
  const ids = jobProductIds(job, receipts, catalogRow)
  const name = nameKey(job.product?.name || job.name || '')
  const queuedAt = Number(job.queuedAt) || 0
  return (receipts || []).some((receipt) => {
    if (!receipt || receipt.type !== 'upsert') return false
    if (!(Number(receipt.acknowledgedAt) > queuedAt)) return false
    if (ids.has(String(receipt.localId)) || ids.has(String(receipt.id))) return true
    return Boolean(name) && nameKey(receipt.name) === name
  })
}

// A parked edit whose product no longer exists on GitHub under its id, its
// mapped id or its name (for example it was renamed after the conflict) cannot
// be reviewed from any card any more. Only call this with a freshly loaded catalog.
export function isOrphanedParkedJob(job, catalog = [], receipts = []) {
  if (!job || job.type === 'delete' || job.type === 'kol' || !Array.isArray(catalog) || !catalog.length) return false
  if (findCatalogRow(catalog, job)) return false
  const ids = jobProductIds(job, receipts)
  return !catalog.some((row) => row && ids.has(String(row.id)))
}

export function conflictedJobNames(jobs = []) {
  return [...new Set((jobs || [])
    .filter((job) => job?.galleryConflict || job)
    .map((job) => String(job.product?.name || job.name || '').trim())
    .filter(Boolean))]
}

export function galleryConflictMessage(jobs = []) {
  const names = conflictedJobNames(Array.isArray(jobs) ? jobs : [jobs])
  if (names.length === 1) {
    return `A gallery changed on ${names[0]}. The old photo edit was set aside on this device.`
  }
  if (names.length > 1) {
    return `A gallery changed on ${names.join(', ')}. The old photo edits were set aside on this device.`
  }
  return 'A gallery changed. The old photo edit was set aside on this device.'
}

export function pendingGalleryConflictError(jobs = [], { flushed = 0 } = {}) {
  const pending = Array.isArray(jobs) ? jobs.length : 0
  const prefix = `${flushed ? flushed + ' synced. ' : ''}${pending} pending. `
  return new Error(`${prefix}${galleryConflictMessage(jobs)}`)
}

const RAW_CATALOG_URL = 'https://raw.githubusercontent.com/Brutti-team/brutti-hub-data/main/products.json'
const PAGES_CATALOG_URL = 'https://brutti-team.github.io/brutti-hub-data/products.json'

async function readCatalog(url, fetchImpl) {
  const response = await fetchImpl(`${url}${url.includes('?') ? '&' : '?'}refresh=${Date.now()}`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`Product refresh failed (${response.status}).`)
  const data = await response.json()
  if (!Array.isArray(data?.products)) throw new Error('Invalid product snapshot.')
  return data.products
}

export async function fetchFreshCatalogProducts({ fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('Product refresh is unavailable.')
  try {
    return await readCatalog(RAW_CATALOG_URL, fetchImpl)
  } catch {
    return await readCatalog(PAGES_CATALOG_URL, fetchImpl)
  }
}
