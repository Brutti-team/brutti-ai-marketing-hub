// Local-first GitHub autosave. The Worker URL and workspace key stay in this
// browser only. Nothing is sent until both are set, even if the flag is on.
import { getGalleryImage, normalizeExtraImageIds, blobToDataUrl } from './productImageStore.js'
import { USE_GITHUB_AUTOSAVE } from './dataSource.js'

export { USE_GITHUB_AUTOSAVE }

export const WORKER_URL_KEY = 'brutti-github-worker-url-v1'
export const WORKSPACE_KEY_KEY = 'brutti-github-workspace-key-v1'
export const QUEUE_KEY = 'brutti-github-save-queue-v1'
export const QUEUE_EVENT = 'brutti-github-save-queue'
export const SYNC_EVENT = 'brutti-github-sync-status'
let syncState = { phase: 'idle', error: '', lastSaved: null }
let unqueuedError = ''
function publishSync(phase, error = '', lastSaved = syncState.lastSaved) {
  syncState = { phase, error, lastSaved }
  try { window.dispatchEvent(new CustomEvent(SYNC_EVENT)) } catch { /* no browser event */ }
}
export function getGithubSyncStatus() {
  return {
    ...syncState,
    error: unqueuedError || syncState.error,
    phase: unqueuedError ? 'error' : syncState.phase,
    pending: githubSaveQueueLength(),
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
function queueError(error) {
  unqueuedError = error?.message || 'Could not queue the edit. Open GitHub save settings to recover local edits.'
  publishSync('error', unqueuedError)
  return { ok: false, error, remaining: githubSaveQueueLength() }
}
export const DEFAULT_GITHUB_WORKER_URL = 'https://brutti-github-save.brutti-ai.workers.dev'

const SENSITIVE_KEY = /^(price|prices|unitprice|unitprices|cost|costs|unitcost|costnote|rate|rates|fee|salary|kos)(_|$)/i
const DROP_LOCAL_KEYS = new Set([
  'imageDataUrl', 'imageName', 'extraImageIds', 'baseProduct',
  'isEdited', 'isReference', 'isRemoteReference', 'removeImage', 'existingImageUrl',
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
    key: readStorage(WORKSPACE_KEY_KEY),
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

function readQueue() {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY)
    const value = raw ? JSON.parse(raw) : []
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function writeQueue(items) {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(items))
  } catch {
    throw new Error('Browser storage is full or unavailable. Edits were not queued for GitHub.')
  }
  try {
    window.dispatchEvent(new CustomEvent(QUEUE_EVENT, { detail: { count: items.length } }))
  } catch {
    // Ignore.
  }
}

export function githubSaveQueueLength() {
  return readQueue().length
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
  for (let index = 0; index < extras.length; index += 1) {
    const record = await getGalleryImage(extras[index].id)
    if (!record?.blob) continue
    photos.push({
      slot: index + 2,
      dataUrl: await blobToDataUrl(record.blob),
      name: extras[index].name || `photo-${index + 2}.jpg`,
    })
  }
  return photos
}

function enqueue(job) {
  const queue = readQueue()
  const id = `${job.type}:${job.product?.id || job.id || job.campaign?.id || Date.now()}:${job.slot || ''}`
  const next = queue.filter((item) => `${item.type}:${item.product?.id || item.id || item.campaign?.id || ''}:${item.slot || ''}` !== id)
  next.push({ ...job, queuedAt: Date.now(), queueId: globalThis.crypto?.randomUUID?.() || `job-${Date.now()}-${Math.random()}` })
  writeQueue(next)
  if (!flushing) publishSync('waiting')
  return next.length
}

async function postToWorker(path, body) {
  const { url, key } = readGithubSaveSettings()
  if (!url || !key) throw new Error('GitHub save is not set up yet.')
  const controller = new AbortController()
  // One product request can upload several photos before the Worker responds.
  const photoCount = body.photos?.length || 0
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
    if (error.name === 'AbortError') throw new Error('GitHub save timed out.')
    throw new Error('Cannot reach the GitHub Worker. Check the URL, internet connection and Worker deployment.')
  } finally {
    window.clearTimeout(timer)
  }
  const payload = await response.json().catch(() => ({}))
  if (response.status === 401) throw new Error('Workspace key is incorrect. Check the Worker key.')
  if (!response.ok) throw new Error(payload.error || `GitHub save failed (${response.status}).`)
  if (payload.ok !== true) throw new Error('GitHub Worker returned an invalid response.')
  return payload
}

let flushing = null

export function flushGithubSaveQueue() {
  if (!isGithubAutosaveActive()) return Promise.resolve({ ok: false, remaining: githubSaveQueueLength(), skipped: true })
  if (flushing) return flushing
  if (!readQueue().length) return Promise.resolve({ ok: true, remaining: 0, empty: true })
  // Reserve the in-flight promise before notifying listeners.
  flushing = Promise.resolve().then(drainGithubSaveQueue).then((result) => {
    if (result.ok) publishSync('saved', '', Date.now())
    else publishSync('error', result.error?.message || 'Sync failed.')
    return result
  }).finally(() => { flushing = null })
  publishSync('syncing')
  return flushing
}

async function drainGithubSaveQueue() {
  let flushed = 0
  try {
    let queue = readQueue()
    while (queue.length) {
      const job = queue[0]
      if (job.type === 'delete') {
        await postToWorker('/v1/product/delete', { id: job.id, name: job.name || '' })
      } else if (job.type === 'kol') {
        await postToWorker('/v1/image', {
          kind: 'kol',
          id: job.id,
          campaign: stripSensitiveFields(job.campaign || {}),
          photos: job.photos || [],
        })
      } else {
        const product = stripSensitiveFields(job.product || {})
        await postToWorker('/v1/product', { product, photos: job.photos || [] })
      }
      // New edits may have been queued while the request was in flight.
      const current = readQueue()
      const index = current.findIndex((item) => job.queueId ? item.queueId === job.queueId : JSON.stringify(item) === JSON.stringify(job))
      if (index >= 0) current.splice(index, 1)
      writeQueue(current)
      flushed += 1
      queue = readQueue()
    }
    return { ok: true, remaining: 0, flushed }
  } catch (error) {
    return { ok: false, remaining: githubSaveQueueLength(), error, flushed }
  }
}

export async function queueGithubProductSave(product, { flush = true } = {}) {
  try {
    const photos = await collectProductPhotos(product)
    enqueue({ type: 'upsert', product: stripSensitiveFields(product), photos, id: product?.id })
    if (!flush) return { queued: true }
    return flushGithubSaveQueue()
  } catch (error) { return queueError(error) }
}

export async function queueGithubProductDelete(product, { flush = true } = {}) {
  try {
    enqueue({ type: 'delete', id: String(product?.id || ''), name: product?.name || '' })
    if (!flush) return { queued: true }
    return flushGithubSaveQueue()
  } catch (error) { return queueError(error) }
}

export async function queueGithubKolPhotos(campaign, { flush = true } = {}) {
  try {
    const photos = await collectProductPhotos(campaign)
    if (!photos.length && !campaign?.id) return { ok: true, skipped: true }
    enqueue({
      type: 'kol',
      id: String(campaign?.id || `kol-${Date.now()}`),
      campaign: stripSensitiveFields(campaign || {}),
      photos,
    })
    if (!flush) return { queued: true }
    return flushGithubSaveQueue()
  } catch (error) { return queueError(error) }
}

export async function sendAllEditsToGithub({ products = [], deletedIds = [] } = {}) {
  if (!isGithubAutosaveActive()) return { ok: false, error: new Error('GitHub save is not set up yet.') }
  for (const product of products) {
    const queued = await queueGithubProductSave(product, { flush: false })
    if (!queued.queued) return queued
  }
  for (const id of deletedIds) {
    const queued = await queueGithubProductDelete({ id }, { flush: false })
    if (!queued.queued) return queued
  }
  const result = await flushGithubSaveQueue()
  if (result.ok && (products.length || deletedIds.length)) unqueuedError = ''
  if (result.ok && !result.flushed) {
    // Empty sync authenticates against the existing Worker without writing data.
    try {
      publishSync('syncing')
      await postToWorker('/v1/sync', { products: [], deletedIds: [], photos: [] })
      publishSync('saved', '', Date.now())
      return { ...result, verified: true }
    } catch (error) {
      publishSync('error', error.message)
      return { ok: false, remaining: githubSaveQueueLength(), error }
    }
  }
  if (result.ok) publishSync('saved', '', Date.now())
  return result
}

export function notifyGithubSaveResult(toast, result, { waitingText, savedText, failText } = {}) {
  if (!toast) return result
  if (result?.skipped) {
    if (result.remaining) toast('Waiting to sync — set up GitHub save')
    return result
  }
  if (result?.ok) toast(savedText || 'Saved to GitHub')
  else if (result?.error) toast(failText || waitingText || result.error.message || 'Saved on this device, waiting for GitHub')
  return result
}
