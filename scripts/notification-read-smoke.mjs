// Notification "Mark read" shared across two devices through the Worker's private KV.
import assert from 'node:assert/strict'
import worker from '../worker/github-save/src/index.js'
import { createNotificationReadSync, READ_KEY } from '../src/lib/notificationReadSync.js'
import { mergeReadMaps, MAX_READ_KEYS } from '../src/lib/notificationReadShared.js'

const kvData = new Map()
const kv = { async get(k, t) { const v = kvData.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v }, async put(k, v) { kvData.set(k, v) } }
const env = { WORKSPACE_KEY: 'test-key', REMINDERS_KV: kv }
const ORIGIN = 'https://brutti-team.github.io'
let up = true
let oldWorker = false
const fetchImpl = async (url, init = {}) => {
  if (!up) throw new TypeError('Failed to fetch')
  if (oldWorker) return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404 })
  return worker.fetch(new Request(url, { method: init.method || 'GET', headers: { Origin: ORIGIN, ...(init.headers || {}) }, body: init.body }), env)
}
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) } }
let t = 1_800_000_000_000
const now = () => t
const device = (key = 'test-key') => {
  const storage = store(); let notified = 0
  const sync = createNotificationReadSync({ storage, fetchImpl, settings: () => ({ url: 'https://w.example', key }), now, notify: () => { notified += 1 } })
  return { storage, sync, notified: () => notified, read: () => JSON.parse(storage.getItem(READ_KEY) || '[]') }
}
const A = 'cal-post|Scheduled posting 4 Brand|Today'

// Auth: wrong key / no key
assert.equal((await worker.fetch(new Request('https://w.example/v1/data/notification-read', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'bad' } }), env)).status, 401)
assert.equal((await worker.fetch(new Request('https://w.example/v1/data/notification-read', { headers: { Origin: 'https://evil.example', 'X-Brutti-Workspace-Key': 'test-key' } }), env)).status, 403)

// Laptop marks read -> phone gets it
const laptop = device(); const phone = device()
laptop.storage.setItem(READ_KEY, JSON.stringify([A]))
assert.equal((await laptop.sync.noteRead([A])).pushed, 1)
t += 1000
const r = await phone.sync.sync()
assert.equal(r.changed, true); assert.deepEqual(phone.read(), [A]); assert.equal(phone.notified(), 1)

// Phone marks another read (Mark all) -> laptop gets both, nothing is un-read
const B = 'content-review|Review Product|2'
phone.storage.setItem(READ_KEY, JSON.stringify([A, B]))
await phone.sync.noteRead([B]); t += 1000
await laptop.sync.sync()
assert.deepEqual(laptop.read().sort(), [A, B].sort())

// A brand-new empty device cannot undo anything
const fresh = device(); await fresh.sync.sync()
assert.deepEqual(fresh.read().sort(), [A, B].sort())
const doc = JSON.parse(kvData.get('notif:read'))
assert.deepEqual(Object.keys(doc.items).sort(), [A, B].sort())

// Offline: marks stay local, then catch up
up = false
const C = 'campaign-x|Plan|1'
laptop.storage.setItem(READ_KEY, JSON.stringify([A, B, C]))
assert.ok((await laptop.sync.noteRead([C])).error)
assert.ok(laptop.read().includes(C), 'still read locally while offline')
up = true; await laptop.sync.sync(); await phone.sync.sync()
assert.ok(phone.read().includes(C))

// Old Worker (404): local list keeps working, retries after the gap
oldWorker = true
const old = device(); old.storage.setItem(READ_KEY, JSON.stringify([A]))
assert.ok((await old.sync.sync()).error); assert.equal((await old.sync.sync()).skipped, 'unsupported')
oldWorker = false; t += 61_000
assert.equal((await old.sync.sync()).error, undefined)

// Not set up (no key): quietly does nothing
assert.equal((await device('').sync.sync()).skipped, 'not-configured')

// Bad / huge input
const bad = await fetchImpl('https://w.example/v1/data/notification-read', { method: 'PUT', headers: { 'X-Brutti-Workspace-Key': 'test-key' }, body: JSON.stringify({ items: { ['x'.repeat(500)]: 1, '': 1, ok: 'nope' } }) })
assert.deepEqual(Object.keys((await bad.json()).items).includes('ok'), true)
const many = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`k${i}`, t + i]))
assert.equal(Object.keys(mergeReadMaps({}, many, t + 1000)).length, MAX_READ_KEYS)
console.log('notification-read smoke passed')
