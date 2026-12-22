// Cross-device sync (22 Dec 2026): Content Studio + Idea Vault shared lists,
// saves made while the first sync is in flight, notification bell pull helper,
// 15 s visible polling, and fresh KOL reads.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import worker from '../worker/github-save/src/index.js'
import { mergeRecordChanges, mergeSharedIntoLocal, sanitizeRecord } from '../src/lib/recordListShared.js'
import { createRecordListSync, PULL_INTERVAL_MS } from '../src/lib/recordListSync.js'
import { createPlannerSync } from '../src/lib/plannerSync.js'
import { readLocalWorkspaceNotes, applyWorkspaceNotesShared } from '../src/lib/workspaceNotesSync.js'
import { calendarAlerts } from '../src/lib/calendarReminders.js'
import { PULL_INTERVAL_MS as PLANNER_PULL } from '../src/lib/plannerSync.js'
import { PULL_INTERVAL_MS as FILES_PULL } from '../src/lib/filesSync.js'
import { PULL_INTERVAL_MS as CAMPAIGN_PULL } from '../src/lib/campaignSync.js'
import { READ_PULL_INTERVAL_MS } from '../src/lib/notificationReadSync.js'
const initialContent = [{ id: 101, title: 'Facebook Brand Awareness Post – KAANAGAN', stage: 'Review' }, { id: 102, title: 'AHTAM XL Product Feature', stage: 'Draft' }]

assert.equal(PULL_INTERVAL_MS, 15000)
for (const value of [PLANNER_PULL, FILES_PULL, CAMPAIGN_PULL, READ_PULL_INTERVAL_MS]) assert.equal(value, 15000, 'visible polling is 15 s')

// Merge rules
let m = mergeRecordChanges(null, [{ id: 101, updatedAt: 10, item: { id: 101, title: 'A', copy: 'x', price: 'RM 99', imageDataUrl: 'data:image/png;base64,AAA' } }], 1000)
assert.equal(m.accepted, 1)
assert.equal(m.doc.items['101'].item.price, undefined, 'price never stored')
assert.equal(m.doc.items['101'].item.imageDataUrl, undefined, 'inline image never stored')
assert.equal(sanitizeRecord({ id: 5, title: 'T', updatedAt: '13 Aug 2026' }).updatedAt, '13 Aug 2026', 'content updatedAt text kept')
m = mergeRecordChanges(m.doc, [{ id: 101, updatedAt: 20, deleted: true }], 1000)
m = mergeRecordChanges(m.doc, [{ id: 101, updatedAt: 1, item: { id: 101, title: 'A' } }], 1000)
assert.equal(m.doc.items['101'].deleted, true, 'joining device cannot revive a deleted record')

const kvData = new Map()
const kv = {
  async get(key, type) { const v = kvData.get(key); if (v == null) return null; return type === 'json' ? JSON.parse(v) : v },
  async put(key, value) { kvData.set(key, value) },
}
const env = { WORKSPACE_KEY: 'test-key', REMINDERS_KV: kv }
const ORIGIN = 'https://brutti-team.github.io'
let gate = null
const fetchImpl = async (url, init = {}) => {
  if (gate) await gate
  return worker.fetch(new Request(url, { method: init.method || 'GET', headers: { Origin: ORIGIN, ...(init.headers || {}) }, body: init.body }), env)
}
for (const path of ['/v1/data/content', '/v1/data/idea-vault', '/v1/data/workspace-notes']) {
  assert.equal((await worker.fetch(new Request(`https://w.example${path}`, { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'wrong' } }), env)).status, 401)
  assert.equal((await worker.fetch(new Request(`https://w.example${path}`, { headers: { Origin: 'https://evil.example', 'X-Brutti-Workspace-Key': 'test-key' } }), env)).status, 403)
  const empty = await (await worker.fetch(new Request(`https://w.example${path}`, { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)).json()
  assert.equal(empty.exists, false)
}

let clock = Date.parse('2026-12-22T01:00:00Z')
function memoryStorage() { const map = new Map(); return { get length() { return map.size }, key: (i) => [...map.keys()][i] ?? null, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) } }

function contentDevice(items, demo = []) {
  const dev = { items: [...items] }
  dev.sync = createRecordListSync({ storage: memoryStorage(), fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), path: '/v1/data/content', stateKey: 'c', eventName: 'e', now: () => clock, demoRecords: demo, massDeleteLimit: 3 })
  dev.sync.setHooks({ getItems: () => dev.items, applyItems: (payload) => { dev.items = mergeSharedIntoLocal(dev.items, payload) } })
  dev.edit = (fn) => { dev.items = fn(dev.items); clock += 1000; return dev.sync.noteLocalChange(dev.items) }
  return dev
}

const demo = initialContent
const laptop = contentDevice([...demo, { id: 'c-laptop-1', title: 'Laptop post', stage: 'Review', copy: 'from laptop' }], demo)
const phone = contentDevice([...demo, { id: 'c-phone-1', title: 'Phone post', stage: 'Draft', copy: 'from phone' }], demo)
await laptop.sync.sync()
await phone.sync.sync()
await laptop.sync.sync()
const ids = (dev) => dev.items.map((row) => String(row.id)).sort()
assert.ok(ids(laptop).includes('c-phone-1'), 'laptop gets phone content')
assert.ok(ids(phone).includes('c-laptop-1'), 'phone gets laptop content')
for (const row of demo) { assert.ok(ids(laptop).includes(String(row.id)), 'demo rows kept on laptop'); assert.ok(ids(phone).includes(String(row.id)), 'demo rows kept on phone') }
assert.equal(laptop.items.filter((row) => String(row.id) === 'c-laptop-1').length, 1, 'no duplicates')

phone.edit((list) => list.map((row) => (row.id === 'c-laptop-1' ? { ...row, stage: 'Scheduled' } : row)))
await phone.sync.sync()
await laptop.sync.sync()
assert.equal(laptop.items.find((row) => row.id === 'c-laptop-1').stage, 'Scheduled', 'phone edit reaches laptop')

laptop.edit((list) => list.filter((row) => row.id !== 'c-phone-1'))
await laptop.sync.sync()
await phone.sync.sync()
assert.ok(!ids(phone).includes('c-phone-1'), 'delete on laptop reaches phone')

// Idea vault route is separate from content
const ideas = { items: [{ id: 'idea-1', title: 'Idea from laptop', status: 'Idea' }] }
const ideaLaptop = createRecordListSync({ storage: memoryStorage(), fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), path: '/v1/data/idea-vault', stateKey: 'i', eventName: 'e', now: () => clock })
ideaLaptop.setHooks({ getItems: () => ideas.items, applyItems: (payload) => { ideas.items = mergeSharedIntoLocal(ideas.items, payload) } })
await ideaLaptop.sync()
const phoneIdeas = { items: [] }
const ideaPhone = createRecordListSync({ storage: memoryStorage(), fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), path: '/v1/data/idea-vault', stateKey: 'i', eventName: 'e', now: () => clock })
ideaPhone.setHooks({ getItems: () => phoneIdeas.items, applyItems: (payload) => { phoneIdeas.items = mergeSharedIntoLocal(phoneIdeas.items, payload) } })
await ideaPhone.sync()
assert.equal(phoneIdeas.items[0]?.title, 'Idea from laptop', 'idea saved on laptop appears on phone')
assert.ok(!JSON.stringify([...kvData.keys()]).includes('c-phone'), 'kv keys')
assert.ok(kvData.has('content:shared') && kvData.has('ideavault:shared'), 'separate KV docs')

// Save made while the FIRST planner sync is in flight must not be lost.
{
  const dev = { plans: [{ id: 'p-1', title: 'Existing', date: '2026-12-22' }] }
  const sync = createPlannerSync({ storage: memoryStorage(), fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), now: () => clock })
  sync.start({ getPlans: () => dev.plans, applyPlans: (update) => { dev.plans = update(dev.plans) } })
  let release
  gate = new Promise((resolve) => { release = resolve })
  const first = sync.sync()
  await new Promise((resolve) => setTimeout(resolve, 5))
  dev.plans = [...dev.plans, { id: 'p-new', title: 'Added during first sync', date: '2026-12-23' }]
  sync.noteLocalChange(dev.plans)
  gate = null
  release()
  await first
  assert.ok(dev.plans.some((plan) => plan.id === 'p-new'), 'task added during first sync stays on this device')
  await sync.sync()
  const other = { plans: [] }
  const otherSync = createPlannerSync({ storage: memoryStorage(), fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), now: () => clock })
  otherSync.start({ getPlans: () => other.plans, applyPlans: (update) => { other.plans = update(other.plans) } })
  await otherSync.sync()
  assert.ok(other.plans.some((plan) => plan.id === 'p-new'), 'task added during first sync reaches the other device')
}

// Source checks: bell pull, pageshow, KOL refresh.
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const bell = read('src/NotificationCenterEnhancer.jsx')
assert.match(bell, /if \(!open\) pullAllSharedData\(\{ force: true \}\)/, 'opening the bell force-pulls shared data')
const all = read('src/lib/syncAll.js')
for (const name of ['plannerSync', 'campaignSync', 'filesSync', 'contentSync', 'ideaSync', 'workspaceNotesSync', 'syncNotificationRead']) assert.ok(all.includes(name), `bell pull includes ${name}`)
for (const file of ['src/lib/plannerSync.js', 'src/lib/campaignSync.js', 'src/lib/filesSync.js', 'src/lib/recordListSync.js', 'src/lib/notificationReadSync.js']) assert.match(read(file), /pageshow/, `${file} pulls on pageshow`)
const kol = read('src/KolSabahDirectory.jsx')
assert.match(kol, /loadGitHubKols\(\{ fresh: true \}\)/)
assert.match(kol, /pageshow/)
assert.match(read('src/lib/dataSource.js'), /kol\.json\?refresh=/)


// Workspace Notes (Content Direction, KOL approach, Asset Library metadata) sync laptop <-> phone
{
  const laptopStorage = memoryStorage()
  laptopStorage.setItem('brutti-content-direction-v1', JSON.stringify({ '2026-12': 'Focus on holiday sofa promos' }))
  laptopStorage.setItem('brutti-kol-approach-sender-v1', 'Michelle')
  laptopStorage.setItem('brutti-kol-template-campaign-v1:patrick', 'camp-1')
  laptopStorage.setItem('brutti-asset-library-metadata-v1', JSON.stringify({ 'a1': { tag: 'Showroom' } }))
  const laptopNotes = createRecordListSync({ storage: laptopStorage, fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), path: '/v1/data/workspace-notes', stateKey: 'wn', eventName: 'e', now: () => clock })
  laptopNotes.setHooks({ getItems: () => readLocalWorkspaceNotes(laptopStorage), applyItems: (payload) => applyWorkspaceNotesShared(payload, laptopStorage) })
  await laptopNotes.sync()

  const phoneStorage = memoryStorage()
  const phoneNotes = createRecordListSync({ storage: phoneStorage, fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), path: '/v1/data/workspace-notes', stateKey: 'wn', eventName: 'e', now: () => clock })
  phoneNotes.setHooks({ getItems: () => readLocalWorkspaceNotes(phoneStorage), applyItems: (payload) => applyWorkspaceNotesShared(payload, phoneStorage) })
  await phoneNotes.sync()
  assert.equal(JSON.parse(phoneStorage.getItem('brutti-content-direction-v1'))['2026-12'], 'Focus on holiday sofa promos', 'content direction syncs to phone')
  assert.equal(phoneStorage.getItem('brutti-kol-approach-sender-v1'), 'Michelle', 'KOL sender syncs to phone')
  assert.equal(phoneStorage.getItem('brutti-kol-template-campaign-v1:patrick'), 'camp-1', 'KOL campaign pick syncs to phone')
  assert.equal(JSON.parse(phoneStorage.getItem('brutti-asset-library-metadata-v1')).a1.tag, 'Showroom', 'asset library metadata syncs to phone')
  assert.ok(kvData.has('workspace-notes:shared'), 'workspace-notes KV doc exists')
}

// Force pull bypasses stale rev guard (e.g. if a phone local rev got ahead of server rev)
{
  const staleStorage = memoryStorage()
  staleStorage.setItem('i', JSON.stringify({ rev: 99, joined: true, known: {}, pending: {}, recent: {} }))
  const recovered = { items: [] }
  const dev = createRecordListSync({ storage: staleStorage, fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), path: '/v1/data/idea-vault', stateKey: 'i', eventName: 'e', now: () => clock })
  dev.setHooks({ getItems: () => recovered.items, applyItems: (payload) => { recovered.items = mergeSharedIntoLocal(recovered.items, payload) } })
  await dev.sync()
  assert.equal(recovered.items.length, 0, 'normal sync skips lower rev')
  await dev.sync({ force: true })
  assert.equal(recovered.items[0]?.title, 'Idea from laptop', 'force sync recovers items even when local rev > server rev')
}

// iOS-safe calendar reminder parsing for 22 Dec 2026 08:30 AM
{
  const prevWindow = globalThis.window
  const ls = memoryStorage()
  ls.setItem('brutti-plans-v2', JSON.stringify([{ id: 'hol-1', title: 'Scheduled contents during holidays', date: '2026-12-22', objective: '@08:30 ', status: 'Pending' }]))
  globalThis.window = { localStorage: ls }
  try {
    const reminders = calendarAlerts(new Date(2026, 11, 22, 9, 30, 0))
    assert.equal(reminders.length, 1, 'today 08:30 task produces a reminder')
    assert.equal(reminders[0].title, 'Reminder: Scheduled contents during holidays')
  } finally {
    globalThis.window = prevWindow
  }
}

// Top-right Sync button calls pullAllSharedData({ force: true })
assert.match(read('src/App.jsx'), /const shared = await pullAllSharedData\(\{ force: true \}\)/, 'top-right Sync button force-pulls all shared stores')

console.log('PASS: Content Studio + Idea Vault sync, first-sync save race, bell pull, 15 s polling, KOL refresh.')
