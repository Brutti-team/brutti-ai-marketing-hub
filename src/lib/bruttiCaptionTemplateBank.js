// Brutti product caption template bank: 9 categories, 4 distinct angles.
const CATEGORIES = {
  'Beds & Bunkbeds': ['ruang bilik', 'ruang tidur yang lebih tersusun', 'bilik yang selesa'],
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
const emoji = (index) => ['✨', '😍', '😉', '🥰'][index % 4]

// A product type is part of every opening line, not an optional later detail.
const PRODUCT_TYPES = {
  'Beds & Bunkbeds': { label: 'katil / bed', englishLabel: 'bed', pattern: /\b(?:bed|beds|bunk|bunkbed|katil)\b/i },
  'Built in Cabinet': { label: 'cabinet', englishLabel: 'built-in cabinet', pattern: /\b(?:cabinet|kabinet|wardrobe|almari)\b/i },
  'Displays & Mementos': { label: 'display piece', englishLabel: 'display piece', pattern: /\b(?:display|memento|trophy|plaque)\b/i },
  Kiosks: { label: 'kiosk', englishLabel: 'kiosk', pattern: /\b(?:kiosk|booth|stall|gerai|cart)\b/i },
  Panels: { label: 'panel', englishLabel: 'panel', pattern: /\bpanel\b/i },
  'Racks & Shelves': { label: 'rak', englishLabel: 'rack or shelf', pattern: /\b(?:rack|rak|shelf|shelves)\b/i },
  'Reception Counters': { label: 'reception counter', englishLabel: 'reception counter', pattern: /\b(?:reception|counter|kaunter|front desk)\b/i },
  'Setup & Decoration': { label: 'setup / dekorasi', englishLabel: 'event setup or decor piece', pattern: /\b(?:setup|decoration|decor|prop)\b/i },
  'Tables & Kitchen Counters': { label: 'meja / mija', englishLabel: 'table or kitchen counter', pattern: /\b(?:table|meja|mija|kitchen counter|countertop)\b/i },
}

function productIntroduction(productName, category, english) {
  const type = PRODUCT_TYPES[category]
  if (!type) return english ? productName : productName + ' ni'
  if (type.pattern.test(productName)) return english ? productName + ' is' : productName + ' ni'
  return english
    ? productName + ' is a ' + type.englishLabel
    : productName + ' ni ' + type.label
}

function featureBenefit(value, english) {
  return clean(value).replace(/\bfoldable\b/gi, english ? 'easy to fold and store' : 'senang lipat & simpan')
}

export function buildBruttiTemplateBankLines({ name, category = '', keyFeatures = '', actualUse = '', noteFeatures = [], variation = 0, english = false } = {}) {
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
    const situation = /^(?:untuk|for)\b/i.test(use) ? use.replace(/^(?:untuk|for)\s*/i, '') : use
    lines = english
      ? [`${intro} for ${situation} ${emoji(index)}`, 'Designed around the way the space is used every day', 'A practical fit for the routine']
      : [`${intro} untuk ${situation.toLowerCase()} ${emoji(index)}`, 'Bila kegunaan ruang jelas, susunan pun lebih senang diatur', 'Practical untuk rutin harian']
  } else if (angle === 3) {
    lines = english
      ? [`${intro} with a calm, clean feel ${emoji(index)}`, vibe, 'A simple look that sits naturally in the space']
      : [`${intro} dengan vibe yang lebih tenang ${emoji(index)}`, vibe, `Ngam untuk ${safe[0]}`]
  } else {
    lines = english
      ? [`${intro} for ${safe[0]} ${emoji(index)}`, `${productName} keeps the focus on practical everyday use`, 'Simple, useful and easy to style']
      : [`${intro} untuk ${safe[0]} ${emoji(index)}`, `${productName} bantu lengkapkan ruang tanpa perlu berlebihan`, `Ngam untuk ${safe[2]}`]
  }
  // User-typed facts must never be dropped by the angle rotation (Michelle, 23 Dec 2026).
  // Each angle keeps its own direction; whatever the user typed and the angle left out is added:
  // on the Key Feature angle Actual Use goes to line 2; on the vibe / category angles the missing
  // Actual Use and features share line 2; otherwise Actual Use goes to line 1 and features to line 2.
  const norm = (text) => clean(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const includes = (text) => { const n = norm(text); return !n || norm(lines.join(' ')).includes(n) }
  const featureShown = (item) => includes(item) || (/\bfoldable\b/i.test(item) && /senang lipat|easy to fold/i.test(lines.join(' ')))
  // The Actual Use text also arrives inside noteFeatures; it is handled here, not as a feature.
  const noteUses = (Array.isArray(noteFeatures) ? noteFeatures : parts(noteFeatures)).filter((item) => /^(?:untuk|for)\b/i.test(item))
  const isUse = (item) => (Boolean(use) && norm(item).replace(/^(?:untuk|for) /, '') === norm(useCore)) || noteUses.includes(item)
  // A "untuk ..." note (e.g. "untuk dapur") is a use and belongs on line 1, as in the approved examples.
  const noteUse = !use && noteUses.length ? noteUses[0] : ''
  const useCore = use.replace(/^(?:untuk|for)\s+/i, '')
  const useSource = use || noteUse
  const useShown = !useSource || includes(useSource.replace(/^(?:untuk|for)\s+/i, ''))
  const situation = /^(?:untuk|for)\b/i.test(useSource) ? useSource.replace(/^(?:untuk|for)\s*/i, '') : useSource
  const usePhrase = english ? 'for ' + situation : 'untuk ' + situation.toLowerCase()
  const endEmoji = () => (lines[0].match(/\s(\p{Extended_Pictographic}(?:\uFE0F)?)$/u) || [])[1] || emoji(index)
  const typed = [...parts(keyFeatures), ...(Array.isArray(noteFeatures) ? noteFeatures : parts(noteFeatures))].filter((item) => !isUse(item))
  const missing = typed.filter((item, i) => !featureShown(item) && typed.findIndex((o) => norm(o) === norm(item)) === i)
  const sideAngle = angle === 3 || angle === 4
  if (noteUse && !useShown) {
    const type = PRODUCT_TYPES[category]
    const opening = type && !type.pattern.test(productName) ? intro : productName
    lines[0] = opening + ' ' + usePhrase + ' ' + endEmoji()
  } else if (!useShown && !sideAngle && angle !== 1) lines[0] = intro + ' ' + usePhrase + ' ' + endEmoji()
  const useOnLine2 = !noteUse && !useShown && (sideAngle || angle === 1)
  if (missing.length || useOnLine2) {
    const bits = []
    if (missing.length) {
      const text = missing.map((item) => item[0].toUpperCase() + item.slice(1)).join(' & ')
      const rest = useOnLine2 || parts(keyFeatures).length || missing.some((item) => clean(item).split(' ').length >= 7)
        ? ''
        : english ? ' & practical for everyday use' : ' & ' + pick(['senang mau guna', 'nampak kemas', 'practical untuk guna harian'], index)
      bits.push(text + rest)
    }
    if (useOnLine2) bits.push(missing.length ? usePhrase : usePhrase[0].toUpperCase() + usePhrase.slice(1))
    lines[1] = bits.join(', ')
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
    'Every variation MUST begin by introducing the named product and clearly stating its product type in the first line (e.g. kiosk, cabinet, bed, panel, rack, counter). Never open with a generic question, vibe, or room description before identifying the product.',
    'Rotate the angle on each regenerate. do not merely replace synonyms. Change the story direction and sentence structure.',
    'Use no more than 1–2 Key Features in the caption body. Explain the everyday benefit; do not dump technical specifications.',
    'Use Actual Use as a real room, routine or business situation. Keep exact Size, Materials and Finishing only in Product Details: in English.',
    'If Key Features is empty, never invent a drawer, wheels, folding function, storage, lighting or any other feature.',
    'If Actual Use is empty, use only safe context implied by the product category.',
    'If both are empty, stay with verified visual/product facts and a safe vibe. Do not invent function.',
    'Category: ' + (category || '(not supplied)'),
    'Key Features: ' + (features.length ? features.join('; ') : '(empty)'),
    'Actual Use: ' + (actualUse || '(empty)'),
    'Keep the body to exactly 3 short lines. No hard sell, old slogans, price, client/staff names or hashtags.',
  ].join('\n')
}
