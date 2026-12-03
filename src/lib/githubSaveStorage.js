// Durable browser storage for the GitHub save queue and local product edits.
// A legacy value is removed only after its IndexedDB transaction commits.
import { dataUrlToBlob } from './productImageStore.js'

const DB_NAME = 'brutti-github-save-v2'
const STORE = 'records'
export const LEGACY_QUEUE_KEY = 'brutti-github-save-queue-v1'

function openDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('IndexedDB is unavailable. Enable site storage and retry.')); return }
    const request = window.indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'key' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Could not open IndexedDB.'))
    request.onblocked = () => reject(new Error('Close other AI Hub tabs and retry opening storage.'))
  })
}

function legacyRaw(key) {
  try { return window.localStorage.getItem(key) } catch { return null }
}

async function fingerprint(raw) {
  if (raw === null) return null
  const bytes = new TextEncoder().encode(raw)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function removeMigratedLegacy(key, raw) {
  if (raw === null) return
  try {
    if (window.localStorage.getItem(key) === raw) window.localStorage.removeItem(key)
  } catch { /* Keep the source; its fingerprint prevents duplicate imports. */ }
}

async function transact(key, fallback, migrate, mutate) {
  const raw = legacyRaw(key)
  const stamp = await fingerprint(raw)
  const db = await openDb()
  try {
    let keepLegacy = false
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      const request = store.get(key)
      let result
      let operationError
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(operationError || tx.error || new Error('IndexedDB write was not committed.'))
      tx.onerror = () => { /* The abort handler reports the failed transaction. */ }
      request.onsuccess = () => {
        try {
          const current = request.result
          result = current ? current.value : fallback
          const needsMigration = raw !== null && current?.legacyStamp !== stamp
          if (needsMigration) {
            const parsed = JSON.parse(raw)
            if (!Array.isArray(parsed)) throw new Error('Legacy edits could not be read. They have been kept for recovery.')
            result = migrate(parsed, result, Boolean(current))
            // Prefer an existing IndexedDB draft and leave leftover localStorage
            // in place for recovery, instead of blocking later saves.
            keepLegacy = Boolean(current) && result === current.value
          }
          if (mutate) result = mutate(result)
          if (!current || (needsMigration && !keepLegacy) || mutate) {
            store.put({ key, value: result, legacyStamp: needsMigration && !keepLegacy ? stamp : current?.legacyStamp || null })
          }
        } catch (error) {
          operationError = error
          tx.abort()
        }
      }
    })
    if (!keepLegacy) removeMigratedLegacy(key, raw)
    return value
  } finally { db.close() }
}

// Store binary photos without base64 overhead; preserve legacy malformed data
// so an invalid image is reported rather than silently discarded.
export function packQueuePhotos(photos = []) {
  return photos.map((photo) => {
    if (photo.blob instanceof Blob) return photo
    const data = photo.dataUrl || photo.dataURL || ''
    if (!/^data:[^;,]+;base64,/i.test(data)) return photo
    try {
      const rest = { ...photo }
      delete rest.dataUrl
      delete rest.dataURL
      return { ...rest, blob: dataUrlToBlob(data) }
    } catch { return photo }
  })
}

export async function unpackQueuePhotos(photos = []) {
  return Promise.all(photos.map(async (photo) => {
    if (!(photo.blob instanceof Blob)) return photo
    const { blob, ...rest } = photo
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { ...rest, dataUrl: `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}` }
  }))
}

function migrateQueue(legacy, current) {
  const imported = legacy.map((job, index) => ({
    ...job,
    queueId: job.queueId || `legacy-${job.queuedAt || 0}-${index}`,
    photos: packQueuePhotos(job.photos || []),
  }))
  const existing = new Set(current.map((job) => job.queueId))
  return [...imported.filter((job) => !existing.has(job.queueId)), ...current]
}

export function updateGithubQueue(mutate) {
  return transact(LEGACY_QUEUE_KEY, [], migrateQueue, mutate)
}

export function preferIndexedDbDraft(legacy, current, existed) {
  if (existed) return Array.isArray(current) ? current : []
  return Array.isArray(legacy) ? legacy : []
}

function migrateDraft(legacy, current, existed) {
  return preferIndexedDbDraft(legacy, current, existed)
}

export function updateProductDraft(key, fallback, mutate) {
  return transact(key, fallback, migrateDraft, mutate)
}
