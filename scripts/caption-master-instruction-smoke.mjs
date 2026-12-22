// Michelle (22 Dec 2026): BRUTTI CAPTION GENERATOR — MASTER SYSTEM INSTRUCTION.
import assert from 'node:assert/strict'
import { generateBmCaptions } from '../src/lib/bmCaptionGenerator.js'
import { buildGeminiCaptionRequest } from '../src/lib/bmGeminiCaption.js'
import { BRUTTI_CAPTION_MASTER_INSTRUCTION } from '../src/lib/bruttiCaptionMasterInstruction.js'

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
const bodyOf = (text) => { const cut = text.indexOf('\n\nProduct Details:'); return cut === -1 ? text : text.slice(0, cut) }
const emoji = (text) => (text.match(/\p{Extended_Pictographic}/gu) || []).length
const approvedEmoji = new Set(['😍', '😉', '✨', '😆', '❤️', '🥰'])
const hasOnlyApprovedEmoji = (text) => (text.match(/\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?/gu) || []).every((item) => approvedEmoji.has(item))

function checkShape(caption, label) {
  const body = bodyOf(caption)
  const lines = body.split('\n\n')
  assert.equal(lines.length, 3, `${label}: exactly 3 body lines separated by blank lines:\n${caption}`)
  for (const line of lines) assert(!line.includes('\n'), `${label}: each body line is one line:\n${caption}`)
  assert(emoji(body) <= 2, `${label}: max 2 emoji:\n${caption}`)
  assert(hasOnlyApprovedEmoji(caption), `${label}: only approved emojis:\n${caption}`)
  assert(!/#/.test(caption), `${label}: no hashtags`)
  assert(!/\b(?:nak|tak|mahu)\b/i.test(caption), `${label}: never nak/tak/mahu:\n${caption}`)
  assert(!/RM\s*\d|designed\s*&\s*crafted|\b(?:DM|PM|order)\s+now\b/i.test(caption), `${label}: no price, designed line or hard-sell CTA`)
  assert(!/^\s*(?:\d+\.|caption:)/im.test(caption), `${label}: no numbering or headings`)
}

// Approved examples: the same inputs give the same style.
const rack = generateBmCaptions({ product: { name: '4-tier Hanging Rack', category: 'Racks & Shelves', dimensions: '600mm W x 150mm D x 1,050mm H', material: 'Solid Pine Wood & Steel Hollow', finishing: 'Satin Clear & Solvent Based Black Matte' }, note: 'untuk dapur', goal: 'highlight', store: store(), seed: 1 })
checkShape(rack.facebook, 'Example 3')
assert(rack.facebook.startsWith('4-tier Hanging Rack untuk dapur '), `Example 3 line 1:\n${rack.facebook}`)
assert(rack.facebook.endsWith('Product Details:\nSize: 600mm W x 150mm D x 1,050mm H\nMaterials: Solid Pine Wood & Steel Hollow\nFinishing: Satin Clear & Solvent Based Black Matte'), `Example 3 details:\n${rack.facebook}`)

const open = generateBmCaptions({ product: { name: 'Open Concept Rack', category: 'Racks & Shelves' }, note: 'Ada 5 open tiers untuk display, 1 drawer & 2 soft-close doors', goal: 'highlight', store: store(), seed: 1 })
checkShape(open.facebook, 'Example 5')
assert(open.facebook.includes('Ada 5 open tiers untuk display, 1 drawer & 2 soft-close doors'), `Example 5 features:\n${open.facebook}`)
assert(!open.facebook.includes('Product Details:'), 'Example 5: no specs, no Product Details.')

const pot = generateBmCaptions({ product: { name: 'Potimpakon, Kitchen Peninsula', category: 'Tables & Kitchen Counters', dimensions: '2.8ft W x 2ft D x 2.8ft H', material: 'Solid Upcycled Wood, Solid Pine Wood & Finger Joint', finishing: 'Clear with Grey' }, note: 'untuk dapur ruang terhad; ada 2 shelving di bawah untuk extra storage', goal: 'highlight', store: store(), seed: 1 })
checkShape(pot.facebook, 'Example 4')
assert(pot.facebook.includes('Materials: Solid Upcycled Wood, Solid Pine Wood & Finger Joint'), `Example 4 keeps commas in Materials:\n${pot.facebook}`)
assert(!/2\.8ft|Upcycled|Clear with Grey/i.test(bodyOf(pot.facebook)), `Specs stay out of the body:\n${pot.facebook}`)

// Specs incomplete (finishing missing, no colour): omit Product Details.
const partial = generateBmCaptions({ product: { name: 'Panel Kayu', category: 'Panels', dimensions: '4ft W x 7ft H', material: 'Solid Plywood' }, goal: 'highlight', store: store(), seed: 1 })
assert(!partial.facebook.includes('Product Details:'), `Incomplete specs omit Product Details:\n${partial.facebook}`)

// BM specs are written in English in Product Details.
const bm = generateBmCaptions({ product: { name: 'Rak Dapur', category: 'Racks & Shelves', dimensions: '60cm lebar x 100cm tinggi', material: 'Kayu padu & besi hollow', finishing: 'Putih' }, goal: 'highlight', store: store(), seed: 1 })
const details = bm.facebook.split('Product Details:\n')[1] || ''
assert(details && !/lebar|tinggi|kayu padu|besi hollow|putih/i.test(details), `Product Details are English:\n${bm.facebook}`)

// All 9 categories keep the 3-line shape and vary on repeat.
for (const category of ['Beds & Bunkbeds', 'Built in Cabinet', 'Displays & Mementos', 'Kiosks', 'Panels', 'Racks & Shelves', 'Reception Counters', 'Setup & Decoration', 'Tables & Kitchen Counters']) {
  const st = store()
  const seen = new Set()
  for (let i = 0; i < 6; i += 1) {
    const out = generateBmCaptions({ product: { name: 'Brutti Piece', category }, goal: 'highlight', store: st })
    checkShape(out.facebook, category)
    seen.add(out.facebook)
  }
  assert(seen.size >= 3, `${category}: repeated Generate gives different wording (${seen.size})`)
}

// Islamic motif: soft emoji only.
const islamic = generateBmCaptions({ product: { name: 'Nur Panel', category: 'Panels' }, note: 'islamic motif', goal: 'highlight', store: store(), seed: 2 })
assert(!/[😍😉👀]/u.test(islamic.facebook) && /motif islamik/i.test(islamic.facebook), `Islamic motif stays calm:\n${islamic.facebook}`)

// Simple English override.
const en = generateBmCaptions({ product: { name: 'Bed Frame', category: 'Beds & Bunkbeds' }, note: 'Simple English', goal: 'highlight', store: store(), seed: 1 })
checkShape(en.facebook, 'Simple English')
assert(!/\b(?:untuk|yang|mau|ngam|kemas)\b/i.test(en.facebook), `Simple English body:\n${en.facebook}`)

// Festive / greeting: 3-4 lines, no Product Details.
const festive = generateBmCaptions({ product: { name: 'Selamat Hari Raya Aidilfitri', dimensions: '1ft', material: 'Plywood', finishing: 'Clear' }, note: 'festive', goal: 'highlight', store: store(), seed: 1 })
const fl = festive.facebook.split('\n\n')
assert(fl.length >= 3 && fl.length <= 4 && !festive.facebook.includes('Product Details:') && emoji(festive.facebook) <= 2, `Festive variant:\n${festive.facebook}`)

// Gemini prompt (off on the live site) carries the full master instruction.
const req = buildGeminiCaptionRequest({ product: { name: 'Bed Frame', category: 'Beds & Bunkbeds' }, goal: 'highlight' })
assert(req.systemInstruction.startsWith(BRUTTI_CAPTION_MASTER_INSTRUCTION), 'Gemini system prompt starts with the full master instruction.')
assert(BRUTTI_CAPTION_MASTER_INSTRUCTION.includes('Emoji — Product Highlights only:') && BRUTTI_CAPTION_MASTER_INSTRUCTION.includes('Emoji — all other post types:') && BRUTTI_CAPTION_MASTER_INSTRUCTION.includes('ONLY these six emojis: 😍 😉 ✨ 😆 ❤️ 🥰'), 'The six-emoji restriction applies only to Product Highlights; other post types keep their own emoji rules.')
for (const marker of ['NEVER use:** `nak`, `tak`, `mahu`', 'Simple English override', '## 4. CATEGORY-SPECIFIC', '9. **Tables & Kitchen Counters**', '### Example 5', 'Islamic motif:', 'Traditional motif:', '## 6. INPUT TEMPLATE']) {
  assert(BRUTTI_CAPTION_MASTER_INSTRUCTION.includes(marker), `Master instruction keeps: ${marker}`)
}
console.log('caption-master-instruction-smoke: ok')
