// Template captions built from the PR 239 Brutti style bank.
// Gemini is not used here. Captions follow casual Sabah BM (mau, sudah, ndak, nda)
// and never dah / nak / tak / mahu. The word mija is kept as a Brutti term.

import { notesToPlainText } from './notesChecklist.js'
import { bruttiCaptionStyle } from './bruttiCaptionStyle.js'
import { captionDisplayName, isBlankField, productDetails } from './bmCaptionGenerator.js'
import { bruttiFbCaptionPlaybook, sanitizePlaybookCaption, stripColourCodes } from './bruttiFbCaptionPlaybook.js'
import { TOPIC_ONLY_GOALS, buildTopicCaptionOnce, hasSabahVoice, lineKey } from './bmPostTypeCaptions.js'
import { buildHiringTemplate, parseHiringNotes } from './bmHiringTemplate.js'

export const RECENT_CAPTIONS_KEY = 'brutti-caption-recent-v1'
// The template lines of the last few captions, so a new click does not reuse the same hook, middle or close.
export const RECENT_LINES_KEY = 'brutti-caption-recent-lines-v1'
const RECENT_LIMIT = 10
const RECENT_LINES_LIMIT = 40
export const STYLE_BANK_GOALS = ['highlight', 'promo', 'customer', 'behind', 'tips', 'event', 'hiring', 'custom']
const EMOJI = (bruttiCaptionStyle.emoji?.common || ['✨', '😍', '🤭']).slice(0, 6)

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

export function readRecentLines(store) {
  const storage = store || (typeof window !== 'undefined' ? window.localStorage : null)
  if (!storage?.getItem) return []
  try {
    const value = JSON.parse(storage.getItem(RECENT_LINES_KEY) || '[]')
    return Array.isArray(value) ? value.map(String).filter(Boolean) : []
  } catch {
    return []
  }
}

export function rememberLines(lines, store) {
  const next = [...lines, ...readRecentLines(store)].slice(0, RECENT_LINES_LIMIT)
  const storage = store || (typeof window !== 'undefined' ? window.localStorage : null)
  if (storage?.setItem) {
    try { storage.setItem(RECENT_LINES_KEY, JSON.stringify(next)) } catch { /* quota: skip */ }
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

// Style from Gley and Berlys: hook, reveal, one useful point, then a calm close.
// The mid lines say why the piece matters ("so what?"), in Sabah BM with a little English.
const GOAL_MID = {
  highlight: [
    'Simple dari luar, practical bila digunakan.',
    'Tinguk dari sisi ni, baru nampak kerja dia.',
    'Setiap bahagian dibuat ikut cara ruang tu digunakan.',
    'Kemas jaaa, teda payah mau mula. ✨',
  ],
  promo: [
    'Kalau kamu sudah lama cari piece macam ni, tenguk dulu yang ni.',
    'Kalau ngam dengan ruang kamurang, simpan dalam list dulu.',
    'Boleh tanya detail dulu, kami kasi tahu.',
  ],
  customer: [
    'Terima kasih pada client yang sudah percaya kerja kami.',
    'Kami buat ikut cara client guna ruang tu.',
    'Custom ikut ruang, bukan paksa ruang ikut furniture.',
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

// Reach-first hooks: open on a real room/use-case problem or an observable workshop scene.
// The next line should answer the hook with the product's verified function or the supplied note.
// Keep the opening specific to the post type; never manufacture customer demand or a project story.
const EXTRA_HOOKS = {
  highlight: [
    'Bila ruang terhad, setiap sudut kena ada fungsi.',
    'Barang yang selalu digunakan patut senang dicapai.',
    'Ada ruang yang perlukan susunan lebih praktikal.',
    'Satu sudut boleh buat banyak kerja kalau susunannya ngam.',
    'Bukan semua ruang sesuai dengan saiz yang sama.',
    'Kadang yang penting bukan tambah barang, tapi susun dengan betul.',
    'Dari jauh nampak simple, dekat baru nampak detail dia.',
    'Ruang kecil pun boleh digunakan dengan lebih baik. ✨',
    'Bila barang ada tempat sendiri, ruang pun nampak lebih teratur.',
    'Apa yang nampak simple selalunya ada proses di belakangnya.',
  ],
  promo: [
    'Sedang cari cara guna ruang dengan lebih praktikal?',
    'Kalau ruang kamu perlukan susunan yang lebih kemas, tenguk ni dulu.',
    'Satu pilihan untuk ruang yang perlukan fungsi tambahan.',
    'Bila keperluan ruang sudah jelas, baru senang pilih piece yang sesuai.',
    'Untuk yang sedang merancang ruang jualan atau rumah.',
    'Ada ruang yang lebih ngam dengan piece custom.',
  ],
  customer: [
    'Setiap ruang ada keperluan yang berbeza.',
    'Bila keperluan ruang jelas, proses kerja pun lebih terarah.',
    'Hasil akhir bermula daripada memahami cara ruang digunakan.',
    'Satu lagi hasil kerja yang sudah siap untuk dikongsi.',
    'Lain ruang, lain cara untuk jadikan dia lebih praktikal.',
  ],
  behind: [
    'Sebelum nampak kemas, ada proses di bengkel.',
    'Hasil yang siap bermula daripada kerja kecil yang teliti.',
    'Di sebalik satu piece, ada beberapa langkah yang perlu dijaga.',
    'Dari bahan mentah sampai jadi satu piece yang boleh digunakan.',
    'Setiap bahagian ada proses sebelum sampai ke hasil akhir.',
  ],
  tips: [
    'Mula susun ruang dengan barang yang paling kerap digunakan.',
    'Sebelum pilih storage, fikir dulu apa yang perlu disimpan.',
    'Ruang kecil perlukan susunan yang betul-betul berguna.',
    'Untuk display, pastikan barang utama mudah dilihat.',
    'Satu tip mudah: asingkan barang ikut kegunaan.',
  ],
}

// Soft closes only. A DM line is for Promotion posts, where the post is about getting the piece.
const CLOSES = [
  'Custom ikut ruang, bukan paksa ruang ikut furniture.',
  'Simple dari luar, practical bila digunakan.',
  'Jangan lupa, piece ni custom ikut kamu.',
  'Ada idea untuk ruang kamurang? Cerita ja dengan team Brutti.',
  'Kalau kamu mau tahu lebih, cerita ja kat kami.',
  'Kalau ngam, mesej ja team Brutti.',
  'Nampak simple, tapi ada kerja.',
  'Kemas jaaa, ngam dengan ruang kamu.',
  'Piece ni teda susah mau mula, cerita ja kat kami.',
]

const PROMO_CLOSES = [
  'Kalau berminat, DM kami ya. 🤎',
  'Mau tahu detail? Mesej ja team Brutti.',
  'Kalau ngam dengan ruang kamu, DM kami dulu.',
  'Tanya ja kami, kami kasi tahu detail dia.',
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
  'Kemas jaaa kan? 😊',
  'Ngam betul dengan ruang ni.',
  'Sekejap ja, tinguk ni. 👀',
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

// Each post type only uses its own hooks. The all-posts mix is gone: it put dated or seasonal lines
// ("Oktober mula dengan cuaca...", "Part 6: Journey Brutti 2022") on unrelated posts.
const DATED_OPENER = /piece ni memang power|time for a reveal|banyak juga yang suka|cantiknya hasil|\b(?:oktober|november|disember|januari|part\s*\d|20[12]\d|mystery situation|office|review dulu)\b/i

function hooksFor(goal) {
  const typed = bruttiCaptionStyle.byType?.[goal]?.openers || []
  const extra = EXTRA_HOOKS[goal] || EXTRA_HOOKS.highlight
  const seen = new Set()
  return [...extra, ...typed].map((item) => clean(item)).filter((item) => {
    // "Behind the scene." and "Behind the scene. ✨" are one hook, not two.
    const key = item.toLowerCase().replace(/[^a-z0-9à-ÿ]+/gi, ' ').trim()
    if (!item || !key || seen.has(key) || DATED_OPENER.test(item)) return false
    seen.add(key)
    return true
  })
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

// Product hooks rotate in order, one step per Generate click and per regenerate (Michelle, 10 Dec 2026:
// a product caption kept opening with the same hook). The position is kept in storage; when storage is
// unavailable (private mode, smoke tests) a counter in memory moves it, so it never depends on storage.
export const HOOK_ROTATION_KEY = 'brutti-caption-hook-rotation-v1'
let memoryRotation = 0
let clickRotation = null

// The hook a caption opens with. Stored recent captions have lost their line breaks, so the longest known
// hook that the text starts with is used.
function openingOf(text = '', hookKeys = []) {
  const flat = lineKey(String(text).replace(/\s+/g, ' '))
  let best = ''
  for (const key of hookKeys) if (key && flat.startsWith(key) && key.length > best.length) best = key
  return best || lineKey(String(text).split(/\n+/).map((line) => line.trim()).filter(Boolean)[0] || '')
}

// Two lines say the same thing when their words overlap a lot (emoji and punctuation ignored).
function sameIdea(a = '', b = '') {
  const words = (text) => new Set(String(text).toLowerCase().replace(/[^a-z0-9à-ÿ ]+/gi, ' ').split(/\s+/).filter((w) => w.length > 2))
  const wa = words(a)
  const wb = words(b)
  if (!wa.size || !wb.size) return false
  let shared = 0
  wa.forEach((w) => { if (wb.has(w)) shared += 1 })
  return shared / Math.min(wa.size, wb.size) >= 0.6
}

function rotationStore(store) {
  return store || (typeof window !== 'undefined' ? window.localStorage : null)
}

function readRotation(store) {
  const storage = rotationStore(store)
  try {
    const value = Number(storage?.getItem?.(HOOK_ROTATION_KEY))
    if (Number.isFinite(value) && storage?.getItem?.(HOOK_ROTATION_KEY) !== null) return value
  } catch { /* storage blocked */ }
  return memoryRotation
}

function writeRotation(value, store) {
  memoryRotation = value
  try { rotationStore(store)?.setItem?.(HOOK_ROTATION_KEY, String(value)) } catch { /* storage blocked */ }
}

// One rotation step per real click. The smoke test and the sample script pass a fixed seed: those keep the
// old offset, so their regenerate checks see the same sequence as before.
function nextClickRotation(store, seeded) {
  if (seeded) return 0
  if (clickRotation === null) {
    clickRotation = readRotation(store)
    writeRotation(clickRotation + 1, store)
  }
  return clickRotation
}

function buildOnce({ name, kind, goal, note, colour, detailsText, hookOffset = 0, rotation = 0, rotationOn = false }, seed) {
  const rng = mulberry32(seed)
  const hookList = hooksFor(goal)
  const at = hookOffset + rotation
  const nameRng = mulberry32((seed ^ Math.imul(at + 1, 0x9E3779B1)) >>> 0)
  const midRng = mulberry32((seed ^ Math.imul(at + 1, 0x85EBCA6B)) >>> 0)
  const hook = hookList.length ? hookList[((at % hookList.length) + hookList.length) % hookList.length] : pick(rng, EXTRA_HOOKS.highlight)
  const nameLine = pick(nameRng, NAME_LINES[kind] || NAME_LINES.general)(name, nameRng() < 0.65 ? emoji(nameRng) : '')
  const categoryLine = pick(rng, CATEGORY_LINES[kind] || CATEGORY_LINES.general)
  const mid = pick(midRng, GOAL_MID[goal] || GOAL_MID.highlight)
  // The close rotates with the hook offset, so a regenerate changes the close as well as the opening.
  const closeList = goal === 'promo' ? PROMO_CLOSES : CLOSES
  const closeAt = at * 3 + Math.floor(rng() * 2)
  let close = closeList[((closeAt % closeList.length) + closeList.length) % closeList.length]
  // A close that repeats the hook ("Nampak simple, tapi ada kerja.") moves to the next close.
  for (let step = 1; sameIdea(close, hook) && step < closeList.length; step += 1) {
    close = closeList[(((closeAt + step) % closeList.length) + closeList.length) % closeList.length]
  }
  const noteText = noteLine(note)
  const colourText = colourLine(colour)

  // Real clicks (no fixed seed): no two body lines may say the same thing, for example a middle line that
  // repeats the close ("Simple dari luar, practical bila digunakan.") or a category line like the name line.
  const distinct = (line, others) => !rotationOn || !others.some((other) => other && sameIdea(line, other))
  const namePool = NAME_LINES[kind] || NAME_LINES.general
  let nameFinal = nameLine
  for (let step = 0; step < namePool.length && !distinct(nameFinal, [hook]); step += 1) {
    nameFinal = namePool[(step + 1) % namePool.length](name, '')
  }
  const categoryPool = CATEGORY_LINES[kind] || CATEGORY_LINES.general
  let categoryFinal = categoryLine
  for (let step = 0; step < categoryPool.length && !distinct(categoryFinal, [hook, nameFinal, close]); step += 1) {
    categoryFinal = categoryPool[(step + 1) % categoryPool.length]
  }
  const midPool = GOAL_MID[goal] || GOAL_MID.highlight
  let midFinal = mid
  for (let step = 0; step < midPool.length && !distinct(midFinal, [hook, nameFinal, categoryFinal, close]); step += 1) {
    midFinal = midPool[(step + 1) % midPool.length]
  }

  // Compose from meaningfully different jobs: hook, product identity, one supplied fact,
  // one useful benefit/detail, and a soft close. Never pad the caption with repeated filler.
  const body = []
  const addDistinct = (candidate) => {
    const line = finish(candidate)
    if (!line || body.some((existing) => sameIdea(existing, line))) return false
    body.push(line)
    return true
  }

  addDistinct(hook)
  addDistinct(nameFinal)
  if (noteText) addDistinct(noteText)
  else addDistinct(categoryFinal)
  if (colourText) addDistinct(colourText)
  else addDistinct(midFinal)

  // If two lines overlap in meaning, use another line from the same relevant bank.
  // This keeps the 4-line studio shape without repeating the same benefit in new words.
  const alternatives = [
    ...(CATEGORY_LINES[kind] || CATEGORY_LINES.general),
    ...(GOAL_MID[goal] || GOAL_MID.highlight),
    ...CLOSES,
  ]
  for (let step = 0; body.length < 4 && step < alternatives.length; step += 1) {
    addDistinct(alternatives[(at + step) % alternatives.length])
  }

  // A close is optional if every available phrase would repeat an earlier point.
  // When possible, keep it as the final line and cap the body at five lines.
  if (body.length < 5) {
    const closeAdded = addDistinct(close)
    if (!closeAdded) {
      for (let step = 1; step < closeList.length; step += 1) {
        if (addDistinct(closeList[(closeAt + step) % closeList.length])) break
      }
    }
  }
  if (body.length > 5) body.length = 5

  const facebook = joinLines(body)
  const withDetails = detailsText ? `${facebook}\n\n${detailsText}` : facebook

  const tiktokHook = pick(rng, TIKTOK_HOOKS)
  const tiktokBody = (TIKTOK_LINES[kind] || TIKTOK_LINES.general)(name)
  const tiktok = noteText && rng() > 0.5
    ? joinLines([tiktokBody, noteText])
    : joinLines([tiktokHook, tiktokBody])

  const templateLines = [...body.filter((item) => item !== noteText && item !== colourText), tiktokHook].map((item) => lineKey(item))
  return { facebook: withDetails, instagram: withDetails, tiktok, hook, kind, templateLines }
}

// How many template lines of this caption were already used in the last few captions.
function repeatScore(built, recentLines) {
  if (!recentLines.size) return 0
  return (built.templateLines || []).reduce((sum, key) => sum + (recentLines.has(key) ? 1 : 0), 0)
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
  const selectedGoal = STYLE_BANK_GOALS.includes(goal) ? goal : 'highlight'
  const productName = readField(record.name || record.productName)
  const topicText = readField(topic)
  // Event, Hiring and Custom are always about the topic. Other types use the product when there is one.
  const topicOnly = TOPIC_ONLY_GOALS.includes(selectedGoal)
  const topicMode = topicOnly ? Boolean(topicText || productName) : (!productName && Boolean(topicText))
  const name = captionDisplayName(topicMode ? (topicText || productName) : (productName || topicText))
  const index = ((Number(variation) || 0) % 24 + 24) % 24

  // Hiring uses the fixed Brutti hiring template. Its details come from labelled lines in Key points, and the
  // Topic box can name the role, so it still works when only Key points is filled.
  if (selectedGoal === 'hiring' && (name || Object.keys(parseHiringNotes(note)).length)) {
    const hiring = buildHiringTemplate({ topic: name, note })
    return {
      facebook: sanitizePlaybookCaption(hiring.facebook),
      instagram: sanitizePlaybookCaption(hiring.instagram),
      tiktok: sanitizePlaybookCaption(hiring.tiktok),
      variation: index,
      structureId: 'hiring-template',
      usedFacts: Object.keys(hiring.fields),
      styleVersion: bruttiCaptionStyle.meta?.version,
      playbookVersion: bruttiFbCaptionPlaybook.version,
      playbookReady: false,
      postType: 'hiring',
      mode: 'topic',
    }
  }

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

  const avoided = new Set((recent || readRecentCaptions(store)).map(fingerprint))
  const recentList = readRecentLines(store)
  const recentLines = new Set(recentList)
  const base = Number.isFinite(seed) ? seed : (Date.now() + (nextNonce() * 997) + index * 17)
  clickRotation = null
  const rotation = nextClickRotation(store, Number.isFinite(seed))

  let kind = 'general'
  let colour = ''
  let details = { text: '', used: [], playbookReady: false }
  let mergedNote = ''
  let build
  if (topicMode) {
    // The topic path writes the topic and the typed key points only.
    kind = selectedGoal === 'highlight' || selectedGoal === 'promo' ? 'custom' : selectedGoal
    build = (attempt) => buildTopicCaptionOnce({ topic: name, goal: kind, note }, base + attempt * 131, recentList)
  } else {
    kind = pieceKind(name, readField(record.category))
    colour = readField(record.colour || record.color)
    details = productDetails(record, { includePrice: false })
    mergedNote = stripPriceAndLabels([readField(note), readField(record.notes)].filter(Boolean).join('. '))
    const kindSalt = [...kind].reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
    build = (attempt) => buildOnce({
      name,
      kind,
      goal: selectedGoal,
      note: mergedNote,
      colour,
      detailsText: details.text,
      hookOffset: index + kindSalt,
      rotation: rotation + attempt,
      rotationOn: !Number.isFinite(seed),
    }, base + attempt * 131)
  }

  // Try up to 24 builds. Take the first one that is new and shares no template line with the last captions.
  // If none is fully new, take the one that repeats the fewest lines. A topic caption must also sound Sabahan.
  let chosen = null
  let chosenScore = Infinity
  let previousOpening = ''
  const hookKeys = topicMode ? [] : hooksFor(selectedGoal).map((item) => lineKey(item))
  if (!topicMode && !Number.isFinite(seed)) {
    previousOpening = openingOf((recent || readRecentCaptions(store))[0] || '', hookKeys)
  }
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const built = build(attempt)
    const mark = fingerprint(`${built.facebook}\n${built.tiktok}`)
    const duplicate = avoided.has(mark) || avoided.has(fingerprint(built.facebook))
    const voiceMiss = topicMode && (!hasSabahVoice(built.facebook) || !hasSabahVoice(built.tiktok))
    // A fresh click on a product must not open with the hook of the caption before it.
    const sameOpening = Boolean(previousOpening) && openingOf(built.facebook, hookKeys) === previousOpening
    const score = repeatScore(built, recentLines) + (duplicate ? 50 : 0) + (voiceMiss ? 100 : 0) + (sameOpening ? 25 : 0)
    if (score < chosenScore) {
      chosen = { ...built, mark }
      chosenScore = score
    }
    if (score === 0) break
  }

  if (remember && chosen?.mark) {
    rememberCaption(chosen.mark, store)
    rememberLines(chosen.templateLines || [], store)
  }

  const usedFacts = topicMode ? [...chosen.usedFacts] : [...details.used]
  if (!topicMode) {
    if (colour) usedFacts.push('colour')
    if (mergedNote) usedFacts.push('notes')
    if (readField(record.category)) usedFacts.push('category')
  }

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
    postType: selectedGoal,
    mode: topicMode ? 'topic' : 'product',
  }
}

function nextNonce() {
  rotateNonce += 1
  return rotateNonce
}
