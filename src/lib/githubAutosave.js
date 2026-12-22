// Local-first GitHub autosave. The Worker URL and workspace key stay in this
// browser only. Nothing is sent until both are set, even if the flag is on.
import { getGalleryImage, normalizeExtraImageIds } from './productImageStore.js'
import { LEGACY_QUEUE_KEY, packQueuePhotos, unpackQueuePhotos, updateGithubQueue, updateProductDraft } from './githubSaveStorage.js'
import { USE_GITHUB_AUTOSAVE } from './dataSource.js'
import { prepareGalleryPayload } from './galleryPayload.js'
import { conflictedJobNames, fetchFreshCatalogProducts, findCatalogRow, isAutoArchivedGalleryJob, isOrphanedParkedJob, isSupersededByReceipt, jobHasPhotoPayload, rebaseGalleryJob, shouldDropStaleGalleryJob, shouldRebaseGalleryJob } from './galleryConflict.js'
import { productIsDeleteLocked } from './sharedProductSync.js'
import { recordSkippedMigrationDuplicate } from './localDraftMigration.js'

export { USE_GITHUB_AUTOSAVE }

export const WORKER_URL_KEY = 'brutti-github-worker-url-v1'
export const WORKSPACE_KEY_KEY = 'brutti-github-workspace-key-v1'
export const QUEUE_KEY = LEGACY_QUEUE_KEY
export const QUEUE_EVENT = 'brutti-github-save-queue'
export const SYNC_EVENT = 'brutti-github-sync-status'
let syncState = { phase: 'idle', error: '', lastSaved: null }
let pendingCount = 0
let parkedCount = 0
let pendingJobs = []
export const PRODUCT_RECEIPTS_KEY = 'brutti-product-sync-receipts-v1'
export const PRODUCT_SYNC_EVENT = 'brutti-product-sync-ack'
export const DROPPED_JOBS_KEY = 'brutti-github-dropped-jobs-v1'
export async function readProductSyncMetadata() {
  const queue = await readQueue()
  const receipts = await updateProductDraft(PRODUCT_RECEIPTS_KEY, [])
  return { pending: queue.filter(job => job.type !== 'kol').map(job => ({ id: String(job.product?.id || job.id || ''), name: job.product?.name || job.name || '', type: job.type, draftRevision: job.draftRevision || '', galleryConflict: Boolean(job.galleryConflict), protectedUpdate: Boolean(job.protectedUpdate), queueId: job.queueId || '' })), receipts }
}
export function getPendingProductJobs() { return pendingJobs }
let queueReady = false
const failedEnqueues = new Map()
let enqueueTail = Promise.resolve()
function publishSync(phase, error = '', lastSaved = syncState.lastSaved) {
  syncState = { phase, error, lastSaved }
  try { window.dispatchEvent(new CustomEvent(SYNC_EVENT)) } catch { /* no browser event */ }
}
export function getGithubSyncStatus() {
  const unqueuedError = failedEnqueues.values().next().value || ''
  return {
    ...syncState,
    error: unqueuedError || syncState.error,
    phase: unqueuedError ? 'error' : syncState.phase,
    pending: githubSaveQueueLength(),
    parked: parkedCount,
    ready: queueReady,
    needsRecovery: failedEnqueues.size > 0,
    configured: isGithubAutosaveActive(),
    online: typeof navigator === 'undefined' || navigator.onLine !== false,
  }
}
export function subscribeGithubSyncStatus(callback) {
  const update = () => callback(getGithubSyncStatus())
  const events = [SYNC_EVENT, QUEUE_EVENT, 'storage', 'online', 'offline']
  events.forEach((event) => window.addEventListener(event, update))
  return () => events.forEach((event) => window.removeEventListener(event, update))
}
function queueError(error, key) {
  const message = error?.message || 'Could not queue the edit. Open GitHub save settings to recover local edits.'
  failedEnqueues.set(key, message)
  publishSync('error', message)
  return { ok: false, error, remaining: githubSaveQueueLength() }
}
export const DEFAULT_GITHUB_WORKER_URL = 'https://brutti-github-save.brutti-ai.workers.dev'

const SENSITIVE_KEY = /^(price|prices|unitprice|unitprices|cost|costs|unitcost|costnote|rate|rates|fee|salary|kos)(_|$)/i
const DROP_LOCAL_KEYS = new Set([
  'imageDataUrl', 'imageName', 'extraImageIds', 'baseProduct',
  'isEdited', 'isReference', 'isRemoteReference', 'removeImage', 'existingImageUrl', 'syncDraftRevision', 'localOnly', 'sharedSnapshotRevision', 'galleryChanged', 'syncProtected', 'syncBaseGallery', 'syncBaseDraftRevision', 'syncRecoveryNeeded', 'syncRecoveryJobId', 'lastGalleryEdit',
])

function readStorage(key) {
  try {
    return window.localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function writeStorage(key, value) {
  try {
    if (value) window.localStorage.setItem(key, value)
    else window.localStorage.removeItem(key)
  } catch {
    // Storage blocked.
  }
}

export function readGithubSaveSettings() {
  return {
    url: readStorage(WORKER_URL_KEY).trim() || DEFAULT_GITHUB_WORKER_URL,
    key: readStorage(WORKSPACE_KEY_KEY).trim(),
  }
}

export function writeGithubSaveSettings({ url, key }) {
  const nextUrl = String(url || '').trim().replace(/\/+$/, '')
  writeStorage(WORKER_URL_KEY, nextUrl)
  if (key !== undefined) writeStorage(WORKSPACE_KEY_KEY, String(key || '').trim())
  publishSync('idle')
  return readGithubSaveSettings()
}

export function isGithubAutosaveActive() {
  if (!USE_GITHUB_AUTOSAVE) return false
  const { url, key } = readGithubSaveSettings()
  return /^https:\/\//i.test(url) && Boolean(key)
}

export function stripSensitiveFields(value) {
  if (Array.isArray(value)) return value.map((item) => stripSensitiveFields(item))
  if (!value || typeof value !== 'object') return value
  const out = {}
  for (const [field, item] of Object.entries(value)) {
    if (DROP_LOCAL_KEYS.has(field)) continue
    if (SENSITIVE_KEY.test(field.replace(/[\s-]+/g, ''))) continue
    if (/^price$/i.test(field) || /price/i.test(field) || /internal.*cost|cost.*internal/i.test(field)) continue
    out[field] = stripSensitiveFields(item)
  }
  return out
}

async function readQueue(mutate) {
  const items = await updateGithubQueue(mutate)
  const changed = !queueReady || pendingCount !== items.length || parkedCount !== items.filter(job => job.galleryConflict).length
  pendingCount = items.length
  parkedCount = items.filter(job => job.galleryConflict).length
  pendingJobs = items.filter(job => job.type !== 'kol').map(job => ({ id: String(job.product?.id || job.id || ''), name: job.product?.name || job.name || '', type: job.type, draftRevision: job.draftRevision || '', galleryConflict: Boolean(job.galleryConflict), protectedUpdate: Boolean(job.protectedUpdate), queueId: job.queueId || '' }))
  queueReady = true
  if (changed || mutate) {
    try { window.dispatchEvent(new CustomEvent(QUEUE_EVENT, { detail: { count: pendingCount } })) } catch { /* no event */ }
  }
  return items
}

export function githubSaveQueueLength() {
  return pendingCount
}

export async function refreshGithubSaveQueue() {
  try { await readQueue() }
  catch (error) { publishSync('error', error.message || 'Could not read IndexedDB.') }
  return getGithubSyncStatus()
}

export function subscribeGithubSaveQueue(callback) {
  const handler = () => callback(githubSaveQueueLength())
  window.addEventListener(QUEUE_EVENT, handler)
  window.addEventListener('storage', handler)
  return () => {
    window.removeEventListener(QUEUE_EVENT, handler)
    window.removeEventListener('storage', handler)
  }
}

export async function collectProductPhotos(product) {
  const photos = []
  const primary = String(product?.imageDataUrl || '').trim()
  if (primary.startsWith('data:')) {
    photos.push({ slot: 1, dataUrl: primary, name: product.imageName || 'photo.jpg' })
  }
  const extras = normalizeExtraImageIds(product?.extraImageIds)
  const offset = product?.galleryChanged ? (product.extraImageUrls || []).length : 0
  for (let index = 0; index < extras.length; index += 1) {
    const record = await getGalleryImage(extras[index].id)
    if (!record?.blob) throw new Error('A selected photo is missing from browser storage. Re-add the photo and retry.')
    photos.push({
      slot: index + 2 + offset,
      blob: record.blob,
      name: extras[index].name || `photo-${index + 2}.jpg`,
    })
  }
  return packQueuePhotos(photos)
}

function entityKey(job) {
  return `${job.type === 'kol' ? 'kol' : 'product'}:${job.product?.id || job.id || job.campaign?.id || job.product?.name || ''}`
}

async function enqueue(job) {
  const key = entityKey(job)
  const nextJob = { ...job, queuedAt: Date.now(), queueId: globalThis.crypto?.randomUUID?.() || `job-${Date.now()}-${Math.random()}` }
  await readQueue((queue) => [...queue.filter((item) => entityKey(item) !== key), nextJob])
  failedEnqueues.delete(key)
  if (!flushing) publishSync('waiting')
}

function scheduleEnqueue(key, task, flush) {
  // Keep the order of edits even when gathering several image blobs takes time.
  const queued = enqueueTail.then(task)
  enqueueTail = queued.catch(() => {})
  return queued.then(() => {
    if (!flush) return { queued: true }
    return flushGithubSaveQueue()
  }, (error) => queueError(error, key))
}

async function postToWorker(path, body, { retries = 2 } = {}) {
  const { url, key } = readGithubSaveSettings()
  if (!url || !key) throw new Error('GitHub save is not set up yet.')
  const photoCount = body.photos?.length || 0
  let lastError
  for (let attempt = 0; attempt <= retries; attempt += 1) {
  const controller = new AbortController()
  // One product request can upload several photos before the Worker responds.
  const timer = window.setTimeout(() => controller.abort(), 12000 + photoCount * 30000)
  let response
  try {
    response = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Brutti-Workspace-Key': key,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (error) {
    window.clearTimeout(timer)
    if (error.name === 'AbortError') lastError = new Error('GitHub save timed out.')
    else lastError = Object.assign(new Error('Cannot reach the GitHub Worker. Check the URL, internet connection and Worker deployment.'), { stopQueue: true, retryable: true })
    if (lastError.retryable && attempt < retries) {
      await new Promise((resolve) => window.setTimeout(resolve, 400 * (attempt + 1)))
      continue
    }
    throw lastError
  }
  window.clearTimeout(timer)
  if (response.status === 429 || response.status === 503 || response.status === 502) {
    lastError = Object.assign(new Error('GitHub save is busy. Retrying…'), { stopQueue: true, retryable: true, status: response.status })
    if (attempt < retries) {
      await new Promise((resolve) => window.setTimeout(resolve, 600 * (attempt + 1)))
      continue
    }
    throw lastError
  }
  const payload = await response.json().catch(() => ({}))
  if (response.status === 404 && path === '/v1/product/update') throw Object.assign(new Error('Changes are safely queued. Deploy the latest Cloudflare Worker to continue syncing.'), { stopQueue: true })
  if (response.status === 404 && path === '/v1/product/gallery') throw new Error('Photo change is safely queued. The Cloudflare Worker needs the latest gallery update.')
  if (response.status === 404 && path === '/v1/kol') throw new Error('KOL saved on this device. Deploy the latest Cloudflare Worker to sync the directory.')
  if (response.status === 401) throw Object.assign(new Error('Workspace key is incorrect. Check the Worker key.'), { stopQueue: true })
  if (!response.ok) throw Object.assign(new Error(payload.error || `GitHub save failed (${response.status}).`), { galleryConflict: payload.code === 'GALLERY_CONFLICT', stopQueue: response.status === 429 || response.status === 503 })
  if (payload.ok !== true) throw new Error('GitHub Worker returned an invalid response.')
  return payload
  }
  throw lastError || new Error('GitHub save failed.')
}

let flushing = null

export function flushGithubSaveQueue({ retryParkedPhotos = true, forceParkedRetry = false } = {}) {
  if (flushing) return flushing.then((result) => result.ok && pendingCount > 0 ? flushGithubSaveQueue({ retryParkedPhotos, forceParkedRetry }) : result)
  flushing = (async () => {
    try {
      const queue = await readQueue()
      if (!isGithubAutosaveActive()) return { ok: false, remaining: queue.length, skipped: true }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        publishSync('waiting')
        return { ok: false, remaining: queue.length, skipped: true, offline: true }
      }
      // An empty queue still drains so #309 auto-archived photo saves can be
      // restored and retried once. If nothing is restorable, drain returns empty.
      publishSync('syncing')
      // The Web Locks API prevents two open Hub tabs from draining the same jobs.
      // Background flushes rebase parked photo jobs after PARKED_RETRY_MS so a
      // 409 does not dead-end. Retry / Save & Sync passes forceParkedRetry.
      const drain = () => drainGithubSaveQueue({ retryParkedPhotos, forceParkedRetry })
      const result = typeof navigator !== 'undefined' && navigator.locks
        ? await navigator.locks.request('brutti-github-save-drain', drain)
        : await drain()
      if (result.ok && result.flushed && !result.needsReview) publishSync('saved', '', Date.now())
      else if (result.ok && result.needsReview) publishSync(result.flushed || syncState.lastSaved ? 'saved' : 'idle', '', result.flushed ? Date.now() : syncState.lastSaved)
      else if (result.parkedWaiting) publishSync('waiting', result.error?.message || '', syncState.lastSaved)
      else if (!result.ok) publishSync('error', result.error?.message || 'Sync failed.')
      else publishSync(syncState.lastSaved ? 'saved' : 'idle')
      return result
    } catch (error) {
      publishSync('error', error.message || 'Could not access IndexedDB.')
      return { ok: false, remaining: pendingCount, error }
    }
  })().finally(() => { flushing = null })
  return flushing
}

function jobLocalId(job) {
  return String(job?.product?.id || job?.id || '')
}

function recordDroppedMigrationJob(job) {
  const id = jobLocalId(job)
  if (!id || typeof window === 'undefined') return
  try { recordSkippedMigrationDuplicate(window.localStorage, id) } catch { /* history is best-effort */ }
}

// One queue pass can look at the catalog once per queued photo job (each failed or parked job
// re-checks it). products.json is ~140 KB and fetched uncached, so ten jobs meant ten downloads
// within seconds and the hub felt frozen. Within a single pass they now share one download.
// The copy is dropped when the pass starts and ends, so every new pass reads a fresh catalog,
// and a failed download is never kept.
let catalogLoad = null
function resetCatalogForConflict() { catalogLoad = null }
function loadCatalogForConflict() {
  if (!catalogLoad) {
    const load = fetchFreshCatalogProducts().catch(() => null)
    load.then((catalog) => { if (!catalog && catalogLoad === load) catalogLoad = null })
    catalogLoad = load
  }
  return catalogLoad
}

async function archiveDroppedJobs(jobs, reason) {
  if (!jobs.length) return
  // Keep a recoverable copy (photos included) of the last few dropped edits.
  try {
    await updateProductDraft(DROPPED_JOBS_KEY, [], (rows) => [...rows, ...jobs.map((job) => ({ archivedAt: Date.now(), reason, job }))].slice(-10))
  } catch { /* archiving is best-effort; the drop is still safe because GitHub is newer */ }
}

async function dropQueueJobs(queue, dropIds, reason = 'stale-gallery') {
  if (!dropIds.size) return queue
  const dropped = queue.filter((job) => dropIds.has(job.queueId))
  await archiveDroppedJobs(dropped, reason)
  const next = await readQueue((current) => current.filter((item) => !dropIds.has(item.queueId)))
  for (const job of dropped) {
    if (job.migration) recordDroppedMigrationJob(job)
  }
  try { window.dispatchEvent(new CustomEvent(PRODUCT_SYNC_EVENT)) } catch { /* no browser event */ }
  return next
}

// Retry must actually resolve parked conflicts: drop them when a newer save of
// the same product already reached GitHub, when the catalog already has the
// desired photos, when they are migration duplicates, or when the product was
// renamed or removed. URL-only leftovers that still disagree with GitHub are
// archived locally so Pending cannot stay stuck. Jobs with unsaved photo
// bytes (or photos for a still-empty GitHub gallery) are rebased onto the
// latest gallery and retried. The live GitHub gallery is never overwritten
// by a stale URL-only edit. Valid (non-conflict) jobs stay queued.
const PARKED_RETRY_MS = Number(globalThis.__bruttiParkedRetryMs) || 45000

async function resolveParkedGalleryJobs(queue, { retryParkedPhotos = false, forceParkedRetry = false } = {}) {
  const parked = queue.filter((job) => job.galleryConflict)
  if (!parked.length) return queue
  const receipts = await updateProductDraft(PRODUCT_RECEIPTS_KEY, []).catch(() => [])
  const catalog = await loadCatalogForConflict()
  const superseded = new Set()
  const orphaned = new Set()
  const dropIds = new Set()
  for (const job of parked) {
    const row = catalog ? findCatalogRow(catalog, job) : null
    if (isSupersededByReceipt(job, receipts, row)) superseded.add(job.queueId)
    else if (job.migration) dropIds.add(job.queueId)
    else if (catalog && shouldDropStaleGalleryJob(job, row)) dropIds.add(job.queueId)
    else if (isOrphanedParkedJob(job, catalog || [], receipts)) orphaned.add(job.queueId)
  }
  let next = await dropQueueJobs(queue, superseded, 'superseded-by-newer-save')
  next = await dropQueueJobs(next, orphaned, 'product-renamed-or-removed')
  next = await dropQueueJobs(next, dropIds)
  const leftover = next.filter((job) => job.galleryConflict)
  const archiveIds = new Set()
  const rebaseIds = new Set()
  for (const job of leftover) {
    const row = catalog ? findCatalogRow(catalog, job) : null
    if (shouldRebaseGalleryJob(job, row, {
      catalogAvailable: Boolean(catalog),
      maxRebases: forceParkedRetry ? 99 : 1,
      retryAfterMs: retryParkedPhotos || forceParkedRetry ? PARKED_RETRY_MS : 0,
    })) rebaseIds.add(job.queueId)
    else if (!jobHasPhotoPayload(job)) archiveIds.add(job.queueId)
  }
  next = await dropQueueJobs(next, archiveIds, 'auto-archived-gallery-conflict')
  if (!rebaseIds.size) return next
  return readQueue((current) => current.map((item) => {
    if (!rebaseIds.has(item.queueId)) return item
    return rebaseGalleryJob(item, catalog ? findCatalogRow(catalog, item) : null)
  }))
}

// One-time restore of photo saves that PR #309 auto-archived on load. Only
// unsaved photo bytes, or photos for a still-empty GitHub gallery, come back.
// URL-only stale conflicts stay in brutti-github-dropped-jobs-v1.
async function restoreArchivedUnsavedGalleryJobs(queue) {
  const dropped = await updateProductDraft(DROPPED_JOBS_KEY, []).catch(() => [])
  const candidates = (dropped || []).filter(isAutoArchivedGalleryJob)
  if (!candidates.length) return { queue, restored: 0 }
  const catalog = await loadCatalogForConflict()
  if (!catalog) return { queue, restored: 0 }
  const receipts = await updateProductDraft(PRODUCT_RECEIPTS_KEY, []).catch(() => [])
  const seen = new Set((queue || []).map((job) => entityKey(job)))
  const restore = []
  const keep = []
  for (const row of dropped) {
    const job = row?.job
    if (!isAutoArchivedGalleryJob(row)) {
      keep.push(row)
      continue
    }
    const catalogRow = findCatalogRow(catalog, job)
    const hiddenRow = catalogRow && (catalogRow.hidden || catalogRow.status === 'Hidden')
    if (hiddenRow || productIsDeleteLocked({ id: job.product?.id || job.id, name: job.product?.name || job.name, receipts, pending: queue })) {
      keep.push(row)
      continue
    }
    if (isSupersededByReceipt(job, receipts, catalogRow) || isOrphanedParkedJob(job, catalog, receipts) || shouldDropStaleGalleryJob(job, catalogRow)) {
      keep.push(row)
      continue
    }
    if (!shouldRebaseGalleryJob(job, catalogRow, { catalogAvailable: true })) {
      keep.push(row)
      continue
    }
    if (seen.has(entityKey(job))) {
      keep.push(row)
      continue
    }
    seen.add(entityKey(job))
    restore.push(rebaseGalleryJob({ ...job, galleryConflict: false }, catalogRow))
  }
  if (!restore.length) return { queue, restored: 0 }
  await updateProductDraft(DROPPED_JOBS_KEY, [], () => keep)
  const next = await readQueue((current) => {
    const have = new Set(current.map((job) => entityKey(job)))
    return [...current, ...restore.filter((job) => !have.has(entityKey(job)))]
  })
  return { queue: next, restored: restore.length }
}

// One tap from the user: set aside old parked photo edits without writing to
// GitHub. They stay recoverable in brutti-github-dropped-jobs-v1. Pass queueIds
// to limit this to specific jobs; otherwise every parked job is archived.
export async function discardParkedGalleryJobs({ queueIds = null, reason = 'discarded-by-user' } = {}) {
  const wanted = queueIds ? new Set(queueIds.filter(Boolean)) : null
  if (wanted && !wanted.size) return { discarded: 0 }
  const queue = await readQueue()
  const ids = new Set(queue.filter((job) => job.galleryConflict && (!wanted || wanted.has(job.queueId))).map((job) => job.queueId))
  if (!ids.size) return { discarded: 0 }
  await dropQueueJobs(queue, ids, reason)
  if (!flushing) publishSync(syncState.lastSaved ? 'saved' : 'idle', '', syncState.lastSaved)
  return { discarded: ids.size }
}

async function resolveFreshGalleryConflict(job) {
  if (job.migration) return 'drop-migration'
  const catalog = await loadCatalogForConflict()
  const row = catalog ? findCatalogRow(catalog, job) : null
  if (catalog && shouldDropStaleGalleryJob(job, row)) return 'drop-stale'
  if (shouldRebaseGalleryJob(job, row, { catalogAvailable: Boolean(catalog) })) return 'rebase'
  return 'review'
}

async function drainGithubSaveQueue({ retryParkedPhotos = true, forceParkedRetry = false } = {}) {
  resetCatalogForConflict()
  try {
    return await drainGithubSaveQueuePass({ retryParkedPhotos, forceParkedRetry })
  } finally { resetCatalogForConflict() }
}

async function drainGithubSaveQueuePass({ retryParkedPhotos = true, forceParkedRetry = false } = {}) {
  let flushed = 0
  const attempted = new Set()
  const failures = []
  try {
    const startedQueue = await readQueue()
    const { queue: started, restored } = await restoreArchivedUnsavedGalleryJobs(startedQueue)
    const receipts = await updateProductDraft(PRODUCT_RECEIPTS_KEY, []).catch(() => [])
    const catalog = await loadCatalogForConflict()
    const deleteWins = []
    for (const job of started) {
      if (job.type === 'delete' || job.type === 'kol') continue
      const row = catalog ? findCatalogRow(catalog, job) : null
      const hiddenRow = row && (row.hidden || row.status === 'Hidden')
      if (hiddenRow || productIsDeleteLocked({ id: job.product?.id || job.id, name: job.product?.name || job.name, receipts, pending: started })) {
        deleteWins.push(job)
      }
    }
    let afterDeletes = started
    if (deleteWins.length) {
      afterDeletes = await dropQueueJobs(started, new Set(deleteWins.map((job) => job.queueId)), 'superseded-by-delete')
    }
    if (!afterDeletes.length) return { ok: true, remaining: 0, flushed: 0, empty: !deleteWins.length, restored, archivedParked: deleteWins.length }
    const initialParked = afterDeletes.filter((job) => job.galleryConflict).length
    // Start of every sync: a parked photo edit that is still unsaved gets another rebase, so it never dead-ends.
    let queue = await resolveParkedGalleryJobs(afterDeletes, { retryParkedPhotos, forceParkedRetry })
    while (queue.length) {
      const job = queue.find(item => !attempted.has(item.queueId) && !item.galleryConflict)
      if (!job) break
      attempted.add(job.queueId)
      try {
        const photos = await unpackQueuePhotos(job.photos || [])
        let result
        const localId = jobLocalId(job)
        const previousReceipt = job.type === 'kol' ? null : (await updateProductDraft(PRODUCT_RECEIPTS_KEY, [])).find(row => row.localId === localId)
        const targetId = previousReceipt?.id || localId
        if (job.type === 'delete') {
          result = await postToWorker('/v1/product/delete', { id: targetId, name: job.name || '' })
        } else if (job.type === 'kol') {
          await postToWorker('/v1/image', { kind: 'kol', id: job.id, campaign: stripSensitiveFields(job.campaign || {}), photos })
        } else {
          const product = { ...stripSensitiveFields(job.product || {}), id: targetId }
          if (job.protectedUpdate) {
            // After a rebase, always use the fresh catalog gallery as the base.
            // A matching receipt revision would otherwise reuse a stale baseline and 409 again.
            const baseGallery = job.rebaseCount
              ? job.baseGallery
              : (job.baseDraftRevision && previousReceipt?.draftRevision === job.baseDraftRevision
                ? { cover: previousReceipt.imageUrl || '', extras: previousReceipt.extraImageUrls || [] }
                : job.baseGallery)
            // Leftover data:/blob: entries (and old ?rev= links) are cleaned here, so a stuck edit heals on this sync.
            const prepared = prepareGalleryPayload({ gallery: job.gallery || null, baseGallery, photos })
            result = await postToWorker('/v1/product/update', {
              product, photos: prepared.photos, editId: job.queueId, ...(job.gallery ? { gallery: prepared.gallery, baseGallery: prepared.baseGallery } : {}),
            })
            if (result.protectedUpdate !== true || (job.gallery && result.galleryReplaced !== true)) throw new Error('Product update was not acknowledged. The change is still queued.')
          } else if (job.gallery) {
            const prepared = prepareGalleryPayload({ gallery: job.gallery, photos })
            result = await postToWorker('/v1/product/gallery', { product, photos: prepared.photos, gallery: prepared.gallery })
            if (result.galleryReplaced !== true) throw new Error('Gallery update was not acknowledged. The change is still queued.')
          } else result = await postToWorker('/v1/product', { product, photos })
        }
        if (result && job.type !== 'kol') {
          const receipt = { localId, id: String(result.id || localId), name: job.product?.name || job.name || '', type: job.type, draftRevision: job.draftRevision || '', acknowledgedAt: Date.now(), imageUrl: result.imageUrl || '', extraImageUrls: result.extraImageUrls || [], galleryReplaced: result.galleryReplaced === true, galleryCleared: result.galleryCleared === true }
          await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], rows => [...rows.filter(row => row.localId !== localId), receipt])
          try { window.dispatchEvent(new CustomEvent(PRODUCT_SYNC_EVENT)) } catch { /* no browser event */ }
        }
        // Acknowledge only the exact job sent, even if a newer job replaced it.
        queue = await readQueue(current => current.filter(item => item.queueId !== job.queueId))
        flushed += 1
      } catch (error) {
        failures.push({ queueId: job.queueId, name: job.product?.name || job.name || job.id || 'Edit', error })
        if (error.galleryConflict) {
          const resolution = await resolveFreshGalleryConflict(job)
          if (resolution === 'drop-migration' || resolution === 'drop-stale') {
            queue = await dropQueueJobs(queue, new Set([job.queueId]))
          } else if (resolution === 'rebase') {
            const catalog = await loadCatalogForConflict()
            const row = catalog ? findCatalogRow(catalog, job) : null
            queue = await readQueue((current) => current.map((item) => item.queueId === job.queueId ? rebaseGalleryJob(item, row) : item))
            attempted.delete(job.queueId)
          } else {
            queue = await readQueue(current => current.map(item => item.queueId === job.queueId ? { ...item, galleryConflict: true } : item))
          }
        } else {
          queue = await readQueue()
        }
        if (error.stopQueue || (typeof navigator !== 'undefined' && navigator.onLine === false)) break
      }
    }
    // A save that just succeeded may have superseded an older parked edit.
    // Unsaved photo jobs are rebased onto the latest gallery; URL-only leftovers are archived.
    const parkedBefore = queue.filter((job) => job.galleryConflict).length
    queue = await resolveParkedGalleryJobs(queue)
    const archivedParked = initialParked + parkedBefore
    const blocked = queue.filter((job) => !job.galleryConflict)
    if (blocked.length) {
      const stillFailed = failures.filter((item) => blocked.some((job) => job.queueId === item.queueId))
      const message = stillFailed[0]?.error?.message || failures[0]?.error?.message || 'Changes remain queued.'
      const error = stillFailed.length === 1 && !flushed
        ? stillFailed[0].error
        : new Error(`${flushed ? flushed + ' synced. ' : ''}${queue.length} pending. ${message}`)
      return { ok: false, remaining: queue.length, error, flushed, archivedParked, restored }
    }
    if (queue.length) {
      // Only parked photo edits are left. Say which product, and that anything else saved fine.
      const names = conflictedJobNames(queue)
      const who = names.length ? ` for ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` : ''
      const lead = flushed ? `${flushed} saved to GitHub. ` : ''
      return { ok: false, remaining: queue.length, flushed, archivedParked, restored, parkedNames: names, parkedWaiting: true, parkedAttempted: failures.length > 0, error: new Error(`${lead}Photo save${who} is still queued. It will retry on the next sync.`) }
    }
    return { ok: true, remaining: 0, flushed, archivedParked, restored }
  } catch (error) {
    return { ok: false, remaining: githubSaveQueueLength(), error, flushed }
  }
}

export function queueGithubProductSave(product, { flush = true, migration = false } = {}) {
  const job = { type: 'upsert', product: stripSensitiveFields(product), id: product?.id, draftRevision: product?.syncDraftRevision || '' }
  if (product?.syncProtected) {
    job.protectedUpdate = true
    job.baseGallery = product.syncBaseGallery || null
    job.baseDraftRevision = product.syncBaseDraftRevision || ''
  }
  if (product?.galleryChanged) {
    job.gallery = { cover: String(product.imageUrl || ''), extras: [...(product.extraImageUrls || [])] }
  }
  if (migration || product?.localDraftMigration) job.migration = true
  return scheduleEnqueue(entityKey(job), async () => enqueue({ ...job, photos: job.protectedUpdate && !job.gallery ? [] : await collectProductPhotos(product) }), flush)
}

export function queueGithubProductDelete(product, { flush = true } = {}) {
  const job = { type: 'delete', id: String(product?.id || ''), name: product?.name || '', draftRevision: product?.syncDraftRevision || '' }
  return scheduleEnqueue(entityKey(job), () => enqueue(job), flush)
}

export function queueGithubKolPhotos(campaign, { flush = true } = {}) {
  const job = { type: 'kol', id: String(campaign?.id || `kol-${Date.now()}`), campaign: stripSensitiveFields(campaign || {}) }
  return scheduleEnqueue(entityKey(job), async () => {
    const photos = await collectProductPhotos(campaign)
    if (photos.length || campaign?.id) await enqueue({ ...job, photos })
  }, flush)
}

export async function saveKolDirectoryToGithub(kol) {
  if (!isGithubAutosaveActive()) return { skipped: true }
  try {
    const { kolPayloadForGithub } = await import('./kolDirectoryStore.js')
    const payload = kolPayloadForGithub(kol)
    if (!payload.name) throw new Error('KOL name is required.')
    const result = await postToWorker('/v1/kol', { kol: payload })
    return { ok: true, remaining: githubSaveQueueLength(), flushed: 1, result }
  } catch (error) {
    return { ok: false, remaining: githubSaveQueueLength(), error }
  }
}

export async function sendAllEditsToGithub({ products = [], deletedIds = [], clearParkedIfWaiting = false } = {}) {
  if (!isGithubAutosaveActive()) return { ok: false, error: new Error('GitHub save is not set up yet.') }
  const recoveryFailures = []
  for (const product of products) {
    // Older drafts without an acknowledged baseline are never blindly
    // reuploaded. Protect their photo edits and keep them if review is needed.
    const recovered = product.syncDraftRevision && !product.syncProtected
      ? { ...product, syncProtected: true, syncBaseGallery: null, galleryChanged: Boolean(product.galleryChanged || product.imageDataUrl || normalizeExtraImageIds(product.extraImageIds).length) }
      : product
    const queued = await queueGithubProductSave(recovered, { flush: false })
    if (!queued.queued) recoveryFailures.push(queued.error)
  }
  for (const id of deletedIds) {
    const queued = await queueGithubProductDelete({ id }, { flush: false })
    if (!queued.queued) recoveryFailures.push(queued.error)
  }
  const result = await flushGithubSaveQueue({ forceParkedRetry: true })
  if (recoveryFailures.length) {
    const error = recoveryFailures[0] || new Error('Some edits could not be queued. Recover them in Settings.')
    return { ...result, ok: false, error }
  }
  if (result.parkedWaiting && clearParkedIfWaiting) {
    const discarded = await discardParkedGalleryJobs({ reason: 'cleared-from-sync-button' })
    if (discarded.discarded) {
      return {
        ok: true,
        remaining: 0,
        flushed: result.flushed || 0,
        archivedParked: (result.archivedParked || 0) + discarded.discarded,
        restored: result.restored || 0,
        parkedCleared: discarded.discarded,
        parkedNames: result.parkedNames || [],
      }
    }
  }
  if (result.ok && !result.flushed) {
    // Empty sync authenticates against the existing Worker without writing data.
    try {
      publishSync('syncing')
      await postToWorker('/v1/sync', { products: [], deletedIds: [], photos: [] })
      publishSync(syncState.lastSaved ? 'saved' : 'idle')
      return { ...result, verified: true }
    } catch (error) {
      publishSync('error', error.message)
      return { ok: false, remaining: githubSaveQueueLength(), error }
    }
  }
  return result
}

export function notifyGithubSaveResult(toast, result, { waitingText, savedText, failText } = {}) {
  if (!toast) return result
  if (result?.skipped) {
    if (result.remaining) toast(result.offline ? 'Saved on this device — waiting for internet' : 'Waiting to sync — set up GitHub save')
    return result
  }
  if (result?.parkedCleared) {
    const who = result.parkedNames?.length
      ? ` for ${result.parkedNames.slice(0, 3).join(', ')}${result.parkedNames.length > 3 ? ` and ${result.parkedNames.length - 3} more` : ''}`
      : ''
    toast(result.flushed
      ? `Saved to GitHub. Queued photos${who} were set aside on this device.`
      : `Queued photos${who} were set aside on this device.`)
    return result
  }
  if (result?.parkedWaiting) {
    if (result.flushed) toast(savedText || 'Saved to GitHub')
    return result
  }
  if (result?.ok) toast(savedText || (result.flushed ? 'Saved to GitHub' : 'GitHub connected. No edits waiting.'))
  else if (result?.error) toast(failText || waitingText || result.error.message || 'Saved on this device, waiting for GitHub')
  return result
}
