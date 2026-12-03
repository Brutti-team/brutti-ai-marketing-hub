const KUING = 'Asia/Kuching'

export function isHttpUrl(value = '') {
  return /^https?:\/\//i.test(String(value).trim())
}

export function kuchingDateStamp(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: KUING,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function kuchingTimestamp(date = new Date()) {
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone: KUING,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date)
  return `${local.replace(' ', 'T')}+08:00`
}

function originalFor(item, catalogById, catalogByName) {
  if (!item) return null
  const byId = item.id != null && item.id !== '' ? catalogById.get(String(item.id)) : null
  if (byId) return byId
  const key = String(item.name || '').toLowerCase().replace(/[\s\u00a0]+/g, ' ').trim()
  return key ? catalogByName.get(key) || null : null
}

export function buildProductEditsPayload({ edits = [], deletedIds = [], catalog = [], now = new Date() } = {}) {
  const catalogById = new Map((catalog || []).filter((row) => row && row.id != null && row.id !== '').map((row) => [String(row.id), row]))
  const catalogByName = new Map((catalog || []).filter((row) => row && row.name).map((row) => [String(row.name).toLowerCase().replace(/[\s\u00a0]+/g, ' ').trim(), row]))

  const rows = (Array.isArray(edits) ? edits : []).map((item) => {
    const original = originalFor(item, catalogById, catalogByName)
    const row = {
      id: item?.id || '',
      originalName: original?.name || '',
      newName: item?.name || '',
      category: item?.category || '',
      material: item?.material || '',
      dimensions: item?.dimensions || '',
      notes: item?.notes || '',
    }
    const imageUrl = String(item?.imageUrl || '').trim()
    if (isHttpUrl(imageUrl)) row.imageUrl = imageUrl
    return row
  })

  const deleted = (Array.isArray(deletedIds) ? deletedIds : []).map((id) => String(id)).filter(Boolean)

  return {
    exportedAt: kuchingTimestamp(now),
    timeZone: KUING,
    source: 'brutti-product-references-v1',
    deletedIds: deleted,
    edits: rows,
  }
}

export function productEditsFileName(date = new Date()) {
  return `brutti-product-edits-${kuchingDateStamp(date)}.json`
}

export function downloadLocalProductEdits({ edits = [], deletedIds = [], catalog = [], now = new Date() } = {}) {
  const payload = buildProductEditsPayload({ edits, deletedIds, catalog, now })
  if (!payload.edits.length && !payload.deletedIds.length) {
    return { ok: false, payload, message: 'No local edits to export' }
  }
  const name = productEditsFileName(now)
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return { ok: true, payload, fileName: name, message: 'Edits exported' }
}

const PUBLIC_FIELDS = ['name', 'id', 'category', 'material', 'dimensions', 'notes']

function textValue(value) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim()
}

export function publicProductRecord(product = {}) {
  const row = {}
  for (const key of PUBLIC_FIELDS) row[key] = textValue(product?.[key])
  return row
}

export function productExportThumbnail(product = {}) {
  const extras = Array.isArray(product?.extraImageUrls) ? product.extraImageUrls : []
  const candidates = [product?.imageDataUrl, product?.imageUrl, product?.existingImageUrl, extras[0]]
  for (const raw of candidates) {
    const src = textValue(raw)
    if (!src) continue
    if (src.startsWith('data:image') || /^https?:\/\//i.test(src) || src.startsWith('/') || src.startsWith('.')) return src
  }
  return ''
}

export function productLibraryFileName(ext = 'md', date = new Date()) {
  return `brutti-product-library-${kuchingDateStamp(date)}.${ext}`
}

function kuchingLongDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: KUING,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export function buildProductLibraryMarkdown({ products = [], now = new Date() } = {}) {
  const rows = (Array.isArray(products) ? products : []).map(publicProductRecord)
  const lines = [
    '# Brutti Product Library',
    '',
    `Exported ${kuchingLongDate(now)} (${KUING})`,
    `${rows.length} product${rows.length === 1 ? '' : 's'}`,
    '',
  ]

  if (!rows.length) {
    lines.push('_No products match the current filters._', '')
    return `${lines.join('\n').trim()}\n`
  }

  const labels = [
    ['id', 'ID'],
    ['category', 'Category'],
    ['material', 'Material'],
    ['dimensions', 'Dimensions'],
    ['notes', 'Notes'],
  ]

  rows.forEach((row, index) => {
    if (index) lines.push('')
    lines.push(`## ${row.name || 'Untitled product'}`, '')
    for (const [key, label] of labels) {
      if (!row[key]) continue
      const value = row[key].includes('\n')
        ? `\n\n${row[key].split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n')}`
        : row[key]
      lines.push(`- **${label}:** ${value}`)
    }
  })

  lines.push('')
  return lines.join('\n')
}

function triggerDownload(content, fileName, mimeType) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function downloadProductLibraryMarkdown({ products = [], now = new Date() } = {}) {
  const rows = Array.isArray(products) ? products : []
  if (!rows.length) return { ok: false, fileName: '', message: 'No products to export' }
  const markdown = buildProductLibraryMarkdown({ products: rows, now })
  const fileName = productLibraryFileName('md', now)
  triggerDownload(`${markdown.endsWith('\n') ? markdown : `${markdown}\n`}`, fileName, 'text/markdown;charset=utf-8')
  return { ok: true, fileName, markdown, message: 'Markdown exported' }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildProductLibraryPrintHtml({ products = [], now = new Date() } = {}) {
  const rows = (Array.isArray(products) ? products : []).map((product) => ({
    ...publicProductRecord(product),
    thumbnail: productExportThumbnail(product),
  }))
  const fileName = productLibraryFileName('pdf', now)
  const cards = rows.length
    ? rows.map((row) => {
        const details = [
          ['ID', row.id],
          ['Category', row.category],
          ['Material', row.material],
          ['Dimensions', row.dimensions],
          ['Notes', row.notes],
        ].filter(([, value]) => value)
        const thumb = row.thumbnail
          ? `<img class="thumb" src="${escapeHtml(row.thumbnail)}" alt="">`
          : '<div class="thumb placeholder" aria-hidden="true"></div>'
        const fields = details.map(([label, value]) => `<div class="field"><span>${escapeHtml(label)}</span><p>${escapeHtml(value).replace(/\n/g, '<br>')}</p></div>`).join('')
        return `<article class="card">${thumb}<div class="copy"><h2>${escapeHtml(row.name || 'Untitled product')}</h2>${fields}</div></article>`
      }).join('')
    : '<p class="empty">No products match the current filters.</p>'

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(fileName.replace(/\.pdf$/, ''))}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700&family=Playfair+Display:wght@600;700&display=swap" />
  <style>
    @page { size: A4; margin: 16mm 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #161616; background: #fff; font: 500 12px/1.45 Manrope, "DM Sans", sans-serif; }
    header { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; border-bottom: 2px solid #161616; padding: 0 0 12px; margin: 0 0 18px; }
    header h1 { margin: 0; font: 700 26px/1.1 "Playfair Display", serif; letter-spacing: -0.03em; }
    header p { margin: 0; color: #5b5b5b; font-size: 11px; text-align: right; }
    .card { display: flex; gap: 16px; align-items: flex-start; padding: 14px 0; border-bottom: 1px solid #e6e1d6; break-inside: avoid; page-break-inside: avoid; }
    .thumb { width: 96px; height: 96px; flex: 0 0 96px; object-fit: cover; border-radius: 10px; background: #f4f1ea; }
    .thumb.placeholder { border: 1px solid #ece7dc; }
    .copy { min-width: 0; flex: 1 1 auto; }
    h2 { margin: 0 0 8px; font: 700 16px/1.2 "Playfair Display", serif; letter-spacing: -0.02em; }
    .field { display: grid; grid-template-columns: 92px 1fr; gap: 4px 12px; margin: 0 0 4px; }
    .field span { color: #6a6a6a; font-size: 10px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; padding-top: 2px; }
    .field p { margin: 0; white-space: pre-wrap; }
    .empty { color: #6a6a6a; }
  </style>
</head>
<body>
  <header>
    <h1>Brutti Product Library</h1>
    <p>${escapeHtml(kuchingLongDate(now))}<br>${rows.length} product${rows.length === 1 ? '' : 's'}</p>
  </header>
  ${cards}
</body>
</html>`
}

function waitForPrintImages(doc) {
  const images = [...(doc.images || [])]
  return Promise.all(images.map((image) => {
    if (image.complete) return Promise.resolve()
    return new Promise((resolve) => {
      image.addEventListener('load', resolve, { once: true })
      image.addEventListener('error', resolve, { once: true })
    })
  }))
}

export function printProductLibraryPdf({ products = [], now = new Date() } = {}) {
  const rows = Array.isArray(products) ? products : []
  if (!rows.length) return { ok: false, fileName: '', message: 'No products to export' }
  if (typeof document === 'undefined') return { ok: false, fileName: '', message: 'PDF export needs a browser window' }

  const fileName = productLibraryFileName('pdf', now)
  const html = buildProductLibraryPrintHtml({ products: rows, now })
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('title', 'Product library PDF export')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  if (!doc) {
    frame.remove()
    return { ok: false, fileName, message: 'PDF export needs a browser window' }
  }
  doc.open()
  doc.write(html)
  doc.close()

  const win = frame.contentWindow
  const cleanup = () => {
    window.setTimeout(() => frame.remove(), 400)
  }
  const trigger = async () => {
    try {
      await Promise.race([
        waitForPrintImages(doc),
        new Promise((resolve) => window.setTimeout(resolve, 1500)),
      ])
      win?.addEventListener('afterprint', cleanup, { once: true })
      win?.focus()
      win?.print()
    } catch {
      cleanup()
    }
  }
  if (doc.readyState === 'complete') trigger()
  else win?.addEventListener('load', trigger, { once: true })

  return { ok: true, fileName, message: 'PDF export opened' }
}
