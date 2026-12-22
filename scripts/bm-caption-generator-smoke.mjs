import fs from 'node:fs'
import { captionDisplayName, generateBmCaptions, isBlankField } from '../src/lib/bmCaptionGenerator.js'
import { RECENT_CAPTIONS_KEY } from '../src/lib/bmStyleBankCaptions.js'

function memoryStore(initial = []) {
  const data = { [RECENT_CAPTIONS_KEY]: JSON.stringify(initial) }
  return {
    getItem: (key) => (Object.hasOwn(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value) },
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function bareNameOpening(text, name) {
  const first = String(text || '').split(/\n+/).map((line) => line.trim()).filter(Boolean)[0] || ''
  const stripped = first.replace(/\p{Extended_Pictographic}/gu, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
  return stripped.toLowerCase() === String(name || '').toLowerCase()
}

const data = fs.readFileSync(new URL('../src/data.js', import.meta.url), 'utf8')
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const engine = fs.readFileSync(new URL('../src/lib/bmCaptionGenerator.js', import.meta.url), 'utf8')
const posts = fs.readFileSync(new URL('../src/MetaInsightsEnhancer.jsx', import.meta.url), 'utf8')
const packageJson = fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')

const productBlock = data.slice(data.indexOf('export const productNames'), data.indexOf(']', data.indexOf('export const productNames')))
const productNames = [...productBlock.matchAll(/'([^']+)'/g)].map((match) => match[1])
const categories = ['Storage', 'Wardrobe', 'Display', 'Bespoke']

function fallbackProduct(name) {
  const index = productNames.indexOf(name)
  assert(index >= 0, `${name} must exist in the fallback Product Library.`)
  return {
    id: `BR-${String(index + 1).padStart(3, '0')}`,
    name,
    category: categories[index % categories.length],
    price: '',
    material: '',
    dimensions: '',
    colour: '',
  }
}

const goals = ['highlight', 'promo', 'customer', 'behind', 'tips']
const bannedPhrases = [
  'Ia ialah almari dalam kerja Brutti',
  'Ia ialah rak storan dalam kerja Brutti',
  'Ia ialah',
  'dalam kerja Brutti',
  'Sorotan hari ini hanya satu',
  'Sorotan hari ini',
  'Kami tidak akan mengatakan ini yang terbaik di dunia',
  'terbaik di dunia',
  'Kategori dalam rekod',
  'Dalam rekod',
  'ialah',
  'terangkan dengan jelas',
  'untuk kerja tu',
  'tak patut',
  'memang untuk ruang macam tu',
  'penggunaan sebenar',
]

function assertNatural(text) {
  for (const phrase of bannedPhrases) {
    assert(!text.includes(phrase), `Stiff phrase leaked (${phrase}):\n${text}`)
  }
}

// Recent Brutti posts and Soul: loghat shows up as teda, ngam, kasi, ni, tinguk, jaaa.
// bah is banned. Michelle says it reads as unnatural.
const soulDialect = /\b(teda|ngam|kasi|jaaa|ni|tinguk|bikin|mau)\b/i

function nonEmptyLines(text) {
  return String(text).split('\n').map((line) => line.trim()).filter(Boolean)
}

function captionBody(text) {
  const raw = String(text)
  const marker = '\n\nProduct Details:'
  const cut = raw.indexOf(marker)
  return cut === -1 ? raw : raw.slice(0, cut)
}

function bodyLines(text) {
  return nonEmptyLines(captionBody(text))
}

function assertDialect(output) {
  for (const key of ['facebook', 'instagram', 'tiktok']) {
    if (!String(output[key] || '').trim()) continue
    // Some post types intentionally leave TikTok blank; only validate platforms with generated copy.
    assert(soulDialect.test(output[key]), `${key} caption is missing Sabah dialect:\n${output[key]}`)
  }
}

function wordSet(text) {
  return new Set(String(text).toLowerCase().split(/[^a-z0-9à-ÿ]+/i).filter((word) => word.length > 3))
}

function differenceCount(left, right) {
  const a = wordSet(left)
  const b = wordSet(right)
  let count = 0
  for (const word of a) if (!b.has(word)) count += 1
  for (const word of b) if (!a.has(word)) count += 1
  return count
}

function assertNoBlankLeak(text, product, note = '') {
  const source = `${product.price || ''} ${product.material || ''} ${product.dimensions || ''} ${product.colour || ''} ${note}`
  if (isBlankField(product.price) && !/\bRM\b/i.test(source)) {
    assert(!/\bRM\b/i.test(text), `Blank price invented an RM amount:\n${text}`)
    assert(!/\bharga\b/i.test(text), `Blank price still mentioned harga:\n${text}`)
  }
  if (isBlankField(product.material)) {
    assert(!/\bmaterial\b/i.test(text) && !/\bbahan\b/i.test(text), `Blank material was written:\n${text}`)
  }
  if (isBlankField(product.dimensions)) {
    assert(!/\bdimensi\b/i.test(text) && !/\bsaiz\b/i.test(text) && !/\bukuran\b/i.test(text) && !/\bcm\b/i.test(text), `Blank dimensions were written:\n${text}`)
  }
  if (isBlankField(product.colour)) {
    assert(!/\bwarna\b/i.test(text), `Blank colour was written:\n${text}`)
  }
  if (!/diskaun|percuma|stok|limited|%/i.test(source)) {
    assert(!/\b(diskaun|percuma|stok|limited)\b|%/i.test(text), `Invented offer language:\n${text}`)
  }
  assert(!/\[(harga|price|material|colour|color|saiz|dimensi)\]/i.test(text), `Placeholder token leaked:\n${text}`)
  assert(!/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(text), `Invented date:\n${text}`)
}

function assertNoBannedVoice(text, key) {
  assert(!text.includes('#'), `${key} must not contain a hashtag:\n${text}`)
  assert(!/\bnak\b/i.test(text), `Banned whole word nak in ${key}:\n${text}`)
  assert(!/\bbah\b/i.test(text), `Banned whole word bah in ${key}:\n${text}`)
  assert(!/\b(mahu|dah|tak)\b/i.test(text), `Banned word in ${key}:\n${text}`)
  assert(!/\b(bersama|selepas)\b|diperbuat daripada|reka bentuk/i.test(text), `Stiff Malay in ${key}:\n${text}`)
  assert(!/mesej kami bah/i.test(text), `Banned close in ${key}:\n${text}`)
  assert(!/Price starts from/i.test(text) && !/\bRM\s*\d/i.test(text), `Price must stay out of ${key}:\n${text}`)
  assert(!/^(?:[-•]\s+)(?:Size|Materials|Finishing):\s*$/m.test(text), `Blank product-detail line in ${key}:\n${text}`)
}

function assertPlatforms(output, goal = '') {
  assert(output.facebook === output.instagram, 'Facebook and Instagram must share one caption.')
  assert(!/\b(analitik|analytics|views|reach|tontonan)\b/i.test(output.tiktok), 'TikTok caption must not include analytics.')
  const facebookLines = bodyLines(output.facebook)
  const tiktokLines = bodyLines(output.tiktok)
  const maxFacebookLines = goal === 'customer' ? 5 : 4
  assert(facebookLines.length >= 3 && facebookLines.length <= maxFacebookLines, `Facebook & Instagram body must be 3 to ${maxFacebookLines} non-empty lines, got ${facebookLines.length}:\n${output.facebook}`)
  assert(tiktokLines.length >= 1 && tiktokLines.length <= 2, `TikTok body must be 1 or 2 short lines, got ${tiktokLines.length}:\n${output.tiktok}`)
  for (const key of ['facebook', 'instagram', 'tiktok']) {
    assertNoBannedVoice(output[key], key)
  }
}

const kaanagan = {
  id: 'TEST-KAANAGAN',
  name: 'KAANAGAN Open Concept Wardrobe with Drawers',
  category: 'Wardrobe',
  price: '',
  material: '',
  dimensions: '',
  colour: '',
}
const ahtam = fallbackProduct('AHTAM XL Shelving Rack')
const pusma = fallbackProduct('PUSMA Display Rack')
const facebookSamples = []

for (const product of [kaanagan, ahtam, pusma]) {
  // Customer feedback uses the fixed reusable feedback template (5 lines, same on every click), checked in bm-post-type-caption-smoke.
  for (const goal of goals.filter((item) => item !== 'customer')) {
    const versions = [0, 1, 2].map((variation) => generateBmCaptions({ product, goal, variation, seed: 2026 + variation * 97 }))
    versions.forEach((output) => {
      const combined = `${output.facebook}\n${output.instagram}\n${output.tiktok}`
      assertPlatforms(output, goal)
      assertNatural(combined)
      assertDialect(output)
      assertNoBlankLeak(combined, product)
      facebookSamples.push(output.facebook)
      const shown = captionDisplayName(product.name)
      assert(output.facebook.includes(shown), 'Caption must keep the product name in title case.')
      assert(!bareNameOpening(output.facebook, shown) && !bareNameOpening(output.instagram, shown) && !bareNameOpening(output.tiktok, shown), 'A caption must not open on the bare product name.')
      assert(!output.usedFacts.includes('price'), 'Blank price must not be marked as used.')
      assert(!output.usedFacts.includes('material'), 'Blank material must not be marked as used.')
      assert(!output.usedFacts.includes('dimensions'), 'Blank dimensions must not be marked as used.')
      assert(!output.usedFacts.includes('colour'), 'Blank colour must not be marked as used.')
      assert(!output.facebook.includes('Product Details:') && !output.instagram.includes('Product Details:') && !output.tiktok.includes('Product Details:'), 'A product with every spec blank must omit the Product Details block.')
    })
    // Customer Feedback is intentionally a fixed reusable template, not a rotating caption bank.
    // The Topic and Key Points change its content; the template wording stays consistent.
    if (goal !== 'customer') {
      assert(new Set(versions.map((item) => item.facebook)).size === 3, `${goal} regenerate did not change the Facebook caption for ${product.name}.`)
      assert(new Set(versions.map((item) => item.instagram)).size === 3, `${goal} regenerate did not change the Instagram caption for ${product.name}.`)
      assert(versions[0].facebook.split('\n')[0] !== versions[1].facebook.split('\n')[0], 'Regenerate should change the opening, not only a later word.')
      assert(differenceCount(versions[0].facebook, versions[1].facebook) >= 6, 'Regenerate is too close to a single word swap.')
    }
  }
}

const sampleBlob = facebookSamples.join('\n')
assert(!/\bPOV\b/i.test(sampleBlob), 'Captions must not open with POV.')
assert(/\bjaaa\b/.test(sampleBlob) && /\bteda\b/.test(sampleBlob) && /\bngam\b/.test(sampleBlob) && /\bkasi\b/.test(sampleBlob), 'Phrase banks should use the dialect words from recent Brutti posts.')
assert(/[🌿✨😍🥰]/u.test(sampleBlob), 'A caption should carry the light emoji recent posts use at line ends.')
assert(!sampleBlob.includes('#'), 'Facebook captions must not contain hashtags.')
assert(engine.includes('Brutti Soul Master'), 'The generator should name Brutti Soul Master as the voice source.')
assert(/\bbikin\b/.test(engine) && /\btinguk\b/.test(engine) && /\bngam\b/.test(engine) && /\bmau\b/.test(engine) && /\bteda\b/.test(engine), 'Dialect words from the recent posts should live in the phrase banks.')
assert(!/\bnak\b/i.test(engine), 'The generator must not contain the banned whole word nak.')
assert(!/mesej kami bah/i.test(engine), 'The generator must not contain the banned close.')

const priced = { ...pusma, price: 'RM890', material: 'Plywood', dimensions: '180 x 40 x 90 cm', colour: 'Natural' }
const filled = generateBmCaptions({ product: priced, goal: 'highlight', variation: 0 })
assertNatural(`${filled.facebook}\n${filled.instagram}\n${filled.tiktok}`)
assertDialect(filled)
assertPlatforms(filled)
const filledBody = captionBody(filled.facebook)
assert(!filledBody.includes('RM890') && !filledBody.includes('Plywood') && !filledBody.includes('180 x 40 x 90 cm'), 'Price, size and material must stay out of the caption body.')
assert(!/Natural/i.test(captionBody(filled.facebook)) && !/\bwarna\b/i.test(captionBody(filled.facebook)), 'Colour must never appear in the main caption body (Michelle, 21 Dec 2026).')
// Product Highlight: Product Details only when Size, Materials and Finishing are all filled (Michelle, 21 Dec 2026).
// Master instruction (Michelle, 22 Dec 2026): Finishing may be a short finish or colour name, so the stored colour
// fills Finishing when no finishing is given. This replaces the 21 Dec "colour alone is not finishing" rule.
assert(filled.facebook.includes('Product Details:\nSize: 180 x 40 x 90 cm\nMaterials: Plywood\nFinishing: Natural'), `Size, material and a stored colour fill Product Details (22 Dec master instruction):
${filled.facebook}`)
assert(!/Natural/i.test(filledBody), 'Colour used as Finishing still stays out of the caption body.')
assert(!filled.facebook.includes('Price starts from') && !filled.facebook.includes('RM890'), 'Price must never appear in the generated caption.')
assert(!filled.facebook.includes('• Finishing:'), 'A material with no finishing part must omit Finishing.')
assert(filled.instagram === filled.facebook, 'The Instagram field stays in sync with the combined caption.')
assert(!filled.tiktok.includes('Product Details:'), 'The short TikTok caption should not carry the Product Details block.')
assert(!filled.usedFacts.includes('price') && filled.usedFacts.includes('material') && filled.usedFacts.includes('dimensions') && filled.usedFacts.includes('colour'), 'Price is unused; other filled spec fields should be recorded.')

const cleared = generateBmCaptions({ product: { ...priced, price: '   ', material: '-', dimensions: 'N/A', colour: 'tiada' }, goal: 'highlight', variation: 0 })
assertNatural(`${cleared.facebook}\n${cleared.instagram}\n${cleared.tiktok}`)
assertDialect(cleared)
assertPlatforms(cleared)
assertNoBlankLeak(`${cleared.facebook}\n${cleared.instagram}\n${cleared.tiktok}`, { price: '', material: '', dimensions: '', colour: '' })
assert(!cleared.facebook.includes('RM890') && !cleared.facebook.includes('Plywood'), 'Cleared fields must not keep the previous values.')

const designNote = 'kaki besi, top kayu'
const noted = generateBmCaptions({ product: ahtam, goal: 'customer', note: designNote, variation: 0 })
assertNatural(`${noted.facebook}\n${noted.instagram}`)
assertDialect(noted)
// Customer feedback is the fixed 5-line feedback template.
assert(noted.facebook === noted.instagram, 'Facebook and Instagram must share one caption.')
assert(captionBody(noted.facebook).toLowerCase().includes(designNote), `Design note should appear in the Facebook & Instagram caption:\n${noted.facebook}`)
assertNoBlankLeak(`${noted.facebook}\n${noted.instagram}`, ahtam, noted.facebook)

assert(captionDisplayName('AYYASH') === 'Ayyash', 'AYYASH should be written in title case.')
assert(captionDisplayName('SUMANDAK') === 'Sumandak', 'SUMANDAK should be written in title case.')
assert(captionDisplayName('TANAKVAGU') === 'Tanakvagu', 'TANAKVAGU should be written in title case.')
assert(captionDisplayName('PULOUDOPUAN') === 'Puloudopuan', 'PULOUDOPUAN should be written in title case.')
assert(captionDisplayName('AHTAM XL') === 'Ahtam XL', 'A short size token stays as written.')

const ayyash = {
  name: 'AYYASH',
  category: 'Wall Rack',
  price: 'RM87',
  material: 'Solid Upcycled Pine Wood with Sealer & Satin Coating',
  dimensions: '5 ft H × 20 in W',
  colour: '',
}
for (const variation of [0, 1, 2]) {
  const named = generateBmCaptions({ product: ayyash, goal: 'highlight', variation })
  assertPlatforms(named)
  for (const key of ['facebook', 'instagram', 'tiktok']) {
    assert(named[key].includes('Ayyash'), `${key} should mention the product name in title case.`)
    assert(!/\bAYYASH\b/.test(named[key]), `${key} should not keep the all-caps product name.`)
    assert(!/Ayyash\s+Wall Rack/i.test(named[key]), `Category must not be appended after the product name in ${key}:\n${named[key]}`)
    assert(!bareNameOpening(named[key], 'Ayyash'), `${key} should not open on the bare product name.`)
    const body = captionBody(named[key])
    assert(!body.includes('RM87') && !body.includes('Solid Upcycled Pine Wood') && !body.includes('Sealer') && !body.includes('5 ft H'), `Specs must stay out of the ${key} caption body.`)
  }
}
const ayyashPost = generateBmCaptions({ product: ayyash, goal: 'highlight', variation: 0 })
assert(ayyashPost.facebook.includes('Product Details:\nSize: 5 ft H × 20 in W\nMaterials: Solid Upcycled Pine Wood\nFinishing: Sealer & Satin Coating'), 'AYYASH details should split material and finishing, with no price.')
assert(!ayyashPost.facebook.includes('RM87') && !ayyashPost.tiktok.includes('RM87'), 'AYYASH price must stay out of the caption.')
assert(!/(?:[-•]\s+)(?:Size|Materials|Finishing|Price starts from):\s*\n/i.test(ayyashPost.facebook), 'Blank detail lines must be omitted.')

const eunoiaSize = '3’ lebar x 1.5’ depth x 75cm height'
const eunoia = generateBmCaptions({
  product: { name: 'Eunoia Kiosk', category: 'Kiosk', price: 'bermula RM487', dimensions: eunoiaSize, material: '', colour: '' },
  goal: 'highlight',
  variation: 0,
})
assertPlatforms(eunoia)
assert(eunoia.facebook.includes('Eunoia Kiosk'), 'The Eunoia caption should use the product name.')
assert(!/Eunoia Kiosk\s+Kiosk/i.test(eunoia.facebook), 'Category must not be appended after Eunoia Kiosk.')
assert(!captionBody(eunoia.facebook).includes('RM487') && !captionBody(eunoia.facebook).includes(eunoiaSize), 'Eunoia price and size stay out of the caption body.')
assert(!eunoia.facebook.includes('Product Details:'), 'Eunoia has size only, so Product Highlight leaves out the partial Product Details block.')
assert(!eunoia.facebook.includes('RM487') && !eunoia.facebook.includes('Price starts from'), 'Eunoia price must stay out of the caption.')
assert(!eunoia.facebook.includes('• Materials:') && !eunoia.facebook.includes('• Finishing:'), 'Blank material lines must be omitted.')
assert(!/Price starts from\s+bermula/i.test(eunoia.facebook), 'Price lead-in must not double.')

const pricedOnly = generateBmCaptions({
  product: { name: 'Sample Rack', price: 'RM1,300 only', material: 'Solid Plywood & Solid Pine Wood', dimensions: '', colour: '' },
  goal: 'highlight',
  variation: 0,
})
assert(!pricedOnly.facebook.includes('Product Details:'), 'A stored material alone must not add a partial Product Details block.')
assert(!pricedOnly.facebook.includes('RM1,300') && !pricedOnly.facebook.includes('Price starts from'), 'A stored price must not be written into the caption.')
assert(!pricedOnly.facebook.includes('• Size:') && !pricedOnly.facebook.includes('• Finishing:'), 'Blank size and finishing stay out of the details list.')

const topicOnly = generateBmCaptions({ topic: 'susun ruang kedai', goal: 'tips', variation: 1 })
assertNatural(`${topicOnly.facebook}\n${topicOnly.instagram}\n${topicOnly.tiktok}`)
assertDialect(topicOnly)
assertPlatforms(topicOnly)
assert(topicOnly.facebook.includes('susun ruang kedai'), 'A typed topic should be usable without a product row.')
assertNoBlankLeak(`${topicOnly.facebook}\n${topicOnly.instagram}\n${topicOnly.tiktok}`, {})

const sentinel = generateBmCaptions({
  product: { name: 'Kiosk rujukan', material: 'Saved kiosk or project reference', price: '', dimensions: '', colour: '' },
  goal: 'highlight',
  variation: 0,
})
assertNatural(`${sentinel.facebook}\n${sentinel.instagram}`)
assertDialect(sentinel)
assertPlatforms(sentinel)
assert(!/saved kiosk or project reference/i.test(sentinel.facebook), 'Internal placeholder material must not be written into a caption.')

assert(!generateBmCaptions({ variation: 0 }).facebook, 'Missing product and topic should not invent a caption.')

const rackSample = generateBmCaptions({
  product: { name: 'Ahtam XL Shelving Rack', category: 'Storage', material: 'Plywood', dimensions: '180 x 40 x 90 cm' },
  goal: 'highlight',
  note: 'untuk susun barang kedai',
})
const kioskSample = generateBmCaptions({
  product: { name: 'Eunoia Kiosk', category: 'Kiosk', material: 'Pinewood', dimensions: '8 ft' },
  goal: 'highlight',
  note: 'untuk pasar malam',
})
const tableSample = generateBmCaptions({
  product: { name: 'Dangsanak Extendable Mija', category: 'Tables', material: 'Solid pinewood', dimensions: '8 ft' },
  goal: 'highlight',
  note: 'boleh adjust untuk family dinner',
})
for (const sample of [rackSample, kioskSample, tableSample]) {
  assertPlatforms(sample)
  assertDialect(sample)
  assertNoBannedVoice(sample.facebook, 'facebook')
  assertNoBannedVoice(sample.tiktok, 'tiktok')
}
assert(rackSample.facebook.includes('Ahtam XL Shelving Rack') && /rak|susun/i.test(rackSample.facebook), `Rack caption should talk about a rack:\n${rackSample.facebook}`)
assert(kioskSample.facebook.includes('Eunoia Kiosk') && /kiosk|gerai|jualan/i.test(kioskSample.facebook), `Kiosk caption should talk about a kiosk:\n${kioskSample.facebook}`)
assert(tableSample.facebook.includes('Dangsanak Extendable Mija') && /\bmija\b/i.test(tableSample.facebook), `Table caption should keep the Brutti term mija:\n${tableSample.facebook}`)
assert(!/\bmeja\b/i.test(tableSample.facebook) && !/\bmeja\b/i.test(tableSample.tiktok), 'The generic word meja must not replace mija.')
assert(new Set([captionBody(rackSample.facebook), captionBody(kioskSample.facebook), captionBody(tableSample.facebook)]).size === 3, 'Three different products must not share the same caption body.')
assert(!/RM|Price starts from/i.test([rackSample, kioskSample, tableSample].map((item) => item.facebook + item.tiktok).join('\n')), 'None of the sample captions may include a price.')

const repeatStore = memoryStore()
const firstClick = generateBmCaptions({ product: pusma, goal: 'highlight', store: repeatStore })
const secondClick = generateBmCaptions({ product: pusma, goal: 'highlight', store: repeatStore })
assertPlatforms(firstClick)
assertPlatforms(secondClick)
assert(firstClick.facebook !== secondClick.facebook, `A second click of the same product must not repeat the last Facebook & Instagram caption.\nFirst:\n${firstClick.facebook}\nSecond:\n${secondClick.facebook}`)
assert(firstClick.tiktok !== secondClick.tiktok, `A second click of the same product must not repeat the last TikTok caption.\nFirst:\n${firstClick.tiktok}\nSecond:\n${secondClick.tiktok}`)

// The strict three-line route must consult recent history for both platforms,
// including when Generate is clicked repeatedly without an explicit variation.
for (const product of [pusma, { name: 'Bespoke Piece', category: 'Bespoke' }, { ...pusma, notes: 'sesuai untuk ruang tamu kecil, ada laci tersembunyi' }]) {
  const store = memoryStore()
  const outputs = Array.from({ length: 12 }, () => generateBmCaptions({ product, goal: 'highlight', store }))
  for (let i = 1; i < outputs.length; i += 1) {
    assertPlatforms(outputs[i])
    assert(outputs[i].facebook !== outputs[i - 1].facebook, 'Repeated Generate must vary the Facebook & Instagram body.')
    assert(outputs[i].tiktok !== outputs[i - 1].tiktok, 'Repeated Generate must vary the TikTok body.')
  }
}
const colourOnly = generateBmCaptions({ product: { ...pusma, dimensions: '4 ft W', material: 'Plywood', colour: 'White' }, goal: 'highlight' })
assert(colourOnly.facebook.includes('Finishing: White'), `A stored colour fills Finishing (22 Dec master instruction):
${colourOnly.facebook}`)

assert(!/\b(fetch|openai|supabase|generativelanguage|api\.openai)\b/i.test(engine), 'The caption generator must stay local.')
assert(engine.includes('HUMOUR') && engine.includes('Product Details:'), 'Phrase banks and the product details block should live in the generator.')
assert(app.includes('BmCaptionStudio') && app.includes('Caption generator') && app.includes("useState('caption')"), 'Content Studio should open on the caption generator.')
assert(posts.includes('meta-post-list') && posts.includes('meta-post-drawer'), 'The locked Post List and its side panel must stay in place.')
assert(packageJson.includes('quality:bm-caption'), 'The check script must call the caption smoke test.')

console.log('PASS: Bahasa Malaysia caption generator writes one Facebook & Instagram caption, a short TikTok caption, stays product-specific, and never writes a price.')

