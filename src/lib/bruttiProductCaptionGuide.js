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
  lines.push('- Fikir dahulu sebelum menulis: kenal pasti jenis produk, kegunaan utama, ruang/situasi yang relevan, dan fakta yang benar-benar tersedia. Jangan terus pilih hook generik.')
  lines.push('- Output Product Highlight Facebook/Instagram: tepat 3 ayat pendek, setiap ayat satu baris dan dipisahkan satu baris kosong. Ayat 1: nama produk + satu ciri utama atau kegunaan/ruang + 1 emoji. Ayat 2: fungsi praktikal atau ciri yang benar-benar diberi, gunakan & jika sesuai. Ayat 3: vibe/manfaat/ruang yang sesuai + 1 emoji.')
  lines.push('- Utamakan Note/Key Points yang Michelle beri. Susun semula supaya natural tanpa mengubah maksud. Pilih satu manfaat paling kuat; jangan himpunkan manfaat umum.')
  lines.push('- Jangan paksa ayat untuk cukupkan 3 baris. Jika maklumat terlalu sedikit untuk caption yang tepat, minta Michelle tambah konteks daripada mereka fungsi, ciri atau cerita.')
  lines.push('- Jumlah body 20–40 perkataan, maksimum 2 emoji, tiada hashtag, tiada harga kecuali diminta khusus untuk post itu. Jangan guna CTA hard-sell, nama client/staf/artisan atau frasa Designed & crafted by Brutti.')
  lines.push('- Product Details hanya muncul jika Size, Materials dan Finishing ketiga-tiganya lengkap. Format tepat: Product Details: kemudian Size, Materials, Finishing; semua nilai 100% English. Jangan masukkan kod warna, N/A, TBC atau tekaan. Auto-split gabungan Materials & Finishing.')
  lines.push('- Jika Caption Language ialah Simple English, tulis body dalam simple English. Product Details sentiasa English. Festive/greeting bukan caption produk: 3–4 ayat pendek, 1–2 emoji, tanpa Product Details.')
  lines.push('- Semak setiap ayat: bunyi natural bila dibaca kuat-kuat, jelas, tidak berulang, tidak hard sell, dan setiap dakwaan disokong oleh maklumat produk atau gambar.')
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

// ---- Product Highlight upgrade (Michelle, 21 Dec 2026): the live Hub has Gemini off, so every
// Product Highlight caption comes from the local generator. Line 1 = category hook from a real space or
// function problem, line 2 = product name + type + real Size scale + real Finishing vibe (or Michelle's Note),
// line 3 = short friendly close. Casual Sabah BM, 3 short lines, 1-3 emoji, no hashtag, no price.

// Line 1: 4 hooks per category so repeated clicks do not repeat.
export const CATEGORY_HOOKS = {
  'Beds & Bunkbeds': [
    'Bilik kecil senang rasa sempit bila katil makan banyak ruang.',
    'Ruang bilik yang terhad perlukan katil yang betul-betul praktikal.',
    'Lepas seharian penat, ruang tidur patut rasa selesa. ✨',
    'Katil yang ada fungsi tambahan boleh selesaikan banyak benda dalam bilik.',
  ],
  'Built in Cabinet': [
    'Barang bersepah selalu mula dari ruang simpanan yang ndak cukup.',
    'Celah kosong tepi dinding senang jadi tempat habuk dan barang terselit.',
    'Simpanan yang dibuat ikut dinding terus kasi bilik kemas. ✨',
    'Mau simpan banyak barang, tapi ndak mau bilik nampak serabut?',
  ],
  'Displays & Mementos': [
    'Ada kenangan yang sayang mau simpan dalam laci ja.',
    'Hadiah atau anugerah yang bermakna patut ada tempat yang ngam.',
    'Sentuhan peribadi kecil boleh buat satu sudut rasa lebih bermakna. ✨',
    'Kenangan yang ada nilai patut dipapar, bukan disimpan ja.',
  ],
  Kiosks: [
    'Berniaga di event perlukan gerai yang senang disediakan dan nampak menarik.',
    'Space jualan yang tersusun buat customer senang tenguk barang.',
    'Booth yang nampak kemas senang tarik orang singgah. ✨',
    'Untuk berniaga, gerai kena praktikal dan tetap nampak menarik.',
  ],
  Panels: [
    'Mau ubah mood ruang, tapi ndak mau renovate besar?',
    'Satu dinding kosong boleh jadi fokus utama dalam ruang.',
    'Kadang dinding ja yang buat ruang rasa kosong.',
    'Backdrop yang ngam boleh terus ubah suasana kedai atau event. ✨',
  ],
  'Racks & Shelves': [
    'Barang harian senang bersepah bila ndak ada rak yang sesuai.',
    'Ruang lantai cepat penuh bila barang disusun atas lantai.',
    'Barang yang selalu digunakan patut senang dicapai.',
    'Susun atur yang kemas buat ruang kecil pun rasa lapang. ✨',
  ],
  'Reception Counters': [
    'First impression bisnes selalu bermula dari kaunter depan.',
    'Kaunter sambutan yang kemas terus bagi rasa profesional.',
    'Tetamu pertama kali datang selalu tenguk kaunter dulu.',
    'Ruang depan yang kemas buat bisnes nampak lebih tersusun. ✨',
  ],
  'Setup & Decoration': [
    'Suasana ruang atau event nampak lengkap bila setiap piece saling melengkapi.',
    'Satu setup yang serasi boleh terus ubah rasa satu ruang.',
    'Event yang nampak kemas selalu ada susunan yang difikirkan. ✨',
    'Bila setiap bahagian ngam, ruang terus rasa lebih lengkap.',
  ],
  'Tables & Kitchen Counters': [
    'Mija yang terlalu besar senang semakkan laluan.',
    'Untuk makan, kerja atau masak setiap hari, mija kena ngam dengan ruang.',
    'Dapur atau ruang makan yang sempit perlukan permukaan yang praktikal.',
    'Permukaan yang selalu digunakan setiap hari kena tahan dan senang dijaga. ✨',
  ],
}

export const GENERAL_HIGHLIGHT_HOOKS = [
  'Bila ruang terhad, setiap sudut kena ada fungsi.',
  'Ada ruang yang perlukan susunan lebih praktikal.',
  'Bukan semua ruang sesuai dengan piece yang sama.',
  'Ruang kecil pun boleh digunakan dengan lebih baik. ✨',
]

export const ISLAMIC_HIGHLIGHT_HOOKS = [
  'Ruang solat yang tenang bermula daripada suasana yang kemas.',
  'Sudut solat di rumah pun perlukan sentuhan yang tenang dan kemas.',
  'Surau atau ruang solat nampak lebih tenang bila dinding dijaga dengan kemas.',
  'Ketenangan satu ruang boleh datang daripada detail yang halus.',
]

export const TRADITIONAL_HIGHLIGHT_HOOKS = [
  'Sentuhan motif tradisional Sabah boleh bagi identiti pada satu ruang.',
  'Warisan tempatan dan gaya moden boleh duduk sama-sama dalam satu piece.',
  'Kerja tangan yang teliti bagi karakter pada ruang.',
  'Motif tradisional bagi sentuhan tempatan yang tetap nampak moden.',
]

// Line 2: what the piece is, by category.
export const CATEGORY_NOUNS = {
  'Beds & Bunkbeds': 'katil',
  'Built in Cabinet': 'kabinet',
  'Displays & Mementos': 'display',
  Kiosks: 'kiosk',
  Panels: 'panel',
  'Racks & Shelves': 'rak',
  'Reception Counters': 'kaunter',
  'Setup & Decoration': 'setup',
  'Tables & Kitchen Counters': 'mija',
}

export const CATEGORY_NAME_LINES = {
  'Beds & Bunkbeds': [
    (n, noun) => `${n} ni ${noun} yang bantu jimat ruang bilik`,
    (n, noun) => `${n} ni ${noun} untuk ruang bilik yang perlukan susunan lebih praktikal`,
    (n, noun) => `${n} ni ${noun} yang ngam untuk rehat setiap hari dalam ruang bilik`,
  ],
  'Built in Cabinet': [
    (n, noun) => `${n} ni ${noun} yang dibuat khas untuk ruang simpanan`,
    (n, noun) => `${n} ni ${noun} yang kasi barang bersepah ada tempat`,
    (n, noun) => `${n} ni ${noun} simpanan yang nampak selesai tanpa celah kosong`,
  ],
  'Displays & Mementos': [
    (n, noun) => `${n} ni ${noun} dengan sentuhan peribadi`,
    (n, noun) => `${n} ni ${noun} untuk kenangan yang ada nilai`,
    (n, noun) => `${n} ni ${noun} yang ngam untuk papar benda bermakna`,
  ],
  Kiosks: [
    (n, noun) => `${n} ni ${noun} yang praktikal untuk berniaga`,
    (n, noun) => `${n} ni ${noun} untuk space jualan yang tersusun`,
    (n, noun) => `${n} ni ${noun} yang ngam untuk jualan dan event`,
  ],
  Panels: [
    (n, noun) => `${n} ni ${noun} yang bagi suasana baru pada dinding`,
    (n, noun) => `${n} ni ${noun} untuk dinding rumah, kedai atau backdrop`,
    (n, noun) => `${n} ni ${noun} yang ngam untuk ubah mood ruang`,
  ],
  'Racks & Shelves': [
    (n, noun) => `${n} ni ${noun} yang kasi setiap barang ada tempat`,
    (n, noun) => `${n} ni ${noun} untuk susun barang harian atau display`,
    (n, noun) => `${n} ni ${noun} yang senang kasi ruang kemas`,
  ],
  'Reception Counters': [
    (n, noun) => `${n} ni ${noun} sambutan yang kemas untuk bisnes`,
    (n, noun) => `${n} ni ${noun} depan yang bagi first impression profesional`,
    (n, noun) => `${n} ni ${noun} yang ngam untuk sambut tetamu`,
  ],
  'Setup & Decoration': [
    (n, noun) => `${n} ni ${noun} yang kasi ruang atau event nampak lengkap`,
    (n, noun) => `${n} ni ${noun} yang serasi untuk ruang atau event`,
    (n, noun) => `${n} ni ${noun} untuk suasana yang lebih kemas`,
  ],
  'Tables & Kitchen Counters': [
    (n, noun) => `${n} ni ${noun} untuk makan, kerja atau masak setiap hari`,
    (n, noun) => `${n} ni ${noun} yang praktikal untuk rumah atau kedai`,
    (n, noun) => `${n} ni ${noun} yang senang digunakan setiap hari`,
  ],
}

export const ISLAMIC_NAME_LINES = [
  (n) => `${n} ni ada motif Islamik yang halus dan kemas`,
  (n) => `${n} ni ada motif Islamik dengan potongan yang kemas`,
  (n) => `${n} ni membawa motif Islamik yang ringkas dan tenang`,
]

export const TRADITIONAL_NAME_LINES = [
  (n) => `${n} ni ada motif tradisional yang bawa sentuhan warisan tempatan`,
  (n) => `${n} ni ada motif tradisional Sabah dengan detail kerja tangan yang kemas`,
  (n) => `${n} ni ada sentuhan motif tradisional Sabah yang kemas`,
]

// Line 3: short friendly close.
export const HIGHLIGHT_CLOSES = [
  'Ada idea untuk ruang kamurang? Cerita ja dengan team Brutti.',
  'Setiap ruang ada keperluan yang berbeza.',
  'Kalau ngam dengan ruang kamu, cerita ja kat kami.',
  'Mau tenguk detail lain? Mesej ja team Brutti.',
]

export const CATEGORY_CLOSES = {
  'Beds & Bunkbeds': ['Bilik kemas, rehat pun lagi selesa.', 'Senang mau rehat, bilik pun rasa tersusun.'],
  'Built in Cabinet': ['Barang ada tempat, ruang pun nampak selesai.', 'Kemas ja, semua ada tempat dia.'],
  'Displays & Mementos': ['Kenangan kecil, tapi bermakna.', 'Simple ja, tapi ada nilai dia sendiri.'],
  Kiosks: ['Gerai kemas, jualan pun lagi senang.', 'Praktikal untuk berniaga, dan tetap nampak menarik.'],
  Panels: ['Perubahan kecil, tapi mood ruang terus lain.', 'Dinding yang ada karakter, ruang pun rasa lain.'],
  'Racks & Shelves': ['Senang mau susun, senang mau ambil.', 'Barang ada tempat, ruang lantai pun lagi lapang.'],
  'Reception Counters': ['Kemas dari depan, profesional sampai dalam.', 'Sambutan yang kemas, first impression pun ngam.'],
  'Setup & Decoration': ['Setiap piece serasi, suasana pun lengkap.', 'Setup yang kemas, suasana pun ngam.'],
  'Tables & Kitchen Counters': ['Saiz ngam, laluan pun ndak sempit.', 'Senang digunakan setiap hari, dan ruang tetap lapang.'],
}

export const ISLAMIC_CLOSES = [
  'Semoga ruang solat sentiasa tenang dan kemas.',
  'Detail yang halus, untuk ruang yang lebih tenang.',
  'Sesuai untuk surau, ruang solat atau sudut rumah.',
]

export const TRADITIONAL_CLOSES = [
  'Sentuhan warisan tempatan, dengan gaya yang moden.',
  'Identiti tempatan yang tetap nampak kemas.',
  'Tradisional dan moden, dalam satu piece.',
]

// Size scale, only from real numeric dimensions with a clear axis label.
function toCm(value, unit = '') {
  const u = String(unit || '').toLowerCase()
  if (u === 'mm') return value / 10
  if (u === 'm') return value * 100
  if (/^(?:ft|feet|foot|')$/.test(u)) return value * 30.48
  if (/^(?:in|inch|inches|")$/.test(u)) return value * 2.54
  return value
}

export function sizeScale(dimensions = '') {
  const text = String(dimensions || '').replace(/,/g, '.')
  if (!/\d/.test(text)) return ''
  const re = /(\d+(?:\.\d+)?)\s*(mm|cm|m|ft|feet|foot|'|in|inch|inches|")?\s*(?:(\d+(?:\.\d+)?)\s*(in|inch|inches|"))?\s*(W|D|H|L|wide|width|deep|depth|high|height|tall|panjang|lebar|tinggi)?\b/gi
  let height = 0
  let horizontal = 0
  let match
  while ((match = re.exec(text))) {
    if (!match[1]) { re.lastIndex += 1; continue }
    const unit = match[2] || ''
    let cm = toCm(Number(match[1]), unit)
    if (match[3]) cm += toCm(Number(match[3]), match[4] || 'in')
    const axis = String(match[5] || '').toLowerCase()
    if (/^(?:h|high|height|tall|tinggi)$/.test(axis)) height = Math.max(height, cm)
    else if (axis) horizontal = Math.max(horizontal, cm)
  }
  if (height >= 150 && (!horizontal || height >= horizontal * 0.8)) return 'tall'
  if (horizontal && horizontal <= 100) return 'compact'
  if (horizontal >= 150) return 'spacious'
  return ''
}

export const SIZE_SCALE_PHRASES = {
  tall: ['bentuk dia tinggi, jadi jimat ruang lantai', 'tinggi dan jimat ruang lantai'],
  compact: ['bentuk dia kompak, ngam untuk ruang kecil', 'kompak dan ngam untuk ruang kecil'],
  spacious: ['bentuk dia luas, ngam untuk kegunaan harian', 'luas dan selesa untuk kegunaan harian'],
}

// Finishing vibe, only from the actual Finishing field. The colour name itself stays out of the body.
export function finishingVibeKey(finishing = '') {
  const text = String(finishing || '')
  if (!text.trim()) return ''
  if (/\bwalnut\b|black\s*matte|blackmatte/i.test(text)) return 'classic'
  if (/\bwhite\b|\bputih\b/i.test(text)) return 'white'
  if (/\bclear\b|\bnatural\b|\boak\b/i.test(text)) return 'clear'
  return ''
}

export const FINISHING_VIBE_PHRASES = {
  clear: ['finishing dia bagi rasa natural dan warm', 'finishing dia bagi rasa natural dan warm'],
  white: ['rupa dia clean dan minimalist', 'rupa dia clean dan minimalist'],
  classic: ['rupa dia klasik dan kemas', 'rupa dia klasik dan kemas'],
}

export function highlightCategory(category = '', name = '') {
  return bruttiCategoryOf(category, name)
}
