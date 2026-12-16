import { isHubFolder, listHubExportRows, normalizeParentId } from './hubFilesStore.js'

const SHEET_W = 1600
const COLS = 3
const PAD = 48
const GAP = 24
const HEADER_H = 168
const SECTION_H = 44
const CAPTION_H = 36
const EMPTY_H = 56
const BG = '#0c110e'
const CREAM = '#f4f1ea'
const MINT = '#A8E6CF'
const MUTED = '#8fa399'

function kuchingDateStamp(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuching',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function kuchingLongDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuching',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export function filesHubJpgFileName(now = new Date()) {
  return `brutti-files-${kuchingDateStamp(now)}.jpg`
}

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

function cellSize() {
  const inner = SHEET_W - PAD * 2 - GAP * (COLS - 1)
  const width = Math.floor(inner / COLS)
  return { width, imageH: width, height: width + CAPTION_H }
}

export function layoutFilesHubJpg(sections = []) {
  const cell = cellSize()
  let y = PAD + HEADER_H
  const blocks = []
  for (const section of sections) {
    const files = Array.isArray(section.files) ? section.files : []
    blocks.push({ kind: 'section', title: section.title || 'Files', y })
    y += SECTION_H
    if (!files.length) {
      blocks.push({ kind: 'empty', y })
      y += EMPTY_H
      continue
    }
    files.forEach((file, index) => {
      const col = index % COLS
      if (col === 0 && index) y += cell.height + GAP
      blocks.push({
        kind: 'image',
        file,
        x: PAD + col * (cell.width + GAP),
        y,
        width: cell.width,
        height: cell.imageH,
      })
    })
    y += cell.height + GAP
  }
  return { width: SHEET_W, height: Math.max(y + PAD, HEADER_H + PAD * 2), blocks }
}

async function blobToBitmap(blob) {
  if (typeof createImageBitmap !== 'function') {
    throw new Error('JPG export needs a browser window')
  }
  return createImageBitmap(blob)
}

function fitInside(width, height, maxW, maxH) {
  const scale = Math.min(maxW / Math.max(1, width), maxH / Math.max(1, height), 1)
  return {
    width: Math.max(1, width * scale),
    height: Math.max(1, height * scale),
  }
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

export async function exportFilesHubJpg({ now = new Date() } = {}) {
  const rows = await listHubExportRows()
  const plan = buildFilesHubExportPlan(rows)
  if (!plan.folderCount && !plan.fileCount) {
    return { ok: false, fileName: '', message: 'No files to export.' }
  }
  if (typeof document === 'undefined') {
    return { ok: false, fileName: '', message: 'JPG export needs a browser window' }
  }

  const sections = []
  for (const section of plan.sections) {
    const files = []
    for (const file of section.files) {
      if (!file.blob) continue
      try {
        const bitmap = await blobToBitmap(file.blob)
        files.push({ name: file.name || 'image.jpg', bitmap })
      } catch {
        files.push({ name: file.name || 'image.jpg' })
      }
    }
    sections.push({ title: section.title, files })
  }

  const layout = layoutFilesHubJpg(sections)
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = MINT
  ctx.font = '700 18px Manrope, "Segoe UI", sans-serif'
  ctx.textBaseline = 'top'
  ctx.fillText('BRUTTI FILES', PAD, PAD)
  ctx.fillStyle = CREAM
  ctx.font = '700 48px "Playfair Display", Georgia, serif'
  ctx.fillText('Files export', PAD, PAD + 28)
  ctx.fillStyle = MUTED
  ctx.font = '600 20px Manrope, "Segoe UI", sans-serif'
  ctx.fillText(
    `${kuchingLongDate(now)}  ·  ${plan.folderCount} folder${plan.folderCount === 1 ? '' : 's'} · ${plan.fileCount} image${plan.fileCount === 1 ? '' : 's'}`,
    PAD,
    PAD + 92,
  )

  for (const block of layout.blocks) {
    if (block.kind === 'section') {
      ctx.fillStyle = MINT
      ctx.font = '800 18px Manrope, "Segoe UI", sans-serif'
      ctx.fillText(String(block.title || 'Files').toUpperCase(), PAD, block.y)
      continue
    }
    if (block.kind === 'empty') {
      ctx.fillStyle = MUTED
      ctx.font = '600 18px Manrope, "Segoe UI", sans-serif'
      ctx.fillText('This folder is empty.', PAD, block.y)
      continue
    }
    ctx.fillStyle = 'rgba(255,255,255,.04)'
    ctx.fillRect(block.x, block.y, block.width, block.height)
    if (block.file?.bitmap) {
      const box = fitInside(block.file.bitmap.width, block.file.bitmap.height, block.width, block.height)
      const dx = block.x + (block.width - box.width) / 2
      const dy = block.y + (block.height - box.height) / 2
      ctx.drawImage(block.file.bitmap, dx, dy, box.width, box.height)
      block.file.bitmap.close?.()
    }
    ctx.fillStyle = CREAM
    ctx.font = '600 16px Manrope, "Segoe UI", sans-serif'
    const caption = String(block.file?.name || 'image.jpg')
    ctx.fillText(caption.length > 36 ? `${caption.slice(0, 34)}…` : caption, block.x, block.y + block.height + 10)
  }

  const fileName = filesHubJpgFileName(now)
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((next) => (next ? resolve(next) : reject(new Error('Could not export files.'))), 'image/jpeg', 0.9)
  })
  triggerDownload(blob, fileName)
  return { ok: true, fileName, message: 'Files exported as JPG.' }
}
