// Template captions built from the PR 239 Brutti style bank.
// Gemini is not used here. Captions follow casual Sabah BM (mau, sudah, ndak, nda)
// and never dah / nak / tak / mahu. The word mija is kept as a Brutti term.

import { notesToPlainText } from './notesChecklist.js'
import { bruttiCaptionStyle, styleHookOpeners } from './bruttiCaptionStyle.js'
import { captionDisplayName, isBlankField, productDetails } from './bmCaptionGenerator.js'
import { bruttiFbCaptionPlaybook, sanitizePlaybookCaption, stripColourCodes } from './bruttiFbCaptionPlaybook.js'

export const RECENT_CAPTIONS_KEY = 'brutti-caption-recent-v1'
const RECENT_LIMIT = 10
const EMOJI = (bruttiCaptionStyle.emoji?.common || ['✨', '😍', '🤭', '😆']).slice(0, 6)

function clean(value = '') {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function readField(value) {
  const text = clean(notesToPlainText(value))
  return isBlankField(text) ? '' : text
}

function finish(text) {
  const value = clean(text)
  if (!value) return ''
  if (/[.!?…~]$/.test(value) || /\p{Extended_Pictographic}$/u.test(value)) return value
  return `${value}.`
}

function fingerprint(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function readRecentCaptions(store) {
  const storage = store || (typeof window !== 'undefined' ? window.localStorage : null)
  if (!storage?.getItem) return []
  try {
    const value = JSON.parse(storage.getItem(RECENT_CAPTIONS_KEY) || '[]')
    return Array.isArray(value) ? value.map(String).filter(Boolean) : []
  } catch {
    return []
  }
}

export function rememberCaption(value, store) {
  const next = [value, ...readRecentCaptions(store).filter((item) => item !== value)].slice(0, RECENT_LIMIT)
  const storage = store || (typeof window !== 'undefined' ? window.localStorage : null)
  if (storage?.setItem) {
    try { storage.setItem(RECENT_CAPTIONS_KEY, JSON.stringify(next)) } catch { /* quota — skip remember, do not wipe */ }
  }
  return next
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick(rng, list) {
  const pool = (list || []).filter(Boolean)
  if (!pool.length) return ''
  return pool[Math.floor(rng() * pool.length)]
}

function emoji(rng) {
  return pick(rng, EMOJI)
}

// Never put price, RM amounts, or English checklist labels into a caption sentence.
export function stripPriceAndLabels(value = '') {
  let text = String(value ?? '')
  text = text.replace(/\bproduct details:\s*/gi, '')
  text = text.replace(/\b(?:price|harga)\s*starts\s+from\b[^,;.]*/gi, '')
  text = text.replace(/\b(?:price|harga)\s*:\s*[^,;.]+/gi, '')
  text = text.replace(/\bRM\s*\d[\d,]*(?:\.\d+)?(?:\s*only)?/gi, '')
  text = text.replace(/\b(?:dimensions|materials?\s*(?:&\s*finishing)?|finishing|size)\s*:\s*/gi, '')
  text = text.replace(/\bbermula(?:\s+dari)?\s*/gi, '')
  text = text.replace(/(?:^|[,\s])only\b/gi, ' ')
  text = text.replace(/[ ]{2,}/g, ' ').replace(/^[.,;:\s]+|[.,;:\s]+$/g, '').trim()
  return text
}

export function pieceKind(name = '', category = '') {
  const text = `${name} ${category}`.toLowerCase()
  if (/\bmija\b|\bmeja\b|\btable\b/.test(text)) return 'table'
  if (/kiosk|gerai|stall|booth/.test(text)) return 'kiosk'
  if (/wardrobe|almari|closet/.test(text)) return 'wardrobe'
  if (/cart|trolley|\bkereta\b/.test(text)) return 'cart'
  if (/crate|kotak|\bbox\b/.test(text)) return 'crate'
  if (/console/.test(text)) return 'console'
  if (/rack|rak|shelv|storage|shoe|cloth rack/.test(text)) return 'rack'
  if (/display|papar/.test(text)) return 'display'
  return 'general'
}

const CATEGORY_LINES = {
  rack: [
    'Ngam untuk susun barang, setiap piece ada tempat.',
    'Rak ni kasi ruang nampak lagi kemas.',
    'Senang mau susun, senang mau tinguk balik.',
    'Barang sudah ada tempat, ruang ndak nampak sempit.',
  ],
  kiosk: [
    'Ngam untuk space jualan, customer senang tinguk barang.',
    'Gerai nampak kemas, barang kamu lagi senang di-expose.',
    'Piece ni bikin untuk jualan, bukan hiasan ja.',
    'Customer pigi lalui pun senang nampak barang.',
  ],
  table: [
    'Mija ni ngam untuk gather, ruang nampak lain.',
    'Top mija ni simple, tapi ada kerja.',
    'Ngam untuk family duduk sama-sama.',
    'Ruang makan atau kerja jadi lagi hidup dan kemas.',
  ],
  wardrobe: [
    'Dalam ni baju senang mau kasi kemas.',
    'Ngam untuk susun pakaian, ndak berselerak.',
    'Buka pintu, terus nampak semua sudah ada tempat.',
    'Almari ni kasi bilik nampak lebih lapang.',
  ],
  cart: [
    'Senang mau tolak, senang mau pindah ikut event.',
    'Ngam untuk jualan jalan, barang ikut kamu pigi.',
    'Cart ni kasi kerja lagi ringan masa setup.',
  ],
  crate: [
    'Ngam untuk papar barang kecil, nampak kemas.',
    'Krat ni simple, tapi ruang jadi ada cerita.',
    'Senang mau susun, senang mau angkat.',
  ],
  console: [
    'Ngam dekat dinding, ruang tamu nampak selesai.',
    'Console ni kasi barang harian ada tempat.',
    'Simple ja, tapi ruang nampak lebih kemas.',
  ],
  display: [
    'Barang kamu lagi senang di-expose, customer senang pilih.',
    'Ngam untuk paparan, ndak kelihatan berselerak.',
    'Display ni kasi mata terus pigi ke barang tu.',
  ],
  general: [
    'Piece ni ngam dengan ruang, nampak simple dan kemas.',
    'Senang mau guna, ndak payah cerita panjang.',
    'Yang penting, dia memang kerja dalam ruang kamu.',
    'Nampak biasa ja, tapi sudah kasi ruang lagi kemas.',
    'Kemas jaaa, senang mau guna.',
    'Piece ni teda susah, terus ngam dengan ruang kamu.',
  ],
}

const GOAL_MID = {
  highlight: [
    'Yang penting, dia memang berguna masa digunakan nanti.',
    'Tinguk dari sisi ni, baru nampak kerja dia.',
    'Bukan hype, cuma piece yang ngam dengan ruang.',
    'Kemas jaaa, teda payah mau mula. ✨',
  ],
  promo: [
    'Kalau kamu sudah lama cari piece macam ni, tenguk dulu yang ni.',
    'Ready bila kamu sudah confirm detail dia.',
    'Kalau ngam dengan ruang kamu, simpan dalam list dulu.',
  ],
  customer: [
    'Terima kasih pada client yang sudah percaya kerja kami.',
    'Lagi satu project siap, kami hantar dengan teliti.',
    'Kami jaga kerja tu sampai dia duduk ngam dalam ruang.',
  ],
  behind: [
    'Dari bengkel sampai siap, kerja tu kami buat pelan-pelan.',
    'Ada proses di belakang piece yang nampak simple ni.',
    'Masa bikin, kami kasi perhatian pada jointer dan finishing.',
  ],
  tips: [
    'Mula dari barang yang kamu guna setiap hari.',
    'Susun ikut cara kamu hidup, bukan ikut gambar ja.',
    'Kalau ruang sempit, pilih piece yang memang kerja.',
  ],
}

const EXTRA_HOOKS = {
  highlight: [
    'Banyak juga peminat ni kan? 🤭',
    'Piece ni memang power.',
    'Cantiknya hasil ni 😍',
    'Kalau tinguk sekali nampak biasa ja kan',
    'Do you still remember this piece? 🤭',
    'Time for a reveal!',
    'Nampak simple ja, tapi ada kerja.',
    'Kamu sudah nampak piece ni?',
    'Kemas jaaa kan hasil ni.',
    'Piece ni teda payah, tapi memang kerja.',
  ],
  promo: [
    'Time for a reveal!',
    'Piece ni memang power.',
    'Banyak juga yang tanya pasal piece ni.',
    'Kamu sudah ready mau tenguk yang ni?',
  ],
  customer: [
    'Cantiknya hasil ni 😍',
    'Lagi satu kerja sudah siap.',
    'Kami mau share hasil ni dengan kamu.',
  ],
  behind: [
    'Behind the scene.',
    'Dari proses sampai siap. 😍',
    'Time for a reveal!',
    'Kalau tinguk sekali nampak biasa ja kan',
  ],
  tips: [
    'Kamu nda pasti cara mau susun?',
    'Kamu nda pasti cara mau pasang?',
    'Mula dari barang yang kamu guna setiap hari. ✨',
    'Ada satu tip ja, tapi berguna.',
  ],
}

const CLOSES = [
  ...(bruttiCaptionStyle.cta?.variants || []),
  'Kalau kamu mau tahu lebih, cerita ja kat kami.',
  'Hanya di Brutti.',
  'Kalau ngam, mesej ja team Brutti.',
  'Nampak simple, tapi ada kerja.',
  'Kemas jaaa, ngam dengan ruang kamu.',
  'Piece ni teda susah mau mula, cerita ja kat kami.',
]

const NAME_LINES = {
  rack: [
    (name, emojiMark) => `${name} ni rak yang senang kasi ruang kemas. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, ngam untuk susun barang. ${emojiMark}`.trim(),
    (name, emojiMark) => `${name} ni, susun jadi lagi senang. ${emojiMark}`.trim(),
  ],
  kiosk: [
    (name, emojiMark) => `${name} ni kiosk yang ngam untuk jualan. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, gerai kamu nampak lebih siap. ${emojiMark}`.trim(),
    (name, emojiMark) => `${name} ni bikin untuk space jualan kamu. ${emojiMark}`.trim(),
  ],
  table: [
    (name, emojiMark) => `${name} ni mija yang ngam untuk duduk sama-sama. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, top mija nampak simple dan kemas. ${emojiMark}`.trim(),
    (name, emojiMark) => `${name} ni kasi ruang makan jadi lebih hidup. ${emojiMark}`.trim(),
  ],
  wardrobe: [
    (name, emojiMark) => `${name} ni almari yang kasi pakaian ada tempat. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, bilik nampak lagi lapang. ${emojiMark}`.trim(),
  ],
  cart: [
    (name, emojiMark) => `${name} ni senang mau tolak ikut event. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, setup jadi lagi ringan. ${emojiMark}`.trim(),
  ],
  crate: [
    (name, emojiMark) => `${name} ni ngam untuk papar barang kecil. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, ruang jadi ada cerita. ${emojiMark}`.trim(),
  ],
  console: [
    (name, emojiMark) => `${name} ni console yang kasi ruang tamu nampak siap. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, barang harian ada tempat. ${emojiMark}`.trim(),
  ],
  display: [
    (name, emojiMark) => `${name} ni kasi barang kamu lagi senang di-expose. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, customer senang pilih. ${emojiMark}`.trim(),
  ],
  general: [
    (name, emojiMark) => `${name} ni piece yang ngam dengan ruang kamu. ${emojiMark}`.trim(),
    (name, emojiMark) => `Yang ni ${name}, simple ja tapi ada kerja. ${emojiMark}`.trim(),
    (name, emojiMark) => `${name} ni sudah cukup untuk kasi ruang lebih kemas. ${emojiMark}`.trim(),
  ],
}

const TIKTOK_HOOKS = [
  'Nampak simple ja kan? ✨',
  'Tenguk yang ni. 😍',
  'Piece ni memang power.',
  'Cantiknya hasil ni 😍',
  'Time for a reveal!',
  'Ngam betul dengan ruang ni.',
]

const TIKTOK_LINES = {
  rack: (name) => `${name} ni, susun barang jadi senang ja.`,
  kiosk: (name) => `${name} ni, gerai kamu nampak siap.`,
  table: (name) => `${name} ni, mija yang ngam untuk gather.`,
  wardrobe: (name) => `${name} ni, pakaian jadi lagi kemas.`,
  cart: (name) => `${name} ni, senang mau tolak ikut event.`,
  crate: (name) => `${name} ni, paparan kecil yang kemas.`,
  console: (name) => `${name} ni, ruang tamu nampak siap.`,
  display: (name) => `${name} ni, barang lagi senang di-expose.`,
  general: (name) => `${name} ni, ngam dengan ruang kamu.`,
}

let rotateNonce = 0

function hooksFor(goal) {
  const styleOpeners = styleHookOpeners()
  const typed = bruttiCaptionStyle.byType?.[goal]?.openers || []
  const extra = EXTRA_HOOKS[goal] || EXTRA_HOOKS.highlight
  return [...new Set([...extra, ...typed, ...styleOpeners])].map((item) => clean(item)).filter(Boolean)
}

function joinLines(lines) {
  return lines.map((item) => finish(item).replace(/\.\.$/, '.')).filter(Boolean).join('\n\n')
}

function noteLine(note) {
  const text = stripPriceAndLabels(note)
  if (!text) return ''
  const short = text.length > 110 ? `${text.slice(0, 107).trim()}…` : text
  if (/^[A-ZÀ-ÖØ-Ý]/.test(short) || /[.!?…]$/.test(short)) return finish(short)
  return finish(`Yang ni, ${short}`)
}

function colourLine(colour) {
  const text = stripColourCodes(readField(colour))
  return text ? finish(`Warna dia ${text}`) : ''
}

function buildOnce({ name, kind, goal, note, colour, detailsText, hookOffset = 0 }, seed) {
  const rng = mulberry32(seed)
  const hookList = hooksFor(goal)
  const hook = hookList.length ? hookList[((hookOffset % hookList.length) + hookList.length) % hookList.length] : pick(rng, EXTRA_HOOKS.highlight)
  const nameLine = pick(rng, NAME_LINES[kind] || NAME_LINES.general)(name, rng() < 0.65 ? emoji(rng) : '')
  const categoryLine = pick(rng, CATEGORY_LINES[kind] || CATEGORY_LINES.general)
  const mid = pick(rng, GOAL_MID[goal] || GOAL_MID.highlight)
  const close = pick(rng, CLOSES)
  const noteText = noteLine(note)
  const colourText = colourLine(colour)

  const body = [hook, nameLine]
  if (noteText) body.push(noteText)
  else body.push(categoryLine)
  if (colourText) body.push(colourText)
  else if (!noteText) body.push(mid)
  else if (rng() > 0.4) body.push(categoryLine)
  body.push(close)

  // Keep 4 or 5 short body lines, drop extras from the middle if needed.
  while (body.length > 5) body.splice(3, 1)
  while (body.length < 4) body.splice(body.length - 1, 0, categoryLine || mid)

  const facebook = joinLines(body)
  const withDetails = detailsText ? `${facebook}\n\n${detailsText}` : facebook

  const tiktokHook = pick(rng, TIKTOK_HOOKS)
  const tiktokBody = (TIKTOK_LINES[kind] || TIKTOK_LINES.general)(name)
  const tiktok = noteText && rng() > 0.5
    ? joinLines([tiktokBody, noteText])
    : joinLines([tiktokHook, tiktokBody])

  return { facebook: withDetails, instagram: withDetails, tiktok, hook, kind }
}

export function generateStyleBankCaptions({
  product = null,
  topic = '',
  goal = 'highlight',
  note = '',
  variation = 0,
  recent,
  store,
  remember = true,
  seed,
} = {}) {
  const record = product || {}
  const name = captionDisplayName(readField(record.name || record.productName) || readField(topic))
  const selectedGoal = ['highlight', 'promo', 'customer', 'behind', 'tips'].includes(goal) ? goal : 'highlight'
  const index = ((Number(variation) || 0) % 24 + 24) % 24

  if (!name) {
    return {
      facebook: '',
      instagram: '',
      tiktok: '',
      variation: index,
      structureId: 'empty',
      usedFacts: [],
      styleVersion: bruttiCaptionStyle.meta?.version,
    }
  }

  const kind = pieceKind(name, readField(record.category))
  const colour = readField(record.colour || record.color)
  const details = productDetails(record, { includePrice: false })
  const mergedNote = stripPriceAndLabels([readField(note), readField(record.notes)].filter(Boolean).join('. '))
  const avoided = new Set((recent || readRecentCaptions(store)).map(fingerprint))
  const kindSalt = [...kind].reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
  const base = Number.isFinite(seed) ? seed : (Date.now() + (nextNonce() * 997) + index * 17)

  let chosen = null
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const built = buildOnce({
      name,
      kind,
      goal: selectedGoal,
      note: mergedNote,
      colour,
      detailsText: details.text,
      hookOffset: index + attempt + kindSalt,
    }, base + attempt * 131)
    const mark = fingerprint(`${built.facebook}\n${built.tiktok}`)
    if (!avoided.has(mark) && !avoided.has(fingerprint(built.facebook))) {
      chosen = { ...built, mark }
      break
    }
    if (!chosen) chosen = { ...built, mark }
  }

  if (remember && chosen?.mark) rememberCaption(chosen.mark, store)

  const usedFacts = [...details.used]
  if (colour) usedFacts.push('colour')
  if (mergedNote) usedFacts.push('notes')
  if (readField(record.category)) usedFacts.push('category')

  return {
    facebook: sanitizePlaybookCaption(chosen.facebook),
    instagram: sanitizePlaybookCaption(chosen.instagram),
    tiktok: sanitizePlaybookCaption(chosen.tiktok),
    variation: index,
    structureId: `${selectedGoal}-${kind}-${chosen.hook || index}`,
    usedFacts,
    styleVersion: bruttiCaptionStyle.meta?.version,
    playbookVersion: bruttiFbCaptionPlaybook.version,
    playbookReady: details.playbookReady === true,
  }
}

function nextNonce() {
  rotateNonce += 1
  return rotateNonce
}
