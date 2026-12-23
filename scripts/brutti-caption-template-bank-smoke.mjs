import assert from 'node:assert/strict'
import { buildBruttiTemplateBankLines, bruttiTemplateBankPromptBlock } from '../src/lib/bruttiCaptionTemplateBank.js'
import { buildMasterProductCaption } from '../src/lib/bmMasterProductCaption.js'
import { buildGeminiCaptionRequest } from '../src/lib/bmGeminiCaption.js'

const categories = ['Beds & Bunkbeds', 'Built in Cabinet', 'Displays & Mementos', 'Kiosks', 'Panels', 'Racks & Shelves', 'Reception Counters', 'Setup & Decoration', 'Tables & Kitchen Counters']
for (const category of categories) {
  const lines = buildBruttiTemplateBankLines({ name: 'Sample Product', category, keyFeatures: 'foldable; compact storage', actualUse: 'pop-up booth', variation: 0 })
  assert.equal(lines.length, 3, category + ' returns three short body lines')
}
const full = Array.from({ length: 4 }, (_, variation) => buildBruttiTemplateBankLines({
  name: 'Eunoia Kiosk', category: 'Kiosks', keyFeatures: 'foldable; easy setup', actualUse: 'pop-up booth', variation,
}))
assert.equal(new Set(full.map((lines) => lines.join('|'))).size, 4, 'Full inputs rotate through four distinct angles')
assert(full[0][0].includes('senang lipat'), 'Foldable is explained as a practical benefit')
assert(full[1][0].toLowerCase().includes('pop-up booth'), 'Actual Use leads the situation angle')
const partial = Array.from({ length: 3 }, (_, variation) => buildBruttiTemplateBankLines({
  name: 'Sample Rack', category: 'Racks & Shelves', actualUse: 'home office', variation,
}))
assert.equal(new Set(partial.map((lines) => lines.join('|'))).size, 3, 'Actual Use without Key Features rotates through three safe angles')
const minimum = buildBruttiTemplateBankLines({ name: 'Sample Cabinet', category: 'Built in Cabinet', variation: 0 })
assert.equal(minimum.length, 3, 'Minimum input uses a safe fallback angle')
assert(!minimum.join(' ').match(/drawer|wheels|foldable|lighting/i), 'Empty feature input never invents product features')
const prompt = bruttiTemplateBankPromptBlock({ category: 'Kiosks', keyFeatures: 'foldable', actualUse: 'pop-up booth' }, 1)
assert(prompt.includes('Actual Use') && prompt.includes('do not merely replace synonyms'), 'Gemini prompt includes angle and anti-repeat rules')
const master = buildMasterProductCaption({
  name: 'Eunoia Kiosk',
  record: { category: 'Kiosks', keyFeatures: 'foldable', actualUse: 'pop-up booth' },
  variation: 0,
})
assert.equal(master.lines.length, 3, 'Local product caption keeps exactly three body lines')
assert(master.facebook.includes('Product Details:') === false, 'Empty specs do not create Product Details')
const gemini = buildGeminiCaptionRequest({
  product: { name: 'Eunoia Kiosk', category: 'Kiosks', keyFeatures: 'foldable', actualUse: 'pop-up booth' },
  goal: 'highlight',
  variation: 2,
})
assert(gemini.userText.includes('BRUTTI TEMPLATE BANK — REQUIRED'), 'Gemini receives the template bank rules')
console.log('brutti-caption-template-bank-smoke: ok')
