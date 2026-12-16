// Shared Files Hub: laptop folders appear on an empty phone. Item-by-item merge,
// tombstones, empty devices cannot wipe folders, Worker KV + blob photos.
import assert from 'node:assert/strict'
import worker from '../worker/github-save/src/index.js'
import { SHARED_FILES_KEY } from '../worker/github-save/src/filesStore.js'
import { mergeFilesChanges, sanitizeFilesItem, filesCanon } from '../src/lib/filesShared.js'
import { createFilesSync, UNSUPPORTED_RETRY_MS } from '../src/lib/filesSync.js'

const folder = (id, name, extra = {}) => ({ id, kind: 'folder', name, parentId: '', createdAt: '2026-12-16T00:00:00.000Z', ...extra })
const file = (id, name, extra = {}) => ({ id, kind: 'file', name, parentId: extra.parentId || '', createdAt: '2026-12-16T00:00:00.000Z', mimeType: 'image/webp', bytes: 12, ...extra })
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

let m = mergeFilesChanges(null, [{ id: 'folder-a', updatedAt: 10, item: folder('folder-a', 'Agensi Kerajaan Negeri') }], 1000)
assert.equal(m.accepted, 1)
m = mergeFilesChanges(m.doc, [{ id: 'folder-a', updatedAt: 5, item: folder('folder-a', 'older') }], 1000)
assert.equal(m.accepted, 0, 'older folder rename loses')
assert.equal(m.doc.items['folder-a'].item.name, 'Agensi Kerajaan Negeri')
m = mergeFilesChanges(m.doc, [{ id: 'folder-a', updatedAt: 20, deleted: true }], 1000)
m = mergeFilesChanges(m.doc, [{ id: 'folder-a', updatedAt: 1, item: folder('folder-a', 'Agensi Kerajaan Negeri') }], 1000)
assert.equal(m.doc.items['folder-a'].deleted, true, 'a joining phone cannot bring back a deleted folder')
assert.equal(sanitizeFilesItem({ id: 'x', kind: 'folder', name: '  Bangkit SE TRX  ' }).name, 'Bangkit SE TRX')
assert.equal(filesCanon(folder('a', 'A')), filesCanon({ ...folder('a', 'A'), extra: true }))
assert.equal(sanitizeFilesItem({ id: 'n', kind: 'folder', name: '' }), null)

const kvData = new Map()
const kvMeta = new Map()
const kv = {
  async get(key, type) {
    const value = kvData.get(key)
    if (value == null) return null
    const kind = typeof type === 'string' ? type : type?.type
    if (kind === 'json') return JSON.parse(value)
    return value
  },
  async put(key, value, options) {
    kvData.set(key, value)
    if (options?.metadata) kvMeta.set(key, options.metadata)
  },
  async getWithMetadata(key) {
    const value = kvData.get(key)
    if (value == null) return { value: null, metadata: null }
    return { value, metadata: kvMeta.get(key) || null }
  },
}
const env = { WORKSPACE_KEY: 'test-key', REMINDERS_KV: kv }
const ORIGIN = 'https://brutti-team.github.io'
let networkUp = true
const fetchImpl = async (url, init = {}) => {
  if (!networkUp) throw new TypeError('Failed to fetch')
  const headers = { Origin: ORIGIN, ...(init.headers || {}) }
  return worker.fetch(new Request(url, { method: init.method || 'GET', headers, body: init.body }), env)
}

assert.equal((await worker.fetch(new Request('https://w.example/v1/data/files', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'wrong' } }), env)).status, 401)
assert.equal((await worker.fetch(new Request('https://w.example/v1/data/files', { headers: { Origin: 'https://evil.example', 'X-Brutti-Workspace-Key': 'test-key' } }), env)).status, 403)
const empty = await (await worker.fetch(new Request('https://w.example/v1/data/files', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)).json()
assert.equal(empty.exists, false)
assert.equal(kvData.has(SHARED_FILES_KEY), false, 'a read never creates the shared files doc')

let clock = Date.parse('2026-12-16T00:40:00Z')
function device(name, items = [], blobs = {}) {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  const dev = { name, items, blobs }
  const applyList = ({ server, pending }) => {
    const out = []
    const used = new Set()
    for (const row of dev.items) {
      const id = row.id
      if (pending[id]) { if (!pending[id].deleted) { out.push(row); used.add(id) } continue }
      const entry = server.get(id)
      if (entry && !entry.deleted && entry.item) { out.push(entry.item); used.add(id) }
    }
    for (const [id, entry] of server) {
      if (used.has(id) || entry.deleted || !entry.item || pending[id]?.deleted) continue
      out.push(entry.item)
    }
    dev.items = out
  }
  dev.sync = createFilesSync({
    storage,
    fetchImpl,
    settings: () => ({ url: 'https://w.example', key: 'test-key' }),
    now: () => clock,
    online: () => networkUp,
    readBlob: async (id) => dev.blobs[id] || '',
  })
  dev.sync.setHooks({
    getItems: () => dev.items,
    applyShared: async (payload) => applyList(payload),
    readBlob: async (id) => dev.blobs[id] || '',
  })
  dev.edit = (fn) => { dev.items = fn(dev.items); clock += 1000; return dev.sync.noteLocalChange(dev.items) }
  dev.names = () => dev.items.filter((row) => row.kind === 'folder').map((row) => row.name).sort()
  return dev
}

const laptop = device('laptop', [
  folder('folder-agensi', 'Agensi Kerajaan Negeri'),
  folder('folder-bangkit', 'Bangkit SE TRX'),
  folder('folder-star', 'Star Awards'),
  file('file-1', 'cover.webp', { parentId: 'folder-agensi' }),
], { 'file-1': PNG })
const phone = device('phone', [])

let r = await laptop.sync.sync()
assert.equal(r.applied, true)
assert.deepEqual(laptop.names(), ['Agensi Kerajaan Negeri', 'Bangkit SE TRX', 'Star Awards'])
r = await phone.sync.sync()
assert.deepEqual(phone.names(), ['Agensi Kerajaan Negeri', 'Bangkit SE TRX', 'Star Awards'], 'empty phone gets the laptop folders')
assert.equal(phone.items.some((row) => row.id === 'file-1'), true, 'file metadata travels with the folder')

const blobRes = await worker.fetch(new Request('https://w.example/v1/data/files/blob/file-1', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)
assert.equal(blobRes.status, 200)
assert.ok((await blobRes.arrayBuffer()).byteLength > 0, 'photo bytes are on the shared copy')

phone.edit((list) => list.map((row) => (row.id === 'folder-bangkit' ? { ...row, name: 'Bangkit SE TRX 2026' } : row)))
await phone.sync.sync()
await laptop.sync.sync()
assert.ok(laptop.names().includes('Bangkit SE TRX 2026'), 'phone rename shows on laptop')

const tablet = device('tablet', [])
await tablet.sync.sync()
assert.equal(tablet.names().length, 3, 'a later empty device still receives every folder')

const raw = String(kvData.get(SHARED_FILES_KEY) || '')
assert.doesNotMatch(raw, /data:image/, 'photo bytes stay in blob keys, not the files JSON')

assert.equal((await worker.fetch(new Request('https://w.example/v1/data/missing', { method: 'GET', headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)).status, 405)

const ghost = device('ghost', [folder('folder-ghost', 'Ghost')])
const ghostFetch = async (url, init = {}) => {
  if (String(url).includes('/v1/data/files') && !String(url).includes('/blob/')) {
    return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
  }
  return fetchImpl(url, init)
}
ghost.sync = createFilesSync({
  storage: { getItem: () => null, setItem() {}, removeItem() {} },
  fetchImpl: ghostFetch,
  settings: () => ({ url: 'https://w.example', key: 'test-key' }),
  now: () => clock + UNSUPPORTED_RETRY_MS + 1,
})
ghost.sync.setHooks({ getItems: () => ghost.items, applyShared: async () => {} })
const skipped = await ghost.sync.sync()
assert.equal(skipped.skipped, 'unsupported')

const methodGhost = device('method-ghost', [folder('folder-ghost-2', 'Ghost 2')])
const methodFetch = async (url, init = {}) => {
  if (String(url).includes('/v1/data/files') && !String(url).includes('/blob/')) {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), { status: 405, headers: { 'Content-Type': 'application/json' } })
  }
  return fetchImpl(url, init)
}
methodGhost.sync = createFilesSync({
  storage: { getItem: () => null, setItem() {}, removeItem() {} },
  fetchImpl: methodFetch,
  settings: () => ({ url: 'https://w.example', key: 'test-key' }),
  now: () => clock + UNSUPPORTED_RETRY_MS + 1,
})
methodGhost.sync.setHooks({ getItems: () => methodGhost.items, applyShared: async () => {} })
assert.equal((await methodGhost.sync.sync()).skipped, 'unsupported')

console.log('PASS: Files Hub syncs folders between laptop and phone.')
