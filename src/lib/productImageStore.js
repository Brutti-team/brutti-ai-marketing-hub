// Browser image gallery store.
// Extra product/KOL photos (images 2–6) live here as blobs so localStorage
// only keeps short ids. Photo #1 stays on the existing imageDataUrl / imageUrl
// fields so older edits and the Apps Script upload path keep working.
const DB_NAME = 'brutti-image-gallery-v1'
const DB_VERSION = 1
const STORE_NAME = 'images'
const KOL_EXTRAS_KEY = 'brutti-kol-extra-images-v1'

export const MAX_GALLERY_IMAGES = 6

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not available in this browser.'))
      return
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Could not open image storage.'))
  })
}

export function normalizeExtraImageIds(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const item of value) {
    const id = typeof item === 'string' ? item : String(item?.id || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({ id, name: typeof item === 'object' ? String(item?.name || '') : '' })
    if (out.length >= MAX_GALLERY_IMAGES - 1) break
  }
  return out
}

export function newGalleryImageId() {
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function dataUrlToBlob(dataUrl) {
  const [header, body] = String(dataUrl || '').split(',')
  const mime = /data:([^;]+)/i.exec(header || '')?.[1] || 'image/jpeg'
  const binary = atob((body || '').replace(/\s/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

export async function saveGalleryImage({ id, blob, name, mimeType }) {
  const record = {
    id: id || newGalleryImageId(),
    blob,
    name: name || 'image.jpg',
    mimeType: mimeType || blob?.type || 'image/jpeg',
    createdAt: new Date().toISOString(),
  }
  const db = await openDb()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('Could not save image.'))
  })
  return { id: record.id, name: record.name }
}

export async function getGalleryImage(id) {
  if (!id) return null
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const request = tx.objectStore(STORE_NAME).get(id)
    request.onsuccess = () => resolve(request.result || null)
    request.onerror = () => reject(request.error)
  })
}

export async function getGalleryObjectUrl(id) {
  const record = await getGalleryImage(id)
  if (!record?.blob) return ''
  return URL.createObjectURL(record.blob)
}

export async function deleteGalleryImage(id) {
  if (!id) return
  try {
    const db = await openDb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch { /* Storage may be blocked; the record is already unused. */ }
}

export async function deleteGalleryImages(ids) {
  await Promise.all((ids || []).map((item) => deleteGalleryImage(typeof item === 'string' ? item : item?.id)))
}

export function readKolExtraImages(campaignId) {
  if (typeof window === 'undefined' || !campaignId) return []
  try {
    const map = JSON.parse(window.localStorage.getItem(KOL_EXTRAS_KEY) || '{}')
    return normalizeExtraImageIds(map?.[campaignId])
  } catch {
    return []
  }
}

export function writeKolExtraImages(campaignId, extras) {
  if (typeof window === 'undefined' || !campaignId) return
  try {
    const map = JSON.parse(window.localStorage.getItem(KOL_EXTRAS_KEY) || '{}')
    const clean = normalizeExtraImageIds(extras)
    if (clean.length) map[campaignId] = clean
    else delete map[campaignId]
    window.localStorage.setItem(KOL_EXTRAS_KEY, JSON.stringify(map))
  } catch { /* Quota must not block campaign save. */ }
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Could not read image.'))
    reader.readAsDataURL(blob)
  })
}
