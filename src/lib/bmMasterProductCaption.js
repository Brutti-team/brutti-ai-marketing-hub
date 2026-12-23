// Product Highlight captions follow Michelle's "BRUTTI CAPTION GENERATOR — MASTER SYSTEM INSTRUCTION"
// (22 Dec 2026) in full. Where it conflicts with older caption rules, the 22 Dec instruction wins.
import { productDetails } from './bmCaptionGenerator.js'
import { bruttiCategoryOf, guideMotif, sizeScale } from './bruttiProductCaptionGuide.js'
import { sanitizePlaybookCaption } from './bruttiFbCaptionPlaybook.js'
import { buildBruttiTemplateBankLines } from './bruttiCaptionTemplateBank.js'

const ETHNIC_NAMES = /\b(?:kadazan(?:dusun)?|dusun|bajau|murut|rungus|iranun|lotud|suluk|tausug|bisaya|lundayeh|orang sungai|kimaragang|tatana)\b/gi
const BLANK = /^(?:-|—|–|n\/?a|na|null|undefined|none|nil|tiada|tbd|tba|tbc|kosong|blank|unknown|tidak ada)$/i

function clean(value = '') {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}
function readField(value) {
  const text = clean(value)
  return !text || BLANK.test(text) ? '' : text
}
function pick(list, at) {
  return list[((at % list.length) + list.length) % list.length]
}
function cap(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text
}
function lowerFirst(text) {
  return /^[A-Z][a-z]/.test(text) && !/^[A-Z]{2,}/.test(text) ? text[0].toLowerCase() + text.slice(1) : text
}
function words(text) {
  return clean(text).split(' ').filter(Boolean).length
}

// Banned words (never nak / tak / mahu) plus bah, which earlier rules already banned.
function fixWords(text) {
  return String(text || '')
    .replace(/\bnak\b/gi, 'mau')
    .replace(/\bmahu\b/gi, 'mau')
    .replace(/\btak\b/gi, 'ndak')
    .replace(/\bbah\b/gi, '')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/[ ]+([,!.?])/g, '$1')
    .trim()
}

// Category angles, section 4 of the master instruction. Line 1 phrases follow the product name.
const ANGLES = {
  'Beds & Bunkbeds': {
    l1: ['untuk jimat ruang bilik', 'untuk bilik yang lebih kemas', 'untuk keselesaan harian dalam bilik', 'untuk bilik anak atau family', 'untuk ruang tidur yang practical'],
    l2: ['Selesa untuk rehat harian & senang mau guna setiap hari', 'Practical untuk rutin harian & bantu bilik nampak lebih teratur', 'Rehat yang selesa & ruang bilik lebih tersusun', 'Senang mau guna setiap hari & bantu bilik kekal kemas'],
    l2noun: 'bilik',
    l3: ['Bilik nampak luas & selesa untuk anak atau family', 'Cozy, kemas & selesa untuk rehat setiap hari', 'Simple, practical & ngam untuk bilik', 'Kemas & selesa untuk rutin tidur harian'],
  },
  'Built in Cabinet': {
    l1: ['custom ikut ruang rumah', 'untuk simpan barang dengan kemas', 'untuk ruang simpanan yang ngam', 'custom untuk ruang kamu', 'untuk rumah yang lebih kemas'],
    l2: ['Kemas ngam dengan dinding, semua barang ada tempat simpan sendiri', 'Semua barang ada tempat simpan sendiri & ruang terus kurang serabut', 'Custom fit & bantu sorok barang berselerak dengan kemas', 'Barang harian tersusun & senang mau dicapai'],
    l2noun: 'rumah',
    l3: ['Clean look & terus kurang serabut untuk rumah', 'Kemas, practical & ngam untuk rumah', 'Simple & clean look untuk ruang rumah', 'Ruang nampak lebih kemas & selesa'],
  },
  'Displays & Mementos': {
    l1: ['dengan kerja tangan yang kemas', 'untuk simpan kenangan bermakna', 'untuk display yang ada personal touch', 'untuk hadiah atau kenangan istimewa'],
    l2: ['Detail halus & sesuai untuk hadiah, anugerah, atau simpan kenangan bermakna', 'Kerja tangan yang teliti & sesuai untuk display atau hadiah', 'Personal touch yang kemas & sesuai untuk simpan kenangan', 'Detail yang kemas & sesuai untuk dipamerkan'],
    l2noun: 'display',
    l3: ['Simple, eksklusif & sedap mata memandang', 'Simple & bermakna untuk ruang kamu', 'Eksklusif, kemas & ngam untuk display', 'Ada personal touch yang buat ruang lebih bermakna'],
  },
  Kiosks: {
    l1: ['untuk berniaga atau event', 'untuk jualan dan pop-up', 'untuk setup bisnes yang practical', 'untuk event atau gerai'],
    l2: ['Practical untuk setup jualan & senang mau guna', 'Senang mau setup & nampak kemas depan pelanggan', 'Practical untuk workstation & senang mau guna', 'Setup yang practical & nampak kemas'],
    l2noun: 'setup',
    l3: ['Senang bawa pergi mana-mana & tetap nampak kemas!', 'Practical, kemas & ngam untuk bisnes', 'Clean look & ngam untuk event atau kedai', 'Simple, practical & senang mau guna'],
  },
  Panels: {
    l1: ['untuk naikkan seri ruang', 'untuk bagi mood baru pada ruang', 'untuk backdrop atau dinding', 'untuk sudut rumah atau kedai'],
    l2: ['Nampak kemas & senang guna', 'Bagi mood baru pada ruang tanpa renovation besar', 'Nampak kemas & seamless ja kan', 'Senang guna & bagi ruang nampak lebih hidup'],
    l2noun: 'panel',
    l3: ['Ngam untuk backdrop, kedai, atau sudut rumah', 'Simple, kemas & sedap mata memandang', 'Clean look & ngam untuk ruang kamu', 'Bagi ruang karakter tanpa renovation besar'],
  },
  'Racks & Shelves': {
    l1: ['untuk storage harian yang kemas', 'untuk susun barang harian', 'untuk simpan & display barang', 'untuk ruang simpanan yang practical', 'untuk rumah yang lebih tersusun'],
    l2: ['Senang mau susun barang & ruang terus nampak kemas', 'Storage mudah dicapai & senang mau susun', 'Senang mau susun barang harian', 'Barang harian tersusun & senang dicapai'],
    l2noun: 'rak',
    l3: ['Simple, practical & save banyak space!', 'Simple, practical & ngam untuk rumah', 'Kemas & practical untuk kegunaan harian', 'Clean look & sangat practical untuk rumah!'],
  },
  'Reception Counters': {
    l1: ['untuk first impression kedai atau pejabat', 'untuk ruang sambut pelanggan', 'untuk front desk yang kemas', 'untuk pejabat atau kedai'],
    l2: ['Depan nampak kemas & profesional, belakang practical untuk urusan harian', 'Depan kemas & profesional, belakang practical untuk kerja harian', 'Nampak kemas depan pelanggan & practical untuk urusan harian'],
    l2noun: 'kaunter',
    l3: ['Clean look & terus naikkan vibe ruang bisnes kamurang', 'Profesional, kemas & ngam untuk bisnes', 'Clean look & bagi first impression yang baik', 'Kemas & profesional untuk ruang bisnes'],
  },
  'Setup & Decoration': {
    l1: ['untuk lengkapi suasana ruang', 'untuk suasana event yang kemas', 'untuk lengkapkan mood ruang', 'untuk setup yang tersusun'],
    l2: ['Setiap piece ngam & tersusun supaya ruang nampak lebih hidup', 'Setiap piece tersusun & ruang nampak lebih hidup', 'Piece yang ngam antara satu sama lain & ruang nampak kemas'],
    l2noun: 'setup',
    l3: ['Aesthetic, kemas & selesa untuk tetamu atau pelanggan', 'Kemas, aesthetic & ngam untuk event', 'Simple & aesthetic untuk ruang atau event', 'Suasana nampak lebih hidup & selesa'],
  },
  'Tables & Kitchen Counters': {
    l1: ['untuk ruang makan / kerja / dapur yang ngam', 'untuk kegunaan harian yang practical', 'untuk ruang makan atau kerja', 'untuk dapur atau ruang makan', 'untuk rutin harian di rumah'],
    l2: ['Kukuh & practical untuk rutin harian', 'Kukuh & practical untuk kegunaan harian', 'Practical untuk makan, kerja atau masak setiap hari', 'Senang mau guna & practical untuk rutin harian'],
    l2noun: 'mija',
    l3: ['Cozy, kemas & sesuai untuk kegunaan hari-hari', 'Simple, aesthetic & sedap mata memandang', 'Simple, practical & ngam untuk rumah', 'Kemas & selesa untuk rutin harian'],
  },
}
const CATEGORY_NOUN = {
  'Beds & Bunkbeds': 'bed',
  'Built in Cabinet': 'cabinet',
  'Displays & Mementos': 'display',
  Kiosks: 'kiosk',
  Panels: 'panel',
  'Racks & Shelves': 'rak',
  'Reception Counters': 'kaunter',
  'Tables & Kitchen Counters': 'mija',
}
const TYPE_WORDS = /\b(?:beds?|bunk|katil|cabinets?|kabinet|wardrobe|almari|console|displays?|memento|trophy|pla[kq]ue|kiosks?|gerai|booth|stall|cart|panels?|racks?|rak|shel(?:f|ves|ving)|storage|reception|kaunter|front\s*desk|tables?|meja|mija|kitchen|dapur|peninsula)\b/i

const GENERAL = {
  l1: ['untuk kegunaan harian', 'untuk ruang yang lebih kemas', 'untuk rumah yang practical', 'untuk ruang kamu'],
  l2: ['Simple & practical untuk kegunaan harian', 'Senang mau guna & practical setiap hari', 'Practical & senang mau guna'],
  l2noun: 'piece',
  l3: ['Simple, practical & ngam untuk ruang kamu', 'Kemas & sesuai untuk kegunaan hari-hari', 'Clean look & practical untuk rumah'],
}

const EN_ANGLES = {
  l1: ['for everyday use', 'for a cleaner space', 'for your home', 'for daily routines'],
  l2: ['Practical and easy to use every day', 'Simple and practical for daily use', 'Easy to use and keeps things neat'],
  l3: ['Clean, simple and suits everyday use', 'A clean look for your space', 'Simple, practical and neat'],
}

const SCALE_HINT = {
  compact: ['untuk ruang terhad', 'untuk ruang kecil'],
  tall: ['untuk jimat ruang lantai', 'untuk save space'],
  spacious: ['yang luas & selesa', 'untuk ruang yang luas'],
}
const MATERIAL_HINT = [
  [/solid\s+(?:pine|wood|upcycled)|steel\s+hollow|kayu\s+padu/i, ['kukuh', 'tahan lama']],
  [/plywood|block\s*board|papan\s+lapis|papan\s+blok/i, ['kemas', 'ringan & practical']],
]
const FINISH_HINT = [
  [/\bclear\b|\bnatural\b/i, ['natural', 'warm']],
  [/\bwhite\b|\bputih\b/i, ['clean', 'minimalist']],
  [/walnut|black\s*matte/i, ['classic', 'kemas']],
]

// Product Highlight may use only Michelle's six approved emojis.
const EMOJI_A = ['😍', '😉', '✨', '😆', '❤️', '🥰']
const EMOJI_B = ['✨', '😍', '😉', '😆', '❤️', '🥰']
// Islamic captions keep a calmer sparkle emoji inside the approved set.
const SOFT = ['✨']

const FEATURE_START = /^(?:ada|dengan|boleh|siap|dilengkapi|sesuai|kaki|top|design|dilengkapi|comes|with|has|foldable|boleh)\b/i

function notePieces(note) {
  return clean(note.replace(/\bsimple\s+english\b/gi, ''))
    .replace(/\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?/gu, '')
    .split(/\n+|;\s*/)
    .map((part) => part.replace(/[.!]+$/, '').trim())
    .filter(Boolean)
}

function stripSpecs(text, details) {
  let out = text
  for (const spec of [details.dimensions, details.materials, details.finishing]) {
    if (spec && spec.length > 2) out = out.split(spec).join(' ')
  }
  return clean(out.replace(/\b\d+(?:\.\d+)?\s*(?:ft|feet|mm|cm|in|inch|inches)\b(?:\s*[WDHL]\b)?/gi, ' ').replace(/\s+,/g, ','))
}

function festiveRequested(text) {
  return /\b(?:festive|greeting|ucapan|selamat\s+(?:hari\s+raya|aidilfitri|aidiladha|natal|christmas|tahun\s+baru|deepavali|kaamatan|gawai|merdeka)|happy\s+(?:new\s+year|christmas|deepavali|holidays)|merry\s+christmas)\b/i.test(text)
}

function festiveCaption({ name, note, index, english }) {
  const pieces = notePieces(note).filter((part) => !/^(?:festive|greeting)(?:\s+post)?$/i.test(part))
  const first = /^(?:selamat|happy|merry)\b/i.test(name) ? `${name}!` : name
  const middle = pieces.length ? pieces.slice(0, 2) : english
    ? ['Wishing you a warm and happy celebration', 'Thank you for your support']
    : ['Semoga sambutan kali ini penuh kemesraan & kegembiraan', 'Terima kasih atas sokongan kamurang']
  const close = english ? 'Warm wishes from all of us at Brutti' : 'Salam mesra dari kami di Brutti'
  const lines = [`${first} ✨`, ...middle.map((line, i) => (i === middle.length - 1 && middle.length === 1 ? line : line))]
  if (lines.length < 3) lines.push(close)
  if (index % 2 === 1 && lines.length >= 3) lines[lines.length - 1] = lines[lines.length - 1].replace(/[.!]+$/, '') + ' ❤️'
  return lines.slice(0, 4).map(fixWords).join('\n\n')
}

export function buildMasterProductCaption({ name, record = {}, note = '', variation = 0 }) {
  const index = ((Number(variation) || 0) % 6 + 6) % 6
  const details = productDetails(record, { includePrice: false })
  const languageText = [readField(record.captionLanguage), readField(record.language), readField(note)].join(' ')
  const english = /\bsimple\s+english\b/i.test(languageText)
  const actualUse = readField(record.actualUse || record.actual_use)
  const actualUseText = actualUse
    ? /^(?:decoration)$/i.test(actualUse)
      ? (english ? 'for wall decoration or a focal point' : 'untuk hiasan dinding atau focal point')
      : /^(?:prop)$/i.test(actualUse)
        ? (english ? 'for an event or photo backdrop' : 'untuk backdrop event atau sesi foto')
        : /^(?:untuk|for)\b/i.test(actualUse)
          ? actualUse
          : (english ? 'for ' : 'untuk ') + actualUse
    : ''
  // Key Features typed in Caption Studio (Michelle, 23 Dec 2026): used as written on line 2.
  const keyFeatureParts = notePieces(readField(record.keyFeatures || record.key_features))
  const noteRaw = [actualUseText, readField(note), readField(record.notes), keyFeatureParts.join('; ')].filter(Boolean).join('; ')
  const motifText = [name, readField(record.category), readField(record.description), noteRaw, readField(record.specialMotif)].join(' ')
  const motif = /\bnone\b/i.test(readField(record.specialMotif)) && !guideMotif(name, noteRaw) ? '' : guideMotif(motifText)
  const islamic = motif === 'islamic'
  const traditional = motif === 'traditional'
  const actualUseClean = actualUseText ? stripSpecs(actualUseText.replace(ETHNIC_NAMES, traditional ? '$&' : ' '), details) : ''
  const category = bruttiCategoryOf(readField(record.category), name)
  const angle = ANGLES[category] || GENERAL

  // Festive / greeting post instead of a product post.
  if (festiveRequested(`${noteRaw} ${readField(record.postKind)}`) && !islamic) {
    const body = festiveCaption({ name, note: noteRaw, index, english })
    return { facebook: sanitizePlaybookCaption(body), instagram: sanitizePlaybookCaption(body), templateLines: body.split('\n\n'), tiktok: sanitizePlaybookCaption(body.split('\n\n').slice(0, 2).join('\n\n')), festive: true, lines: body.split('\n\n') }
  }

  // Note: "untuk ..." pieces describe use (line 1); other pieces are real features (line 2).
  const pieces = notePieces(noteRaw).filter((part) => !/^(?:islamic|islamik|traditional|tradisional)?\s*(?:motif|motifs)\s*(?:islamic|islamik|traditional|tradisional)?$/i.test(part))
  const useParts = []
  const featureParts = []
  for (const part of pieces) {
    const cleaned = stripSpecs(part.replace(ETHNIC_NAMES, traditional ? '$&' : ' '), details)
    if (!cleaned) continue
    // Actual Use typed by the user goes on line 1 even when it is longer than 7 words (Michelle, 23 Dec 2026).
    const fromActualUse = Boolean(actualUseText) && cleaned.toLowerCase() === actualUseClean.toLowerCase()
    if (/^(?:untuk|for)\b/i.test(cleaned) && (words(cleaned) <= 7 || fromActualUse)) useParts.push(cleaned)
    else featureParts.push(cleaned)
  }
  // Traditional motif: only keep an ethnic group when the user wrote it (it stays as typed in the note).

  const scale = sizeScale(details.dimensions)
  const materialText = `${details.materials} ${readField(record.material)}`
  const materialHint = MATERIAL_HINT.find(([re]) => re.test(materialText))?.[1] || []
  const finishHint = FINISH_HINT.find(([re]) => re.test(details.finishing))?.[1] || []

  const emoji1 = islamic ? pick(SOFT, index) : pick(EMOJI_A, index)
  const emoji3 = islamic ? pick(SOFT, index + 1) : pick(EMOJI_B, index + 1)

  // Line 1: product name + 1 key feature or room/use + 1 emoji.
  let use
  if (useParts.length) use = useParts[0]
  else if (islamic) use = 'dengan motif Islamik yang kemas'
  else if (traditional) use = 'dengan sentuhan motif tradisional'
  else if (scale && index % 3 === 2) use = pick(SCALE_HINT[scale] || angle.l1, index)
  else use = pick(angle.l1, index)
  if (/^for\b/i.test(use) && !english) use = use.replace(/^for\b/i, 'untuk')
  if (english) {
    use = useParts.length ? useParts[0].replace(/^untuk\b/i, 'for') : islamic ? 'with a neat Islamic motif' : traditional ? 'with a traditional motif touch' : pick(EN_ANGLES.l1, index)
  }
  const noun = CATEGORY_NOUN[category]
  const saysType = !noun || TYPE_WORDS.test(name) || (category !== 'Racks & Shelves' && TYPE_WORDS.test(use))
  const line1 = `${name}${saysType ? '' : ` ${noun}`} ${lowerFirst(use)} ${emoji1}`

  // Line 2: practical function or visible features; user features first, "&" keeps it compact.
  let line2
  // Key Features come first on line 2, kept as the user wrote them.
  const typedFeatures = keyFeatureParts.map((part) => stripSpecs(part, details)).filter(Boolean)
  for (const part of typedFeatures) {
    const at = featureParts.findIndex((existing) => existing.toLowerCase() === part.toLowerCase())
    if (at !== -1) featureParts.splice(at, 1)
  }
  featureParts.unshift(...typedFeatures)
  if (featureParts.length) {
    line2 = cap(typedFeatures.length ? [featureParts.slice(0, typedFeatures.length).join(' & '), ...featureParts.slice(typedFeatures.length)].join(', ') : featureParts.join(', '))
    if (words(line2) < 7 && !islamic) {
      const extra = english ? 'practical for everyday use' : pick(['senang mau guna', 'nampak kemas', 'practical untuk guna harian'], index)
      line2 = `${line2} & ${extra}`
    }
  } else if (islamic) {
    line2 = english ? 'Neat details with a calm, clean look' : pick(['Detail halus & nampak kemas', 'Motif halus & nampak tenang', 'Detail kemas & tenang dipandang'], index)
  } else if (traditional) {
    line2 = english ? 'Fine craftsmanship with a local heritage touch' : pick(['Kerja tangan yang teliti & sentuhan warisan tempatan', 'Detail craftsmanship & sentuhan warisan tempatan', 'Ukiran kemas & sentuhan warisan tempatan'], index)
  } else if (english) {
    line2 = pick(EN_ANGLES.l2, index)
  } else {
    const pool = [...angle.l2]
    if (materialHint.length && index % 2 === 1) pool.push(`${cap(angle.l2noun === 'mija' ? 'Mija' : 'Piece')} yang ${pick(materialHint, index)} & practical untuk guna harian`)
    line2 = pick(pool, index)
  }

  // Line 3: vibe, benefit, or where it fits + 1 emoji.
  let line3
  if (islamic) line3 = english ? 'Calm and clean for your space' : pick(['Tenang, kemas & sedap mata memandang', 'Soft, kemas & bagi rasa tenang pada ruang', 'Simple, tenang & nampak kemas'], index)
  else if (traditional) line3 = english ? 'Crafted with care and full of character' : pick(['Simple, eksklusif & sedap mata memandang', 'Ada sentuhan craftsmanship dan warisan tempatan', 'Kemas & penuh karakter warisan tempatan'], index)
  else if (english) line3 = pick(EN_ANGLES.l3, index)
  else {
    const pool = [...angle.l3]
    if (finishHint.length && index % 2 === 1) pool.push(`${cap(pick(finishHint, index))} & ${pick(['kemas', 'ngam untuk ruang kamu', 'sedap mata memandang'], index + 1)}`)
    line3 = pick(pool, index)
  }
  line3 = `${line3.replace(/[.]+$/, '')} ${emoji3}`

  let body = [line1, line2, line3].map(fixWords)
  // 23 Dec 2026 template bank: rotate through genuinely different angles, not synonym swaps.
  if (!islamic && !traditional) {
    const bankLines = buildBruttiTemplateBankLines({
      name,
      category,
      keyFeatures: record.keyFeatures || record.key_features || '',
      actualUse: actualUse,
      // Note / record notes features parsed above (use pieces and feature pieces), minus congrats wording.
      noteFeatures: [...useParts, ...featureParts].filter((part) => !/\b(?:congrats|congratulations|tahniah)\b/i.test(part)),
      variation: Number(variation) || 0,
      english,
    })
    if (bankLines?.length === 3) body = bankLines.map(fixWords)
  }
  if (islamic) body = body.map((line) => line.replace(/[😍😉👀]/gu, '✨'))

  // Warm congratulatory line only when explicitly asked (e.g. client wedding order).
  const congrats = /\b(?:congrats|congratulations|tahniah|tahniah|wedding congrats)\b/i.test(noteRaw)
  if (congrats) body.push(english ? 'Congratulations, and thank you for choosing Brutti 🤍' : 'Tahniah & terima kasih kerana pilih Brutti 🤍')

  // Product Details only when Size, Materials and Finishing are all present. Always English labels.
  const block = details.dimensions && details.materials && details.finishing
    ? ['Product Details:', `Size: ${details.dimensions}`, `Materials: ${details.materials}`, `Finishing: ${details.finishing}`]
    : []
  const signage = readField(record.signage)
  if (block.length && signage) block.push(`Signage: ${signage}`)

  const facebook = sanitizePlaybookCaption([...body, ...(block.length ? [block.join('\n')] : [])].join('\n\n'))
  const tiktokClose = english ? pick(['Easy to use.', 'Made for everyday use.', 'Keep it practical.'], index) : pick(['Senang mau guna.', 'Ngam untuk ruang kamu.', 'Simple ja, ngam untuk guna harian.'], index)
  const tiktok = sanitizePlaybookCaption([`${fixWords(line2).replace(/[.!]+$/, '')}. ${tiktokClose}`, name].join('\n\n'))
  return { facebook, instagram: facebook, tiktok, templateLines: body.map((l) => l.toLowerCase()), lines: body, festive: false }
}
