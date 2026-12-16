import { isHubFolder, listHubExportRows, normalizeParentId } from './hubFilesStore.js'

const PAGE_W = 595
const PAGE_H = 842
const MARGIN = 54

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

export function filesHubPdfFileName(now = new Date()) {
  return `brutti-files-${kuchingDateStamp(now)}.pdf`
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

function pdfLiteral(value) {
  const safe = String(value || '')
    .replace(/[^\x20-\x7E]/g, (ch) => (ch === '\u2013' || ch === '\u2014' ? '-' : '?'))
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
  return `(${safe})`
}

function ascii(text) {
  return new TextEncoder().encode(text)
}

function indexOfBytes(haystack, needle) {
  outer: for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer
    }
    return i
  }
  return -1
}

function concat(parts) {
  const size = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function fitBox(width, height, maxW, maxH) {
  const scale = Math.min(maxW / Math.max(1, width), maxH / Math.max(1, height), 1)
  return {
    width: Math.max(1, width * scale),
    height: Math.max(1, height * scale),
  }
}

export function buildFilesHubPdfBytes({
  title = 'Brutti Files',
  dateLine = '',
  summary = '',
  sections = [],
} = {}) {
  const pages = []
  pages.push({
    kind: 'cover',
    title,
    dateLine,
    summary,
  })
  for (const section of sections) {
    const files = Array.isArray(section.files) ? section.files : []
    if (!files.length) {
      pages.push({ kind: 'folder', title: section.title || 'Folder', empty: true })
      continue
    }
    files.forEach((file, index) => {
      pages.push({
        kind: 'image',
        title: section.title || 'Files',
        caption: file.name || 'image.webp',
        jpeg: file.jpeg,
        width: Number(file.width) || 1,
        height: Number(file.height) || 1,
        index: index + 1,
        total: files.length,
      })
    })
  }

  const objects = [null]
  const parts = [ascii('%PDF-1.4\n')]

  const addObject = (body) => {
    const id = objects.length
    const bytes = concat([ascii(`${id} 0 obj\n`), body])
    objects.push(bytes)
    parts.push(bytes)
    return id
  }

  const fontId = addObject(ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'))
  const imageIds = []
  for (const page of pages) {
    if (page.kind !== 'image' || !page.jpeg?.length) {
      imageIds.push(0)
      continue
    }
    const jpeg = page.jpeg instanceof Uint8Array ? page.jpeg : new Uint8Array(page.jpeg)
    const header = ascii(`<< /Type /XObject /Subtype /Image /Width ${Math.round(page.width)} /Height ${Math.round(page.height)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`)
    const tail = ascii('\nendstream\nendobj\n')
    imageIds.push(addObject(concat([header, jpeg, tail])))
  }

  const pageIds = []
  pages.forEach((page, index) => {
    const commands = []
    commands.push('BT')
    if (page.kind === 'cover') {
      commands.push('/F1 28 Tf 0 0 0 rg')
      commands.push(`72 760 Td ${pdfLiteral(page.title)} Tj`)
      commands.push('/F1 12 Tf')
      if (page.dateLine) commands.push(`0 -28 Td ${pdfLiteral(page.dateLine)} Tj`)
      if (page.summary) commands.push(`0 -18 Td ${pdfLiteral(page.summary)} Tj`)
    } else {
      commands.push('/F1 16 Tf 0 0 0 rg')
      commands.push(`54 780 Td ${pdfLiteral(page.title)} Tj`)
      commands.push('/F1 10 Tf')
      const line = page.empty
        ? 'This folder is empty.'
        : `${page.caption || ''}  (${page.index}/${page.total})`
      commands.push(`0 -16 Td ${pdfLiteral(line)} Tj`)
    }
    commands.push('ET')
    if (page.kind === 'image' && imageIds[index]) {
      const box = fitBox(page.width, page.height, PAGE_W - MARGIN * 2, 680)
      const x = (PAGE_W - box.width) / 2
      const y = 72
      commands.push('q')
      commands.push(`${box.width.toFixed(2)} 0 0 ${box.height.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm`)
      commands.push(`/Im${index} Do`)
      commands.push('Q')
    }
    const stream = ascii(commands.join('\n'))
    const contentId = addObject(concat([
      ascii(`<< /Length ${stream.length} >>\nstream\n`),
      stream,
      ascii('\nendstream\nendobj\n'),
    ]))
    const resources = imageIds[index]
      ? `<< /Font << /F1 ${fontId} 0 R >> /XObject << /Im${index} ${imageIds[index]} 0 R >> >>`
      : `<< /Font << /F1 ${fontId} 0 R >> >>`
    pageIds.push(addObject(ascii(`<< /Type /Page /Parent PAGES 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources ${resources} /Contents ${contentId} 0 R >>\nendobj\n`)))
  })

  const kids = pageIds.map((id) => `${id} 0 R`).join(' ')
  const pagesId = addObject(ascii(`<< /Type /Pages /Kids [ ${kids} ] /Count ${pageIds.length} >>\nendobj\n`))
  const catalogId = addObject(ascii(`<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`))

  const marker = ascii('PAGES 0 R')
  const replacement = ascii(`${pagesId} 0 R`.padEnd(9, ' '))
  const rewritten = parts.map((part, index) => {
    if (index === 0) return part
    const at = indexOfBytes(part, marker)
    if (at < 0) return part
    const next = new Uint8Array(part)
    next.set(replacement, at)
    return next
  })

  let position = 0
  const out = []
  const xref = [0]
  rewritten.forEach((part, index) => {
    if (index > 0) xref.push(position)
    out.push(part)
    position += part.length
  })

  const xrefStart = position
  const lines = ['xref', `0 ${rewritten.length}`, '0000000000 65535 f ']
  for (let i = 1; i < rewritten.length; i += 1) {
    lines.push(`${String(xref[i]).padStart(10, '0')} 00000 n `)
  }
  lines.push('trailer', `<< /Size ${rewritten.length} /Root ${catalogId} 0 R >>`, 'startxref', String(xrefStart), '%%EOF', '')
  out.push(ascii(lines.join('\n')))
  return concat(out)
}

async function blobToJpeg(blob, maxSide = 1400) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    throw new Error('PDF export needs a browser window')
  }
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height, 1))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  const jpeg = await new Promise((resolve, reject) => {
    canvas.toBlob((next) => (next ? resolve(next) : reject(new Error('Could not export files.'))), 'image/jpeg', 0.82)
  })
  const buffer = new Uint8Array(await jpeg.arrayBuffer())
  return { jpeg: buffer, width, height }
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

export async function exportFilesHubPdf({ now = new Date() } = {}) {
  const rows = await listHubExportRows()
  const plan = buildFilesHubExportPlan(rows)
  if (!plan.folderCount && !plan.fileCount) {
    return { ok: false, fileName: '', message: 'No files to export.' }
  }
  if (typeof document === 'undefined') {
    return { ok: false, fileName: '', message: 'PDF export needs a browser window' }
  }

  const sections = []
  for (const section of plan.sections) {
    const files = []
    for (const file of section.files) {
      if (!file.blob) continue
      try {
        const jpeg = await blobToJpeg(file.blob)
        files.push({ name: file.name || 'image.webp', ...jpeg })
      } catch {
        files.push({ name: file.name || 'image.webp' })
      }
    }
    sections.push({ title: section.title, files })
  }

  const fileName = filesHubPdfFileName(now)
  const bytes = buildFilesHubPdfBytes({
    title: 'Brutti Files',
    dateLine: kuchingLongDate(now),
    summary: `${plan.folderCount} folder${plan.folderCount === 1 ? '' : 's'} · ${plan.fileCount} image${plan.fileCount === 1 ? '' : 's'}`,
    sections,
  })
  triggerDownload(new Blob([bytes], { type: 'application/pdf' }), fileName)
  return { ok: true, fileName, message: 'Files exported as PDF.', bytes }
}
