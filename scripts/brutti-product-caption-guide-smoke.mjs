// Smoke test: Panduan Penulisan Caption Produk Brutti wired into the Hub caption generator.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {
  BRUTTI_PRODUCT_CATEGORIES,
  CATEGORY_ANGLES,
  bruttiCategoryOf,
  categoryAngle,
  finishingVibe,
  guideMotif,
  productGuidePromptBlock,
  calmIslamicCaption,
} from '../src/lib/bruttiProductCaptionGuide.js'
import { buildGeminiCaptionRequest } from '../src/lib/bmGeminiCaption.js'
import { generateBmCaptions } from '../src/lib/bmCaptionGenerator.js'
import { sanitizePlaybookCaption } from '../src/lib/bruttiFbCaptionPlaybook.js'
import { buildBruttiTemplateBankLines, bruttiTemplateBankPromptBlock } from '../src/lib/bruttiCaptionTemplateBank.js'

const guide = fs.readFileSync(new URL('../docs/brutti-product-caption-guide.md', import.meta.url), 'utf8')
assert(guide.startsWith('# Panduan Penulisan Caption Produk Brutti (Untuk Marketing Hub)'), 'Guide doc must be saved in docs/.')
BRUTTI_PRODUCT_CATEGORIES.forEach((category) => {
  assert(guide.includes(`**${category}:**`), `Guide doc lists ${category}.`)
  assert(guide.replace(/\*/g, '').includes(CATEGORY_ANGLES[category]), `Module angle for ${category} matches the guide wording.`)
})

// All 9 categories map to themselves, and older short category names still resolve.
BRUTTI_PRODUCT_CATEGORIES.forEach((category) => assert.equal(bruttiCategoryOf(category), category))
assert.equal(bruttiCategoryOf('Kiosk'), 'Kiosks')
assert.equal(bruttiCategoryOf('Wardrobe'), 'Built in Cabinet')
assert.equal(bruttiCategoryOf('Wall Rack'), 'Racks & Shelves')
assert.equal(bruttiCategoryOf('', 'Bed Frame'), 'Beds & Bunkbeds')
assert.equal(bruttiCategoryOf('Bespoke'), '')
assert.equal(categoryAngle('Panels').angle, CATEGORY_ANGLES.Panels)

assert(finishingVibe('Clear Coating').some((v) => /natural, warm/.test(v)), 'Clear reads as natural/warm.')
assert(finishingVibe('White').some((v) => /clean, minimalist/.test(v)), 'White reads as clean/minimalist.')
assert.equal(guideMotif('Panel', 'islamic motif'), 'islamic')
assert.equal(guideMotif('Rack', 'traditional motif'), 'traditional')

const block = productGuidePromptBlock({ category: 'Panels', name: 'Nur Panel', finishing: 'Clear Coating', note: 'islamic motif' })
assert(block.includes(CATEGORY_ANGLES.Panels), 'Prompt block carries the category angle.')
assert(/Motif Islamik: nada lebih tenang/.test(block), 'Prompt block carries the Islamic calm tone.')
assert(/Jangan sebut harga/.test(block) && /nama client, nama staf\/artisan/.test(block) && /Designed & crafted by Brutti/.test(block), 'Prompt block carries the strict bans.')
assert(/tanpa kod warna/.test(block) && /~90%/.test(block), 'Prompt block carries the Product Details rule.')
assert(/Jaga sensitiviti etnik/.test(productGuidePromptBlock({ name: 'Rack', note: 'traditional motif' })), 'Traditional motif rule is included.')

// Gemini prompt receives the guide block and keeps its earlier rules.
const request = buildGeminiCaptionRequest({ product: { name: 'Bed Frame', category: 'Beds & Bunkbeds', dimensions: '6ft x 5ft', material: 'Plywood with White Finish' }, goal: 'highlight' })
assert(request.userText.includes('Panduan caption produk Brutti'), 'Gemini user prompt includes the product guide block.')
assert(request.userText.includes(CATEGORY_ANGLES['Beds & Bunkbeds']), 'Gemini user prompt includes the Beds angle.')
assert(/never append the category/i.test(request.systemInstruction), 'Existing Gemini system rules stay.')

// Every regenerated template variation starts by naming the product and its type.
for (let variation = 0; variation < 4; variation += 1) {
  const kioskLines = buildBruttiTemplateBankLines({ name: 'Mini Eunoia', category: 'Kiosks', keyFeatures: 'foldable', actualUse: 'event pop-up', variation })
  assert(kioskLines[0].startsWith('Mini Eunoia ni kiosk'), `Kiosk variation ${variation} introduces the product type first: ${kioskLines[0]}`)
  const cabinetLines = buildBruttiTemplateBankLines({ name: 'Rinondomon', category: 'Built in Cabinet', variation })
  assert(cabinetLines[0].startsWith('Rinondomon ni cabinet'), `Cabinet variation ${variation} introduces the product type first: ${cabinetLines[0]}`)
  const englishLines = buildBruttiTemplateBankLines({ name: 'Mini Eunoia', category: 'Kiosks', english: true, variation })
  assert(englishLines[0].startsWith('Mini Eunoia is a kiosk'), `English variation ${variation} introduces the product type first: ${englishLines[0]}`)
}
const bankPrompt = bruttiTemplateBankPromptBlock({ category: 'Kiosks' })
assert(bankPrompt.includes('Every variation MUST begin by introducing the named product'), 'Template bank prompt requires product type in line one.')

// Local style-bank product captions.
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) } }
const bed = generateBmCaptions({ product: { name: 'Bed Frame', category: 'Beds & Bunkbeds', dimensions: '6ft x 5ft', material: 'Plywood' }, goal: 'highlight', store: store(), seed: 5 })
assert(/jimat ruang bilik|ruang bilik/i.test(bed.facebook), `Beds use the guide angle:\n${bed.facebook}`)

const coded = generateBmCaptions({ product: { name: 'Panel Kayu', category: 'Panels', dimensions: '4ft x 2ft', material: 'Plywood with White (RAL 9010) Finish' }, goal: 'highlight', store: store(), seed: 3 })
assert(!/RAL|9010/.test(coded.facebook), `Colour codes stay out of the caption:\n${coded.facebook}`)
assert(!/Designed\s*(?:&|and)\s*crafted/i.test(coded.facebook) && !/#\w/.test(coded.facebook), 'No Designed & crafted line and no hashtag.')
assert(!/designed\s*&\s*crafted\s+by\s+brutti/i.test(sanitizePlaybookCaption('Ok. Designed & crafted by Brutti')), 'Sanitizer still removes Designed & crafted by Brutti.')

for (let seed = 1; seed <= 6; seed += 1) {
  const islamic = generateBmCaptions({ product: { name: 'Nur Panel', category: 'Panels' }, goal: 'highlight', note: 'islamic motif', store: store(), seed })
  const all = `${islamic.facebook}\n${islamic.tiktok}`
  assert(!/[😍🤩😉😊🙂😏🤭👀🥳🎉🥰😘]/u.test(all), `Islamic motif avoids playful emoji:\n${all}`)
  assert(!/jaaa/i.test(all), `Islamic motif avoids playful slang:\n${all}`)
  generateBmCaptions({ product: { name: 'Warisan Rack', category: 'Racks & Shelves' }, goal: 'highlight', note: 'traditional motif Kadazan', store: store(), seed })
  // 22 Dec master instruction: never name an ethnic group unless the user stated it. Here the note states Kadazan.
  const tradPlain = generateBmCaptions({ product: { name: 'Warisan Rack', category: 'Racks & Shelves' }, goal: 'highlight', note: 'traditional motif', store: store(), seed })
  assert(!/kadazan|dusun|bajau|murut|rungus/i.test(`${tradPlain.facebook}\n${tradPlain.tiktok}`), `Traditional motif names no ethnic group unless stated:\n${tradPlain.facebook}`)
}
assert.equal(calmIslamicCaption('Tenang 😍 ja.'), 'Tenang ja.')

console.log('brutti-product-caption-guide-smoke: ok')
