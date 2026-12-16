// Export slide (BD-89): draws the 5 slides on a canvas (1920x1080, 16:9) and puts each one
// full-bleed on a 16:9 PowerPoint slide (.pptx). Loaded only when the Export slide button is
// clicked (dynamic import), so pptxgenjs never slows the first load.
import { SLIDE_FOOTER, labelIndexes } from './exportSlidesModel.js'

const W = 1920
const H = 1080
const MINT = '#A8E6CF'
const INK = '#0B0B0B'
const CREAM = '#f4f1ea'
const SANS = "Manrope, 'DM Sans', 'Segoe UI', Arial, sans-serif"
const SERIF = "'Playfair Display', Georgia, serif"
const font = (weight, size, family = SANS) => `${weight} ${size}px ${family}`

function loadImage(src, { cors = false, timeout = 9000 } = {}) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return }
    const img = new Image()
    if (cors) img.crossOrigin = 'anonymous'
    const timer = setTimeout(() => resolve(null), timeout)
    img.onload = () => { clearTimeout(timer); resolve(img) }
    img.onerror = () => { clearTimeout(timer); resolve(null) }
    img.src = src
  })
}

// Fetch as a blob (cache: no-store) so dashboard <img> tags that already loaded
// the same URL without CORS cannot taint the slide canvas. That taint is what
// turned Export slide into "Cuba lagi" / "Try again" (Michelle, 16 Dec 2026).
async function loadRaster(src, { timeout = 9000 } = {}) {
  if (!src) return null
  if (/^(data:|blob:)/i.test(src)) return loadImage(src, { timeout })
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeout)
    const response = await fetch(src, { mode: 'cors', cache: 'no-store', credentials: 'omit', signal: ctrl.signal })
    clearTimeout(timer)
    if (!response.ok) return null
    const blob = await response.blob()
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(blob) } catch { /* use object URL */ }
    }
    const url = URL.createObjectURL(blob)
    const img = await loadImage(url, { timeout })
    URL.revokeObjectURL(url)
    return img
  } catch {
    return null
  }
}

async function loadLogo(base) {
  try {
    const response = await fetch(`${base}icons/brutti-official-logo.svg`)
    if (!response.ok) return null
    const svg = (await response.text()).replace(/<rect[^>]*\/>/, '').replace(/fill="#000"/g, `fill="${MINT}"`)
    return await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
  } catch { return null }
}

async function ensureFonts() {
  if (!document.fonts?.load) return
  const wanted = ['500 24px Manrope', '600 24px Manrope', '700 24px Manrope', '800 24px Manrope', '700 80px "Playfair Display"']
  await Promise.race([
    Promise.all(wanted.map((spec) => document.fonts.load(spec, 'Brutti 0123456789').catch(() => null))),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ])
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Text with letter spacing, drawn letter by letter so it works in every browser.
function spaced(ctx, text, x, y, tracking, align = 'left') {
  const chars = [...text]
  const widths = chars.map((c) => ctx.measureText(c).width)
  const total = widths.reduce((t, w) => t + w + tracking, -tracking)
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  const keep = ctx.textAlign
  ctx.textAlign = 'left'
  chars.forEach((c, i) => { ctx.fillText(c, cursor, y); cursor += widths[i] + tracking })
  ctx.textAlign = keep
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let cut = text.length
  while (cut > 1 && ctx.measureText(`${text.slice(0, cut).trimEnd()}…`).width > maxWidth) cut -= 1
  return `${text.slice(0, cut).trimEnd()}…`
}

function wrapWords(ctx, text, maxWidth) {
  const lines = []
  let line = ''
  text.split(' ').forEach((word) => {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = word } else line = next
  })
  if (line) lines.push(line)
  return lines
}

// Rich text (normal and bold runs) wrapped to a width. Returns the lines for drawing and counting.
function richLines(ctx, runs, maxWidth, size) {
  const words = []
  runs.forEach((run) => run.t.split(/(\s+)/).forEach((piece) => { if (piece) words.push({ t: piece, b: Boolean(run.b) }) }))
  const lines = [[]]
  let width = 0
  words.forEach((word) => {
    ctx.font = font(word.b ? 800 : 500, size)
    const w = ctx.measureText(word.t).width
    const blank = !word.t.trim()
    if (!blank && width + w > maxWidth && lines[lines.length - 1].length) { lines.push([]); width = 0 }
    if (blank && !lines[lines.length - 1].length) return
    lines[lines.length - 1].push({ ...word, w })
    width += w
  })
  return lines
}

function background(ctx) {
  ctx.fillStyle = '#0c110e'
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.translate(W * 0.85, -H * 0.1)
  ctx.scale(1200 / 700, 1)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 700)
  g.addColorStop(0, '#1d3328'); g.addColorStop(0.45, '#121a16'); g.addColorStop(1, '#0c110e')
  ctx.fillStyle = g
  ctx.fillRect(-W, -H, W * 3, H * 3)
  ctx.restore()
}

function footer(ctx, a) {
  if (a.logo) ctx.drawImage(a.logo, 96, 1000, 40, 40)
  ctx.fillStyle = '#8fa399'
  ctx.font = font(600, 20)
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
  ctx.fillText(SLIDE_FOOTER, 148, 1020)
}

function eyebrow(ctx, text, x, y, align = 'left') {
  ctx.fillStyle = MINT; ctx.font = font(800, 22); ctx.textBaseline = 'middle'
  spaced(ctx, text.toUpperCase(), x, y, 22 * 0.18, align)
}

function card(ctx, x, y, w, h) {
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 28)
  ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fill()
  ctx.strokeStyle = 'rgba(168,230,207,.18)'; ctx.lineWidth = 1; ctx.stroke()
}

function platformIcon(a, id) { return id === 'instagram' ? a.igIcon : a.fbIcon }

function drawCover(ctx, m, a) {
  background(ctx)
  if (a.logo) { ctx.globalAlpha = 0.1; ctx.drawImage(a.logo, 1180, 120, 900, 900); ctx.globalAlpha = 1 }
  const logoX = 96
  const logoSize = 210
  let y = 156
  if (a.logo) ctx.drawImage(a.logo, logoX, y, logoSize, logoSize)
  const logoCx = logoX + logoSize / 2
  const logoCy = y + logoSize / 2
  ctx.beginPath()
  ctx.arc(logoCx, logoCy, 64, 0, Math.PI * 2)
  ctx.fillStyle = '#0c110e'
  ctx.fill()
  ctx.fillStyle = MINT
  ctx.font = font(700, 34, SERIF)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('Brutti', logoCx, logoCy)
  y += logoSize + 36
  ctx.fillStyle = CREAM; ctx.font = font(700, 128, SERIF); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'
  ctx.fillText('Marketing', 96, y + 64)
  ctx.fillText('Report', 96, y + 192)
  y += 256 + 36
  let x = 96
  m.cover.platforms.forEach((id, index) => {
    if (index) {
      ctx.fillStyle = '#5d7167'; ctx.font = font(700, 40); ctx.fillText('&', x + 22, y + 26)
      x += ctx.measureText('&').width + 44
    }
    const icon = platformIcon(a, id)
    if (icon) ctx.drawImage(icon, x, y, 52, 52)
    ctx.fillStyle = CREAM; ctx.font = font(700, 40)
    const name = id === 'instagram' ? 'Instagram' : 'Facebook'
    ctx.fillText(name, x + 52 + 14, y + 26)
    x += 52 + 14 + ctx.measureText(name).width
  })
  y += 52 + 36
  ctx.font = font(800, 32)
  const pillW = ctx.measureText(m.cover.period).width + 64
  roundRect(ctx, 96, y, pillW, 76, 38); ctx.fillStyle = MINT; ctx.fill()
  ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.fillText(m.cover.period, 96 + 32, y + 38)
  footer(ctx, a)
}

function drawKpis(ctx, m, a) {
  background(ctx)
  const cx = W / 2
  const rowCount = m.rows.length
  const tableH = 66 + rowCount * 88 + 2
  const total = 30 + 14 + 80 + 44 + 322 + 36 + tableH
  let y = 72 + (936 - total) / 2
  eyebrow(ctx, 'Performance summary', cx, y + 15, 'center')
  y += 30 + 14
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 76, SERIF)
  const title = 'Key figures '
  const period = `· ${m.periodTitle}`
  ctx.fillStyle = CREAM
  const titleW = ctx.measureText(title).width
  ctx.fillStyle = MINT
  const periodW = ctx.measureText(period).width
  const titleX = cx - (titleW + periodW) / 2
  ctx.textAlign = 'left'
  ctx.fillStyle = CREAM
  ctx.fillText(title, titleX, y + 40)
  ctx.fillStyle = MINT
  ctx.fillText(period, titleX + titleW, y + 40)
  y += 80 + 44
  const cw = (1728 - 96) / 5
  m.kpis.forEach((k, i) => {
    const x = 96 + i * (cw + 24)
    const mid = x + cw / 2
    roundRect(ctx, x, y, cw, 322, 28); ctx.fillStyle = k.tone; ctx.fill()
    let cy = y + 34
    ctx.textAlign = 'center'
    ctx.fillStyle = '#3e4641'; ctx.font = font(800, 26); ctx.fillText(k.label, mid, cy + 18)
    cy += 36 + 14
    ctx.fillStyle = '#18201b'; ctx.font = font(800, 84); ctx.textBaseline = 'middle'
    spaced(ctx, k.value, mid, cy + 42, -2.5, 'center')
    cy += 84 + 14
    ctx.font = font(800, 28); ctx.fillStyle = k.delta === null ? '#6a716c' : k.up ? '#1d7a4c' : '#b3412b'
    ctx.textAlign = 'center'
    ctx.fillText(k.delta === null ? 'No comparison' : k.delta, mid, cy + 19)
    cy += 38 + 14
    ctx.font = font(600, 21); ctx.fillStyle = '#5d655f'
    wrapWords(ctx, k.note, cw - 48).forEach((line, li) => ctx.fillText(line, mid, cy + 14 + li * 28.7))
  })
  y += 322 + 36
  card(ctx, 96, y, 1728, tableH)
  const edges = [132, 132 + 473.2, 132 + 473.2 + 295.7, 132 + 473.2 + 2 * 295.7, 132 + 473.2 + 3 * 295.7, 1788]
  const colMid = (i) => (edges[i] + edges[i + 1]) / 2
  const platformMid = colMid(0)
  ctx.fillStyle = MINT; ctx.font = font(800, 22); ctx.textBaseline = 'middle'
  spaced(ctx, 'PLATFORM', platformMid, y + 33, 22 * 0.12, 'center')
  ;['POSTS', 'VIEWS', 'REACH', 'INTERACTIONS'].forEach((label, i) => spaced(ctx, label, colMid(i + 1), y + 33, 22 * 0.12, 'center'))
  m.rows.forEach((row, i) => {
    const ry = y + 66 + i * 88
    ctx.fillStyle = 'rgba(168,230,207,.14)'; ctx.fillRect(97, ry, 1726, 1)
    ctx.font = font(700, 32)
    const nameW = ctx.measureText(row.name).width
    const groupW = 44 + 16 + nameW
    const gx = platformMid - groupW / 2
    const icon = platformIcon(a, row.id)
    if (icon) ctx.drawImage(icon, gx, ry + 22, 44, 44)
    ctx.fillStyle = CREAM; ctx.textAlign = 'left'; ctx.fillText(row.name, gx + 44 + 16, ry + 45)
    ctx.textAlign = 'center'
    ;[row.posts, row.views, row.reach].forEach((v, c) => ctx.fillText(v, colMid(c + 1), ry + 45))
    if (row.share) {
      ctx.font = font(700, 32)
      const interW = ctx.measureText(row.inter).width
      ctx.font = font(700, 22)
      const shareW = ctx.measureText(row.share).width
      const pairX = colMid(4) - (interW + 8 + shareW) / 2
      ctx.font = font(700, 32); ctx.fillStyle = CREAM; ctx.textAlign = 'left'
      ctx.fillText(row.inter, pairX, ry + 45)
      ctx.font = font(700, 22); ctx.fillStyle = '#8fa399'
      ctx.fillText(row.share, pairX + interW + 8, ry + 47)
    } else {
      ctx.fillStyle = CREAM; ctx.font = font(700, 32); ctx.textAlign = 'center'
      ctx.fillText(row.inter, colMid(4), ry + 45)
    }
    ctx.textAlign = 'left'
  })
  footer(ctx, a)
}

function drawChart(ctx, m, a) {
  background(ctx)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  eyebrow(ctx, 'Chart', W / 2, 71, 'center')
  ctx.fillStyle = CREAM; ctx.font = font(700, 76, SERIF); ctx.textAlign = 'center'
  ctx.fillText('Interactions', W / 2, 138)
  // centred legend: coloured line, name, total
  ctx.font = font(800, 30)
  const items = m.chart.series.map((line) => {
    const name = ctx.measureText(line.name).width
    const num = ctx.measureText(String(line.total.toLocaleString('en-MY'))).width
    return { line, name, num, width: 54 + 14 + name + 14 + num }
  })
  const gap = 48
  const sum = items.reduce((t, it) => t + it.width, 0) + gap * (items.length - 1)
  let x = W / 2 - sum / 2
  ctx.textAlign = 'left'
  items.forEach((it) => {
    roundRect(ctx, x, 216, 54, 8, 4); ctx.fillStyle = it.line.color; ctx.fill()
    ctx.fillStyle = CREAM; ctx.fillText(it.line.name, x + 54 + 14, 220)
    ctx.fillStyle = MINT; ctx.fillText(it.line.total.toLocaleString('en-MY'), x + 54 + 14 + it.name + 14, 220)
    x += it.width + gap
  })
  // chart card
  const chartH = 680
  card(ctx, 96, 271, 1728, 305 + chartH - 271)
  const cx = 117; const cy = 296; const cw = 1696
  const pad = { l: 70, r: 40, t: 50, b: 60 }
  const labels = m.chart.labels
  const n = labels.length
  const top = m.chart.top || 1
  const px = (i) => cx + pad.l + (n <= 1 ? (cw - pad.l - pad.r) / 2 : (i * (cw - pad.l - pad.r)) / (n - 1))
  const py = (v) => cy + pad.t + (chartH - pad.t - pad.b) * (1 - v / top)
  ctx.font = font(600, 22); ctx.textBaseline = 'middle'
  m.chart.ticks.forEach((t) => {
    ctx.strokeStyle = t ? '#3a4a41' : '#5d7167'; ctx.lineWidth = 1.5
    ctx.setLineDash(t ? [6, 8] : []); ctx.beginPath(); ctx.moveTo(cx + pad.l, py(t)); ctx.lineTo(cx + cw - pad.r, py(t)); ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#b8c7bf'; ctx.textAlign = 'right'; ctx.fillText(Number(t).toLocaleString('en-MY'), cx + pad.l - 16, py(t))
  })
  ctx.font = font(600, 21); ctx.textAlign = 'center'; ctx.fillStyle = '#b8c7bf'
  labelIndexes(n, cw - pad.l - pad.r).forEach((i) => ctx.fillText(labels[i], px(i), cy + chartH - 18 - 3))
  m.chart.series.forEach((line) => {
    if (!line.values.length) return
    ctx.beginPath(); ctx.moveTo(px(0), py(line.values[0]))
    line.values.forEach((v, i) => ctx.lineTo(px(i), py(v)))
    ctx.lineTo(px(n - 1), py(0)); ctx.lineTo(px(0), py(0)); ctx.closePath()
    ctx.globalAlpha = 0.1; ctx.fillStyle = line.color; ctx.fill(); ctx.globalAlpha = 1
    ctx.beginPath(); line.values.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))))
    ctx.strokeStyle = line.color; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke()
    if (n <= 40) {
      line.values.forEach((v, i) => {
        ctx.beginPath(); ctx.arc(px(i), py(v), 6, 0, Math.PI * 2)
        ctx.fillStyle = '#121a16'; ctx.fill(); ctx.strokeStyle = line.color; ctx.lineWidth = 3.5; ctx.stroke()
      })
    }
  })
  footer(ctx, a)
}

function drawTops(ctx, m, a) {
  background(ctx)
  const cx = W / 2
  let y = 72
  eyebrow(ctx, 'Top posting by month', cx, y + 15, 'center')
  y += 30 + 14
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 76, SERIF)
  const title = 'Top posts '
  const period = `· ${m.tops.monthTitle}`
  ctx.fillStyle = CREAM
  const titleW = ctx.measureText(title).width
  ctx.fillStyle = MINT
  const periodW = ctx.measureText(period).width
  const titleX = cx - (titleW + periodW) / 2
  ctx.textAlign = 'left'
  ctx.fillStyle = CREAM
  ctx.fillText(title, titleX, y + 40)
  ctx.fillStyle = MINT
  ctx.fillText(period, titleX + titleW, y + 40)
  y += 80 + 8
  ctx.font = font(600, 26); ctx.fillStyle = '#b8c7bf'; ctx.textAlign = 'center'
  ctx.fillText('Ranked by interactions, highest first', cx, y + 18)
  y += 36 + 30
  const items = m.tops.items
  if (!items.length) {
    card(ctx, 96, y, 1728, 150)
    ctx.fillStyle = '#b8c7bf'; ctx.font = font(600, 30); ctx.textAlign = 'center'
    ctx.fillText('No posts in this period.', cx, y + 75)
    footer(ctx, a); return
  }
  const rowH = 155
  card(ctx, 96, y, 1728, 66 + items.length * rowH + 1)
  const viewsMid = 1293
  const reachMid = 1483
  const interMid = 1683
  const postMid = 760
  ctx.fillStyle = MINT; ctx.font = font(800, 22)
  spaced(ctx, 'POST', postMid, y + 33, 22 * 0.12, 'center')
  spaced(ctx, 'VIEWS', viewsMid, y + 33, 22 * 0.12, 'center')
  spaced(ctx, 'REACH', reachMid, y + 33, 22 * 0.12, 'center')
  spaced(ctx, 'INTERACTIONS', interMid, y + 33, 22 * 0.12, 'center')
  items.forEach((it, i) => {
    const ry = y + 66 + i * rowH
    ctx.fillStyle = 'rgba(168,230,207,.14)'; ctx.fillRect(97, ry, 1726, 1)
    const mid = ry + 18 + 59
    ctx.beginPath(); ctx.arc(156, mid, 28, 0, Math.PI * 2); ctx.fillStyle = MINT; ctx.fill()
    ctx.fillStyle = INK; ctx.font = font(800, 28); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(String(it.rank), 156, mid)
    const tx = 202; const ty = ry + 19
    ctx.save(); roundRect(ctx, tx, ty, 118, 118, 20); ctx.clip()
    const thumb = a.thumbs[i]
    if (thumb) {
      const s = Math.max(118 / thumb.width, 118 / thumb.height)
      ctx.drawImage(thumb, tx + (118 - thumb.width * s) / 2, ty + (118 - thumb.height * s) / 2, thumb.width * s, thumb.height * s)
    } else { ctx.fillStyle = '#26352d'; ctx.fillRect(tx, ty, 118, 118) }
    ctx.restore()
    const icon = platformIcon(a, it.platform)
    if (icon) {
      ctx.save(); ctx.beginPath(); ctx.arc(tx + 86 + 21, ty + 86 + 21, 21, 0, Math.PI * 2); ctx.clip()
      ctx.drawImage(icon, tx + 86, ty + 86, 42, 42); ctx.restore()
      ctx.beginPath(); ctx.arc(tx + 86 + 21, ty + 86 + 21, 22.5, 0, Math.PI * 2); ctx.strokeStyle = '#121a16'; ctx.lineWidth = 3; ctx.stroke()
    }
    ctx.textAlign = 'left'
    ctx.fillStyle = CREAM; ctx.font = font(700, 32)
    ctx.fillText(fitText(ctx, it.title, 852), 346, mid - 20)
    ctx.fillStyle = '#9fb3a8'; ctx.font = font(600, 24); ctx.fillText(fitText(ctx, it.meta, 852), 346, mid + 22)
    ctx.textAlign = 'center'; ctx.fillStyle = CREAM; ctx.font = font(700, 36)
    ctx.fillText(it.views, viewsMid, mid); ctx.fillText(it.reach, reachMid, mid)
    ctx.fillStyle = MINT; ctx.font = font(700, 40); ctx.fillText(it.inter, interMid, mid)
    ctx.textAlign = 'left'
  })
  footer(ctx, a)
}

function drawNotes(ctx, m, a) {
  background(ctx)
  const cx = W / 2
  eyebrow(ctx, 'Brief notes', cx, 98 + 15, 'center')
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillStyle = CREAM; ctx.font = font(700, 76, SERIF)
  ctx.fillText('What stood out', cx, 98 + 30 + 14 + 40)
  if (a.logo) ctx.drawImage(a.logo, 1824 - 150, 72, 150, 150)
  let y = 262
  m.notes.forEach((note, i) => {
    const lines = richLines(ctx, note.body, 1552, 29)
    const h = Math.max(76 + 68, 68 + 49 + 10 + lines.length * 40.6)
    card(ctx, 96, y, 1728, h)
    ctx.beginPath(); ctx.arc(96 + 38 + 38, y + 34 + 38, 38, 0, Math.PI * 2); ctx.fillStyle = MINT; ctx.fill()
    ctx.fillStyle = INK; ctx.font = font(800, 36); ctx.textAlign = 'center'; ctx.fillText(String(i + 1), 96 + 76, y + 34 + 39); ctx.textAlign = 'left'
    const tx = 96 + 38 + 76 + 24
    ctx.fillStyle = CREAM; ctx.font = font(800, 36); ctx.fillText(note.title, tx, y + 34 + 24)
    lines.forEach((line, li) => {
      let x = tx
      line.forEach((word) => {
        ctx.font = font(word.b ? 800 : 500, 29); ctx.fillStyle = word.b ? '#ffffff' : '#d7e0da'
        ctx.fillText(word.t, x, y + 34 + 49 + 10 + 20 + li * 40.6); x += word.w
      })
    })
    y += h + 24
  })
  ctx.fillStyle = '#8fa399'; ctx.font = font(600, 22); ctx.textAlign = 'left'
  ctx.fillText(m.footnote, 96, y - 24 + 30 + 11)
  footer(ctx, a)
}

// Downloads a Blob as a file. Called inside the button's click, so iPhone Safari
// (and iPad) accept it as a user action; the link is also added to the page first.
export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  window.setTimeout(() => { link.remove(); URL.revokeObjectURL(url) }, 4000)
}

// Puts the 5 rendered slide images full-bleed on 16:9 PowerPoint slides (13.333 x 7.5 in).
export async function buildSlidesPptx(images, { PptxGenJS } = {}) {
  const Lib = PptxGenJS || (await import('pptxgenjs')).default
  const pptx = new Lib()
  pptx.defineLayout({ name: 'BD89_16x9', width: 13.333, height: 7.5 })
  pptx.layout = 'BD89_16x9'
  pptx.title = 'Brutti Marketing Report'
  pptx.author = 'Brutti AI Marketing Hub'
  images.forEach((data) => {
    const slide = pptx.addSlide()
    slide.addImage({ data, x: 0, y: 0, w: 13.333, h: 7.5 })
  })
  return pptx
}

function renderSlideImages(canvas, ctx, model, assets) {
  const images = []
  for (const draw of [drawCover, drawKpis, drawChart, drawTops, drawNotes]) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.setLineDash([])
    draw(ctx, model, assets)
    try {
      images.push(canvas.toDataURL('image/jpeg', 0.93))
    } catch {
      return null
    }
  }
  return images
}

export async function renderSlideJpegs(model, { base = '/', onProgress } = {}) {
  await ensureFonts()
  onProgress?.('Preparing slides…')
  const [logo, fbIcon, igIcon] = await Promise.all([
    loadLogo(base),
    loadRaster(`${base}icons/facebook-logo.png`),
    loadRaster(`${base}icons/instagram-logo.png`),
  ])
  const thumbs = await Promise.all(model.tops.items.map((it) => loadRaster(it.thumbnailUrl)))
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')
  let images = renderSlideImages(canvas, ctx, model, { logo, fbIcon, igIcon, thumbs })
  if (!images) images = renderSlideImages(canvas, ctx, model, { logo, fbIcon, igIcon, thumbs: [] })
  if (!images) throw new Error('Export slide could not render')
  return images
}

export async function exportSlidesPptx(model, { base = '/', onProgress } = {}) {
  const libPromise = import('pptxgenjs')
  const images = await renderSlideJpegs(model, { base, onProgress })
  const mod = await libPromise
  const PptxGenJS = mod?.default || mod
  const pptx = await buildSlidesPptx(images, { PptxGenJS })
  const blob = await pptx.write({ outputType: 'blob' })
  return { blob, fileName: model.fileName }
}
