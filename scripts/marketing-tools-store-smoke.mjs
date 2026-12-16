import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const mem = new Map()
globalThis.window = { localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) } }
const s = await import('../src/lib/marketingToolsStore.js')
assert.deepEqual(s.MARKETING_TOOLS, ['Bunting', 'Billboard', 'KOL'])
assert.ok(!s.MARKETING_TOOLS.some((t) => /whatsapp/i.test(t)), 'WhatsApp Blast must not be a tool')
assert.deepEqual(s.loadMarketingCampaigns(), [], 'starts empty')
let list = s.saveMarketingCampaign([], { name: 'A', tool: 'Billboard', cost: '1200', brand: '' })
assert.equal(list[0].brand, 'Brutti')
list = s.saveMarketingCampaign(list, { name: 'B', tool: 'KOL', cost: 300, collab: ' Event ', eventDate: ' Sabtu 13 Dis ', eventTime: ' 9:00 pagi ', place: ' KKIP ' })
assert.equal(list[1].collab, 'Event')
assert.equal(list[1].eventDate, 'Sabtu 13 Dis')
assert.equal(list[1].eventTime, '9:00 pagi')
assert.equal(list[1].place, 'KKIP')
assert.equal(s.totalMarketingCost(s.filterMarketingCampaigns(list, 'All')), 1500)
assert.equal(s.filterMarketingCampaigns(list, 'KOL').length, 1)
list = s.saveMarketingCampaign(list, { ...list[0], cost: 1000 })
assert.equal(s.totalMarketingCost(list), 1300)
assert.equal(list[1].costNote, '', 'costNote defaults to empty')
list = s.saveMarketingCampaign(list, { ...list[1], costNote: '  Barter: 1 Sukod Desk, no cash ' })
assert.equal(s.loadMarketingCampaigns()[1].costNote, 'Barter: 1 Sukod Desk, no cash', 'costNote persists trimmed')
list = s.deleteMarketingCampaign(list, list[1].id)
assert.equal(s.loadMarketingCampaigns().length, 1)
assert.throws(() => s.saveMarketingCampaign(list, { name: 'X', tool: 'WhatsApp Blast' }))
// Optional KOL image (local-only mode keeps the shrunk data URL as imageUrl).
const img = 'data:image/jpeg;base64,AAAA'
list = s.saveMarketingCampaign(list, { name: 'K', tool: 'KOL', imageDataUrl: img, imageName: 'k.jpg' })
const kol = s.loadMarketingCampaigns().find((item) => item.name === 'K')
assert.equal(kol.imageUrl, img, 'local KOL image kept as imageUrl')
assert.ok(!('imageDataUrl' in kol) && !('removeImage' in kol), 'upload-only fields are not stored locally')
list = s.saveMarketingCampaign(list, { ...kol, notes: 'edited' })
assert.equal(s.loadMarketingCampaigns().find((item) => item.id === kol.id).imageUrl, img, 'image kept on edit without a new image')
list = s.saveMarketingCampaign(list, { ...kol, imageUrl: '', removeImage: true })
assert.equal(s.loadMarketingCampaigns().find((item) => item.id === kol.id).imageUrl, '', 'image removed')
list = s.saveMarketingCampaign(list, { name: 'Bunt', tool: 'Bunting', imageDataUrl: img })
assert.equal(s.loadMarketingCampaigns().find((item) => item.name === 'Bunt').imageUrl, '', 'non-KOL tools ignore image uploads')
// Relative poster paths from marketing-tools.json must resolve to the data repo, not the app origin.
mem.set(s.MARKETING_TOOLS_STORAGE_KEY, JSON.stringify([{
  id: 'mt-relative',
  name: 'Brutti Open Day',
  tool: 'KOL',
  status: 'Idea',
  imageUrl: 'images/marketing/mt-7c3ec661-3179-4ed3-8023-43884d90fc9c.jpg',
  notes: 'keep me',
  extraImageIds: [{ id: 'extra-1', name: 'two.jpg' }],
}]))
const resolved = s.loadMarketingCampaigns()
assert.equal(resolved.length, 1)
assert.equal(
  resolved[0].imageUrl,
  'https://brutti-team.github.io/brutti-hub-data/images/marketing/mt-7c3ec661-3179-4ed3-8023-43884d90fc9c.jpg',
  'relative imageUrl is resolved through dataUrl()',
)
assert.equal(resolved[0].notes, 'keep me')
assert.equal(resolved[0].extraImageIds[0].id, 'extra-1')

const dataKept = 'data:image/jpeg;base64,AAAA'
assert.equal(s.resolveCampaignImageUrl(dataKept), dataKept)
assert.equal(s.campaignImageNeedsGithubBackfill(''), true)
assert.equal(s.campaignImageNeedsGithubBackfill('images/marketing/poster.jpg'), true)
assert.equal(s.campaignImageNeedsGithubBackfill('https://drive.google.com/uc?id=abc'), true)
assert.equal(s.campaignImageNeedsGithubBackfill('https://lh3.googleusercontent.com/d/abc'), true)
assert.equal(s.campaignImageNeedsGithubBackfill('https://drive.usercontent.google.com/download?id=abc'), true)
assert.equal(s.campaignImageNeedsGithubBackfill(dataKept), false)
assert.equal(s.campaignImageNeedsGithubBackfill('https://brutti-team.github.io/brutti-hub-data/images/marketing/mt.jpg'), false)

const github = [{
  id: 'mt-7c3ec661-3179-4ed3-8023-43884d90fc9c',
  name: 'Brutti Open Day',
  tool: 'KOL',
  imageUrl: 'images/marketing/mt-7c3ec661-3179-4ed3-8023-43884d90fc9c.jpg',
  notes: 'github notes must not be copied',
}]
const expectedImage = 'https://brutti-team.github.io/brutti-hub-data/images/marketing/mt-7c3ec661-3179-4ed3-8023-43884d90fc9c.jpg'

const byId = s.backfillLocalCampaignImages([{
  id: 'mt-7c3ec661-3179-4ed3-8023-43884d90fc9c',
  name: 'Brutti Open Day',
  tool: 'KOL',
  status: 'Idea',
  imageUrl: '',
  notes: 'local notes',
  extraImageIds: [{ id: 'extra-1', name: 'two.jpg' }],
}], github)
assert.equal(byId[0].imageUrl, expectedImage, 'empty local imageUrl is filled from GitHub by id')
assert.equal(byId[0].notes, 'local notes', 'other local fields are kept')
assert.equal(byId[0].extraImageIds[0].id, 'extra-1', 'extra photos are kept')

const byName = s.backfillLocalCampaignImages([{
  id: 'mt-local-other-id',
  name: 'brutti open day',
  tool: 'KOL',
  imageUrl: 'https://drive.google.com/uc?export=view&id=17SfKpEE9qFCHBSU0uMwm8Z5oZwXhPAXX',
  cost: 200,
}], github)
assert.equal(byName[0].imageUrl, expectedImage, 'legacy Drive URL is replaced using case-insensitive name')
assert.equal(byName[0].id, 'mt-local-other-id')
assert.equal(byName[0].cost, 200)

const relativeBackfill = s.backfillLocalCampaignImages([{
  id: 'mt-7c3ec661-3179-4ed3-8023-43884d90fc9c',
  name: 'Brutti Open Day',
  tool: 'KOL',
  imageUrl: 'images/marketing/mt-7c3ec661-3179-4ed3-8023-43884d90fc9c.jpg',
}], github)
assert.equal(relativeBackfill[0].imageUrl, expectedImage, 'relative local path is replaced with the GitHub data URL')

const keptGood = s.backfillLocalCampaignImages([{
  id: 'mt-7c3ec661-3179-4ed3-8023-43884d90fc9c',
  name: 'Brutti Open Day',
  tool: 'KOL',
  imageUrl: dataKept,
  notes: 'mine',
}], github)
assert.equal(keptGood[0].imageUrl, dataKept, 'a working local data URL is not overwritten')
assert.equal(keptGood.length, 1)

const extraLocal = s.backfillLocalCampaignImages([
  { id: 'mt-7c3ec661-3179-4ed3-8023-43884d90fc9c', name: 'Brutti Open Day', tool: 'KOL', imageUrl: '' },
  { id: 'mt-only-local', name: 'My new campaign', tool: 'Bunting', imageUrl: '', notes: 'stay' },
], github)
assert.equal(extraLocal.length, 2, 'local-only campaigns are not deleted')
assert.equal(extraLocal[1].notes, 'stay')
assert.equal(extraLocal[1].imageUrl, '', 'unmatched local campaigns are left unchanged')

list = s.saveMarketingCampaign(list, { name: 'Pick KOL', tool: 'KOL', kolName: ' Anthea Peter ', phone: '014-955 1880' })
assert.equal(s.loadMarketingCampaigns().find((item) => item.name === 'Pick KOL').kolName, 'Anthea Peter')

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
assert.ok(app.includes('KOL details'), 'Phone field must become a KOL details picker.')
assert.ok(app.includes('className="mt-kol-picker mt-select"'), 'KOL picker must use the shared directory select.')
assert.ok(app.includes('className="mt-select" aria-label="Tool"'), 'Tool must use the same pill dropdown as Product Library category.')
assert.ok(!app.includes('size={6}'), 'KOL picker must be a single-value select so it matches the Product Library category dropdown.')
assert.ok(app.includes('aria-label="Choose a KOL"'), 'KOL picker must keep the Choose a KOL label.')
const templateModal = readFileSync(new URL('../src/KolApproachTemplateModal.jsx', import.meta.url), 'utf8')
assert.ok(templateModal.includes('className="mt-select"') && templateModal.includes('aria-label="Campaign"'), 'Campaign in the KOL template must use the shared dropdown.')
const dropdownCss = readFileSync(new URL('../src/dropdown-style.css', import.meta.url), 'utf8')
assert.ok(dropdownCss.includes('.marketing-tools-page .modal.plan-modal .dd'), 'Every Marketing Tools modal select must get the shared dropdown width.')
assert.ok(app.includes('<label>Place'), 'Tarikh must become Place / Tempat.')
assert.ok(app.includes('<label>Collab type'), 'Collab type must be English source so hub language can switch it.')
assert.ok(app.includes('<label>Time'), 'Time must be English source so hub language can switch it.')
assert.ok(app.includes('placeholder="product review / furniture process video / workshop visit / Event"'), 'Collab placeholder must be English source.')
assert.ok(app.includes('placeholder="e.g. 9:00 AM"'), 'Time placeholder must be English source.')
assert.ok(app.includes('placeholder="e.g. KKIP, Kota Kinabalu"'), 'Place placeholder must be English source.')
assert.ok(!app.includes('<label>Tarikh'), 'The old Tarikh field must go.')
assert.ok(!app.includes('Phone number (optional)'), 'Typed phone field is replaced by the KOL picker.')
assert.ok(!app.includes('placeholder="cth.'), 'Campaign placeholders must not be hardcoded Bahasa Melayu.')

console.log('marketing tools store smoke: ok')
