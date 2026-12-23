// Brutti product caption template bank: 9 categories, 4 distinct angles.
const CATEGORIES = {
  'Beds & Bunkbeds': ['bilik tidur', 'ruang tidur yang lebih tersusun', 'bilik yang selesa'],
  'Built in Cabinet': ['ruang simpanan', 'barang harian lebih teratur', 'ruang yang nampak kemas'],
  'Displays & Mementos': ['display', 'barang yang mau dipamerkan', 'sudut yang lebih tersusun'],
  Kiosks: ['setup jualan', 'ruang berniaga', 'booth yang nampak kemas'],
  Panels: ['ruang rumah atau bisnes', 'suasana ruang', 'sudut yang ada karakter'],
  'Racks & Shelves': ['ruang simpanan', 'barang harian lebih teratur', 'sudut yang kemas'],
  'Reception Counters': ['ruang sambut pelanggan', 'urusan harian', 'ruang bisnes yang profesional'],
  'Setup & Decoration': ['setup event', 'susunan ruang', 'suasana yang lebih tersusun'],
  'Tables & Kitchen Counters': ['ruang makan atau kerja', 'aktiviti harian', 'ruang yang selesa digunakan'],
}

const clean = (value = '') => String(value ?? '').replace(/\s+/g, ' ').trim()
const parts = (value) => clean(value).split(/\n+|;\s*/).map((item) => item.replace(/[.!]+$/, '').trim()).filter(Boolean)
const pick = (items, index) => items[((index % items.length) + items.length) % items.length]
const cap = (value) => value ? value[0].toUpperCase() + value.slice(1) : value
const emoji = (index) => ['✨', '😍', '😉', '🥰'][index % 4]

// Every variation must identify the product and say what kind of item it is.
const PRODUCT_TYPES = {
  'Beds & Bunkbeds': { label: 'bed', pattern: /\\b(?:bed|beds|bunk|bunkbed|katil)\\b/i },
  'Built in Cabinet': { label: 'cabinet', pattern: /\\b(?:cabinet|kabinet|wardrobe|almari)\\b/i },
  'Displays & Mementos': { label: 'display piece', pattern: /\\b(?:display|memento|trophy|plaque)\\b/i },
  Kiosks: { label: 'kiosk', pattern: /\\b(?:kiosk|booth|stall|gerai|cart)\\b/i },
  Panels: { label: 'panel', pattern: /\\bpanel\\b/i },
  'Racks & Shelves': { label: 'rack or shelf', pattern: /\\b(?:rack|rak|shelf|shelves)\\b/i },
  'Reception Counters': { label: 'reception counter', pattern: /\\b(?:reception|counter|kaunter|front desk)\\b/i },
  'Setup & Decoration': { label: 'setup or decor piece', pattern: /\\b(?:setup|decoration|decor|prop)\\b/i },
  'Tables & Kitchen Counters': { label: 'table or kitchen counter', pattern: /\\b(?:table|meja|mija|kitchen counter|countertop)\\b/i },
}

function productIntroduction(productName, category, english) {
  const type = PRODUCT_TYPES[category]
  if (!type || type.pattern.test(productName)) {
    return english ? productName : productName + ' ni'
  }
  return english
    ? productName + ' is a ' + type.label
    : productName + ' ni ' + (type.label === 'bed' ? 'sebuah bed' : type.label === 'rack or shelf' ? 'rak' : type.label === 'setup or decor piece' ? 'setup / dekorasi' : type.label === 'table or kitchen counter' ? 'mija atau kitchen counter' : type.label === 'display piece' ? 'display piece' : type.label === 'reception counter' ? 'reception counter' : type.label)
}

function featureBenefit(value, english) {
  const text = clean(value).replace(/\bfoldable\b/gi, english ? 'easy to fold and store' : 'senang lipat & simpan')
  return text
}

export function buildBruttiTemplateBankLines({ name, category = '', keyFeatures = '', actualUse = '', variation = 0, english = false } = {}) {
  const productName = clean(name)
  if (!productName) return null
  const features = parts(keyFeatures).slice(0, 2)
  const use = clean(actualUse)
  const safe = CATEGORIES[category] || ['ruang kamu', 'kegunaan harian', 'suasana ruang']
  const index = Math.max(0, Number(variation) || 0)
  const intro = productIntroduction(productName, category, english)
  const available = []
  if (features.length) available.push(1)
  if (use) available.push(2)
  available.push(3, 4)
  const angle = pick(available, index)
  const vibe = english ? 'A simple, considered look that fits the space' : pick([
    'Simple tapi tetap ada karakter',
    'Nampak kemas & sedap mata memandang',
    'Clean, tenang & ngam dengan ruang',
  ], index)
  let lines
  if (angle === 1) {
    const feature = featureBenefit(features[0], english)
    lines = english
      ? [`${intro} with ${feature.toLowerCase()} ${emoji(index)}`, 'A practical detail that makes everyday use easier', 'Simple, useful and made to fit the space']
      : [`${intro} dengan ${feature.toLowerCase()} ${emoji(index)}`, 'Satu ciri yang bantu kegunaan harian jadi lebih mudah', 'Practical, kemas & ngam untuk ruang kamu']
  } else if (angle === 2) {
    const situation = /^(?:untuk|for)\b/i.test(use) ? use : (english ? `for ${use}` : `untuk ${use}`)
    lines = english
      ? [`${productName} for ${use.replace(/^(?:untuk|for)\s*/i, '')} ${emoji(index)}`, 'Designed around the way the space is used every day', 'A practical fit for the routine']
      : [`${intro} ngam ${situation.toLowerCase()} ${emoji(index)}`, 'Bila kegunaan ruang jelas, susunan pun lebih senang diatur', 'Practical untuk rutin harian']
  } else if (angle === 3) {
    lines = english
      ? [`${intro} brings a calm, clean feel ${emoji(index)}`, vibe, 'A simple look that sits naturally in the space']
      : [`${intro} bawa vibe yang lebih tenang ${emoji(index)}`, vibe, `Ngam untuk ${safe[0]}`]
  } else {
    lines = english
      ? [`${intro} for ${safe[0]} ${emoji(index)}`, `${productName} keeps the focus on practical everyday use`, 'Simple, useful and easy to style']
      : [`${cap(safe[0])} tapi mau kekal kemas? ${emoji(index)}`, `${productName} bantu lengkapkan ruang tanpa perlu berlebihan`, `Ngam untuk ${safe[2]}`]
  }
  return lines
}

export function bruttiTemplateBankPromptBlock(product = {}, variation = 0) {
  const category = clean(product.category)
  const features = parts(product.keyFeatures || product.key_features).slice(0, 4)
  const actualUse = clean(product.actualUse || product.actual_use)
  const available = [features.length ? 'Function / Key Feature' : '', actualUse ? 'Actual Use / Daily Situation' : '', 'Vibe / Aesthetic', 'Casual Hook / Light Question'].filter(Boolean)
  const selected = pick(available, Math.max(0, Number(variation) || 0))
  return [
    'BRUTTI TEMPLATE BANK — REQUIRED',
    'Choose one distinct angle for this variation: ' + selected + '. Available angles: ' + available.join('; ') + '.',
    'Every variation MUST begin by introducing the named product and clearly stating its product type (e.g. kiosk, cabinet, bed, panel, rack, counter). The first line must not open with a generic question, vibe, or room description before identifying the product.',
    'Rotate the angle on each regenerate. Do not merely replace synonyms. Change the opening hook, story direction and sentence structure.'
    'Use no more than 1–2 Key Features in the caption body. Explain the everyday benefit; do not dump technical specifications.',
    'Use Actual Use as a real room, routine or business situation. Keep exact Size, Materials and Finishing only in Product Details: in English.',
    'If Key Features is empty, never invent a drawer, wheels, folding function, storage, lighting or any other feature.',
    'If Actual Use is empty, use only safe context implied by the product category.',
    'If both are empty, stay with verified visual/product facts and a safe vibe or simple hook. Do not invent function.',
    'Category: ' + (category || '(not supplied)'),
    'Key Features: ' + (features.length ? features.join('; ') : '(empty)'),
    'Actual Use: ' + (actualUse || '(empty)'),
    'Keep the body to exactly 3 short lines. No hard sell, old slogans, price, client/staff names or hashtags.',
  ].join('\n')
}
