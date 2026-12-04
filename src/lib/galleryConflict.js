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
  return sameGallery(jobDesiredGallery(job), catalogRow)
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
    return `A gallery changed on ${names[0]}. Open the latest product and save again to resolve the old photo edit.`
  }
  if (names.length > 1) {
    return `A gallery changed on ${names.join(', ')}. Open the latest product and save again to resolve the old photo edit.`
  }
  return 'A gallery changed. Open the latest product and save again to resolve the old photo edit.'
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
