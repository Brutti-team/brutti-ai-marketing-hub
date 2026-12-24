// Topic-based captions for Content Studio post types that are not a product:
// Event, Hiring, Behind the scenes, Tips, Custom, and a project post with no product.
// Voice: Brutti Soul Master, docs/brutti-caption-style.md and docs/brutti-fb-caption-playbook.md.
// Local only: no network, no paid model. Short BM, light Sabah (mau, sudah, ndak, ngam, kasi, ni, ja).
// Never bah, no hashtags, 0 to 2 emoji, no hard sell. The only facts written are the Topic and the
// Key points the user typed. An event, a vacancy or a tip is never called a piece or "ruang kamu".
// Announcement posts (Event, Hiring) put the key info on line 1, as the Reach playbook says.

import { captionDisplayName, isBlankField } from './bmCaptionGenerator.js'
import { detectMotif, weaveNoteSentence } from './bmStyleBankCaptions.js'

export const TOPIC_ONLY_GOALS = ['event', 'hiring', 'custom']
export const TOPIC_GOALS = ['event', 'hiring', 'behind', 'tips', 'custom', 'customer']

const DIALECT = /\b(teda|ngam|kasi|jaaa|ni|tinguk|bikin|mau)\b/i
const EMOJI_MARK = /\p{Extended_Pictographic}\uFE0F?/gu
const MAX_EMOJI = 2
// Berlys's 6-year FB audit: story/scene hooks median Reach 488 vs question hooks 194. Story/scene hooks appear
// three times in the fresh-line pick, question hooks once.
const SCENE_WEIGHT = 3
const QUESTION_HOOK = /\?\s*\p{Extended_Pictographic}*\uFE0F?$/u
const weightScene = (list) => (list || []).flatMap((item) => (QUESTION_HOOK.test(item) ? [item] : Array(SCENE_WEIGHT).fill(item)))

// Written from how Gley and Berlys write for Brutti (Oct to Dec 2026) and Michelle's caption engine brief:
// hook, then a line that answers the hook, then one useful point, then a calm close. Sabah BM with a little English
// ("practical", "real", "see you"), "kamurang" for the audience, soft CTA only, no hashtag, no hard sell, no "bah".
const BANKS = {
  event: {
    lead: [
      (t) => `Kami ada ${t}.`,
      (t) => `Jumpa kami di ${t}.`,
      (t) => `Ini dia, ${t}.`,
      (t) => `${t}, kami mau jumpa kamurang.`,
    ],
    hooks: [
      'Mau tinguk sendiri macam mana team Brutti bikin kerja? 👀',
      'Kami mau jumpa kamurang dari dekat. 😊',
      'Ada satu event yang kami tunggu. ✨',
      'Kamu sudah tahu pasal yang ni? 🤭',
      'Singgah kalau kamu ada masa. 😊',
    ],
    mids: [
      'Datang tinguk sendiri, kenal team Brutti.',
      'Bawa family atau kawan sekali, kami senang kamurang singgah.',
      'Kalau ada soalan, tanya ja kami masa tu.',
      'Boleh sembang-sembang dengan team Brutti dulu.',
      'Singgah sekejap pun ngam, real experience lagi best.',
    ],
    closes: [
      'See you di sana! ✨',
      'Kami tunggu kamurang. 😍',
      'Share pada kawan yang mau ikut sama.',
      'Jumpa di sana ya. ✨',
      'Sampai jumpa nanti. 😊',
    ],
    tiktokLead: [
      (t) => `Jumpa kami di ${t} ni.`,
      (t) => `${t} ni, kami mau jumpa kamurang.`,
      (t) => `Kami ada ${t} ni, singgah ya.`,
    ],
    tiktokHooks: ['Kami mau jumpa kamurang. ✨', 'Singgah ya. 😊', 'Mau kenal kami? 😍'],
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
      'Satu peluang untuk join team Brutti. ✨',
      'Kami mau kenal kamu dulu. 😊',
    ],
    mids: [
      'Kalau kamu rasa ngam, cerita ja sikit pasal diri kamu.',
      'Kalau bukan kamu, mungkin kawan kamu yang ngam.',
      'Cerita ja apa yang kamu minat dan boleh buat.',
      'Mau belajar pun tidak apa, yang penting kamu serius.',
    ],
    closes: [
      'Kami tunggu cerita kamu. ✨',
      'Kalau ngam, mesej ja team Brutti.',
      'Share pada kawan yang mungkin berminat. 😊',
      'Terima kasih sebab sudi baca. 😊',
      'Semoga jumpa yang ngam dengan team ni. ✨',
    ],
    tiktokLead: [
      (t) => `Team Brutti cari ${t} ni.`,
      (t) => `${t}? Kami mau kenal kamu.`,
      (t) => `Ada tempat untuk ${t} ni.`,
    ],
    tiktokHooks: ['Mau join team kami? ✨', 'Kamu yang kami cari? 😉', 'Tinguk ni dulu. ✨'],
  },
  behind: {
    lead: [
      (t) => `Kali ni kami tunjuk ${t}.`,
      (t) => `Hari ni cerita pasal ${t}.`,
      (t) => `Ini ${t}, dari sisi kami.`,
      (t) => `${upperFirst(t)} ni kami tunjuk sikit dari dekat.`,
    ],
    hooks: [
      'Pernah terfikir macam mana kerja ni dibuat? 👀',
      'Yang kamu nampak siap, ini sebelum tu.',
      'Jarang nampak bahagian ni kan? 🤭',
      'Nampak simple kan? Tapi ada cerita di belakang. ✨',
      'Sebelum siap, ada bahagian ni dulu.',
      'Mulanya papan kosong ja, lepas tu kami ukur, potong dan sanding satu-satu.',
    ],
    mids: [
      'Nampak simple, tapi ada kerja di belakang dia.',
      'Kerja tangan, pelan-pelan, kami kasi kemas.',
      'Setiap langkah kami buat satu-satu.',
      'Dari tangan team sampai siap, semua kami buat sendiri.',
      'Bahagian macam ni yang orang jarang nampak.',
    ],
    closes: [
      'Simple dari luar, tapi setiap bahagian ada purpose. ✨',
      'Kerja tangan macam ni yang kami suka share.',
      'Terima kasih sebab sudi tinguk. 😊',
      'Itu ja untuk kali ni. ✨',
      'Nanti kami share lagi proses yang lain.',
    ],
    tiktokLead: [
      (t) => `${t} ni, jarang orang nampak.`,
      (t) => `Tinguk ${t} ni sekejap.`,
      (t) => `Selalu nampak hasil, kali ni kami tunjuk ${t} pula.`,
    ],
    tiktokHooks: ['Tinguk sekejap. 😍', 'Jarang nampak kan? 🤭', 'Orang di belakang kerja ni. 👀'],
  },
  tips: {
    lead: [
      (t) => `Tip kali ni pasal ${t}.`,
      (t) => `Pasal ${t}, ada satu perkara kami mau kongsi.`,
      (t) => `Kongsi sikit pasal ${t}.`,
      (t) => `Tip ringkas untuk ${t}.`,
    ],
    hooks: [
      'Kamu ndak pasti mula dari mana? 🤔',
      'Tip kecil, tapi senang diikut. 😉',
      'Kadang benda kecil yang kasi beza.',
      'Senang ja, tapi ramai terlepas pandang. 🤭',
      'Satu tip sebelum kamu mula. ✨',
    ],
    mids: [
      'Mula dari yang senang dulu, baru yang lain.',
      'Tidak perlu semua sekali, satu-satu pun ngam.',
      'Ikut cara yang practical untuk kamu buat setiap hari.',
      'Kami kongsi ni sebab kami pun buat macam tu.',
    ],
    closes: [
      'Simpan post ni, senang mau tinguk balik. ✨',
      'Ada cara lain yang kamu guna? Cerita ja. 😊',
      'Share pada kawan yang perlu tip ni.',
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
      'Kamu sudah nampak yang ni? 🤭',
    ],
    mids: [
      'Cerita dia ringkas ja, tapi kami mau kamurang tahu.',
      'Simple ja, tapi kami mau kamu tahu.',
      'Kalau ngam, simpan atau share pada kawan.',
    ],
    closes: [
      'Kalau ada soalan, cerita ja kat kami.',
      'Terima kasih sebab sudi baca. 😊',
      'Sampai jumpa lagi. ✨',
      'Kami senang kamu singgah baca. 😊',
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
      'Bila keperluan client jelas, kerja pun lebih senang. ✨',
      'Lagi satu kerja sudah siap. ✨',
      'Satu projek yang kami bikin ikut ruang client. 😊',
      'Terima kasih sebab percaya kerja tangan sini.',
    ],
    mids: [
      'Kami buat ikut cara client guna ruang tu.',
      'Terima kasih pada client yang sudah percaya kerja kami.',
      'Setiap projek lain, kami buat satu-satu.',
      'Setiap projek ada keperluan yang berbeza.',
    ],
    closes: [
      'Ada idea untuk rumah kamurang? Cerita ja dengan team Brutti.',
      'Simple dari luar, practical bila digunakan. ✨',
      'Terima kasih sebab sudi tinguk. 😊',
      'Kalau ngam, cerita ja kat team Brutti.',
    ],
    tiktokLead: [
      (t) => `Projek ${t} ni sudah siap.`,
      (t) => `Tinguk hasil ${t} ni.`,
      (t) => `${t} ni, kerja tangan team.`,
    ],
    tiktokHooks: ['Sudah siap. ✨', 'Tinguk ni dulu. 😊', 'Hasil tangan team. 😍'],
  },
}

// Two topic lines repeat an idea when they share an idea group or two content words.
const TOPIC_IDEA_GROUPS = [/\bada kerja\b|memang kerja/i, /nampak simple|simple dari luar/i, /jumpa|see you|sampai jumpa/i]
const TOPIC_STEM_SKIP = new Set(['yang', 'untuk', 'dengan', 'jadi', 'nampak', 'lebih', 'dalam', 'satu', 'kami', 'kamu', 'kamurang', 'dari', 'pada', 'atau', 'sudah', 'boleh', 'kalau', 'setiap', 'dia', 'pun', 'sini', 'macam', 'buat', 'lagi', 'juga'])
function topicSharesIdea(a = '', b = '') {
  if (TOPIC_IDEA_GROUPS.some((g) => g.test(a) && g.test(b))) return true
  const st = (t) => new Set(String(t).toLowerCase().replace(/[^a-z0-9à-ÿ ]+/gi, ' ').split(/\s+/).filter((w) => w.length > 3 && !TOPIC_STEM_SKIP.has(w)).map((w) => w.slice(0, 5)))
  const sa = st(a)
  const sb = st(b)
  let shared = 0
  sa.forEach((w) => { if (sb.has(w)) shared += 1 })
  return shared >= 2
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
  const shown = captionDisplayName(text)
  // "Proses finishing" typed in sentence case reads naturally mid-sentence as "proses finishing". Names keep their capitals.
  return /^[A-Z][a-z]+(?:\s+[a-z0-9]+)+$/.test(shown) ? shown.charAt(0).toLowerCase() + shown.slice(1) : shown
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
  if (type === 'customer') {
    const points = items.map((item) => item.replace(/[.!?]+$/u, '')).filter(Boolean).join(' and ')
    const feedback = [
      'A little feedback that means a lot to us. ❤️',
      'Big thanks to our client for sharing your experience with Brutti!',
      points
        ? `Happy to know yang ${name} ni menjadi their top choice for ${points}.`
        : `Happy to know yang ${name} ni menjadi their top choice.`,
      'Your support means a lot to our team.',
      'Kami akan terus belajar, improve and do better!',
    ].join('\n\n')
    const tiktok = ''
    return { facebook: feedback, instagram: feedback, tiktok, hook: 'A little feedback that means a lot to us.', kind: type, templateLines: [], usedFacts: items.length ? ['topic', 'notes'] : ['topic'] }
  }
  const entries = []
  const add = (text, tpl) => entries.push({ text, tpl })

  const rank = new Map()
  recentLines.forEach((key, at) => { if (!rank.has(key)) rank.set(key, at) })
  const hook = pickFresh(rng, weightScene(bank.hooks), rank)
  const leadFn = pickFresh(rng, bank.lead, rank, undefined, (fn) => lineKey(fn(name)))
  
  const close = pickFresh(rng, bank.closes, rank)
  const topicLine = leadFn(name)

  let facts = items
  const shares = (a, b) => topicSharesIdea(a, b)
  const fresh = (list, used) => {
    // Avoid reusing explanation lines from recent regenerations as well as
    // avoiding repeated ideas inside the same caption.
    const all = (list || []).filter(Boolean)
    const unused = all.filter((line) => !rank.has(lineKey(line)))
    const pool = unused.length ? unused : all
    const scan = (lines) => {
      const start = Math.floor(rng() * lines.length)
      for (let step = 0; step < lines.length; step += 1) {
        const line = lines[(start + step) % lines.length]
        if (!used.some((other) => other && shares(other, line))) return line
      }
      return ''
    }
    const picked = scan(pool)
    // Prefer lines not used lately, but never drop below 3 lines just because every
    // non-repeating line was used recently: reuse the oldest-safe line from the full bank.
    if (picked || pool === all) return picked
    return scan(all)
  }
  if (type === 'event') {
    const first = items[0] || ''
    if (first && first.length <= 72 && !/[?!]$/.test(first)) {
      add(`${upperFirst(name)}: ${first}`, false)
      facts = items.slice(1)
    } else {
      add(topicLine, true)
    }
    const explain = fresh(bank.mids, entries.map((e) => e.text))
    if (explain) add(explain, true)
    if (facts.length) {
      const woven = weaveNoteSentence(facts.join(', '))
      if (woven) add(woven, false)
    }
  } else if (type === 'hiring') {
    add(topicLine, true)
    mergeItems(facts, 2).forEach((item) => add(item, false))
    add(hook, true)
  } else {
    add(hook, true)
    add(topicLine, true)
    if (facts.length && type === 'tips') {
      // Several typed tips stay one tip per line.
      mergeItems(facts, 2).forEach((item) => add(item, false))
    } else if (facts.length) {
      // Michelle (21 Dec 2026): weave the Note into the caption instead of tacking it on raw.
      const noteMotif = detectMotif(name, note)
      const woven = weaveNoteSentence(facts.join(', '), { motif: noteMotif })
      if (noteMotif) {
        const motifLine = noteMotif === 'islamic'
          ? 'Motif Islamik dia kemas dan tenang, bagi sentuhan eksklusif pada ruang.'
          : 'Corak tradisional dia bawa identiti Sabah, dengan detail kerja tangan yang kemas.'
        add(motifLine, true)
      }
      if (woven) add(woven, false)
      else if (!noteMotif) mergeItems(facts, 1).forEach((item) => add(item, false))
    }
    else {
      const practical = fresh(bank.mids, entries.map((e) => e.text))
      if (practical) add(practical, true)
    }
  }
  // Soft close only when it adds something and repeats nothing. Keep at least 3 lines.
  const used = entries.map((e) => e.text)
  const closeOk = close && !used.some((other) => shares(other, close))
  if (type === 'hiring') add(close, true)
  else if (closeOk && (entries.length < 4)) add(close, true)
  if (entries.length < 3) {
    const extra = fresh([...bank.mids, ...bank.closes], entries.map((e) => e.text))
    if (extra) entries.splice(entries.length - 1, 0, { text: extra, tpl: true })
  }
  if (entries.length > 4) entries.length = 4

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
