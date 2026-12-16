import { isHubFolder, listHubExportRows, normalizeParentId } from './hubFilesStore.js'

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

function triggerDownload(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1200)
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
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

  const fileNames = []
  for (let index = 0; index < downloads.length; index += 1) {
    const item = downloads[index]
    if (!item.file?.blob) continue
    const jpeg = await blobToJpeg(item.file.blob)
    triggerDownload(jpeg, item.fileName)
    fileNames.push(item.fileName)
    if (index < downloads.length - 1) await wait(400)
  }
  if (!fileNames.length) {
    return { ok: false, fileNames: [], message: 'Could not export files.' }
  }
  return {
    ok: true,
    fileNames,
    message: fileNames.length === 1 ? 'Exported 1 JPG.' : 'Each image exported as its own JPG.',
  }
}
