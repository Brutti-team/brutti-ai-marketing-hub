// BD-81: Content Studio post types (Product highlight, Customer feedback, Event, Hiring).
// Checks the form rules (which field is required), the topic captions, and that unrelated dated openers stay out.
import fs from 'node:fs'
import { generateBmCaptions } from '../src/lib/bmCaptionGenerator.js'
import { POST_TYPES, postTypeById, studioInputState, studioPostTypeById } from '../src/lib/bmPostTypes.js'
import { keyPointItems } from '../src/lib/bmPostTypeCaptions.js'
import { RECENT_CAPTIONS_KEY, RECENT_LINES_KEY } from '../src/lib/bmStyleBankCaptions.js'
import { EXTRA_PAIRS } from '../src/lib/uiTranslations.js'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function memoryStore() {
  const data = { [RECENT_CAPTIONS_KEY]: '[]', [RECENT_LINES_KEY]: '[]' }
  return {
    getItem: (key) => (Object.hasOwn(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value) },
  }
}

const lines = (text) => String(text).split('\n').map((line) => line.trim()).filter(Boolean)
const emojiCount = (text) => (String(text).match(/\p{Extended_Pictographic}/gu) || []).length
const sabahVoice = /\b(teda|ngam|kasi|jaaa|ni|tinguk|bikin|mau)\b/i
const datedOpener = /oktober|november|disember|part\s*\d|\b20[12]\d\b|mystery situation|review dulu/i

// ---- 1. The form: which fields each type needs ----
assert(POST_TYPES.map((item) => item.id).join(',') === 'highlight,customer,event,hiring', 'Post type list changed (Tips and Custom / other were removed).')
for (const label of ['Product highlight', 'Customer feedback', 'Event', 'Hiring']) {
  assert(POST_TYPES.some((item) => item.label === label), `Missing post type label: ${label}`)
}
assert(postTypeById('highlight').product === 'required', 'Product is required for Product highlight.')
for (const id of ['event', 'hiring', 'customer']) assert(postTypeById(id).product === 'hidden', `${id} must hide Product.`)
// Michelle (10 Dec 2026): Tips and Custom / other are gone from the dropdown; a saved or default value of either
// (or an unknown one) falls back to Product highlight in the Studio form.
for (const label of ['Tips', 'Custom / other', 'Project or customer feedback']) assert(!POST_TYPES.some((item) => item.label === label), `Removed post type label is back: ${label}`)
for (const id of ['tips', 'custom', 'no-such-type', '', undefined]) assert(studioPostTypeById(id).id === 'highlight', `Studio must fall back to Product highlight for ${String(id)}`)
assert(!EXTRA_PAIRS.some(([en]) => en === 'Project or customer feedback'), 'Old label translation is still there.')
assert(EXTRA_PAIRS.some(([en, bm]) => en === 'Customer feedback' && bm === 'Maklum balas pelanggan'), 'Customer feedback needs a BM translation.')
assert(EXTRA_PAIRS.some(([en, bm]) => en === 'One caption for Facebook, Instagram, TikTok and other platforms. Product details appear below when available. No hashtags or POV.' && bm.startsWith('Satu kapsyen')), 'The shared caption hint needs a BM translation.')

assert(!studioInputState('highlight', { hasProduct: false, topic: 'abc' }).canGenerate, 'Product highlight with no product must not generate.')
assert(studioInputState('highlight', { hasProduct: true }).canGenerate, 'Product highlight with a product must generate.')
assert(!studioInputState('highlight', { hasProduct: true }).topicMode, 'Product highlight must not switch to topic mode.')
assert(!studioInputState('event', { hasProduct: true, topic: '' }).canGenerate, 'Event needs a topic, a product does not count.')
assert(studioInputState('event', { topic: 'Open Day' }).canGenerate && studioInputState('event', { topic: 'Open Day' }).topicMode, 'Event with a topic must generate.')
assert(!studioInputState('event').productShown, 'Event must hide the Product field.')
assert(studioInputState('tips', { hasProduct: true }).canGenerate && !studioInputState('tips', { hasProduct: true }).topicMode, 'Tips with a product keeps the product flow.')
assert(!studioInputState(studioPostTypeById('tips'), { hasProduct: false, topic: 'jaga kayu' }).canGenerate, 'Studio form: a removed Tips selection is Product highlight, which needs a product.')
assert(!studioInputState('behind', {}).canGenerate, 'Behind the scenes with nothing typed must not generate.')

// Customer feedback always uses the reusable BM-English feedback template and its Topic/Key points.
{
  const out = generateBmCaptions({ topic: 'Mini Eunoia Kiosk', goal: 'customer', note: 'Compact and easy to move\nFits our weekend pop-up setup', remember: false, seed: 7 })
  assert(out.facebook.includes('A little feedback that means a lot to us. ❤️'), `Customer feedback opener missing:\n${out.facebook}`)
  assert(out.facebook.includes('Big thanks to our client for sharing your experience with Brutti!'), 'Customer thanks line missing.')
  assert(out.facebook.includes('Happy to know yang Mini Eunoia Kiosk ni menjadi their top choice for Compact and easy to move and Fits our weekend pop-up setup.'), `Customer topic/key points missing:\n${out.facebook}`)
  assert(out.facebook.includes('Your support means a lot to our team.') && out.facebook.includes('Kami akan terus belajar, improve and do better!'), 'Customer closing lines missing.')
  assert(out.facebook === out.instagram && out.facebook === out.tiktok, 'Customer feedback must use the same general caption for every platform.')
  assert(studioInputState('customer', { topic: 'Mini Eunoia Kiosk' }).canGenerate && studioInputState('customer').topicMode, 'Customer feedback needs Topic and hides Product.')
}

// ---- 2. Samples for the five requested cases ----
const note = { event: 'Sabtu 13 Dis, 10am-4pm', hiring: 'Untuk bantu di workshop kayu', tips: '', behind: '' }
const cases = [
  { name: 'event', input: { topic: 'Open Day bengkel KK', goal: 'event', note: note.event }, topic: 'Open Day bengkel KK', facts: [note.event] },
  { name: 'hiring', input: { topic: 'intern bengkel kayu', goal: 'hiring', note: note.hiring }, topic: 'intern bengkel kayu', facts: [note.hiring] },
  { name: 'tips', input: { topic: 'jaga kayu', goal: 'tips', note: note.tips }, topic: 'jaga kayu', facts: [] },
  { name: 'behind', input: { topic: 'proses finishing', goal: 'behind', note: note.behind }, topic: 'proses finishing', facts: [] },
  { name: 'custom', input: { topic: 'cuti panjang Team', goal: 'custom', note: 'Tutup 24 Dis sampai 1 Jan' }, topic: 'cuti panjang Team', facts: ['Tutup 24 Dis sampai 1 Jan'] },
  { name: 'tips with points', input: { topic: 'jaga kayu', goal: 'tips', note: 'Lap guna kain lembap\nElak kena matahari terus\nJangan guna bahan kasar' }, topic: 'jaga kayu', facts: ['Lap guna kain lembap'] },
  { name: 'project, no product', input: { topic: 'almari bilik di Penampang', goal: 'customer', note: '' }, topic: 'almari bilik di Penampang', facts: [] },
]

// Event, Hiring and Customer feedback use fixed templates, checked separately.
for (const item of cases.filter((entry) => !['hiring', 'event', 'project, no product'].includes(entry.name))) {
  for (let run = 0; run < 40; run += 1) {
    const out = generateBmCaptions({ ...item.input, seed: 1000 + run * 7919, remember: false, store: memoryStore() })
    const all = `${out.facebook}\n${out.instagram}\n${out.tiktok}`
    const fbLines = lines(out.facebook)
    const label = `${item.name} run ${run}:\n${out.facebook}\n--\n${out.tiktok}`
    assert(out.facebook === out.instagram && out.facebook === out.tiktok, `All platforms must share the general caption. ${label}`)
    assert(fbLines.length >= 3 && fbLines.length <= 4, `Body must be 3 or 4 lines, got ${fbLines.length}. ${label}`)
    assert(out.facebook.toLowerCase().includes(item.topic.toLowerCase()), `Topic missing from Facebook caption. ${label}`)
    assert(out.tiktok.toLowerCase().includes(item.topic.toLowerCase()), `Topic missing from TikTok caption. ${label}`)
    for (const fact of item.facts) assert(out.facebook.includes(fact), `Key point "${fact}" must be written as typed. ${label}`)
    assert(sabahVoice.test(out.facebook) && sabahVoice.test(out.tiktok), `Needs a Sabah word on each platform. ${label}`)
    assert(!all.includes('#'), `No hashtags. ${label}`)
    assert(!/\b(bah|nak|tak|mahu|dah)\b/i.test(all), `Banned word. ${label}`)
    assert(!/\b(bersama|selepas)\b|diperbuat daripada|reka bentuk/i.test(all), `Stiff Malay. ${label}`)
    assert(!/bukan sekadar|di sebalik setiap|setiap karya|daripada idea kepada realiti|order now|dm now|limited stock|buy now|made with love|hanya di brutti/i.test(all), `Generic AI or hard-sell phrase. ${label}`)
    assert(!/\bPOV\b/i.test(all) && !/designed\s*&\s*crafted/i.test(all), `Banned opener. ${label}`)
    assert(!datedOpener.test(all.replace(item.facts.join(' '), '')), `Dated or seasonal opener leaked. ${label}`)
    assert(!/\bpiece\b/i.test(all) && !/ruang kamu/i.test(all), `A non-product post must never say piece or ruang kamu. ${label}`)
    assert(!/Product Details|Price starts|\bRM\s*\d/i.test(all), `Product details or price in a topic caption. ${label}`)
    assert(emojiCount(out.facebook) <= 2 && emojiCount(out.tiktok) <= 2, `At most 2 emoji. ${label}`)
    assert(out.usedFacts.includes('topic'), 'Topic must be recorded as used.')
    assert(out.mode === 'topic' && out.postType === item.input.goal, 'Result must report the topic mode and post type.')
    // No invented numbers: every digit group comes from what was typed.
    const typed = `${item.input.topic} ${item.input.note}`
    for (const digits of all.match(/\d+/g) || []) assert(typed.includes(digits), `Invented number ${digits}. ${label}`)
  }
}

// Event and Hiring lead with the key info (Reach playbook: announcement line 1).
const eventOut = generateBmCaptions({ ...cases[0].input, seed: 5, remember: false, store: memoryStore() })
assert(lines(eventOut.facebook)[0] === 'Open Day bengkel KK! ✨', `Event template must open with the Topic:\n${eventOut.facebook}`)
assert(eventOut.facebook.includes('Sabtu 13 Dis, 10am-4pm'), `Event must keep an unlabelled date and time as typed:\n${eventOut.facebook}`)
const hiringOut = generateBmCaptions({ ...cases[1].input, seed: 5, remember: false, store: memoryStore() })
assert(/intern bengkel kayu/.test(lines(hiringOut.facebook)[0]), `Hiring must open with the role:\n${hiringOut.facebook}`)
// Hiring is now the fixed Brutti hiring template: unlabelled Key points are not copied into it.
assert(lines(hiringOut.facebook)[1] === 'Yang penting berdisiplin, teliti dan ada semangat mau belajar benda baru.', `Hiring template fixed line must follow line 1:\n${hiringOut.facebook}`)

// Several typed tips stay one tip per line; a leading "Tips" in the topic is not doubled.
const tipsOut = generateBmCaptions({ ...cases[5].input, seed: 9, remember: false, store: memoryStore() })
assert(keyPointItems(cases[5].input.note).length === 3, 'Three typed tips are three key points.')
assert(tipsOut.facebook.includes('Lap guna kain lembap.') && tipsOut.facebook.includes('Elak kena matahari terus.'), `Typed tips must be kept:\n${tipsOut.facebook}`)
const doubled = generateBmCaptions({ topic: 'Tips jaga kayu', goal: 'tips', seed: 3, remember: false, store: memoryStore() })
assert(!/pasal Tips jaga|untuk Tips jaga/i.test(doubled.facebook), `Doubled word "Tips":\n${doubled.facebook}`)

// A typed price is never written into a caption.
const priced = generateBmCaptions({ topic: 'Open Day', goal: 'event', note: 'Sabtu 13 Dis\nHarga RM50 untuk workshop', seed: 4, remember: false, store: memoryStore() })
// Event template (Michelle, 21 Dec 2026): a typed price key point is part of the Event caption.
assert(priced.facebook.includes('Harga RM50 untuk workshop'), `Event must keep a typed price key point:\n${priced.facebook}`)

// Nothing typed means no caption. A product name stands in for a missing Event topic.
assert(!generateBmCaptions({ goal: 'event' }).facebook, 'No topic must not invent a caption.')
assert(generateBmCaptions({ product: { name: 'Open Day' }, goal: 'event', remember: false, store: memoryStore() }).facebook.includes('Open Day'), 'Event falls back to the typed name.')

// ---- 3. Variety: same inputs regenerated never repeat the same hook, middle or close ----
for (const item of cases.slice(0, 5).filter((entry) => entry.name !== 'hiring' && entry.name !== 'event')) {
  const store = memoryStore()
  const runs = []
  for (let click = 0; click < 4; click += 1) runs.push(generateBmCaptions({ ...item.input, store }))
  assert(new Set(runs.map((run) => run.facebook)).size === 4, `${item.name}: four clicks must give four different captions.`)
  const fixed = (text) => lines(text).filter((line) => !line.toLowerCase().includes(item.topic.toLowerCase()) && !item.facts.some((fact) => line.includes(fact)))
  for (let at = 1; at < runs.length; at += 1) {
    const before = new Set(fixed(runs[at - 1].facebook).map((line) => line.toLowerCase()))
    const repeated = fixed(runs[at].facebook).filter((line) => before.has(line.toLowerCase()))
    assert(repeated.length === 0, `${item.name}: click ${at + 1} repeated a line from click ${at}: ${repeated.join(' | ')}`)
  }
}

// ---- 4. Product flow is unchanged, and the dated openers are gone from it too ----
const kaanangan = { name: 'KAANANGAN', category: 'Wardrobe', dimensions: '1800 x 600 x 2100 mm', material: 'Plywood with varnish finish', colour: 'Natural oak', price: 'RM999' }
// Customer feedback always uses its fixed topic template, even when a product is passed.
for (const goal of ['highlight', 'promo', 'behind', 'tips']) {
  for (let run = 0; run < 30; run += 1) {
    const out = generateBmCaptions({ product: kaanangan, goal, note: 'tiada pintu, senang ambil baju', seed: 77 + run * 31, remember: false, store: memoryStore() })
    const all = `${out.facebook}\n${out.tiktok}`
    assert(out.mode === 'product', `${goal}: a chosen product keeps the product flow.`)
    assert(out.facebook.includes('Kaanangan') && out.facebook.includes(goal === 'highlight' ? 'Product Details:\nSize: 1800 x 600 x 2100 mm\nMaterials: Plywood\nFinishing: varnish finish' : 'Product Details:\n• Size: 1800 x 600 x 2100 mm'), `${goal}: product name and details block expected:\n${out.facebook}`)
    assert(!/RM\s*\d|Price starts/i.test(all), `${goal}: internal price must stay out.`)
    assert(!datedOpener.test(all), `${goal}: dated opener leaked into a product caption:\n${all}`)
    assert(!/\bbah\b/i.test(all) && !all.includes('#'), `${goal}: banned voice.`)
    assert(emojiCount(out.facebook) <= 3, `${goal}: too many emoji:\n${out.facebook}`)
  }
}

// ---- 5. The form source and translations ----
const studio = fs.readFileSync(new URL('../src/BmCaptionStudio.jsx', import.meta.url), 'utf8')
const dataSource = fs.readFileSync(new URL('../src/lib/dataSource.js', import.meta.url), 'utf8')
const packageJson = fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')
assert(!studio.includes('SHOW_STUDIO_TOPIC_FIELD') && studio.includes('POST_TYPES.map') && studio.includes('Key points') && studio.includes('Topic'), 'The form must use the post type list with Topic and Key points.')
assert(/SHOW_STUDIO_PRODUCT_DROPDOWN = true/.test(studio), 'Product is the mint dropdown, not a native typeahead.')
assert(studio.includes('platform="General caption"'), 'Content Studio must show one general caption for every platform.')
assert(!studio.includes('platform="TikTok"') && !studio.includes('Show a short TikTok caption') && !studio.includes('SHOW_TIKTOK_CAPTION'), 'A separate TikTok caption generator must not appear in Content Studio.')
assert(studio.includes('tiktok: generalCaption'), 'The generated general caption must be the same across all platform aliases.')
assert(studio.indexOf('Type of post') < studio.indexOf('Choose a product'), 'Type of post comes before the Product field.')
// Michelle (23 Dec 2026): remove the manual Product details inputs for Product highlight; the auto-filled summary card stays.
assert(/SHOW_STUDIO_PRODUCT_DETAILS = false/.test(studio) && !studio.includes('bm-details-title') && !studio.includes('placeholder="Fill in size"'), 'Manual Product details inputs (Size, Materials, Finishing) must be removed for Product highlight.')
assert(!studio.includes('bm-details-add'), '+ Add item must be removed from Product details.')
assert(studio.includes('<FactPreview product={productForType} />') && /function FactPreview/.test(studio), 'The auto-filled product summary card stays when a product is picked.')
const studioCss = fs.readFileSync(new URL('../src/bm-caption-studio.css', import.meta.url), 'utf8')
assert(studioCss.includes('.bm-details-row { display: flex; flex-wrap: nowrap;'), 'Product details rows stay on one line.')
assert(!/bm-details-value \{ flex: 1 1 100%; order: 3/.test(studioCss), 'Phone must not drop Fill in onto a second line.')
assert(!/choose a product from the product library, or write a topic/i.test(studio), 'The old empty-state copy must be gone.')
assert(/USE_GEMINI_ASSIST = false/.test(dataSource), 'Gemini must stay off.')
assert(packageJson.includes('quality:bm-post-type'), 'The check script must run this test.')
const translated = new Map(EXTRA_PAIRS)
const needText = [
  ...POST_TYPES.flatMap((item) => [item.label, item.topicPlaceholder, item.pointsPlaceholder]),
  'Product (optional)', 'Topic', 'Topic (if no product)', 'Key points', 'Write a topic first.',
  ...[...studio.matchAll(/^ {2}(?:product|optional|topic): '([^']+)',$/gm)].map((match) => match[1]),
].filter(Boolean)
for (const text of needText) assert(translated.has(text), `Missing Malay translation for: ${text}`)

console.log('PASS: Content Studio post types: Product is required only for Product highlight; Customer feedback, Event and Hiring write from Topic and Key points, no dated openers, no price, and regenerating never repeats a line.')

// Michelle (10 Dec 2026): no laughing emoji (🤣 😂 😆 😹 😅 😁 😄 😃 😀 😸 and tongue-out / zany faces).
{
  const { dropLaughingEmoji, sanitizePlaybookCaption } = await import('../src/lib/bruttiFbCaptionPlaybook.js')
  const laugh = /[\u{1F923}\u{1F602}\u{1F606}\u{1F639}\u{1F605}\u{1F601}\u{1F604}\u{1F603}\u{1F600}\u{1F638}\u{1F92A}\u{1F61D}\u{1F61C}\u{1F61B}]/u
  assert(dropLaughingEmoji('Ngam 🤣😂😆😹😅😁😄😃😀😸 ✨') .replace(/\s+/g, ' ').trim() === 'Ngam ✨', 'Laughing emoji must be removed.')
  assert(sanitizePlaybookCaption('Line 🤣\nLine two 😂') === 'Line\nLine two', 'Sanitizer must drop laughing emoji.')
  const store = memoryStore()
  const inputs = [
    ...cases.map((item) => item.input),
    { product: { name: 'Kaanangan', category: 'Wardrobe' }, goal: 'highlight' },
    { product: { name: 'Ahtam XL', category: 'Rack' }, goal: 'promo' },
    { product: { name: 'Tondurongon', category: 'Table' }, goal: 'customer' },
  ]
  for (const input of inputs) {
    for (let run = 0; run < 25; run += 1) {
      const out = generateBmCaptions({ ...input, store })
      for (const key of ['facebook', 'instagram', 'tiktok']) assert(!laugh.test(out[key]), `No laughing emoji in ${key}:\n${out[key]}`)
    }
  }
}

// Hiring template (Michelle, 10 Dec 2026): lines 1 to 3 from labelled Notes, lines 4 to 6 fixed.
{
  const notes = 'Jawatan: operator mesin\nBilangan: 3\nLokasi: projek baru kami di KKIP\nPengalaman: No worries tiada pengalaman pun boleh, latihan kami sediakan\nGaji: RM2,000\nElaun: elaun\nTerbuka: yang colour blind'
  const expected = [
    'Brutti sedang cari 3 orang operator mesin untuk projek baru kami di KKIP',
    'No worries tiada pengalaman pun boleh, latihan kami sediakan. Gaji asas RM2,000 + elaun. 🥰',
    'Terbuka untuk semua termasuk yang colour blind.',
    'Yang penting berdisiplin, teliti dan ada semangat mau belajar benda baru.',
    'Boleh hantar resume kamu ke emel hr.bruttibesi@gmail.com',
    'Kalau ada kawan sedang cari kerja, tolong share atau tag ya! ✨',
  ].join('\n\n')
  const out = generateBmCaptions({ goal: 'hiring', note: notes, remember: false })
  assert(out.facebook === expected, `Hiring template mismatch:\n${out.facebook}`)
  const partial = generateBmCaptions({ goal: 'hiring', note: 'Jawatan: operator mesin', remember: false })
  assert(partial.facebook.startsWith('Brutti sedang cari operator mesin\n\nYang penting'), `Hiring with only a role:\n${partial.facebook}`)
  assert(!/[{}]|undefined/.test(partial.facebook), 'Hiring must not leak placeholders.')
  assert(studioInputState('hiring', { note: notes }).canGenerate, 'Hiring can generate from labelled Key points alone.')

// BD-91: labelled hiring fields never repeat as raw text (lines or one line with ". " / "; "),
// and extra unlabelled key points appear in the body before the resume line.
{
  const labelled = 'Jawatan: operator mesin\nBilangan: 3\nLokasi: projek baru kami di KKIP\nPengalaman: No worries tiada pengalaman pun boleh, latihan kami sediakan\nGaji: RM2,000\nElaun: elaun\nTerbuka: yang colour blind'
  const rawLabel = /(?:Jawatan|Bilangan|Lokasi|Pengalaman|Gaji|Elaun|Terbuka):/
  for (const note of [labelled, labelled.replace(/\n/g, '. '), labelled.replace(/\n/g, '; ')]) {
    const text = generateBmCaptions({ goal: 'hiring', note, remember: false }).facebook
    assert(text === expected, `Hiring labelled-only must match the template:\n${text}`)
    assert(!rawLabel.test(text), `Hiring must not repeat labelled fields:\n${text}`)
  }
  for (const note of [`${labelled}\nWaktu kerja Isnin-Jumaat 8 pagi - 5 petang`, `${labelled.replace(/\n/g, '; ')}; Waktu kerja Isnin-Jumaat 8 pagi - 5 petang`]) {
    const text = generateBmCaptions({ goal: 'hiring', note, remember: false }).facebook
    const want = expected.replace('belajar benda baru.\n\nBoleh hantar resume', 'belajar benda baru.\n\nWaktu kerja Isnin-Jumaat 8 pagi - 5 petang.\n\nBoleh hantar resume')
    assert(text === want, `Hiring extra key point must sit before the resume line:\n${text}`)
    assert(!rawLabel.test(text), `Hiring extra key point must not duplicate labelled fields:\n${text}`)
  }
}
}

// Michelle (21 Dec 2026): explanation lines must flow like Berlys/Gley captions: 3 or 4 lines, no repeated idea.
{
  const bodyOf = (text) => { const cut = String(text).indexOf('\n\nProduct Details:'); return (cut === -1 ? String(text) : String(text).slice(0, cut)).split('\n').map((l) => l.trim()).filter(Boolean) }
  const stem = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9à-ÿ ]+/gi, ' ').split(/\s+/).filter((w) => w.length > 3 && !['yang', 'untuk', 'dengan', 'jadi', 'nampak', 'lebih', 'kamu', 'kamurang', 'satu', 'dari'].includes(w)).map((w) => w.slice(0, 5)))
  const inputs = [
    { product: { name: 'Kaanangan', category: 'Wardrobe' }, goal: 'highlight' },
    { product: { name: 'Ahtam XL', category: 'Rack' }, goal: 'highlight' },
    { product: { name: 'Ahtam XL', category: 'Rack' }, goal: 'promo' },
    { topic: 'proses finishing', goal: 'behind' },
  ]
  const store = memoryStore()
  for (const input of inputs) {
    for (let run = 0; run < 15; run += 1) {
      const lines = bodyOf(generateBmCaptions({ ...input, store }).facebook)
      assert(lines.length >= 3 && lines.length <= 4, `Caption must be 3 or 4 lines, got ${lines.length}:\n${lines.join('\n')}`)
      assert(!/tinguk dari sisi ni|memang kerja|yang ni,/i.test(lines.join('\n')), `Vague filler line:\n${lines.join('\n')}`)
      for (let i = 0; i < lines.length; i += 1) for (let j = i + 1; j < lines.length; j += 1) {
        const a = stem(lines[i]); let shared = 0
        stem(lines[j]).forEach((w) => { if (a.has(w)) shared += 1 })
        const kerja = /ada kerja/i.test(lines[i]) && /ada kerja/i.test(lines[j])
        assert(shared < 3 && !kerja, `Two lines repeat the same idea:\n${lines.join('\n')}`)
      }
    }
  }
  // Active master instruction: Product highlight line 1 introduces the product by name.
  const product = bodyOf(generateBmCaptions({ product: { name: 'Ahtam XL', category: 'Rack' }, goal: 'highlight', store: memoryStore() }).facebook)
  assert(/Ahtam XL/.test(product[0]) && /rak/i.test(product[0]), `Line 1 must introduce the product and say what it is:\n${product.join('\n')}`)
}

// Michelle (21 Dec 2026): colour is never mentioned in the main caption body.
{
  const bodyOf = (text) => { const cut = String(text).indexOf('\n\nProduct Details:'); return cut === -1 ? String(text) : String(text).slice(0, cut) }
  const store = memoryStore()
  for (const goal of ['highlight', 'promo']) {
    for (let run = 0; run < 10; run += 1) {
      const out = generateBmCaptions({ product: { name: 'Ahtam XL Shelving Rack', category: 'Rack', colour: 'White + Natural Wood' }, goal, store })
      assert(!/warna|white \+ natural wood/i.test(`${bodyOf(out.facebook)}\n${bodyOf(out.tiktok)}`), `Colour leaked into the caption body:\n${out.facebook}`)
    }
  }
}

// Michelle (21 Dec 2026): motif must be explained, and a Note must be woven into the caption, not tacked on raw.
{
  const bodyOf = (text) => { const cut = String(text).indexOf('\n\nProduct Details:'); return (cut === -1 ? String(text) : String(text).slice(0, cut)).split('\n').map((l) => l.trim()).filter(Boolean) }
  const ethnic = /kadazan|dusun|bajau|murut|rungus|iranun|lotud|suluk|tausug|bisaya|lundayeh/i
  for (let run = 0; run < 6; run += 1) {
    const islamic = bodyOf(generateBmCaptions({ product: { name: 'Ahtam XL', category: 'Rack' }, goal: 'highlight', note: 'islamic motif', store: memoryStore() }).facebook)
    assert(islamic.length >= 3 && islamic.length <= 4, `Islamic motif caption must be 3 or 4 lines:\n${islamic.join('\n')}`)
    assert(/motif islamik/i.test(islamic.join('\n')) && /(tenang|kemas|eksklusif)/i.test(islamic.join('\n')), `Islamic motif must be explained:\n${islamic.join('\n')}`)
    assert(!islamic.some((line) => /^islamic motif\.?$/i.test(line)), `Raw motif note must not be a line:\n${islamic.join('\n')}`)
    assert(!/warna/i.test(islamic.join('\n')), 'Colour must stay out of the body.')

    const trad = bodyOf(generateBmCaptions({ product: { name: 'Kaanangan', category: 'Wardrobe' }, goal: 'highlight', note: 'traditional motif', store: memoryStore() }).facebook)
    assert(trad.length >= 3 && trad.length <= 4, `Traditional motif caption must be 3 or 4 lines:\n${trad.join('\n')}`)
    assert(/(corak|motif) tradisional|warisan tempatan|identiti sabah/i.test(trad.join('\n')), `Traditional motif must be explained:\n${trad.join('\n')}`)
    assert(!ethnic.test(trad.join('\n')), `Traditional motif must not name an ethnic group:\n${trad.join('\n')}`)
    assert(!trad.some((line) => /^(yang bestnya, )?traditional motif\.?$/i.test(line)), `Raw motif note must not be a line:\n${trad.join('\n')}`)

    const custom = bodyOf(generateBmCaptions({ product: { name: 'Kaanangan', category: 'Wardrobe' }, goal: 'highlight', note: 'sesuai untuk ruang tamu kecil, ada laci tersembunyi', store: memoryStore() }).facebook)
    assert(custom.length >= 3 && custom.length <= 4, `Custom note caption must be 3 or 4 lines:\n${custom.join('\n')}`)
    const noteLine = custom.find((line) => /laci tersembunyi/i.test(line))
    // 22 Dec master instruction: the user's own feature notes are used as given (see approved Example 5).
    assert(noteLine && /ruang tamu kecil/i.test(noteLine), `Note features must appear in the caption:\n${custom.join('\n')}`)
  }
}

// Event template (Michelle, 21 Dec 2026): Topic line, other Key points, two fixed lines, then Tarikh / Masa / Tempat.
{
  const openDay = [
    'Clearance Sales Brutti Open Day! ✨',
    '',
    'Harga clearance bermula dari RM50🤩',
    '',
    'Stok adalah terhad!',
    '',
    'First come, first served ❤️',
    '',
    '📅 Tarikh: Sabtu, 28 November 2026',
    '⏰ Masa: 9:00 AM – 2:00 PM',
    '📍 Tempat: Kilang 5, Taman Industri Perabot KKIP',
  ].join('\n')
  const note = 'Harga clearance bermula dari RM50\nTarikh: Sabtu, 28 November 2026\nMasa: 9:00 AM – 2:00 PM\nTempat: Kilang 5, Taman Industri Perabot KKIP'
  const out = generateBmCaptions({ topic: 'Clearance Sales Brutti Open Day', goal: 'event', note, remember: false })
  assert(out.facebook === openDay, `Event Open Day template mismatch:\n${out.facebook}`)
  assert(out.instagram === out.facebook, 'Event Instagram must match Facebook.')
  assert(out.tiktok === openDay, `Event TikTok must share the complete event caption:\n${out.tiktok}`)
  assert(out.structureId === 'event-template' && out.postType === 'event', 'Event must report the event template.')
  // Same input written on one line, separated by ". " or "; ".
  for (const oneLine of [note.replace(/\n/g, '. '), note.replace(/\n/g, '; ')]) {
    const text = generateBmCaptions({ topic: 'Clearance Sales Brutti Open Day', goal: 'event', note: oneLine, remember: false }).facebook
    assert(text === openDay, `Event one-line Key points must match the template:\n${text}`)
  }
  // English labels and Lokasi.
  const english = generateBmCaptions({ topic: 'Clearance Sales Brutti Open Day', goal: 'event', note: 'Harga clearance bermula dari RM50\nDate: Sabtu, 28 November 2026\nTime: 9:00 AM – 2:00 PM\nVenue: Kilang 5, Taman Industri Perabot KKIP', remember: false }).facebook
  assert(english === openDay, `Event English labels must match the template:\n${english}`)
  // Partial fields: no Masa means no Masa line, and nothing is invented.
  const partial = generateBmCaptions({ topic: 'Brutti Open Day', goal: 'event', note: 'Tarikh: Sabtu, 28 November 2026\nTempat: Kilang 5, Taman Industri Perabot KKIP', remember: false })
  const partialWant = 'Brutti Open Day! ✨\n\nStok adalah terhad!\n\nFirst come, first served ❤️\n\n📅 Tarikh: Sabtu, 28 November 2026\n📍 Tempat: Kilang 5, Taman Industri Perabot KKIP'
  assert(partial.facebook === partialWant, `Event partial fields mismatch:\n${partial.facebook}`)
  assert(!/Masa/.test(partial.facebook), 'Event must not invent a Masa line.')
  // Topic that already ends with "! ✨" is not doubled; no Key points means no highlight line.
  const topicOnly = generateBmCaptions({ topic: 'Clearance Sales Brutti Open Day! ✨', goal: 'event', remember: false }).facebook
  assert(topicOnly === 'Clearance Sales Brutti Open Day! ✨\n\nStok adalah terhad!\n\nFirst come, first served ❤️', `Event topic only mismatch:\n${topicOnly}`)
  for (const text of [out.facebook, out.tiktok, partial.facebook, topicOnly]) {
    assert(!text.includes('#'), 'Event template must have no hashtags.')
    assert(!/[😂🤣😆😹]/u.test(text) && !/undefined|\{/.test(text), 'Event template must have no laughing emoji or placeholders.')
  }
  // Template-driven: regenerating gives the same caption.
  const store = memoryStore()
  const again = [1, 2, 3].map(() => generateBmCaptions({ topic: 'Clearance Sales Brutti Open Day', goal: 'event', note, store }).facebook)
  assert(again.every((text) => text === openDay), 'Event template must stay the same on every click.')
}

// Michelle (23 Dec 2026): Key Features and Actual Use typed in Caption Studio must appear in the Product highlight caption.
{
  const base = { name: 'BFF Perfume Custom Kiosk', category: 'Kiosks' }
  const bodyOf = (text) => String(text).split('\n\nProduct Details:')[0]
  for (let variation = 0; variation < 6; variation += 1) {
    const plain = generateBmCaptions({ product: base, goal: 'highlight', variation, store: memoryStore() })
    const kf = generateBmCaptions({ product: { ...base, keyFeatures: 'Display perfume jadi lebih organised' }, goal: 'highlight', variation, store: memoryStore() })
    assert(kf.facebook !== plain.facebook && /display perfume jadi lebih organised/i.test(bodyOf(kf.facebook)), `Key Features must appear in the Product highlight caption:\n${kf.facebook}`)
    assert(/display perfume jadi lebih organised/i.test(kf.tiktok), `Key Features must appear in the TikTok caption:\n${kf.tiktok}`)
    const lines = bodyOf(kf.facebook).split('\n').filter((line) => line.trim())
    assert(lines.length >= 3 && lines.length <= 4, `Key Features caption must stay 3 or 4 lines:\n${kf.facebook}`)
    for (const actualUse of ['hiasan bilik', 'Susun botol perfume atas meja solek dalam bilik']) {
      const au = generateBmCaptions({ product: { ...base, actualUse }, goal: 'highlight', variation, store: memoryStore() })
      assert(au.facebook !== plain.facebook && bodyOf(au.facebook).toLowerCase().includes(actualUse.toLowerCase()), `Actual Use "${actualUse}" must appear in the Product highlight caption:\n${au.facebook}`)
    }
    const both = generateBmCaptions({ product: { ...base, keyFeatures: 'Display perfume jadi lebih organised', actualUse: 'Susun botol perfume atas meja solek' }, goal: 'highlight', variation, store: memoryStore() })
    const bothBody = bodyOf(both.facebook).toLowerCase()
    assert(bothBody.includes('display perfume jadi lebih organised') && bothBody.includes('susun botol perfume atas meja solek'), `Key Features and Actual Use must both appear:\n${both.facebook}`)
    assert(bothBody.split('display perfume jadi lebih organised').length === 2, `Key Features must not repeat:\n${both.facebook}`)
  }
}
