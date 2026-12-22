import assert from 'node:assert/strict'

const mem = new Map()
globalThis.window = { localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } }

const t = await import('../src/lib/kolApproachTemplate.js')
assert.deepEqual(t.KOL_APPROACH_FIELDS.map((field) => field.label), ['Your name', 'Collab type', 'Date', 'Time', 'Place'], 'Template field labels must be English so hub BM/EN settings can translate them.')

// Michelle's template, untouched placeholders
const blank = t.buildKolApproachMessage({ name: 'Anthea Peter' })
assert.equal(blank, `Hi Anthea Peter! 😊

Saya [Nama kamu], Vibe Marketer dari Brutti, syarikat custom perabot dari KKIP, Kota Kinabalu.

Kami berminat mau bekerjasama dengan Anthea Peter untuk [jenis collab: review produk / video proses buat perabot / lawatan bengkel / Event].

[jenis collab] ini akan berlangsung pada [Tarikh] dari [Jam] bertempatkan di [Tempat].

Kalau Anthea Peter berminat, boleh kami minta rate card atau pakej yang Anthea Peter ada? Thankyou in advance! 🙏

Untuk lebih lanjut, boleh layari website rasmi Brutti 😁 (https://brutti.my/)`)

// Typed fields fill in; empty ones keep placeholders
const filled = t.buildKolApproachMessage({ name: 'Lala Kerry' }, { sender: 'Michelle', collab: 'Event', date: 'Sabtu 13 Dis', time: '', place: 'KKIP' })
assert.ok(filled.includes('Saya Michelle, Vibe Marketer'))
assert.ok(filled.includes('bekerjasama dengan Lala Kerry untuk Event.'))
assert.ok(filled.includes('Event ini akan berlangsung pada Sabtu 13 Dis dari [Jam] bertempatkan di KKIP.'))

// Checklist notes: one bullet per line, markers stripped
assert.deepEqual(
  t.kolActivityItems('- [ ] Lawatan bengkel\n- [x] Demo buat meja\n☐ Sesi Q&A\n☑ Bergambar\n• Makan bersama\n1. Tour workshop'),
  ['Lawatan bengkel', 'Demo buat meja', 'Sesi Q&A', 'Bergambar', 'Makan bersama', 'Tour workshop'],
)
const checklist = t.buildKolApproachMessage({ name: 'Jay', notes: '[ ] Open Day tour\n[x] Workshop demo' })
assert.ok(checklist.includes('Antara aktiviti yang Brutti akan buat:\n- Open Day tour\n- Workshop demo'))

// Plain notes split by sentence
assert.deepEqual(t.kolActivityItems('Nasi lemak seller in KK. Known as Pak Ucop.'), ['Nasi lemak seller in KK', 'Known as Pak Ucop'])

// Internal notes, rates and phones never appear
const internal = {
  name: 'Anthea Peter',
  rate: 'RM1,500',
  businessContact: '018-773 3795 (TikTok bio)',
  notes: 'Fit: storytelling, Sabah artisan & workshop stories. Status: Sudah dihubungi / rate diterima. Rate: RM1,500 (1 video, IG, FB & TikTok). Calon Brutti Open Day; bajet sasaran RM1.5K-RM2K; data semak 20 Okt 2026 TikTok awam',
}
const safe = t.buildKolApproachMessage(internal, { sender: 'Michelle' })
assert.ok(safe.includes('- storytelling, Sabah artisan & workshop stories'))
assert.ok(!/RM\s?\d/.test(safe), 'no rate amounts')
assert.ok(!safe.includes('018-773'), 'no phone')
assert.ok(!/Status:|bajet|data semak/i.test(safe), 'no internal status')
const noActivities = t.buildKolApproachMessage({ name: 'Jay', notes: 'Brutti Open Day KOL (Marketing Tools Sheet, cost RM200).' })
assert.ok(!noActivities.includes('Antara aktiviti'), 'heading dropped when no usable notes')

// PR #322 checklist storage format: lines "[ ] item" / "[x] item" -> one bullet each, marks stripped
assert.deepEqual(t.kolActivityItems('[ ] Lawatan bengkel\n[x] Demo buat meja'), ['Lawatan bengkel', 'Demo buat meja'])

// Nama kamu remembered
assert.equal(t.loadKolSenderName(), '')
t.saveKolSenderName(' Michelle ')
assert.equal(t.loadKolSenderName(), 'Michelle')


// BD-82c: activities from the linked KOL campaign's Notes
const kolA = { name: 'Anthea Peter', instagram: 'https://www.instagram.com/antheapeter/', notes: 'Fit: storytelling. Status: Sudah dihubungi.' }
const plainCampaign = { id: 'c1', tool: 'KOL', name: 'KOL: Anthea Peter', notes: 'Datang awal 9am\n- Bawa props\nSesi bergambar', updatedAt: '2026-12-01T10:00:00+08:00' }
const checklistCampaign = { id: 'c2', tool: 'KOL', name: 'Brutti Open Day', instagram: 'https://instagram.com/antheapeter', notes: '[ ] Lawatan bengkel\n[x] Demo buat meja\n[ ] Sesi Q&A', updatedAt: '2026-12-05T10:00:00+08:00' }
const otherKol = { id: 'c3', tool: 'KOL', name: 'KOL: Lala Kerry', notes: 'Lain punya notes', updatedAt: '2026-12-06T10:00:00+08:00' }
const bunting = { id: 'c4', tool: 'Bunting', name: 'Anthea Peter', notes: 'Bunting notes' }
const hidden = { id: 'c5', tool: 'KOL', name: 'Anthea Peter', status: 'Hidden', notes: 'Hidden notes', updatedAt: '2026-12-09T10:00:00+08:00' }

assert.deepEqual(t.linkedKolCampaigns(kolA, [plainCampaign, checklistCampaign, otherKol, bunting, hidden]).map((c) => c.id), ['c2', 'c1'])
const numbered = t.buildKolApproachMessage(kolA, {}, [plainCampaign, checklistCampaign, otherKol])
assert.ok(numbered.includes('Antara aktiviti yang Brutti akan buat:\n1. Lawatan bengkel\n2. Demo buat meja\n3. Sesi Q&A'), 'checklist -> numbered')
assert.ok(!numbered.includes('[ ]') && !numbered.includes('[x]'), 'checklist marks stripped')
const plain = t.buildKolApproachMessage(kolA, {}, [plainCampaign, otherKol])
assert.ok(plain.includes('Antara aktiviti yang Brutti akan buat:\nDatang awal 9am\n- Bawa props\nSesi bergambar'), 'plain notes as written')
// Linked campaign without notes -> next linked campaign, else the old KOL-notes default
const emptyCampaign = { ...checklistCampaign, notes: '' }
assert.ok(t.buildKolApproachMessage(kolA, {}, [plainCampaign, emptyCampaign]).includes('Datang awal 9am'))
assert.ok(t.buildKolApproachMessage(kolA, {}, [otherKol, emptyCampaign]).includes('Antara aktiviti yang Brutti akan buat:\n- storytelling'), 'fallback to KOL notes default')
assert.ok(!t.buildKolApproachMessage({ name: 'Nobody' }, {}, [otherKol]).includes('Antara aktiviti'), 'no link, no notes -> no section')

// BD-82d: Michelle picks the campaign in a dropdown
const all = [plainCampaign, checklistCampaign, otherKol, bunting, hidden]
assert.deepEqual(t.templateCampaignOptions(all).map((c) => c.id), ['c3', 'c2', 'c1', 'c4'], 'KOL campaigns first, no Hidden')
const store = new Map()
globalThis.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) } }
assert.equal(t.initialKolCampaignPick(kolA, all), 'c2', 'auto-linked campaign preselected')
assert.equal(t.initialKolCampaignPick({ name: 'Nobody' }, all), '', 'no link -> Tiada / default')
assert.ok(t.buildKolApproachMessage(kolA, {}, all, 'c2').includes('1. Lawatan bengkel\n2. Demo buat meja\n3. Sesi Q&A'), 'picked checklist -> numbered')
assert.ok(t.buildKolApproachMessage(kolA, {}, all, 'c1').includes('Antara aktiviti yang Brutti akan buat:\nDatang awal 9am\n- Bawa props\nSesi bergambar'), 'picked plain -> as written')
assert.ok(t.buildKolApproachMessage(kolA, {}, all, '').includes('Antara aktiviti yang Brutti akan buat:\n- storytelling'), 'Tiada / default -> old default')
t.saveKolCampaignPick(kolA, 'c1')
assert.equal(t.initialKolCampaignPick(kolA, all), 'c1', 'remembered pick')
t.saveKolCampaignPick(kolA, '')
assert.equal(t.initialKolCampaignPick(kolA, all), '', 'remembered Tiada / default')
t.saveKolCampaignPick(kolA, 'gone')
assert.equal(t.initialKolCampaignPick(kolA, all), 'c2', 'remembered campaign removed -> auto link')
assert.equal(t.initialKolCampaignPick({ name: 'Lala Kerry' }, all), 'c3', 'other KOL unaffected')

// Picking a campaign fills jenis collab, tarikh, jam, tempat into the message
const openDay = {
  id: 'c2',
  tool: 'KOL',
  name: 'Brutti Open Day',
  instagram: 'https://instagram.com/antheapeter',
  notes: '[ ] Lawatan bengkel',
  collab: 'Event',
  eventDate: 'Sabtu 13 Dis',
  eventTime: '9:00 pagi',
  place: 'KKIP',
  startDate: '2026-12-13',
}
assert.deepEqual(t.campaignTemplateFill(openDay), { collab: 'Event', date: 'Sabtu 13 Dis', time: '9:00 pagi', place: 'KKIP' })
assert.equal(t.campaignTemplateFill({ startDate: '2026-12-13' }).date, '13/12/2026', 'start date fills tarikh when eventDate is empty')
// Shared campaign refreshes are idempotent and preserve the sender name.
const initialFields = { sender: 'Michelle', collab: '', date: '', time: '', place: '' }
const autofilledFields = t.applyCampaignTemplateFill(initialFields, openDay)
assert.deepEqual(autofilledFields, { sender: 'Michelle', collab: 'Event', date: 'Sabtu 13 Dis', time: '9:00 pagi', place: 'KKIP' })
assert.strictEqual(t.applyCampaignTemplateFill(autofilledFields, { ...openDay }), autofilledFields, 'Identical shared sync must not trigger another field update.')
assert.deepEqual(t.applyCampaignTemplateFill(autofilledFields, { ...openDay, eventTime: '2 petang' }), { ...autofilledFields, time: '2 petang' })
assert.deepEqual(t.applyCampaignTemplateFill(autofilledFields, null), initialFields)
const auto = t.buildKolApproachMessage(kolA, { sender: 'Michelle' }, [openDay], 'c2')
assert.ok(auto.includes('bekerjasama dengan Anthea Peter untuk Event.'))
assert.ok(auto.includes('Brutti Open Day ini akan berlangsung pada Sabtu 13 Dis dari 9:00 pagi bertempatkan di KKIP.'))
const override = t.buildKolApproachMessage(kolA, { sender: 'Michelle', collab: 'lawatan bengkel', time: '2 petang' }, [openDay], 'c2')
assert.ok(override.includes('untuk lawatan bengkel.'))
assert.ok(override.includes('Brutti Open Day ini akan berlangsung pada Sabtu 13 Dis dari 2 petang bertempatkan di KKIP.'))
assert.ok(t.buildKolApproachMessage(kolA, { sender: 'Michelle' }, [openDay], '').includes('[jenis collab] ini akan berlangsung pada [Tarikh]'), 'Tiada / default keeps placeholders')

console.log('kol-approach-template smoke: ok')
