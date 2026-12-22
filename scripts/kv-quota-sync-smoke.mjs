// KV quota fix (22 Dec 2026): shared files/photos are downloaded only when missing or changed,
// unchanged syncs do not re-apply, server errors back off, a failed KV read is an error (not
// "empty", which made devices re-upload everything), and the Worker reads KV once per photo.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../worker/github-save/src/index.js'
import { createFilesSync } from '../src/lib/filesSync.js'
import { createPlannerSync } from '../src/lib/plannerSync.js'
import { createSyncBackoff } from '../src/lib/syncBackoff.js'

const ORIGIN = 'https://brutti-team.github.io'
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const file = (id, name, extra = {}) => ({ id, kind: 'file', name, parentId: '', createdAt: '2026-12-16T00:00:00.000Z', mimeType: 'image/webp', bytes: 12, ...extra })

function makeKv() {
  const data = new Map(); const meta = new Map(); const ops = { get: 0, put: 0, failReads: false }
  return {
    data, ops,
    async get(key, type) {
      ops.get += 1
      if (ops.failReads) throw new Error('KV get() limit exceeded for the day.')
      const v = data.get(key)
      if (v == null) return null
      const kind = typeof type === 'string' ? type : type?.type
      return kind === 'json' ? JSON.parse(v) : v
    },
    async getWithMetadata(key, type) {
      const value = await this.get(key, type)
      return { value, metadata: meta.get(key) || null }
    },
    async put(key, value, options) { ops.put += 1; data.set(key, value); if (options?.metadata) meta.set(key, options.metadata) },
  }
}
const kv = makeKv()
const env = { WORKSPACE_KEY: 'test-key', REMINDERS_KV: kv }
const calls = []
let serverDown = false
const fetchImpl = async (url, init = {}) => {
  calls.push((init.method || 'GET') + ' ' + new URL(url).pathname)
  if (serverDown) return new Response(JSON.stringify({ error: 'Save failed.' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  return worker.fetch(new Request(url, { method: init.method || 'GET', headers: { Origin: ORIGIN, ...(init.headers || {}) }, body: init.body }), env)
}
const blobGets = () => calls.filter((c) => c.startsWith('GET /v1/data/files/blob/')).length
let clock = Date.parse('2026-12-22T02:00:00Z')

function device(items = [], blobs = {}) {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }
  const dev = { items, blobs }
  dev.sync = createFilesSync({
    storage, fetchImpl, settings: () => ({ url: 'https://w.example', key: 'test-key' }), now: () => clock,
    readBlob: async (id) => dev.blobs[id] || '',
    storedIds: async () => Object.keys(dev.blobs),
  })
  dev.sync.setHooks({
    getItems: () => dev.items,
    applyShared: async ({ server, pending, blobs }) => {
      const out = []
      for (const [, entry] of server) if (!entry.deleted && entry.item && !pending[entry.id]?.deleted) out.push(entry.item)
      for (const row of dev.items) if (pending[row.id] && !pending[row.id].deleted && !out.some((x) => x.id === row.id)) out.push(row)
      dev.items = out
      for (const [id, b] of Object.entries(blobs || {})) if (b?.buffer) dev.blobs[id] = PNG
    },
  })
  return dev
}

// Laptop uploads 3 files
const laptop = device([file('f1', 'a.webp'), file('f2', 'b.webp'), file('f3', 'c.webp')], { f1: PNG, f2: PNG, f3: PNG })
await laptop.sync.sync()
assert.equal([...kv.data.keys()].filter((k) => k.startsWith('files:blob:')).length, 3, 'laptop shares 3 files')

// Phone joins: downloads each file once
const phone = device()
calls.length = 0
await phone.sync.sync()
assert.equal(blobGets(), 3, 'phone downloads the 3 shared files once')
assert.equal(Object.keys(phone.blobs).length, 3, 'phone stored the 3 files')

// Repeated polls with no change: no blob downloads
calls.length = 0
for (let i = 0; i < 5; i += 1) { clock += 15000; await phone.sync.sync() }
assert.equal(blobGets(), 0, 'unchanged files are not downloaded again')
assert.equal(calls.filter((c) => c === 'GET /v1/data/files').length, 5, 'only the small files list is checked')

// Manual Sync (force) also does not re-download files the phone already has
calls.length = 0
await phone.sync.sync({ force: true })
assert.equal(blobGets(), 0, 'force sync does not re-download unchanged files')

// Laptop replaces one file: phone downloads only that one
clock += 5000
laptop.items = laptop.items.map((row) => (row.id === 'f2' ? { ...row, bytes: 99 } : row))
laptop.blobs.f2 = PNG
laptop.sync.noteLocalChange(laptop.items)
await laptop.sync.sync()
calls.length = 0
clock += 15000
await phone.sync.sync()
assert.deepEqual(calls.filter((c) => c.includes('/blob/')), ['GET /v1/data/files/blob/f2'], 'only the changed file is downloaded')

// Worker reads KV once per photo
kv.ops.get = 0
const blobRes = await worker.fetch(new Request('https://w.example/v1/data/files/blob/f1', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)
assert.equal(blobRes.status, 200)
assert.equal(blobRes.headers.get('content-type'), 'image/png')
assert.equal(kv.ops.get, 1, 'one KV read per photo')

// A failed KV read is an error, not "empty"
for (const path of ['files', 'campaigns', 'planner', 'content', 'idea-vault', 'workspace-notes', 'notification-read']) {
  kv.ops.failReads = true
  const res = await worker.fetch(new Request('https://w.example/v1/data/' + path, { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)
  kv.ops.failReads = false
  assert.equal(res.status, 500, path + ': failed KV read returns an error')
  const body = await res.json()
  assert.notEqual(body.exists, false, path + ': failed KV read is not reported as empty')
}

// When the shared list cannot be read, a device does not re-upload its files
const putsBefore = kv.ops.put
calls.length = 0
kv.ops.failReads = true
await phone.sync.sync().catch(() => {})
kv.ops.failReads = false
assert.equal(calls.filter((c) => c.startsWith('PUT')).length, 0, 'no re-upload when the shared copy cannot be read')
assert.equal(kv.ops.put, putsBefore, 'no KV writes when the shared copy cannot be read')
assert.ok(phone.sync.state().lastError, 'the failure is recorded')

// Back-off after server errors: automatic syncs pause, manual Sync still tries
clock += 16 * 60 * 1000
await phone.sync.sync()
serverDown = true
clock += 15000
await phone.sync.sync().catch(() => {})
calls.length = 0
clock += 15000
assert.equal((await phone.sync.sync()).skipped, 'backoff', 'automatic sync waits after a server error')
assert.equal(calls.length, 0, 'no request during back-off')
await phone.sync.sync({ force: true }).catch(() => {})
assert.equal(calls.length, 1, 'manual Sync still tries during back-off')
clock += 61000
calls.length = 0
await phone.sync.sync().catch(() => {})
assert.equal(calls.length, 1, 'after the back-off wait, automatic sync tries again')
serverDown = false
clock += 16 * 60 * 1000
await phone.sync.sync()
assert.equal(phone.sync.state().lastError, '', 'recovers when the server is back')

// Planner also backs off on server errors
const pstore = new Map()
let pcalls = 0
const planner = createPlannerSync({
  storage: { getItem: (k) => pstore.get(k) ?? null, setItem: (k, v) => pstore.set(k, String(v)) },
  fetchImpl: async (...args) => { pcalls += 1; return fetchImpl(...args) },
  settings: () => ({ url: 'https://w.example', key: 'test-key' }), now: () => clock,
})
planner.setHooks({ getPlans: () => [], applyPlans: () => {} })
serverDown = true
await planner.sync().catch(() => {})
const before = pcalls
assert.equal((await planner.sync()).skipped, 'backoff', 'planner backs off after a server error')
assert.equal(pcalls, before)
serverDown = false

// Back-off timing doubles and caps at 15 min; offline errors do not back off
let t = 0
const b = createSyncBackoff({ now: () => t })
b.fail(new TypeError('Load failed'))
assert.equal(b.blocked(), false, 'network error: no back-off')
const waits = []
for (let i = 0; i < 7; i += 1) { b.fail({ status: 500 }); waits.push(b.info().until - t) }
assert.deepEqual(waits, [30000, 60000, 120000, 240000, 480000, 900000, 900000])
b.ok()
assert.equal(b.blocked(), false)

// Toast no longer blames the laptop
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
assert.doesNotMatch(app, /belum sempat dikongsi ke semua device\. Buka/, 'sync failure toast does not tell Michelle to reopen the laptop')

console.log('PASS: KV quota fix — files download only when missing/changed, no re-upload on read failure, one KV read per photo, back-off on server errors.')
