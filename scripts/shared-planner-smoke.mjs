// Shared Calendar Planner: item-by-item merge, tombstones, two devices, empty/reset devices
// can never wipe tasks, offline queue, lost-write re-send, prices stripped, cron reads the
// shared planner, per-device mute, 30-device cap.
import assert from 'node:assert/strict'
import worker from '../worker/github-save/src/index.js'
import { runReminderCron, reminderSource } from '../worker/github-save/src/reminders.js'
import { SHARED_PLANNER_KEY } from '../worker/github-save/src/plannerStore.js'
import { mergePlannerChanges, sanitizePlannerPlan, planCanon } from '../src/lib/plannerShared.js'
import { createPlannerSync, UNSUPPORTED_RETRY_MS } from '../src/lib/plannerSync.js'

// --- Pure merge rules
const p = (id, title, extra = {}) => ({ id, title, date: '2026-12-10', channel: 'Facebook', status: 'Idea', objective: '', ...extra })
let m = mergePlannerChanges(null, [{ id: 1, updatedAt: 10, plan: p(1, 'A') }], 1000)
assert.equal(m.accepted, 1)
m = mergePlannerChanges(m.doc, [{ id: 1, updatedAt: 5, plan: p(1, 'older') }], 1000)
assert.equal(m.accepted, 0, 'older edit loses')
assert.equal(m.doc.items['1'].plan.title, 'A')
m = mergePlannerChanges(m.doc, [{ id: 1, updatedAt: 20, deleted: true }], 1000)
m = mergePlannerChanges(m.doc, [{ id: 1, updatedAt: 1, plan: p(1, 'A from a fresh device') }], 1000)
assert.equal(m.doc.items['1'].deleted, true, 'a joining device cannot bring back a deleted task')
const priced = sanitizePlannerPlan(p(9, 'X', { price: 'RM 1500', unitCost: 3, costNote: 'x', extra: { Price: 1, ok: 'yes' }, updatedAt: 5 }))
assert.ok(!/price|unitCost|costNote|1500/i.test(JSON.stringify(priced)), 'prices never stored')
assert.equal(priced.extra.ok, 'yes')
assert.equal(planCanon({ b: 1, a: 2, id: 1 }), planCanon({ id: 1, a: 2, b: 1 }))
const future = mergePlannerChanges(null, [{ id: 2, updatedAt: 1000 + 10 * 24 * 3600 * 1000, plan: p(2, 'B') }], 1000)
assert.equal(future.doc.items['2'].updatedAt, 1000, 'clock far in the future is clamped')

// --- Worker with in-memory KV
const kvData = new Map()
const kv = { async get(key, type) { const v = kvData.get(key); return v == null ? null : type === 'json' ? JSON.parse(v) : v }, async put(key, value) { kvData.set(key, value) } }
const env = { WORKSPACE_KEY: 'test-key', REMINDERS_KV: kv, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' }
const ORIGIN = 'https://brutti-team.github.io'
let networkUp = true
const fetchImpl = async (url, init = {}) => {
  if (!networkUp) throw new TypeError('Failed to fetch')
  const headers = { Origin: ORIGIN, ...(init.headers || {}) }
  return worker.fetch(new Request(url, { method: init.method || 'GET', headers, body: init.body }), env)
}
assert.equal((await worker.fetch(new Request('https://w.example/v1/data/planner', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'wrong' } }), env)).status, 401)
assert.equal((await worker.fetch(new Request('https://w.example/v1/data/planner', { headers: { Origin: 'https://evil.example', 'X-Brutti-Workspace-Key': 'test-key' } }), env)).status, 403)
const empty = await (await worker.fetch(new Request('https://w.example/v1/data/planner', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)).json()
assert.equal(empty.exists, false)
assert.equal(kvData.has(SHARED_PLANNER_KEY), false, 'a read never creates the shared planner')

// --- Two devices (laptop + phone), each with its own browser storage and planner list
let clock = Date.parse('2026-12-04T08:00:00Z')
const demoPlans = [{ id: 201, title: 'KAANAGAN brand awareness', date: '2026-08-17' }]
function device(name, plans = []) {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  const dev = { name, plans, store }
  dev.sync = createPlannerSync({ storage, fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), now: () => clock, demoPlans, online: () => networkUp, zone: () => ({ tz: 'Asia/Kuching', tzOffsetMinutes: 480 }) })
  dev.sync.setHooks({ getPlans: () => dev.plans, applyPlans: (update) => { const next = update(dev.plans); if (next !== dev.plans) { dev.plans = next; dev.sync.noteLocalChange(next) } } })
  dev.edit = (fn) => { dev.plans = fn(dev.plans); clock += 1000; return dev.sync.noteLocalChange(dev.plans) }
  dev.titles = () => dev.plans.map((x) => x.title).sort()
  return dev
}
const checklist = '@14:30 #Posting Shoot at kiosk\n[ ] Bring lights\n[x] Book slot'
const laptop = device('laptop', [p('a', 'Shoot reel', { objective: checklist, date: '2026-12-05', price: 'RM 900' }), p('b', 'Open Day'), p('c', 'Boost post'), { ...demoPlans[0] }])
const phone = device('phone', [])

let r = await laptop.sync.sync()
assert.equal(r.applied, true)
assert.deepEqual(laptop.titles(), ['Boost post', 'Open Day', 'Shoot reel'], 'demo row stays out of the shared planner')
r = await phone.sync.sync()
assert.deepEqual(phone.titles(), ['Boost post', 'Open Day', 'Shoot reel'], 'empty phone gets the laptop tasks')
const shoot = phone.plans.find((x) => x.id === 'a')
assert.equal(shoot.objective, checklist, 'notes and checklist travel too')
assert.ok(!('price' in shoot) && !kvData.get(SHARED_PLANNER_KEY).includes('RM 900'), 'price never leaves the device')

// Empty device joining later cannot wipe anything.
const tablet = device('tablet', [])
await tablet.sync.sync()
assert.equal(tablet.plans.length, 3)
assert.equal(JSON.parse(kvData.get(SHARED_PLANNER_KEY)).items.a.deleted, undefined)

// Edit on the phone shows on the laptop after its next pull.
phone.edit((list) => list.map((x) => (x.id === 'b' ? { ...x, title: 'Open Day (KK)' } : x)))
await phone.sync.sync()
await laptop.sync.sync()
assert.ok(laptop.titles().includes('Open Day (KK)'))

// New task on the laptop, delete on the phone.
laptop.edit((list) => [...list, p('d', 'Live video', { date: '2026-12-06' })])
await laptop.sync.sync()
await phone.sync.sync()
assert.ok(phone.titles().includes('Live video'))
phone.edit((list) => list.filter((x) => x.id !== 'c'))
await phone.sync.sync()
await laptop.sync.sync()
await tablet.sync.sync()
assert.ok(!laptop.titles().includes('Boost post'), 'delete reaches the laptop')
assert.ok(!tablet.titles().includes('Boost post'), 'delete reaches a third device')
assert.equal(JSON.parse(kvData.get(SHARED_PLANNER_KEY)).items.c.deleted, true, 'delete kept as a tombstone')

// A fresh device that still has a stale copy of the deleted task cannot bring it back.
const oldPhone = device('old-phone', [p('c', 'Boost post'), p('e', 'Only on old phone')])
await oldPhone.sync.sync()
assert.ok(!oldPhone.titles().includes('Boost post'))
assert.ok(oldPhone.titles().includes('Only on old phone'), 'its own task is merged in, nothing lost')
await laptop.sync.sync()
assert.ok(laptop.titles().includes('Only on old phone'))

// A wiped or reset list (e.g. demo data restored) never sends mass deletes; the next pull restores it.
const before = laptop.plans.length
const wiped = laptop.edit(() => [])
assert.equal(wiped.blocked, true)
await laptop.sync.sync()
assert.equal(laptop.plans.length, before, 'wiped laptop list restored from the shared planner')
const reset = laptop.edit(() => [{ ...demoPlans[0] }])
assert.equal(reset.blocked, true)
await laptop.sync.sync()
assert.equal(laptop.plans.length, before, 'demo reset restored')
assert.ok(!JSON.parse(kvData.get(SHARED_PLANNER_KEY)).items['201'], 'demo row never pushed')

// Offline edits wait in the queue and go out when back online.
networkUp = false
phone.edit((list) => list.map((x) => (x.id === 'd' ? { ...x, title: 'Live video 8pm' } : x)))
const offline = await phone.sync.sync()
assert.equal(offline.skipped, 'offline')
assert.equal(phone.sync.pendingCount(), 1)
networkUp = true
await phone.sync.sync()
assert.equal(phone.sync.pendingCount(), 0)
await laptop.sync.sync()
assert.ok(laptop.titles().includes('Live video 8pm'))

// Same task edited on two devices: the later edit wins on both.
laptop.edit((list) => list.map((x) => (x.id === 'a' ? { ...x, title: 'Shoot reel (laptop)' } : x)))
phone.edit((list) => list.map((x) => (x.id === 'a' ? { ...x, title: 'Shoot reel (phone)' } : x)))
await laptop.sync.sync()
await phone.sync.sync()
await laptop.sync.sync()
assert.ok(laptop.titles().includes('Shoot reel (phone)') && phone.titles().includes('Shoot reel (phone)'))

// Lost write (two saves at the same instant, one overwritten on the Worker): re-sent on the next pull.
const snapshotBefore = kvData.get(SHARED_PLANNER_KEY)
laptop.edit((list) => [...list, p('f', 'Race task')])
await laptop.sync.sync()
kvData.set(SHARED_PLANNER_KEY, JSON.stringify({ ...JSON.parse(snapshotBefore), rev: JSON.parse(kvData.get(SHARED_PLANNER_KEY)).rev }))
await laptop.sync.sync() // pull sees the task missing → queued again
await laptop.sync.sync() // and sent
await phone.sync.sync()
assert.ok(phone.titles().includes('Race task'), 'lost write is re-sent')

// Old Worker (no shared planner yet): the app falls back without errors.
const oldEnvFetch = async () => new Response(JSON.stringify({ error: 'Not found.' }), { status: 404 })
const legacy = createPlannerSync({ storage: { getItem: () => null, setItem() {} }, fetchImpl: oldEnvFetch, settings: () => ({ url: 'https://w.example', key: 'k' }), now: () => clock })
legacy.setHooks({ getPlans: () => [p('z', 'Z')], applyPlans: () => assert.fail('must not touch the list') })
assert.equal((await legacy.sync()).skipped, 'unsupported')
assert.equal(legacy.isActive(), false)

// After a 404, retry once the short backoff has passed (so a Worker deploy is picked up).
let plannerReady = false
let recoveringClock = 1_000
const recoveringFetch = async () => {
  if (!plannerReady) return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404 })
  return new Response(JSON.stringify({ ok: true, exists: false, rev: 0, items: [], plans: 0 }), { status: 200 })
}
const recoveringStore = { data: null, getItem() { return this.data }, setItem(_k, v) { this.data = v } }
const recovering = createPlannerSync({
  storage: recoveringStore,
  fetchImpl: recoveringFetch,
  settings: () => ({ url: 'https://w.example', key: 'k' }),
  now: () => recoveringClock,
  demoPlans: [],
})
let recoveredPlans = [p('z', 'Z')]
recovering.setHooks({ getPlans: () => recoveredPlans, applyPlans: (update) => { recoveredPlans = typeof update === 'function' ? update(recoveredPlans) : update } })
assert.equal((await recovering.sync()).skipped, 'unsupported')
plannerReady = true
assert.equal((await recovering.sync()).skipped, 'unsupported', 'still inside the short backoff')
recoveringClock += UNSUPPORTED_RETRY_MS
const recovered = await recovering.sync()
assert.equal(recovered.skipped, undefined)
assert.equal(recovered.applied, true)
assert.equal(recovering.isActive(), true)
assert.equal(UNSUPPORTED_RETRY_MS <= 2 * 60 * 1000, true, 'backoff stays short so a Worker deploy is noticed quickly')

// No Worker key on this device: nothing is sent.
const noKey = createPlannerSync({ storage: { getItem: () => null, setItem() {} }, fetchImpl: () => assert.fail('no request'), settings: () => ({ url: 'https://w.example', key: '' }) })
assert.equal((await noKey.sync()).skipped, 'not-configured')

// --- Cron reads the shared planner; an old app's empty snapshot cannot wipe reminders.
const call = (path, body) => worker.fetch(new Request(`https://w.example${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Brutti-Workspace-Key': 'test-key' }, body: JSON.stringify(body) }), env)
assert.equal((await call('/v1/planner/sync', { tz: 'Asia/Kuching', tzOffsetMinutes: 480, plans: [] })).status, 200)
const source = await reminderSource(kv)
assert.equal(source.name, 'shared')
assert.ok(source.plans.some((x) => x.id === 'a' && x.time === '14:30'), 'time comes from the shared task')

const { webcrypto } = await import('node:crypto')
const { bytesToB64url } = await import('../worker/github-save/src/webpush.js')
const vk = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
env.VAPID_PUBLIC_KEY = bytesToB64url(new Uint8Array(await webcrypto.subtle.exportKey('raw', vk.publicKey)))
env.VAPID_PRIVATE_KEY = (await webcrypto.subtle.exportKey('jwk', vk.privateKey)).d
async function makeSub(i) {
  const ua = await webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  return { endpoint: `https://web.push.apple.com/dev${i}`, keys: { p256dh: bytesToB64url(new Uint8Array(await webcrypto.subtle.exportKey('raw', ua.publicKey))), auth: bytesToB64url(webcrypto.getRandomValues(new Uint8Array(16))) } }
}
const subA = await makeSub(1)
const subB = await makeSub(2)
assert.equal((await call('/v1/push/subscribe', { subscription: subA })).status, 200)
assert.equal((await call('/v1/push/subscribe', { subscription: subB, muted: true })).status, 200)
const pushed = []
const fakePush = async (url) => { pushed.push(url); return new Response(null, { status: 201 }) }
const result = await runReminderCron(env, Date.parse('2026-12-05T06:31:00Z'), fakePush)
assert.equal(result.source, 'shared')
assert.equal(result.sent, 1)
assert.deepEqual(pushed, [subA.endpoint], 'muted device gets no reminder, the other device does')
assert.equal((await (await call('/v1/push/mute', { endpoint: subB.endpoint, muted: false })).json()).found, true)
pushed.length = 0
await runReminderCron(env, Date.parse('2026-12-10T00:01:00Z'), fakePush) // 08:00 Kuching, untimed tasks
assert.ok(pushed.includes(subA.endpoint) && pushed.includes(subB.endpoint), 'every unmuted device gets the reminder')
for (let i = 3; i <= 40; i += 1) await call('/v1/push/subscribe', { subscription: { ...subA, endpoint: `https://web.push.apple.com/x${i}` } })
assert.equal(JSON.parse(kvData.get('push:subscriptions')).length, 30, 'up to 30 devices')

console.log('PASS: shared planner (two devices, delete tombstones, empty/reset device cannot wipe, offline queue, lost-write re-send, no prices, cron reads shared planner, mute, 30 devices, 404 retry after short backoff).')

// BD-90: a fresh iPhone joining a rev-1 shared planner (every item stamped updatedAt 1) gets every task.
{
  const data = new Map()
  data.set(SHARED_PLANNER_KEY, JSON.stringify({ v: 1, rev: 1, updatedAt: '2026-12-17T07:48:36.155Z', tz: 'Asia/Kuala_Lumpur', tzOffsetMinutes: 480, items: {
    r1: { id: 'r1', updatedAt: 1, plan: p('r1', 'Documentation Richard Ker', { date: '2026-12-18', objective: '@08:30 #Reminder ' }) },
    r2: { id: 'r2', updatedAt: 1, plan: p('r2', 'Scheduled posting 4 Brand', { date: '2026-12-18', objective: '@10:00 #Content ' }) },
  } }))
  const rkv = { async get(key, type) { const v = data.get(key); return v == null ? null : type === 'json' ? JSON.parse(v) : v }, async put(key, value) { data.set(key, value) } }
  const renv = { WORKSPACE_KEY: 'test-key', REMINDERS_KV: rkv }
  const rfetch = async (url, init = {}) => worker.fetch(new Request(url, { method: init.method || 'GET', headers: { Origin: ORIGIN, ...(init.headers || {}) }, body: init.body }), renv)
  const iphone = device('iphone', [p('local-only', 'Old note on phone', { date: '2026-12-01' })])
  iphone.sync.setHooks({ getPlans: () => iphone.plans, applyPlans: (update) => { const next = update(iphone.plans); if (next !== iphone.plans) { iphone.plans = next; iphone.sync.noteLocalChange(next) } } })
  const iphoneSync = createPlannerSync({ storage: { getItem: (k) => iphone.store.get(k) ?? null, setItem: (k, v) => iphone.store.set(k, String(v)), removeItem: (k) => iphone.store.delete(k) }, fetchImpl: rfetch, settings: () => ({ url: 'https://w.example', key: 'test-key' }), now: () => clock, demoPlans })
  iphoneSync.setHooks({ getPlans: () => iphone.plans, applyPlans: (update) => { iphone.plans = update(iphone.plans) } })
  const pulled = await iphoneSync.sync()
  assert.equal(pulled.applied, true)
  const titles = iphone.plans.map((x) => x.title)
  assert.ok(titles.includes('Documentation Richard Ker') && titles.includes('Scheduled posting 4 Brand'), 'fresh iPhone pull gets the rev-1 laptop tasks')
  assert.ok(titles.includes('Old note on phone'), 'the phone keeps its own note')
  assert.equal(iphoneSync.state().lastError, '')

  // Sync status warning: only when the key is missing or the last sync failed.
  const src = (await import('node:fs')).readFileSync(new URL('../src/PlannerSyncStatus.jsx', import.meta.url), 'utf8')
  assert.ok(src.includes("if (!configured) return 'noKey'"), 'missing key shows the warning')
  assert.ok(src.includes("if (!error) return ''"), 'healthy sync shows nothing')
  assert.ok(src.includes('return null'), 'warning is not rendered when healthy')
  const cal = (await import('node:fs')).readFileSync(new URL('../src/PlannerMonthCalendar.jsx', import.meta.url), 'utf8')
  assert.ok(cal.includes('<PlannerSyncStatus />'), 'calendar shows the sync warning slot')
}
