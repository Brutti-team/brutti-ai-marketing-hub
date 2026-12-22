// Template captions built from the PR 239 Brutti style bank.
// Gemini is not used here. Captions follow casual Sabah BM (mau, sudah, ndak, nda)
// and never dah / nak / tak / mahu. The word mija is kept as a Brutti term.

import { notesToPlainText } from './notesChecklist.js'
import { bruttiCaptionStyle } from './bruttiCaptionStyle.js'
import { captionDisplayName, isBlankField, productDetails } from './bmCaptionGenerator.js'
import { bruttiFbCaptionPlaybook, sanitizePlaybookCaption } from './bruttiFbCaptionPlaybook.js'
import { TOPIC_ONLY_GOALS, buildTopicCaptionOnce, hasSabahVoice, lineKey } from './bmPostTypeCaptions.js'
import { buildHiringTemplate, parseHiringNotes } from './bmHiringTemplate.js'
import { buildEventTemplate } from './bmEventTemplate.js'
import {
  CATEGORY_BENEFIT_LINES,
  ISLAMIC_CALM_BENEFIT,
  bruttiCategoryOf,
  calmIslamicCaption,
  CATEGORY_HOOKS,
  GENERAL_HIGHLIGHT_HOOKS,
  ISLAMIC_HIGHLIGHT_HOOKS,
  TRADITIONAL_HIGHLIGHT_HOOKS,
  CATEGORY_NOUNS,
  CATEGORY_NAME_LINES,
  ISLAMIC_NAME_LINES,
  TRADITIONAL_NAME_LINES,
  HIGHLIGHT_CLOSES,
  CATEGORY_CLOSES,
  ISLAMIC_CLOSES,
  TRADITIONAL_CLOSES,
  SIZE_SCALE_PHRASES,
  FINISHING_VIBE_PHRASES,
  sizeScale,
  finishingVibeKey,
  guideMotif,
} from './bruttiProductCaptionGuide.js'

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
  if (/[.!?…~]$/.test(value) || /\p{Extended_Pictographic}\uFE0F?$/u.test(value)) return value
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
    'Setiap ruang ada keperluan yang berbeza.',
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
  'Setiap ruang ada keperluan yang berbeza.',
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
  'Ada detail yang menarik. ✨',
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


// Michelle (21 Dec 2026): colour never goes in the main caption body.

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

// Explanation flow learned from captions Berlys and Gley wrote (Michelle, 21 Dec 2026):
// hook, then one clear line that introduces the piece and says what it is or does ("Kenalkan Ahtam XL, rak ..."),
// then one practical line (the user's note, or how it is used), then a soft close only when it adds something.
// The body stays at 3 or 4 lines, and no two lines repeat the same idea.
const EXPLAIN_LINES = {
  rack: [
    (n) => `Kenalkan ${n}, rak yang kasi setiap barang ada tempat sendiri. Kemas jaaa, dan teda berselerak.`,
    (n) => `${n} ni rak yang ngam untuk susun barang harian, buku atau barang deco kamurang.`,
    (n) => `${n} ni rak yang senang kasi ruang kemas, sebab semua barang ada tempat dia.`,
  ],
  kiosk: [
    (n) => `Kenalkan ${n}, kiosk yang kasi barang jualan nampak tersusun dan senang dilihat customer.`,
    (n) => `${n} ni kiosk yang ngam untuk space jualan, sebab barang senang nampak dari jauh.`,
  ],
  table: [
    (n) => `Kenalkan ${n}, mija yang kasi ruang untuk family atau kawan duduk sama-sama.`,
    (n) => `${n} ni mija yang ngam untuk makan, kerja atau gather, dengan top yang simple dan kemas.`,
  ],
  wardrobe: [
    (n) => `Kenalkan ${n}, almari yang kasi semua pakaian ada tempat. Kemas jaaa, dan teda berselerak.`,
    (n) => `${n} ni almari yang susun baju dengan kemas, jadi bilik ndak nampak sempit.`,
    (n) => `${n} ni almari yang kasi pakaian senang disusun dan senang diambil.`,
  ],
  cart: [
    (n) => `Kenalkan ${n}, cart yang senang ditolak dan dipindah dari satu tempat ke tempat lain.`,
    (n) => `${n} ni cart yang senang dibawa ikut event, jadi setup jadi lagi ringan.`,
  ],
  crate: [
    (n) => `Kenalkan ${n}, crate yang ngam untuk susun dan papar barang kecil dengan kemas.`,
    (n) => `${n} ni crate yang senang disusun dan senang diangkat.`,
  ],
  console: [
    (n) => `Kenalkan ${n}, console yang kasi barang harian ada tempat dekat dinding.`,
    (n) => `${n} ni console yang ngam dekat dinding, jadi ruang tamu nampak lebih kemas.`,
  ],
  display: [
    (n) => `Kenalkan ${n}, display yang kasi barang nampak jelas. Kemas jaaa, dan teda berselerak.`,
    (n) => `${n} ni display yang susun barang dengan kemas supaya senang dilihat.`,
  ],
  general: [
    (n) => `Kenalkan ${n}, piece yang dibuat supaya setiap barang ada tempat dan ruang nampak lebih kemas.`,
    (n) => `${n} ni piece yang ngam dengan ruang, simple tapi senang digunakan setiap hari.`,
    (n) => `${n} ni dibuat supaya ruang nampak lebih kemas dan senang digunakan.`,
    (n) => `${n} ni piece yang teda susah digunakan, dan terus ngam dengan ruang.`,
  ],
}

const BENEFIT_LINES = {
  rack: [
    'Barang yang selalu digunakan senang dicapai, dan yang lain tersusun kemas.',
    'Ngam untuk susun pokok, buku atau mug, jadi sudut tu nampak lebih hidup.',
  ],
  kiosk: [
    'Customer yang lalu pun senang nampak barang, jadi ruang jualan nampak lebih kemas.',
    'Senang disusun ikut jenis barang, jadi gerai nampak lebih teratur.',
  ],
  table: [
    'Ngam untuk family duduk sama-sama, dan ruang makan nampak lebih hidup.',
    'Senang digunakan untuk makan atau kerja, tanpa buat ruang rasa sempit.',
  ],
  wardrobe: [
    'Baju senang disusun dan senang diambil, jadi bilik rasa lebih lapang.',
    'Pakaian harian ndak berselerak, dan bilik nampak lebih kemas.',
    'Kemas jaaa, semua pakaian ada tempat dia.',
  ],
  cart: [
    'Barang senang dipindah ikut keperluan, jadi kerja masa setup lebih ringan.',
    'Ngam untuk jualan bergerak, sebab barang ikut kamu pergi.',
  ],
  crate: [
    'Barang kecil nampak tersusun, dan senang dialih bila perlu.',
    'Ngam untuk papar barang kecil supaya nampak kemas.',
  ],
  console: [
    'Barang harian ada tempat sendiri, jadi ruang tamu nampak lebih kemas.',
    'Simple ja, tapi senang digunakan untuk simpan barang yang selalu dipakai.',
  ],
  display: [
    'Barang utama senang dilihat, jadi customer senang pilih.',
    'Paparan nampak kemas dan ndak berselerak.',
  ],
  general: [
    'Senang digunakan setiap hari, dan ruang nampak lebih kemas.',
    'Setiap bahagian ada kegunaan, jadi ruang rasa lebih teratur.',
    'Kemas jaaa, dan senang digunakan setiap hari.',
  ],
}

const SOFT_CLOSES = {
  highlight: [
    'Ada idea untuk ruang kamurang? Cerita ja dengan team Brutti.',
    'Setiap ruang ada keperluan yang berbeza.',
    '',
  ],
  promo: [
    'Kalau berminat, DM kami ya. 🤎',
    'Mau tahu detail? Mesej ja team Brutti.',
    'Kalau ngam dengan ruang kamu, DM kami dulu.',
  ],
  customer: [
    'Terima kasih pada client yang sudah percaya kerja kami.',
    'Ada idea untuk rumah kamurang? Cerita ja dengan team Brutti.',
  ],
  behind: [
    'Kerja tangan macam ni yang kami suka share.',
    'Nanti kami share lagi proses yang lain.',
  ],
  tips: [
    'Simpan post ni, senang mau tinguk balik. ✨',
    'Ada cara lain yang kamu guna? Cerita ja. 😊',
  ],
}

// Idea groups: two lines in one caption must not share a group.
const IDEA_GROUPS = [
  /\bada kerja\b|memang kerja/i,
  /nampak simple|simple dari luar|dari jauh nampak simple/i,
  /\blapang\b/i,
  /custom ikut ruang/i,
  /\bsempit\b/i,
]

const STEM_SKIP = new Set(['yang', 'untuk', 'dengan', 'jadi', 'nampak', 'lebih', 'dalam', 'satu', 'kami', 'kamu', 'kamurang', 'dari', 'pada', 'atau', 'sudah', 'boleh', 'kalau', 'setiap', 'ada', 'dan', 'the', 'dia', 'pun', 'ni', 'ini', 'tu', 'itu', 'kenalkan', 'juga', 'lagi', 'sini', 'macam', 'buat', 'mau', 'akan', 'tidak', 'ndak', 'sama', 'saja'])
function stems(text = '') {
  return new Set(String(text).toLowerCase().replace(/[^a-z0-9à-ÿ ]+/gi, ' ').split(/\s+/)
    .filter((w) => w.length > 3 && !STEM_SKIP.has(w))
    .map((w) => w.replace(/^(di|me|men|meng|ber)/, '').slice(0, 5)))
}

function sharesIdea(a = '', b = '') {
  if (sameIdea(a, b)) return true
  if (IDEA_GROUPS.some((group) => group.test(a) && group.test(b))) return true
  const sa = stems(a)
  const sb = stems(b)
  let shared = 0
  sa.forEach((w) => { if (sb.has(w)) shared += 1 })
  return shared >= 2
}

function pickLine(list, at) {
  const pool = (list || []).filter((item) => item !== undefined)
  if (!pool.length) return ''
  return pool[((at % pool.length) + pool.length) % pool.length]
}

// Picks the first line from a bank (starting at `at`) that does not repeat an idea already in `used`.
function pickFreshLine(list, at, used) {
  const pool = list || []
  for (let step = 0; step < pool.length; step += 1) {
    const line = pool[((at + step) % pool.length + pool.length) % pool.length]
    if (line && !used.some((other) => other && sharesIdea(other, line))) return line
  }
  return ''
}

// Michelle (21 Dec 2026): motif (Islamic / traditional) must be explained properly, and a Note must be
// woven into the caption instead of being tacked on as a raw new line. A motif is only used when the
// product data or the Note actually mentions one.
const ISLAMIC_MOTIF = /\b(?:islamic|islamik|islam|arabesque|geometri islam)\b/i
const TRAD_MOTIF = /\b(?:traditional|tradisional|motif|motifs|ukiran|ukir|corak|carve[d]?|carving|ethnic|etnik|batik)\b/i
const MOTIF_WORD = /\b(?:motifs?|ukiran|ukir|corak|carvings?|traditional|tradisional)\b/i
const ETHNIC_NAMES = /\b(?:kadazan(?:dusun)?|dusun|bajau|murut|rungus|iranun|lotud|suluk|tausug|bisaya|lundayeh|orang sungai|kimaragang|tatana)\b/gi
const COLOUR_WORDS = /\b(?:warna|colour|color)\b[^,.;]*/gi

export function detectMotif(...texts) {
  const blob = texts.filter(Boolean).join(' ')
  if (!MOTIF_WORD.test(blob) && !ISLAMIC_MOTIF.test(blob)) return ''
  if (ISLAMIC_MOTIF.test(blob)) return 'islamic'
  if (TRAD_MOTIF.test(blob)) return 'traditional'
  return ''
}

const MOTIF_EXPLAIN = {
  islamic: [
    (n) => `Kenalkan ${n}, dengan motif Islamik yang kemas dan tenang. Detail dia bagi sentuhan eksklusif pada ruang.`,
    (n) => `${n} ni ada motif Islamik yang halus dan kemas, bagi rasa tenang dan eksklusif pada ruang.`,
  ],
  traditional: [
    (n) => `Kenalkan ${n}, dengan corak tradisional yang bawa identiti Sabah. Setiap ukiran bagi detail kerja tangan pada piece ni.`,
    (n) => `${n} ni ada motif tradisional yang kasi karakter warisan tempatan, dengan detail kerja tangan yang kemas.`,
  ],
}
const MOTIF_BENEFIT = {
  islamic: [
    'Corak geometri dia tersusun kemas, jadi ruang nampak lebih tenang dan kemas.',
    'Motif dia simple tapi ada karakter, ngam untuk ruang yang mau nampak kemas dan tenang.',
  ],
  traditional: [
    'Detail corak dia nampak jelas dari dekat, dan bagi karakter tempatan pada ruang.',
    'Setiap detail corak dia dibuat dengan teliti, jadi piece ni ada cerita dia sendiri.',
  ],
}

// Note fragments that only name the motif (e.g. "islamic motif") are explained, not repeated.
function isMotifOnly(part) {
  const rest = part
    .replace(new RegExp(ISLAMIC_MOTIF.source, 'gi'), ' ')
    .replace(new RegExp(TRAD_MOTIF.source, 'gi'), ' ')
    .replace(/\b(?:ada|dengan|dan|with|and|design|reka bentuk|style|gaya|the|sabah)\b/gi, ' ')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
  return rest.length === 0
}

function noteParts(note) {
  const text = stripPriceAndLabels(note).replace(COLOUR_WORDS, ' ').replace(ETHNIC_NAMES, ' ')
  return text
    .split(/\n+|\s*[;.]\s+|,\s*/)
    .map((part) => part.replace(/\s+/g, ' ').replace(/[.,;:!?…]+$/, '').trim())
    .filter((part) => part && !/^(?:dan|and)$/i.test(part))
}

function lowerJoin(a, b) {
  const second = /^[A-Z][a-z]/.test(b) && !/^[A-Z]{2,}/.test(b) ? b[0].toLowerCase() + b.slice(1) : b
  return `${a}, ${second}`
}

// Turn the user's Note into one natural sentence. The Note wording is kept (a design note must still appear).
export function weaveNoteSentence(note, { motif = '' } = {}) {
  let parts = noteParts(note)
  if (motif) parts = parts.filter((part) => !isMotifOnly(part))
  if (!parts.length) return ''
  let text = parts[0]
  for (const part of parts.slice(1)) {
    text = /^(?:ada|sesuai|boleh|ngam|dan|dengan|untuk|ready|custom)\b/i.test(part) && !/,/.test(text.slice(-3))
      ? `${text}, ${/^[A-Z][a-z]/.test(part) ? part[0].toLowerCase() + part.slice(1) : part}`
      : lowerJoin(text, part)
  }
  if (text.length > 110) text = `${text.slice(0, 107).trim()}…`
  if (/^(?:ada|sesuai|boleh|ngam|siap|ready stock|ready|custom|untuk|dibuat|guna|pakai|material|kayu|besi|kaki|top|design|reka|dilengkapi|tersedia|kita|kami|ini|ni)\b/i.test(text)) {
    if (/^ada\b/i.test(text)) return finish(`Yang bestnya, ${text[0].toLowerCase()}${text.slice(1)}`)
    if (/^(?:sesuai|ngam)\b/i.test(text)) return finish(`Piece ni ${text[0].toLowerCase()}${text.slice(1)}`)
    if (/^boleh\b/i.test(text)) return finish(`Piece ni pun ${text[0].toLowerCase()}${text.slice(1)}`)
    if (/^(?:ready stock|ready|siap)\b/i.test(text)) return finish(`Good news, ${text[0].toLowerCase()}${text.slice(1)}`)
    if (/^untuk\b/i.test(text)) return finish(`Ngam ${text[0].toLowerCase()}${text.slice(1)}`)
    if (/^[a-zà-ÿ]/.test(text) && !/^(?:ada|sesuai|boleh|untuk|ready|siap)\b/i.test(text)) return finish(`Yang bestnya, ${text}`)
    return finish(text)
  }
  if (/^[a-zà-ÿ]/.test(text)) return finish(`Yang bestnya, ${text}`)
  return finish(text)
}


// Caption quality rule (Michelle, 22 Dec 2026): the style bank must not treat category hooks as confirmed facts about a particular customer's space. Hooks frame a relevant use case only; the product line must explain the actual item, and the close must add a new thought. Prefer Michelle's Note over generic filler, and never invent a feature to make a caption sound complete.
// Product Highlight (goal === 'highlight') follows Michelle's product caption guide in full:
// line 1 hook from the real space/function problem of the category, line 2 product name + type +
// real Size scale + real Finishing vibe (or Michelle's Note), line 3 short friendly close.
function rotateAt(list, at) {
  const pool = list || []
  if (!pool.length) return ''
  return pool[((at % pool.length) + pool.length) % pool.length]
}

function buildHighlightOnce({ name, note, detailsText, motifHint = '', category = '', size = '', finishing = '', hookOffset = 0, rotation = 0 }) {
  const at = hookOffset + rotation
  const motif = detectMotif(name, motifHint, note)
  const guideCategory = bruttiCategoryOf(category, name)
  const noteText = note ? weaveNoteSentence(note, { motif }) : ''

  const hookPool = motif === 'islamic'
    ? ISLAMIC_HIGHLIGHT_HOOKS
    : motif === 'traditional'
      ? TRADITIONAL_HIGHLIGHT_HOOKS
      : (CATEGORY_HOOKS[guideCategory] || GENERAL_HIGHLIGHT_HOOKS)
  const hook = finish(rotateAt(hookPool, at))

  // Line 2: introduce the product by name, then add scale and vibe only from real stored data.
  let line2
  if (motif === 'islamic') line2 = rotateAt(ISLAMIC_NAME_LINES, at)(name)
  else if (motif === 'traditional') line2 = rotateAt(TRADITIONAL_NAME_LINES, at)(name)
  else if (guideCategory) line2 = rotateAt(CATEGORY_NAME_LINES[guideCategory], at)(name, CATEGORY_NOUNS[guideCategory])
  else line2 = rotateAt([
    (n) => `${n} ni piece yang ngam dengan ruang kamu`,
    (n) => `${n} ni piece yang senang digunakan setiap hari`,
    (n) => `${n} ni piece yang kasi ruang nampak lebih kemas`,
  ], at)(name)

  const extras = []
  const scale = motif === 'islamic' ? '' : sizeScale(size)
  if (scale) extras.push(rotateAt(SIZE_SCALE_PHRASES[scale], at))
  const vibe = finishingVibeKey(finishing)
  if (vibe && motif !== 'islamic' && motif !== 'traditional') extras.push(rotateAt(FINISHING_VIBE_PHRASES[vibe], at + 1))
  else if (vibe && motif === 'islamic' && vibe === 'clear') extras.push('dengan rasa natural yang tenang')
  if (extras.length) {
    const first = extras[0]
    line2 = `${line2}, ${first}`
    if (extras[1]) line2 = `${line2}, dan ${extras[1]}`
  }
  line2 = finish(line2)

  // Line 3: Michelle's Note, woven into a sentence, otherwise a short close.
  let line3
  if (noteText) line3 = finish(noteText)
  else if (motif === 'islamic') line3 = rotateAt(ISLAMIC_CLOSES, at)
  else if (motif === 'traditional') line3 = rotateAt(TRADITIONAL_CLOSES, at)
  else {
    const pool = [...(CATEGORY_CLOSES[guideCategory] || []), ...HIGHLIGHT_CLOSES]
    line3 = rotateAt(pool, at)
    // The close must not repeat an idea already in the hook or the product line.
    for (let step = 1; step < pool.length && (sharesIdea(hook, line3) || sharesIdea(line2, line3)); step += 1) line3 = rotateAt(pool, at + step)
  }
  line3 = finish(line3)

  // If the note repeats the product line, keep the caption at 3 lines with a close instead.
  if (noteText && (sharesIdea(line2, line3) || sharesIdea(hook, line3))) {
    const pool = motif === 'islamic' ? ISLAMIC_CLOSES : HIGHLIGHT_CLOSES
    line3 = finish(rotateAt(pool, at))
  }

  const body = [hook, line2, line3].filter(Boolean)
  let facebook = joinLines(body)
  if (motif === 'islamic') facebook = calmIslamicCaption(facebook)
  const withDetails = detailsText ? `${facebook}\n\n${detailsText}` : facebook

  const tiktokLines = motif === 'islamic'
    ? [hook.replace(/\s*[?？]$/, '.'), `${name} ni.`]
    : [rotateAt(['Ada detail yang menarik. ✨', 'Nampak simple ja kan? ✨', 'Ngam betul dengan ruang ni.'], at), `${name} ni.`]
  let tiktok = joinLines(tiktokLines)
  if (motif === 'islamic') tiktok = calmIslamicCaption(tiktok)

  const templateLines = [hook, line2, line3].map((item) => lineKey(item))
  return { facebook: withDetails, instagram: withDetails, tiktok, hook, kind: guideCategory || 'general', templateLines }
}

function buildOnce({ name, kind, goal, note, detailsText, motifHint = '', category = '', hookOffset = 0, rotation = 0 }, seed) {
  const rng = mulberry32(seed)
  const hookList = hooksFor(goal)
  const at = hookOffset + rotation
  const hook = hookList.length ? hookList[((at % hookList.length) + hookList.length) % hookList.length] : pick(rng, EXTRA_HOOKS.highlight)
  const motif = detectMotif(name, motifHint, note)
  const noteText = note ? weaveNoteSentence(note, { motif }) : ''

  const body = []
  const add = (candidate) => {
    const line = finish(candidate)
    if (!line || body.some((existing) => sharesIdea(existing, line))) return false
    body.push(line)
    return true
  }

  // 1. Hook (kept as it is).
  body.push(finish(hook))
  // 2. Clear explanation: introduce the piece and say what it is or does. With a motif, explain the motif.
  const explainPool = motif ? MOTIF_EXPLAIN[motif] : (EXPLAIN_LINES[kind] || EXPLAIN_LINES.general)
  // Product guide (21 Dec 2026): Islamic motif keeps a calm tone; a "general" piece uses its category angle.
  const guideCategory = motif ? '' : (kind === 'general' ? bruttiCategoryOf(category, name) : '')
  const benefitPool = motif === 'islamic'
    ? ISLAMIC_CALM_BENEFIT
    : motif
      ? MOTIF_BENEFIT[motif]
      : (CATEGORY_BENEFIT_LINES[guideCategory] || BENEFIT_LINES[kind] || BENEFIT_LINES.general)
  const explain = pickLine(explainPool, at)(name)
  if (!add(explain)) {
    for (let step = 1; step < explainPool.length; step += 1) if (add(explainPool[(at + step) % explainPool.length](name))) break
  }
  // 3. Practical line: the user's Note, woven into a sentence, replaces the generic benefit line.
  if (noteText) {
    body.push(finish(noteText))
  } else {
    const benefit = pickFreshLine(benefitPool, at, body)
    if (benefit) add(benefit)
  }

  // 4. Soft close, only when it adds something and repeats nothing. Promotion and customer posts keep one.
  const closePool = SOFT_CLOSES[goal] || SOFT_CLOSES.highlight
  const wantsClose = goal !== 'highlight' || body.length < 3
  if (wantsClose && body.length < 4) {
    const close = pickFreshLine(closePool, at, body)
    if (close) add(close)
  }
  // Never fewer than 3 lines: add a benefit line that says something new.
  if (body.length < 3) {
    const extra = pickFreshLine(benefitPool, at + 1, body) || pickFreshLine(BENEFIT_LINES[kind] || BENEFIT_LINES.general, at + 1, body)
    if (extra && !body.includes(finish(extra))) body.splice(body.length, 0, finish(extra))
  }
  if (body.length > 4) body.length = 4

  const facebook = motif === 'islamic' ? calmIslamicCaption(joinLines(body)) : joinLines(body)
  const withDetails = detailsText ? `${facebook}\n\n${detailsText}` : facebook

  const tiktokHook = pick(rng, TIKTOK_HOOKS)
  const tiktokBody = (TIKTOK_LINES[kind] || TIKTOK_LINES.general)(name)
  let tiktok = noteText && rng() > 0.5
    ? joinLines([tiktokBody, noteText])
    : joinLines([tiktokHook, tiktokBody])
  if (motif === 'islamic') tiktok = calmIslamicCaption(tiktok)

  const templateLines = [...body.filter((item) => item !== noteText), tiktokHook].map((item) => lineKey(item))
  return { facebook: withDetails, instagram: withDetails, tiktok, hook, kind, templateLines }
}

// How many template lines of this caption were already used in the last few captions.
function repeatScore(built, recentLines) {
  if (!recentLines.size) return 0
  return (built.templateLines || []).reduce((sum, key) => sum + (recentLines.has(key) ? 1 : 0), 0)
}

// Sabah BM wording for the strict 3-line product caption. Each line rotates with the regenerate
// click (variation), and line 2 always carries a Sabah dialect word because the short TikTok
// caption is built from line 2 + the product name.
const STRICT_SABAH_LINES = {
  'Beds & Bunkbeds': {
    open: ['ni ngam untuk ruang tidur yang lebih tersusun', 'ni kasi bilik nampak lebih kemas', 'ni memang sesuai untuk bilik yang mau lebih teratur'],
    mid: ['Katil ni kasi rehat harian lebih selesa & barang bilik senang dicapai', 'Tidur jadi lebih selesa, storage pun senang kasi kemas', 'Semua sudah ada tempat, ruang bilik ni pun nampak lebih lapang'],
    close: ['Ruang bilik rasa lebih tenang dan selesa untuk berehat 🤍', 'Ngam untuk ruang bilik yang mau rasa tenang 🤍', 'Kemas jaaa, ruang bilik pun rasa lebih nyaman 🤍'],
  },
  'Built in Cabinet': {
    open: ['ni ngam untuk manfaatkan ruang dinding', 'ni kasi bilik nampak lebih kemas', 'ni memang sesuai untuk simpanan harian'],
    mid: ['Storage ni tersusun & barang harian lebih mudah disimpan', 'Pakaian senang kasi simpan tanpa berselerak', 'Semua sudah ada tempat, senang mau cari bila perlu'],
    close: ['Kemas jaaa, teda celah yang terbiar ✨', 'Nampak kemas dan selesa digunakan ✨', 'Bilik rasa lebih teratur setiap hari ✨'],
  },
  'Displays & Mementos': {
    open: ['ni ngam untuk paparkan barang yang bermakna', 'ni kasi kenangan lebih terserlah', 'ni memang sesuai untuk display barang kesayangan'],
    mid: ['Ngam untuk display kenangan, hadiah atau hasil kerja', 'Barang kecil senang kasi susun dengan kemas', 'Setiap item ni sudah ada tempat untuk dipaparkan'],
    close: ['Ada personal touch yang buat sudut lebih bermakna 🤎', 'Ngam untuk ruang yang mau ada personal touch 🤎', 'Kemas jaaa, hadiah pun nampak lebih istimewa 🤎'],
  },
  Kiosks: {
    open: ['ni ngam untuk setup jualan', 'ni kasi booth nampak lebih kemas', 'ni memang sesuai untuk event atau gerai'],
    mid: ['Ngam untuk workstation, customer-facing display & event', 'Barang jualan senang kasi papar dari depan', 'Susunan ni sudah kemas, staff pun senang bergerak'],
    close: ['Setup nampak kemas dan senang digunakan ✨', 'Pelanggan pun senang tengok barang ✨', 'Kemas jaaa, jualan pun nampak lebih menarik ✨'],
  },
  Panels: {
    open: ['ni ngam untuk naikkan mood ruang', 'ni kasi ruang nampak lebih hidup', 'ni memang sesuai untuk backdrop atau dinding kosong'],
    mid: ['Ngam untuk backdrop rumah, kedai atau event', 'Dinding kosong senang kasi nampak lebih menarik', 'Corak ni sudah kemas tanpa perlu ubah banyak'],
    close: ['Bagi ruang karakter tanpa perlu renovation besar 🤍', 'Suasana pun terus rasa lain 🤍', 'Kemas jaaa, tetamu pun perasan detail dia 🤍'],
  },
  'Racks & Shelves': {
    open: ['ni ngam untuk susun barang harian', 'ni kasi sudut nampak lebih teratur', 'ni memang sesuai untuk bilik yang mau lebih kemas'],
    mid: ['Storage ni mudah dicapai & display nampak lebih teratur', 'Buku, kotak atau deco senang kasi susun', 'Semua sudah ada tempat, lantai ni pun lebih lapang'],
    close: ['Ruang boleh digunakan dengan lebih baik ✨', 'Nampak kemas dan senang dicapai ✨', 'Kemas jaaa, ambil barang pun lebih senang ✨'],
  },
  'Reception Counters': {
    open: ['ni ngam untuk ruang sambut pelanggan', 'ni kasi bisnes nampak kemas', 'ni memang sesuai untuk bahagian depan bisnes'],
    mid: ['Kaunter ni nampak kemas & workspace belakang lebih praktikal', 'Staff senang kasi layan pelanggan dari depan', 'Dokumen sudah ada tempat, meja ni pun teratur'],
    close: ['Bagi first impression bisnes yang lebih profesional 🤎', 'Ngam untuk bisnes yang mau nampak profesional 🤎', 'Kemas jaaa, tetamu pun rasa lebih selesa 🤎'],
  },
  'Setup & Decoration': {
    open: ['ni ngam untuk lengkapkan suasana ruang', 'ni kasi setup nampak lebih lengkap', 'ni memang sesuai untuk event atau sudut dekorasi'],
    mid: ['Setiap piece ni saling melengkapi dalam satu susunan', 'Dekorasi senang kasi padan dalam satu tema', 'Semua sudah tersusun kemas, dari satu sudut ke sudut lain pun ngam'],
    close: ['Ruang atau event nampak lebih kemas dan lengkap ✨', 'Suasana pun terus rasa lain ✨', 'Kemas jaaa, gambar pun nampak lebih menarik ✨'],
  },
  'Tables & Kitchen Counters': {
    open: ['ni ngam untuk ruang makan atau sudut kerja', 'ni kasi family senang duduk sama-sama', 'ni memang sesuai untuk rumah yang mau kemas'],
    mid: ['Praktikal untuk makan atau kerja & saiz dia teda ganggu laluan', 'Hidangan atau kerja senang kasi letak dengan selesa', 'Saiz dia sudah sesuai, laluan pun teda tersekat'],
    close: ['Suasana jadi lebih selesa untuk aktiviti seharian 🤍', 'Ngam untuk family yang mau duduk sama-sama 🤍', 'Kemas jaaa, guna setiap hari pun rasa senang 🤍'],
  },
}
const STRICT_KIND_NOUNS = {
  'Beds & Bunkbeds': 'katil',
  'Built in Cabinet': 'almari',
  'Displays & Mementos': 'display',
  Kiosks: 'kiosk',
  Panels: 'panel',
  'Racks & Shelves': 'rak',
  'Reception Counters': 'kaunter',
  'Setup & Decoration': 'setup',
  'Tables & Kitchen Counters': 'mija',
}

const STRICT_SABAH_DEFAULT = {
  open: ['ni ngam untuk kegunaan harian', 'ni kasi sudut nampak lebih kemas', 'ni memang sesuai untuk sesiapa yang mau fungsi tambahan'],
  mid: ['Simple & praktikal, senang kasi guna setiap hari', 'Senang kasi guna setiap hari dan teda susah dijaga', 'Semua sudah ada tempat, senang mau cari bila perlu'],
  close: ['Ngam untuk ruang yang perlukan fungsi tambahan ✨', 'Kemas jaaa, nampak lebih teratur ✨', 'Teda susah digunakan, terus sesuai di mana-mana ✨'],
}

// Product Details needs a real Finishing value. productDetails() falls back to the colour field,
// but a colour alone is not finishing (Michelle, 21 Dec 2026: no partial Product Details block).
function strictDetailsFinishing(record, details) {
  const finishing = String(details.finishing || '').trim()
  if (!finishing) return ''
  const explicit = readField(record.finishing || record.finish)
  if (explicit) return finishing
  const colour = readField(record.colour || record.color)
  const material = readField(record.material || record.materials)
  if (colour && finishing.toLowerCase() === colour.toLowerCase() && !/\b(with|finish|finishing|coating|sealer|varnish|lacquer)\b/i.test(material)) return ''
  return finishing
}

function strictBruttiProductCaption({ name, record, note, variation = 0 }) {
  const details = productDetails(record, { includePrice: false })
  const index = ((Number(variation) || 0) % 6 + 6) % 6
  const pick = index % 3
  const sourceText = [readField(record.category), readField(record.description), readField(note), readField(record.notes), readField(record.specialMotif)].join(' ')
  const motif = guideMotif(sourceText)
  const islamic = motif === 'islamic'
  const traditional = motif === 'traditional'
  const emoji = islamic ? ['🤍', '✨'][index % 2] : ['✨', '🤎', '🤍'][index % 3]
  const category = bruttiCategoryOf(readField(record.category), name)
  const language = [readField(record.captionLanguage), readField(record.language), readField(note)].join(' ')
  const simpleEnglish = /\bsimple\s+english\b/i.test(language)
  const noteText = stripPriceAndLabels([readField(note), readField(record.notes), readField(record.description)].filter(Boolean).join('; '))
  const safeNote = noteText.replace(/\b(?:size|dimensions|materials?|finishing|price|harga)\s*:[^,;.]+/gi, '').replace(/\bRM\s*\d[\d,]*(?:\.\d+)?/gi, '').replace(/\s+/g, ' ').replace(/^[,;:.\s]+|[,;:.\s]+$/g, '')
  const featureParts = safeNote.split(/[.;\n]/).map((part) => part.trim()).filter(Boolean)
    .filter((part) => !/\b(?:kadazan|dusun|bajau|murut|rungus|iranun|lotud|suluk|tausug|bisaya|lundayeh)\b/i.test(part))
    .map((part) => part.replace(/\b(islamic|islamik)\s+motif\b/gi, 'motif islamik').replace(/\btraditional\s+motif\b/gi, 'motif tradisional'))
  const feature = featureParts[0] || ''
  const moreFeatures = featureParts.slice(1).join(' & ')
  const sabah = STRICT_SABAH_LINES[category] || STRICT_SABAH_DEFAULT
  const materialText = (details.materials + ' ' + readField(record.materials)).toLowerCase()
  const materialBenefit = /solid\s+(?:pine|wood)|steel\s+hollow|solid\s+wood|kayu\s+padu/.test(materialText) ? 'Dibuat dengan material yang kukuh untuk kegunaan harian' : /plywood|block\s*board|papan\s+lapis|papan\s+blok/.test(materialText) ? 'Material yang praktikal untuk kegunaan harian' : ''
  const scale = sizeScale(details.dimensions)
  const scalePhrase = scale ? SIZE_SCALE_PHRASES[scale]?.[index % (SIZE_SCALE_PHRASES[scale]?.length || 1)] : ''
  // Finishing vibe phrases can name the colour (e.g. 'natural'), which must stay out of the caption body.
  const dialectMark = /\b(teda|ngam|kasi|jaaa|ni|tinguk|bikin|mau)\b/i
  const lowerFirst = (text) => (text ? text.charAt(0).toLowerCase() + text.slice(1) : text)
  const upperFirst = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text)

  if (simpleEnglish) {
    const line1 = name + (feature ? ' with ' + lowerFirst(feature) : ' for ' + (category ? category.toLowerCase() : 'everyday use')) + ' ' + emoji
    const line2 = [moreFeatures, 'Practical and easy to use'].filter(Boolean).join(' & ')
    const line3 = 'A clean, useful piece that fits naturally into your space.'
    const body = [line1, line2, line3].join('\n\n')
    const finishingForDetails = strictDetailsFinishing(record, details)
    const detailsBlock = details.dimensions && details.materials && finishingForDetails ? 'Product Details:\nSize: ' + details.dimensions + '\nMaterials: ' + details.materials + '\nFinishing: ' + finishingForDetails : ''
    const caption = detailsBlock ? body + '\n\n' + detailsBlock : body
    return { facebook: caption, instagram: caption, tiktok: [line2, name].join('\n\n'), hook: line1, kind: 'product', templateLines: [line1, line2, line3].map(lineKey) }
  }

  const line1 = name + ' ' + (feature ? 'ni dengan ' + lowerFirst(feature) : sabah.open[pick]) + ' ' + emoji
  // Line 2 keeps the user's extra notes when given, and always keeps a Sabah dialect word for TikTok.
  // Line 2 introduces the product by name and says what it is, then gives its practical function.
  const kindNoun = STRICT_KIND_NOUNS[category] || 'piece'
  const intro = new RegExp('\\b' + kindNoun + '\\b', 'i').test(name) ? name + ' ni' : name + ' ni ' + kindNoun
  let line2 = intro + ' & ' + lowerFirst(moreFeatures ? moreFeatures + ' & ' + lowerFirst(sabah.mid[pick]) : sabah.mid[pick])
  if (materialBenefit && !/kegunaan harian/i.test(line2)) line2 += ' & ' + lowerFirst(materialBenefit)
  if (!dialectMark.test(line2)) line2 = intro + ' & ' + lowerFirst(sabah.mid[pick])
  const motifClose = islamic ? 'Motif islamik dia bagi rasa tenang, ngam untuk ruang yang mau rasa damai 🤍' : traditional ? 'Ada sentuhan craftsmanship dan motif tradisional yang terserlah, ngam untuk ruang yang mau ada karakter ✨' : sabah.close[pick]
  const closeBits = [scalePhrase].filter(Boolean)
  let line3 = islamic || traditional ? motifClose : closeBits.length ? upperFirst(closeBits[0]) + '; ' + lowerFirst(sabah.close[pick]) : motifClose
  if (!dialectMark.test([line1, line2, line3].join(' '))) line3 = sabah.close[pick]
  const body = [line1, line2, line3].join('\n\n')
  const finishingForDetails = strictDetailsFinishing(record, details)
  const detailsBlock = details.dimensions && details.materials && finishingForDetails ? 'Product Details:\nSize: ' + details.dimensions + '\nMaterials: ' + details.materials + '\nFinishing: ' + finishingForDetails : ''
  const caption = detailsBlock ? body + '\n\n' + detailsBlock : body
  // Islamic motif captions stay calm: no playful slang such as 'jaaa'.
  const calmText = (text) => (islamic ? String(text).replace(/,?\s*\bjaaa\b,?/gi, '').replace(/\s{2,}/g, ' ') : text)
  const tiktok = [calmText(line2), name].join('\n\n')
  const calmCaption = islamic ? caption.split('\n').map((line) => calmText(line)).join('\n') : caption
  return { facebook: calmCaption, instagram: calmCaption, tiktok, hook: line1, kind: 'product', templateLines: [line1, line2, line3].map(lineKey) }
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
  const topicOnly = TOPIC_ONLY_GOALS.includes(selectedGoal) || selectedGoal === 'customer'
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

  // Event uses the fixed Brutti Open Day template (Michelle, 21 Dec 2026). Topic is line 1; labelled Key points
  // (Tarikh / Masa / Tempat) fill the date block, and other Key points sit under the Topic.
  if (selectedGoal === 'event' && name) {
    const event = buildEventTemplate({ topic: name, note })
    return {
      facebook: sanitizePlaybookCaption(event.facebook),
      instagram: sanitizePlaybookCaption(event.instagram),
      tiktok: sanitizePlaybookCaption(event.tiktok),
      variation: index,
      structureId: 'event-template',
      usedFacts: ['topic', ...Object.keys(event.fields)],
      styleVersion: bruttiCaptionStyle.meta?.version,
      playbookVersion: bruttiFbCaptionPlaybook.version,
      playbookReady: false,
      postType: 'event',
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

  if (!topicMode && selectedGoal === 'highlight') {
    // A repeat click (same variation, caption already shown) moves to the next wording.
    const seenCaptions = new Set((recent || readRecentCaptions(store)).map(String))
    let strict = strictBruttiProductCaption({ name, record, note, variation: index })
    for (let step = 1; step < 3 && seenCaptions.has(fingerprint(strict.facebook)); step += 1) {
      strict = strictBruttiProductCaption({ name, record, note, variation: index + step })
    }
    const result = {
      facebook: strict.facebook,
      instagram: strict.instagram,
      tiktok: strict.tiktok,
      variation: index,
      structureId: 'strict-product-3-line',
      usedFacts: [
        ...(readField(record.dimensions || record.dimension) ? ['dimensions'] : []),
        ...(readField(record.material || record.materials) ? ['material'] : []),
        ...(readField(record.finishing || record.finish) ? ['finishing'] : []),
        ...(readField(record.colour || record.color) ? ['colour'] : []),
        ...(readField(note) || readField(record.notes) || readField(record.description) ? ['notes'] : []),
      ],
      styleVersion: bruttiCaptionStyle.meta?.version,
      playbookVersion: bruttiFbCaptionPlaybook.version,
      playbookReady: Boolean(productDetails(record, { includePrice: false }).completeness?.ready),
      postType: selectedGoal,
      mode: 'product',
    }
    if (remember) {
      const mark = fingerprint(strict.facebook)
      rememberCaption(mark, store)
      rememberLines(strict.templateLines, store)
    }
    return result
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
    const highlightDetails = selectedGoal === 'highlight' && details.playbookReady !== true ? '' : details.text
    build = selectedGoal === 'highlight'
      ? (attempt) => buildHighlightOnce({
        name,
        note: mergedNote,
        motifHint: [readField(record.category), readField(record.description), readField(record.material)].filter(Boolean).join(' '),
        category: readField(record.category),
        size: details.dimensions || '',
        finishing: details.finishing || '',
        detailsText: highlightDetails,
        hookOffset: index + kindSalt,
        rotation: rotation + attempt,
      })
      : (attempt) => buildOnce({
      name,
      kind,
      goal: selectedGoal,
      note: mergedNote,
      motifHint: [readField(record.category), readField(record.description), readField(record.material)].filter(Boolean).join(' '),
      category: readField(record.category),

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
