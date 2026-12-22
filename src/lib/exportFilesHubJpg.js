import { filesInFolderTree, isHubFolder, listHubExportRows, normalizeParentId } from './hubFilesStore.js'

function sortName(a, b) {
  return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' })
}

function sortNewest(a, b) {
  return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
}

function folderPath(folder, byId) {
  const names = []
  const seen = new Set()
  let current = folder
  while (current && current.id && !seen.has(current.id)) {
    seen.add(current.id)
    names.unshift(String(current.name || 'Folder').trim() || 'Folder')
    current = byId.get(normalizeParentId(current.parentId))
  }
  return names.join(' / ')
}

export function buildFilesHubExportPlan(rows = []) {
  const list = Array.isArray(rows) ? rows : []
  const folders = list.filter(isHubFolder).filter((row) => row?.id).sort(sortName)
  const files = list.filter((row) => !isHubFolder(row) && row?.id && row?.blob).sort(sortNewest)
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const rootFiles = files.filter((file) => !normalizeParentId(file.parentId))
  const sections = [{ id: '', title: 'Files', files: rootFiles }]
  for (const folder of folders) {
    sections.push({
      id: folder.id,
      title: folderPath(folder, byId),
      files: files.filter((file) => normalizeParentId(file.parentId) === folder.id),
    })
  }
  return {
    folderCount: folders.length,
    fileCount: files.length,
    sections: sections.filter((section) => section.id || section.files.length || !folders.length),
  }
}

function sanitizeFileName(value) {
  const cleaned = [...String(value || 'image')]
    .map((ch) => {
      const code = ch.charCodeAt(0)
      if (code < 32 || '<>:"/\\|?*'.includes(ch)) return '-'
      return ch
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80)
  return cleaned || 'image'
}

export function filesHubJpgFileName(file, folderTitle = '', used = new Set()) {
  const stem = String(file?.name || 'image').replace(/\.[^.]+$/, '').trim() || 'image'
  const folder = String(folderTitle || '').trim()
  const prefix = folder && folder !== 'Files' ? `${folder.replace(/\s*\/\s*/g, ' - ')} - ` : ''
  const base = sanitizeFileName(`${prefix}${stem}`)
  let name = `${base}.jpg`
  let n = 2
  while (used.has(name.toLowerCase())) {
    name = `${base}-${n}.jpg`
    n += 1
  }
  used.add(name.toLowerCase())
  return name
}

export function planFilesHubJpgDownloads(rows = []) {
  const plan = buildFilesHubExportPlan(rows)
  const used = new Set()
  const downloads = []
  for (const section of plan.sections) {
    for (const file of section.files) {
      downloads.push({
        file,
        fileName: filesHubJpgFileName(file, section.title, used),
      })
    }
  }
  return { ...plan, downloads }
}

async function blobToJpeg(blob) {
  if (typeof createImageBitmap !== 'function') {
    throw new Error('JPG export needs a browser window')
  }
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, bitmap.width)
  canvas.height = Math.max(1, bitmap.height)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close?.()
  return new Promise((resolve, reject) => {
    canvas.toBlob((next) => (next ? resolve(next) : reject(new Error('Could not export files.'))), 'image/jpeg', 0.92)
  })
}

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function dosDateTime(value) {
  const date = value ? new Date(value) : new Date()
  const valid = Number.isNaN(date.getTime()) ? new Date() : date
  return { time: (valid.getHours() << 11) | (valid.getMinutes() << 5) | Math.floor(valid.getSeconds() / 2), date: ((Math.max(1980, valid.getFullYear()) - 1980) << 9) | ((valid.getMonth() + 1) << 5) | valid.getDate() }
}

async function createZipBlob(entries) {
  const encoder = new TextEncoder()
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const entry of entries) {
    const name = encoder.encode(entry.path)
    const data = new Uint8Array(await entry.blob.arrayBuffer())
    const crc = crc32(data)
    const stamp = dosDateTime(entry.createdAt)
    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true)
    lv.setUint16(10, stamp.time, true); lv.setUint16(12, stamp.date, true); lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true)
    local.set(name, 30); localParts.push(local, data)
    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true)
    cv.setUint16(12, stamp.time, true); cv.setUint16(14, stamp.date, true); cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true)
    central.set(name, 46); centralParts.push(central); offset += local.length + data.length
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const endRecord = new Uint8Array(22)
  const ev = new DataView(endRecord.buffer)
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true)
  return new Blob([...localParts, ...centralParts, endRecord], { type: 'application/zip' })
}

function triggerDownload(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = fileName; link.rel = 'noreferrer'
  document.body.appendChild(link); link.click(); link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export async function exportFilesHubJpg() {
  const rows = await listHubExportRows()
  const { downloads, fileCount } = planFilesHubJpgDownloads(rows)
  if (!fileCount || !downloads.length) {
    return { ok: false, fileNames: [], message: 'No files to export.' }
  }
  if (typeof document === 'undefined') {
    return { ok: false, fileNames: [], message: 'JPG export needs a browser window' }
  }

  const entries = []
  const fileNames = []
  for (const item of downloads) {
    if (!item.file?.blob) continue
    const jpeg = await blobToJpeg(item.file.blob)
    const parts = item.fileName.split(' - ')
    const archivePath = parts.length > 1 ? `${parts.slice(0, -1).join('/')}/${parts.at(-1)}` : item.fileName
    entries.push({ path: archivePath, blob: jpeg, createdAt: item.file.createdAt })
    fileNames.push(item.fileName)
  }
  if (!entries.length) return { ok: false, fileNames: [], message: 'Could not export files.' }
  const archive = await createZipBlob(entries)
  triggerDownload(archive, 'Brutti-Files-JPG.zip')
  return { ok: true, fileNames, message: `Exported ${fileNames.length} JPG image${fileNames.length === 1 ? '' : 's'} in one ZIP file.` }
}

export async function exportFilesHubFolderJpg(folderId, folderName = 'Folder') {
  const rows = await listHubExportRows()
  const folders = rows.filter(isHubFolder)
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const root = byId.get(normalizeParentId(folderId))
  if (!root) throw new Error('Could not find this folder.')
  const files = filesInFolderTree(rows, root.id).sort(sortNewest)
  if (!files.length) return { ok: false, fileNames: [], message: 'This folder has no images to save.' }

  const rootPath = folderPath(root, byId).split(' / ')
  const used = new Set()
  const entries = []
  const fileNames = []
  for (const file of files) {
    const parent = byId.get(normalizeParentId(file.parentId))
    const parentPath = parent ? folderPath(parent, byId).split(' / ') : rootPath
    const relativeFolder = parentPath.slice(rootPath.length).join('/')
    const fileName = filesHubJpgFileName(file, '', used)
    const jpeg = await blobToJpeg(file.blob)
    entries.push({ path: [relativeFolder, fileName].filter(Boolean).join('/'), blob: jpeg, createdAt: file.createdAt })
    fileNames.push(fileName)
  }
  const archive = await createZipBlob(entries)
  triggerDownload(archive, `${sanitizeFileName(folderName)}.zip`)
  return { ok: true, fileNames, message: `Saved ${fileNames.length} JPG image${fileNames.length === 1 ? '' : 's'} from ${folderName} in one ZIP file.` }
}
