// Cross-device sync (22 Dec 2026): Content Studio + Idea Vault shared lists,
// saves made while the first sync is in flight, notification bell pull helper,
// 15 s visible polling, and fresh KOL reads.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import worker from '../worker/github-save/src/index.js'
import { mergeRecordChanges, mergeSharedIntoLocal, sanitizeRecord } from '../src/lib/recordListShared.js'
import { createRecordListSync, PULL_INTERVAL_MS } from '../src/lib/recordListSync.js'
import { createPlannerSync } from '../src/lib/plannerSync.js'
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
for (const path of ['/v1/data/content', '/v1/data/idea-vault']) {
  assert.equal((await worker.fetch(new Request(`https://w.example${path}`, { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'wrong' } }), env)).status, 401)
  assert.equal((await worker.fetch(new Request(`https://w.example${path}`, { headers: { Origin: 'https://evil.example', 'X-Brutti-Workspace-Key': 'test-key' } }), env)).status, 403)
  const empty = await (await worker.fetch(new Request(`https://w.example${path}`, { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)).json()
  assert.equal(empty.exists, false)
}

let clock = Date.parse('2026-12-22T01:00:00Z')
function memoryStorage() { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) } }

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
assert.match(bell, /if \(!open\) pullAllSharedData\(\)/, 'opening the bell pulls shared data')
const all = read('src/lib/syncAll.js')
for (const name of ['plannerSync', 'campaignSync', 'filesSync', 'contentSync', 'ideaSync', 'syncNotificationRead']) assert.ok(all.includes(name), `bell pull includes ${name}`)
for (const file of ['src/lib/plannerSync.js', 'src/lib/campaignSync.js', 'src/lib/filesSync.js', 'src/lib/recordListSync.js', 'src/lib/notificationReadSync.js']) assert.match(read(file), /pageshow/, `${file} pulls on pageshow`)
const kol = read('src/KolSabahDirectory.jsx')
assert.match(kol, /loadGitHubKols\(\{ fresh: true \}\)/)
assert.match(kol, /pageshow/)
assert.match(read('src/lib/dataSource.js'), /kol\.json\?refresh=/)

console.log('PASS: Content Studio + Idea Vault sync, first-sync save race, bell pull, 15 s polling, KOL refresh.')
