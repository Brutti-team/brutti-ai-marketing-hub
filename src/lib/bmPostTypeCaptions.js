// Topic-based captions for Content Studio post types that are not a product:
// Event, Hiring, Behind the scenes, Tips, Custom, and a project post with no product.
// Voice: Brutti Soul Master, docs/brutti-caption-style.md and docs/brutti-fb-caption-playbook.md.
// Local only: no network, no paid model. Short BM, light Sabah (mau, sudah, ndak, ngam, kasi, ni, ja).
// Never bah, no hashtags, 0 to 2 emoji, no hard sell. The only facts written are the Topic and the
// Key points the user typed. An event, a vacancy or a tip is never called a piece or "ruang kamu".
// Announcement posts (Event, Hiring) put the key info on line 1, as the Reach playbook says.

import { captionDisplayName, isBlankField } from './bmCaptionGenerator.js'

export const TOPIC_ONLY_GOALS = ['event', 'hiring', 'custom']
export const TOPIC_GOALS = ['event', 'hiring', 'behind', 'tips', 'custom', 'customer']

const DIALECT = /\b(teda|ngam|kasi|jaaa|ni|tinguk|bikin|mau)\b/i
const EMOJI_MARK = /\p{Extended_Pictographic}\uFE0F?/gu
const MAX_EMOJI = 2

const BANKS = {
  event: {
    lead: [
      (t) => `Kami ada ${t}.`,
      (t) => `Jumpa kami di ${t}.`,
      (t) => `Ini dia, ${t}.`,
      (t) => `Untuk ${t}, kami mau jumpa kamu.`,
    ],
    hooks: [
      'Mau jumpa kami dari dekat? 😍',
      'Kami mau jumpa kamu. ✨',
      'Kamu sudah tahu pasal yang ni? 🤭',
      'Ada berita untuk kamu. ✨',
      'Singgah kalau kamu ada masa. 😊',
      'Jangan malu-malu, mari kenal kami.',
    ],
    mids: [
      'Datang tinguk sendiri, kenal team Brutti.',
      'Bawa family atau kawan sekali, kami senang kamu singgah.',
      'Kalau ada soalan, tanya ja kami masa tu.',
      'Boleh kenal kami lebih dekat, cerita-cerita dulu.',
      'Singgah sekejap pun ngam.',
    ],
    closes: [
      'Jumpa di sana ya. ✨',
      'Kami tunggu kamu. 😍',
      'Share pada kawan yang mau ikut sama.',
      'Kalau mau tahu lebih, cerita ja kat kami.',
      'Sampai jumpa nanti. 😊',
    ],
    tiktokLead: [
      (t) => `Jumpa kami di ${t} ni.`,
      (t) => `${t} ni, kami mau jumpa kamu.`,
      (t) => `Kami ada ${t} ni, singgah ya.`,
    ],
    tiktokHooks: ['Kami mau jumpa kamu. ✨', 'Singgah ya. 😊', 'Mau kenal kami? 😍'],
  },
  hiring: {
    lead: [
      (t) => `Kami cari ${t}.`,
      (t) => `Team Brutti mau tambah ${t}.`,
      (t) => `Ada tempat untuk ${t}.`,
      (t) => `Jawatan kali ni: ${t}.`,
    ],
    hooks: [
      'Mungkin ni yang kamu tunggu. 🤭',
      'Kamu atau kawan kamu yang kami cari? 😉',
      'Satu peluang untuk join Team Brutti. ✨',
      'Kami mau kenal kamu dulu. 😊',
      'Kalau kamu minat, ni masa dia. ✨',
    ],
    mids: [
      'Kalau kamu rasa ngam, cerita ja sikit pasal diri kamu.',
      'Tag atau share pada kawan yang mungkin berminat.',
      'Cerita ja apa yang kamu minat dan boleh buat.',
      'Tidak perlu malu, cerita ja kat kami.',
    ],
    closes: [
      'Kami tunggu cerita kamu. ✨',
      'Kalau ngam, cerita ja kat team Brutti.',
      'Share pada kawan yang mungkin berminat. 😊',
      'Terima kasih sebab sudi baca. 😊',
      'Semoga jumpa yang ngam dengan Team ni. ✨',
    ],
    tiktokLead: [
      (t) => `Team Brutti cari ${t} ni.`,
      (t) => `${t}? Kami mau kenal kamu.`,
      (t) => `Ada tempat untuk ${t} ni.`,
    ],
    tiktokHooks: ['Mau join Team kami? ✨', 'Kamu yang kami cari? 😉', 'Tinguk ni dulu. ✨'],
  },
  behind: {
    lead: [
      (t) => `Kali ni kami tunjuk ${t}.`,
      (t) => `Hari ni cerita pasal ${t}.`,
      (t) => `Ini ${t}, dari sisi kami.`,
      (t) => `Cerita di belakang ${t}.`,
    ],
    hooks: [
      'Behind the scene. ✨',
      'Jarang nampak bahagian ni kan? 🤭',
      'Yang kamu nampak siap, ini sebelum tu.',
      'Kami tunjuk sikit kerja belakang tabir. 😉',
      'Nampak simple kan? Tapi ada cerita di belakang. ✨',
      'Sebelum siap, ada bahagian ni dulu.',
    ],
    mids: [
      'Nampak simple, tapi ada kerja di belakang dia.',
      'Kerja tangan, pelan-pelan, kami kasi kemas.',
      'Setiap langkah kami buat satu-satu.',
      'Dari tangan Team sampai siap.',
      'Bahagian macam ni yang orang jarang nampak.',
    ],
    closes: [
      'Nampak simple, tapi ada kerja. ✨',
      'Kalau kamu mau tinguk lagi, cerita ja kat kami.',
      'Terima kasih sebab sudi tinguk. 😊',
      'Itu ja untuk kali ni. ✨',
      'Kerja tangan macam ni yang kami suka share.',
    ],
    tiktokLead: [
      (t) => `${t} ni, jarang orang nampak.`,
      (t) => `Tinguk ${t} ni sekejap.`,
      (t) => `Kali ni kami tunjuk ${t} ni.`,
    ],
    tiktokHooks: ['Behind the scene. ✨', 'Jarang nampak kan? 🤭', 'Tinguk sekejap. 😍'],
  },
  tips: {
    lead: [
      (t) => `Tip kali ni pasal ${t}.`,
      (t) => `Pasal ${t}, ada satu perkara kami mau kongsi.`,
      (t) => `Kongsi sikit pasal ${t}.`,
      (t) => `Tip ringkas untuk ${t}.`,
    ],
    hooks: [
      'Ada satu tip ja, tapi berguna. ✨',
      'Kamu ndak pasti mula dari mana? 🤔',
      'Tip kecil, tapi senang diikut. 😉',
      'Kadang benda kecil yang kasi beza.',
      'Satu tip sebelum kamu mula. ✨',
      'Senang ja, tapi ramai terlepas pandang. 🤭',
    ],
    mids: [
      'Mula dari yang senang dulu, baru yang lain.',
      'Tidak perlu semua sekali, satu-satu pun ngam.',
      'Ikut cara yang kamu boleh buat setiap hari.',
      'Ikut mana yang ngam dengan kamu.',
      'Kami kongsi ni sebab kami pun buat macam tu.',
    ],
    closes: [
      'Simpan post ni, senang mau tinguk balik. ✨',
      'Ada cara lain yang kamu guna? Cerita ja. 😊',
      'Share pada kawan yang perlu tip ni.',
      'Kalau mau tahu lebih, cerita ja kat kami.',
      'Semoga berguna. 😊',
    ],
    tiktokLead: [
      (t) => `Tip ${t} ni, senang ja.`,
      (t) => `Satu tip pasal ${t}, tinguk ni.`,
      (t) => `${t}? Ni tip dia.`,
    ],
    tiktokHooks: ['Satu tip ja. ✨', 'Simpan dulu ni. 😉', 'Senang ja kan? 😊'],
  },
  custom: {
    lead: [
      (t) => `Hari ni pasal ${t}.`,
      (t) => `Kami mau kongsi ${t}.`,
      (t) => `Cerita kali ni: ${t}.`,
      (t) => `Ini dia, ${t}.`,
    ],
    hooks: [
      'Ada satu cerita untuk kamu. ✨',
      'Kami mau kongsi sesuatu. 😊',
      'Sekejap ja, tinguk yang ni. 😉',
      'Hari ni kami mau cerita sikit.',
      'Kamu sudah nampak yang ni? 🤭',
    ],
    mids: [
      'Cerita dia ringkas ja, tapi kami mau kamu tahu.',
      'Simple ja, tapi kami mau kamu tahu.',
      'Kalau ngam, simpan atau share pada kawan.',
      'Ikut ja cerita kami dari sini.',
    ],
    closes: [
      'Kalau ada soalan, cerita ja kat kami.',
      'Terima kasih sebab sudi baca. 😊',
      'Sampai jumpa lagi. ✨',
      'Kami senang kamu singgah baca. 😊',
      'Share pada kawan kalau kamu rasa ngam.',
    ],
    tiktokLead: [
      (t) => `${t} ni, tinguk sekejap.`,
      (t) => `Kami mau kongsi ${t} ni.`,
      (t) => `Hari ni pasal ${t} ni.`,
    ],
    tiktokHooks: ['Tinguk sekejap. 😉', 'Kami mau kongsi. ✨', 'Ada cerita ni. 😊'],
  },
  customer: {
    lead: [
      (t) => `Projek ${t} sudah siap.`,
      (t) => `Ini hasil ${t}.`,
      (t) => `Kali ni, ${t}.`,
    ],
    hooks: [
      'Kami mau share hasil ni dengan kamu. 😍',
      'Cantiknya hasil ni. 😍',
      'Terima kasih sebab percaya kerja tangan sini.',
      'Lagi satu kerja sudah siap. ✨',
      'Ada cerita di sebalik hasil ni. ✨',
    ],
    mids: [
      'Kami buat ikut cerita dan cara client guna.',
      'Terima kasih pada client yang sudah percaya kerja kami.',
      'Kami jaga kerja tu sampai siap dengan teliti.',
      'Setiap projek lain, kami buat satu-satu.',
    ],
    closes: [
      'Kalau kamu ada idea, cerita ja kat kami.',
      'Hanya di Brutti.',
      'Nampak simple, tapi ada kerja. ✨',
      'Terima kasih sebab sudi tinguk. 😊',
      'Kalau ngam, cerita ja kat team Brutti.',
    ],
    tiktokLead: [
      (t) => `Projek ${t} ni sudah siap.`,
      (t) => `Tinguk hasil ${t} ni.`,
      (t) => `${t} ni, kerja tangan Team.`,
    ],
    tiktokHooks: ['Sudah siap. ✨', 'Cantiknya hasil ni. 😍', 'Tinguk ni dulu. 😊'],
  },
}

function clean(value = '') {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function finish(text) {
  const value = clean(text)
  if (!value) return ''
  if (/[.!?…~]$/.test(value) || /\p{Extended_Pictographic}\uFE0F?$/u.test(value)) return value
  return `${value}.`
}

function upperFirst(text) {
  const value = clean(text)
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : ''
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

function pick(rng, list, skip) {
  const pool = (list || []).filter((item) => item !== skip)
  return pool.length ? pool[Math.floor(rng() * pool.length)] : ''
}

// Pick from a bank, preferring lines that are not in the recent list (newest first).
// If every line was used lately, take the one used longest ago, so two clicks in a row never match.
function pickFresh(rng, list, rank, skip, keyOf = (item) => lineKey(item)) {
  const pool = (list || []).filter((item) => item !== skip)
  if (!pool.length) return ''
  const fresh = pool.filter((item) => !rank.has(keyOf(item)))
  if (fresh.length) return fresh[Math.floor(rng() * fresh.length)]
  const oldest = Math.max(...pool.map((item) => rank.get(keyOf(item))))
  const ties = pool.filter((item) => rank.get(keyOf(item)) === oldest)
  return ties[Math.floor(rng() * ties.length)]
}

// The comparison key of a template line (case, spacing and end punctuation ignored).
export function lineKey(text = '') {
  return clean(text).toLowerCase().replace(/[.!?…~\s]+$/u, '')
}

// A typed price is never written into a caption.
function stripPrice(value = '') {
  return String(value ?? '')
    .replace(/\b(?:price|harga)\s*(?:starts\s+from|bermula(?:\s+dari)?)?\s*:?\s*(?:RM\s*)?\d[\d,.]*/gi, '')
    .replace(/\bRM\s*\d[\d,]*(?:\.\d+)?(?:\s*only)?/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
}

// "Tips jaga kayu" under the Tips type reads "Tip kali ni pasal jaga kayu", not "pasal Tips jaga kayu".
function topicForType(goal, topic) {
  let text = clean(topic)
  if (goal === 'tips') text = clean(text.replace(/^(?:tips?|petua)\s*(?:pasal|tentang|untuk|:|-)?\s+/i, '')) || text
  if (goal === 'hiring') text = clean(text.replace(/^(?:hiring|vacancy|jawatan\s+kosong|kami\s+cari)\s*(?::|-)?\s+/i, '')) || text
  return captionDisplayName(text)
}

// Key points: one fact per line the user typed (or per sentence). Never reworded, never added to.
export function keyPointItems(note = '') {
  // Read the raw text: line breaks mark one key point per line.
  const raw = String(note ?? '')
  if (isBlankField(raw)) return []
  const text = stripPrice(raw)
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/u))
    .map((item) => clean(item.replace(/^\s*(?:(?:-|•|\*|▪️|–|—)+|\d{1,2}[.)])\s*/u, '')))
    .filter(Boolean)
    .map((item) => finish(upperFirst(item)))
}

function mergeItems(items, max) {
  if (items.length <= max) return items
  return [...items.slice(0, max - 1), items.slice(max - 1).join(' ')]
}

function limitEmoji(lines, max = MAX_EMOJI) {
  let seen = 0
  return lines.map((line) => line.replace(EMOJI_MARK, (mark) => {
    seen += 1
    return seen <= max ? mark : ''
  }).replace(/\s+([.,!?])/g, '$1').replace(/[ ]{2,}/g, ' ').trim())
}

function joinLines(lines) {
  return lines.map((item) => upperFirst(finish(item).replace(/\.\.$/, '.'))).filter(Boolean).join('\n\n')
}

export function hasSabahVoice(text = '') {
  return DIALECT.test(text)
}

// One caption build. Returns the Facebook & Instagram text, the TikTok text and the template lines used
// (so the caller can avoid repeating them on the next click).
export function buildTopicCaptionOnce({ topic, goal = 'custom', note = '' }, seed, recentLines = []) {
  const type = BANKS[goal] ? goal : 'custom'
  const bank = BANKS[type]
  const rng = mulberry32(seed)
  const name = topicForType(type, topic)
  const items = keyPointItems(note)
  const entries = []
  const add = (text, tpl) => entries.push({ text, tpl })

  const rank = new Map()
  recentLines.forEach((key, at) => { if (!rank.has(key)) rank.set(key, at) })
  const hook = pickFresh(rng, bank.hooks, rank)
  const leadFn = pickFresh(rng, bank.lead, rank, undefined, (fn) => lineKey(fn(name)))
  const mid1 = pickFresh(rng, bank.mids, rank)
  const mid2 = pickFresh(rng, bank.mids, rank, mid1)
  const close = pickFresh(rng, bank.closes, rank)
  const topicLine = leadFn(name)

  let facts = items
  if (type === 'event') {
    const first = items[0] || ''
    if (first && first.length <= 72 && !/[?!]$/.test(first)) {
      add(`${upperFirst(name)}: ${first}`, false)
      facts = items.slice(1)
    } else {
      add(topicLine, true)
    }
    add(hook, true)
    mergeItems(facts, 1).forEach((item) => add(item, false))
  } else if (type === 'hiring') {
    add(topicLine, true)
    mergeItems(facts, 2).forEach((item) => add(item, false))
    add(hook, true)
  } else {
    add(hook, true)
    add(topicLine, true)
    mergeItems(facts, 2).forEach((item) => add(item, false))
  }
  const midAt = entries.length
  add(mid1, true)
  add(close, true)

  // Keep 4 or 5 short lines: drop the middle line first, add a second middle line if short.
  if (entries.length > 5) entries.splice(midAt, 1)
  if (entries.length < 4) entries.splice(entries.length - 1, 0, { text: mid2, tpl: true })

  const lines = limitEmoji(entries.map((item) => finish(item.text)))
  const facebook = joinLines(lines)

  const ttLead = pick(rng, bank.tiktokLead)(name)
  const ttHook = pickFresh(rng, bank.tiktokHooks, rank)
  const ttLines = limitEmoji(items.length ? [ttLead, items[0]] : [ttHook, ttLead])
  const tiktok = joinLines(ttLines)

  const templateLines = [
    ...entries.filter((item) => item.tpl).map((item) => lineKey(item.text)),
    ...(items.length ? [] : [lineKey(ttHook)]),
  ]
  return { facebook, instagram: facebook, tiktok, hook, kind: type, templateLines, usedFacts: items.length ? ['topic', 'notes'] : ['topic'] }
}
