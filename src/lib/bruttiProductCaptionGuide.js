// Panduan Penulisan Caption Produk Brutti (Michelle, 21 Dec 2026).
// Full text: docs/brutti-product-caption-guide.md. This module turns the guide into
// structured rules for the Gemini prompt and the local style-bank product captions.
// It only adds guidance; the existing voice, safety and Product Details checks stay as they are.

export const BRUTTI_PRODUCT_CATEGORIES = [
  'Beds & Bunkbeds',
  'Built in Cabinet',
  'Displays & Mementos',
  'Kiosks',
  'Panels',
  'Racks & Shelves',
  'Reception Counters',
  'Setup & Decoration',
  'Tables & Kitchen Counters',
]

// Section 4: caption angle per category (guide wording).
export const CATEGORY_ANGLES = {
  'Beds & Bunkbeds': 'Jimat ruang bilik, keselesaan harian, dan fungsi tambahan (storage, tangga, sudut belajar).',
  'Built in Cabinet': 'Ruang ngam ikut dinding, nampak kemas tanpa celah kosong, selesaikan barang bersepah.',
  'Displays & Mementos': 'Sentuhan peribadi, kehalusan kerja tangan, dan nilai kenangan (hadiah, anugerah, hiasan bermakna).',
  Kiosks: 'Praktikal untuk berniaga (mudah pasang/lipat, senang bawa event, ruang kerja tersusun) sambil nampak menarik.',
  Panels: 'Ubah mood ruang tanpa renovate besar — backdrop, dinding rumah, kedai, atau motif khas.',
  'Racks & Shelves': 'Susun atur, akses mudah, dan jimat ruang lantai untuk barang harian atau display.',
  'Reception Counters': 'First impression bisnes yang profesional, kemas, dan serasi dengan identiti kedai/pejabat.',
  'Setup & Decoration': 'Suasana keseluruhan ruang atau event — bagaimana setiap piece saling melengkapi.',
  'Tables & Kitchen Counters': 'Kegunaan harian (makan, kerja, masak), ketahanan permukaan, dan saiz yang ngam tanpa semakkan laluan.',
}

// Local style-bank benefit lines that carry each category angle. Used only when the piece kind is still
// "general", so the existing rack / kiosk / table / wardrobe lines are never replaced.
export const CATEGORY_BENEFIT_LINES = {
  'Beds & Bunkbeds': [
    'Ngam untuk jimat ruang bilik, dan tidur pun rasa selesa setiap hari.',
    'Ruang bilik jadi lagi tersusun, senang untuk rehat setiap hari.',
  ],
  'Built in Cabinet': [
    'Dibuat ngam ikut dinding, jadi tiada celah kosong dan barang berselerak ada tempat.',
    'Ikut dinding dengan kemas, jadi ruang nampak selesai tanpa celah kosong.',
  ],
  'Displays & Mementos': [
    'Ada sentuhan peribadi dan kerja tangan yang halus, sesuai untuk kenangan yang bermakna.',
    'Ngam untuk simpan kenangan, seperti hadiah atau anugerah yang ada nilai.',
  ],
  Kiosks: [
    'Praktikal untuk berniaga, senang dibawa ke event dan ruang kerja jadi tersusun.',
    'Ngam untuk jualan, praktikal dan tetap nampak menarik.',
  ],
  Panels: [
    'Boleh ubah mood ruang tanpa renovate besar, untuk backdrop, dinding rumah atau kedai.',
    'Senang bagi suasana baru pada dinding tanpa perlu renovate besar.',
  ],
  'Racks & Shelves': [
    'Barang harian senang disusun dan senang dicapai, tanpa makan ruang lantai.',
    'Susun atur jadi lebih mudah, dan ruang lantai pun lagi lapang.',
  ],
  'Reception Counters': [
    'Bagi first impression yang profesional dan kemas untuk bisnes kamu.',
    'Ngam untuk sambut tetamu, dengan rupa yang kemas dan profesional.',
  ],
  'Setup & Decoration': [
    'Setiap piece saling melengkapi, jadi suasana ruang atau event nampak lebih lengkap.',
    'Ngam untuk setup ruang atau event, sebab setiap bahagian serasi.',
  ],
  'Tables & Kitchen Counters': [
    'Ngam untuk makan, kerja atau masak setiap hari, dengan saiz yang sesuai tanpa sempitkan laluan.',
    'Senang digunakan setiap hari, dan saiz dia ngam tanpa semakkan laluan.',
  ],
}

// Islamic motif: calm, respectful local lines (no playful slang like "jaaa").
export const ISLAMIC_CALM_BENEFIT = [
  'Corak geometri dia tersusun kemas, jadi ruang nampak lebih tenang.',
  'Motif dia ringkas tetapi ada karakter, sesuai untuk ruang yang ingin nampak kemas dan tenang.',
]

// Section 2: read the vibe from Size / Materials / Finishing.
export const FINISHING_VIBES = [
  { match: /\bclear\b|\bnatural\b|\boak\b/i, vibe: 'Clear / natural: natural, warm' },
  { match: /\bwhite\b|\bputih\b/i, vibe: 'White: clean, minimalist' },
  { match: /\bwalnut\b|black\s*matte|\bhitam\b/i, vibe: 'Walnut / Black Matte: klasik, kemas' },
]

export const SIZE_VIBE_HINT = 'Baca skala dari Size: kompak untuk ruang kecil, tinggi untuk jimat ruang lantai, atau luas untuk kegunaan harian. Jangan reka ukuran.'

// Section 3: motif tone rules.
export const MOTIF_RULES = {
  islamic: 'Motif Islamik: nada lebih tenang, sopan dan menghormati. Kurangkan slang santai dan emoji main-main. Fokus pada ketenangan ruang (ruang solat, surau, sudut rumah) dan kehalusan potongan atau ukiran. Jangan reka maksud ayat atau simbol.',
  traditional: 'Motif tradisional: fokus pada identiti tempatan, craftsmanship, dan gabungan tradisional + moden. Jaga sensitiviti etnik: jangan namakan suku atau kaum tertentu kecuali Michelle nyatakan; guna istilah umum seperti "sentuhan motif tradisional Sabah" atau "warisan tempatan".',
}

// Section 1: strict bans.
export const STRICT_BANS = [
  'Guna maklumat sebenar produk sahaja; jangan reka spec, ukuran, ciri tambahan, testimoni, atau cerita yang tidak berlaku.',
  'Jangan sebut harga kecuali Michelle sendiri beri harga dan minta diletakkan untuk post tersebut.',
  'Jangan sebut nama client, nama staf/artisan, atau ayat "Designed & crafted by Brutti".',
  'Tiada hashtag. 1–3 emoji sahaja.',
  'Product Details di bahagian bawah sahaja: Size, Materials, Finishing (nama warna sahaja, tanpa kod warna), dan hanya bila info produk lengkap (~90% ke atas). Aplikasi yang tambah blok ini.',
]

const CATEGORY_PATTERNS = [
  ['Beds & Bunkbeds', /\bbeds?\b|bunk|katil/i],
  ['Built in Cabinet', /built[\s-]*in|cabinet|kabinet|wardrobe|almari|console/i],
  ['Displays & Mementos', /display|memento|papar|trophy|plak|plaque/i],
  ['Kiosks', /kiosk|gerai|booth|stall|cart/i],
  ['Panels', /panel/i],
  ['Racks & Shelves', /rack|rak\b|shelv|shelf|storage/i],
  ['Reception Counters', /reception|kaunter\s*(?:sambut|reception)|front\s*desk/i],
  ['Setup & Decoration', /setup|set-up|decoration|decor|dekor/i],
  ['Tables & Kitchen Counters', /table|meja|mija|kitchen|dapur/i],
]

// Map a stored category (exact 9 names first), then fall back to the product name.
export function bruttiCategoryOf(category = '', name = '') {
  const cat = String(category || '').trim()
  const exact = BRUTTI_PRODUCT_CATEGORIES.find((item) => item.toLowerCase() === cat.toLowerCase())
  if (exact) return exact
  for (const blob of [cat, String(name || '')]) {
    if (!blob.trim()) continue
    const hit = CATEGORY_PATTERNS.find(([, re]) => re.test(blob))
    if (hit) return hit[0]
  }
  return ''
}

export function categoryAngle(category = '', name = '') {
  const key = bruttiCategoryOf(category, name)
  return key ? { category: key, angle: CATEGORY_ANGLES[key] } : null
}

export function finishingVibe(...texts) {
  const blob = texts.filter(Boolean).join(' ')
  return FINISHING_VIBES.filter((item) => item.match.test(blob)).map((item) => item.vibe)
}

const ISLAMIC_RE = /\b(?:islamic|islamik|islam|arabesque)\b/i
const TRAD_RE = /\b(?:traditional|tradisional|motifs?|ukiran|ukir|corak|carvings?|carved|ethnic|etnik|batik)\b/i

export function guideMotif(...texts) {
  const blob = texts.filter(Boolean).join(' ')
  if (ISLAMIC_RE.test(blob)) return 'islamic'
  if (TRAD_RE.test(blob)) return 'traditional'
  return ''
}

// Prompt block for the Gemini caption request.
export function productGuidePromptBlock({ category = '', name = '', size = '', materials = '', finishing = '', colour = '', note = '' } = {}) {
  const lines = ['Panduan caption produk Brutti (ikut panduan ini, tanpa langgar peraturan di atas):']
  lines.push('- Mula dari fungsi dan ruang sebenar yang diselesaikan oleh perabot, bukan ayat katalog atau hard selling. Suara BM santai + English ringkas dengan sentuhan Sabah ringan, mesra dan jujur.')
  const angle = categoryAngle(category, name)
  if (angle) lines.push(`- Angle kategori ${angle.category}: ${angle.angle}`)
  if (size) lines.push(`- ${SIZE_VIBE_HINT}`)
  const vibes = finishingVibe(finishing, colour, materials)
  if (vibes.length) lines.push(`- Vibe visual dari Materials/Finishing: ${vibes.join('; ')}. Guna sebagai rasa, jangan tambah fakta baru.`)
  lines.push('- Kaitkan dengan situasi harian yang logik tanpa meneka ciri yang belum pasti. Kalau ada gambar, rujuk detail visual sebenar sahaja.')
  const motif = guideMotif(name, category, note, materials)
  if (motif) lines.push(`- ${MOTIF_RULES[motif]}`)
  STRICT_BANS.forEach((ban) => lines.push(`- ${ban}`))
  return lines.join('\n')
}

// Islamic motif captions: drop playful emoji so the tone stays calm and respectful.
const PLAYFUL_EMOJI = /(?:\u{1F60D}|\u{1F929}|\u{1F609}|\u{1F60A}|\u{1F642}|\u{1F60F}|\u{1F92D}|\u{1F440}|\u{1F973}|\u{1F389}|\u{1F970}|\u{1F618})\uFE0F?/gu

export function calmIslamicCaption(text = '') {
  return String(text || '')
    .replace(PLAYFUL_EMOJI, '')
    .replace(/\bjaaa+\b/gi, 'ja')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/[ ]+\n/g, '\n')
    .replace(/[ ]+([,.!?])/g, '$1')
    .trim()
}
