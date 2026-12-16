// Files page store. Images are WebP blobs in IndexedDB on this device.
// Folders are records in the same store (kind: 'folder') with a parentId.
// filesSync keeps this copy in step with the shared Worker so laptop and phone match.
import { blobToDataUrl } from './productImageStore.js'

const DB_NAME = 'brutti-hub-files-v1'
const DB_VERSION = 1
const STORE_NAME = 'files'
export const ROOT_FOLDER_ID = ''

function quotaError(error) {
  const message = String(error?.message || error || '')
  if (error?.name === 'QuotaExceededError' || /quota/i.test(message)) {
    return new Error('This device is full. Delete some images to save more.')
  }
  return error
}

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
    request.onerror = () => reject(request.error || new Error('Could not open file storage.'))
  })
}

function allRecords(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const request = tx.objectStore(STORE_NAME).getAll()
    request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : [])
    request.onerror = () => reject(request.error || new Error('Could not read files.'))
  })
}

function putRecord(db, record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(quotaError(tx.error) || new Error('Could not save file.'))
  })
}

function deleteRecord(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('Could not delete file.'))
  })
}

export function normalizeParentId(value) {
  return String(value || '').trim()
}

export function sanitizeFolderName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim()
}

export function isHubFolder(row) {
  return String(row?.kind || '') === 'folder'
}

export function newHubFileId() {
  return `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function newHubFolderId() {
  return `folder-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function filesInFolderTree(rows, folderId) {
  const ids = new Set([normalizeParentId(folderId)])
  let grew = true
  while (grew) {
    grew = false
    for (const row of rows) {
      if (!isHubFolder(row) || !row?.id || ids.has(row.id)) continue
      if (ids.has(normalizeParentId(row.parentId))) {
        ids.add(row.id)
        grew = true
      }
    }
  }
  return rows.filter((row) => !isHubFolder(row) && row?.id && row?.blob && ids.has(normalizeParentId(row.parentId)))
}

export const FOLDER_SLIDE_MAX = 8

export function pickFolderSlides(files, max = FOLDER_SLIDE_MAX) {
  return [...files]
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, Math.max(0, Number(max) || 0))
}

export function pickRandomCover(files) {
  const slides = pickFolderSlides(files, 1)
  return slides[0] || null
}

function loadBlobImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('This image could not be read.'))
    }
    image.src = url
  })
}

export function folderSheetFileName(name) {
  const base = sanitizeFolderName(name).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'folder'
  return `${base}.webp`
}

export async function listHubFolderImages(folderId) {
  const db = await openDb()
  const rows = await allRecords(db)
  return filesInFolderTree(rows, folderId)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
}

export async function composeFolderSheet(files) {
  const images = []
  for (const file of files || []) {
    if (!file?.blob) continue
    images.push(await loadBlobImage(file.blob))
  }
  if (!images.length) throw new Error('This folder has no images to save.')
  const count = images.length
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)))
  const rows = Math.ceil(count / cols)
  const gap = 12
  const pad = 16
  const maxSide = 4096
  const cell = Math.max(160, Math.min(640, Math.floor((maxSide - pad * 2 - gap * (cols - 1)) / cols)))
  const canvas = document.createElement('canvas')
  canvas.width = pad * 2 + cols * cell + (cols - 1) * gap
  canvas.height = pad * 2 + rows * cell + (rows - 1) * gap
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#101613'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  images.forEach((image, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = pad + col * (cell + gap)
    const y = pad + row * (cell + gap)
    const width = image.naturalWidth || 1
    const height = image.naturalHeight || 1
    const scale = Math.max(cell / width, cell / height)
    const drawW = width * scale
    const drawH = height * scale
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, cell, cell)
    ctx.clip()
    ctx.drawImage(image, x + (cell - drawW) / 2, y + (cell - drawH) / 2, drawW, drawH)
    ctx.restore()
  })
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((next) => {
      if (next) resolve(next)
      else reject(new Error('This folder could not be saved as one image.'))
    }, 'image/webp', 0.82)
  })
  return blob
}

export async function listHubEntries(parentId = ROOT_FOLDER_ID) {
  const parent = normalizeParentId(parentId)
  const db = await openDb()
  const rows = await allRecords(db)
  const folders = rows
    .filter((row) => isHubFolder(row) && normalizeParentId(row.parentId) === parent)
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))
    .map((folder) => {
      const slides = pickFolderSlides(filesInFolderTree(rows, folder.id))
      return {
        ...folder,
        coverBlobs: slides.map((file) => file.blob).filter(Boolean),
        coverBlob: slides[0]?.blob || null,
      }
    })
  const files = rows
    .filter((row) => !isHubFolder(row) && row?.id && row?.blob && normalizeParentId(row.parentId) === parent)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  return { folders, files }
}

export async function listHubFiles() {
  const { files } = await listHubEntries(ROOT_FOLDER_ID)
  return files
}

export async function getHubFolderPath(folderId) {
  const id = normalizeParentId(folderId)
  if (!id) return []
  const db = await openDb()
  const rows = await allRecords(db)
  const byId = new Map(rows.filter(isHubFolder).map((row) => [row.id, row]))
  const path = []
  const seen = new Set()
  let current = byId.get(id)
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    path.unshift({ id: current.id, name: current.name })
    current = byId.get(normalizeParentId(current.parentId))
  }
  return path
}

export async function saveHubFile({ id, blob, name, mimeType, parentId = ROOT_FOLDER_ID }) {
  if (!blob) throw new Error('No image to save.')
  const record = {
    id: id || newHubFileId(),
    kind: 'file',
    blob,
    name: name || 'image.webp',
    mimeType: mimeType || blob.type || 'image/webp',
    bytes: blob.size || 0,
    parentId: normalizeParentId(parentId),
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
  }
  const db = await openDb()
  await putRecord(db, record)
  return { id: record.id, name: record.name, mimeType: record.mimeType, bytes: record.bytes, createdAt: record.createdAt, parentId: record.parentId }
}

export async function createHubFolder({ name, parentId = ROOT_FOLDER_ID }) {
  const folderName = sanitizeFolderName(name)
  if (!folderName) throw new Error('Folder name is required.')
  const parent = normalizeParentId(parentId)
  const { folders } = await listHubEntries(parent)
  if (folders.some((folder) => String(folder.name || '').toLowerCase() === folderName.toLowerCase())) {
    throw new Error('A folder with this name already exists.')
  }
  const record = {
    id: newHubFolderId(),
    kind: 'folder',
    name: folderName,
    parentId: parent,
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
  }
  const db = await openDb()
  await putRecord(db, record)
  return record
}

export async function renameHubFolder({ id, name }) {
  const folderName = sanitizeFolderName(name)
  if (!folderName) throw new Error('Folder name is required.')
  const folderId = normalizeParentId(id)
  if (!folderId) throw new Error('Could not rename folder.')
  const db = await openDb()
  const rows = await allRecords(db)
  const current = rows.find((row) => row.id === folderId && isHubFolder(row))
  if (!current) throw new Error('Could not rename folder.')
  const parent = normalizeParentId(current.parentId)
  if (rows.some((row) => (
    isHubFolder(row)
    && row.id !== folderId
    && normalizeParentId(row.parentId) === parent
    && String(row.name || '').toLowerCase() === folderName.toLowerCase()
  ))) {
    throw new Error('A folder with this name already exists.')
  }
  const record = { ...current, name: folderName, updatedAt: Date.now() }
  await putRecord(db, record)
  return record
}

export async function deleteHubFile(id) {
  if (!id) return
  const db = await openDb()
  await deleteRecord(db, id)
}

export async function deleteHubFolder(id) {
  const folderId = normalizeParentId(id)
  if (!folderId) return
  const db = await openDb()
  const rows = await allRecords(db)
  const remove = new Set([folderId])
  let grew = true
  while (grew) {
    grew = false
    for (const row of rows) {
      if (!row?.id || remove.has(row.id)) continue
      if (remove.has(normalizeParentId(row.parentId))) {
        remove.add(row.id)
        grew = true
      }
    }
  }
  for (const key of remove) await deleteRecord(db, key)
}

function metaUpdatedAt(row) {
  const stamped = Number(row?.updatedAt)
  if (Number.isFinite(stamped) && stamped > 0) return stamped
  const fromCreated = Date.parse(String(row?.createdAt || ''))
  return Number.isFinite(fromCreated) ? fromCreated : 0
}

export function toHubMeta(row) {
  if (!row?.id) return null
  if (isHubFolder(row)) {
    return {
      id: row.id,
      kind: 'folder',
      name: row.name || '',
      parentId: normalizeParentId(row.parentId),
      createdAt: String(row.createdAt || ''),
      updatedAt: metaUpdatedAt(row),
    }
  }
  if (!row.blob && !row.mimeType) return null
  return {
    id: row.id,
    kind: 'file',
    name: row.name || 'image.webp',
    parentId: normalizeParentId(row.parentId),
    createdAt: String(row.createdAt || ''),
    mimeType: row.mimeType || 'image/webp',
    bytes: Number(row.bytes) || (row.blob?.size) || 0,
    updatedAt: metaUpdatedAt(row),
  }
}

export async function listHubMeta() {
  const db = await openDb()
  return (await allRecords(db)).map(toHubMeta).filter(Boolean)
}

export async function listHubExportRows() {
  const db = await openDb()
  return allRecords(db)
}

export async function hubFileDataUrl(id) {
  if (!id) return ''
  const db = await openDb()
  const rows = await allRecords(db)
  const row = rows.find((item) => item.id === id && item.blob)
  if (!row?.blob) return ''
  return blobToDataUrl(row.blob)
}

export async function applyHubShared({ server, pending, blobs }) {
  const db = await openDb()
  const current = await allRecords(db)
  const byId = new Map(current.map((row) => [row.id, row]))
  const nextItems = []
  const used = new Set()
  for (const row of current) {
    const id = row.id
    if (!id) continue
    if (pending?.[id]) {
      if (!pending[id].deleted) {
        nextItems.push(row)
        used.add(id)
      }
      continue
    }
    const entry = server?.get?.(id)
    if (entry && !entry.deleted && entry.item) {
      nextItems.push(entry.item)
      used.add(id)
    }
  }
  for (const [id, entry] of server || []) {
    if (used.has(id) || entry.deleted || !entry.item || pending?.[id]?.deleted) continue
    nextItems.push(entry.item)
    used.add(id)
  }
  const keep = new Set(nextItems.map((item) => item.id))
  for (const row of current) {
    if (row.id && !keep.has(row.id)) await deleteRecord(db, row.id)
  }
  for (const item of nextItems) {
    if (item.blob) {
      await putRecord(db, item)
      continue
    }
    if (item.kind === 'folder') {
      await putRecord(db, { ...item, kind: 'folder', updatedAt: metaUpdatedAt(item) })
      continue
    }
    const packed = blobs?.[item.id]
    const previous = byId.get(item.id)
    let blob = previous?.blob || null
    if (packed?.buffer) blob = new Blob([packed.buffer], { type: packed.mime || item.mimeType || 'image/webp' })
    if (!blob) continue
    await putRecord(db, {
      ...item,
      kind: 'file',
      blob,
      mimeType: item.mimeType || blob.type || 'image/webp',
      bytes: blob.size || item.bytes || 0,
      updatedAt: metaUpdatedAt(item),
    })
  }
}
