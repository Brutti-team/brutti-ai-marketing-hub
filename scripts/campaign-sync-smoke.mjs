// Shared Marketing Tools campaigns: laptop Notes / Checklist / Picture appear
// on an empty phone. Item-by-item merge, tombstones, Worker KV + blob photos.
import assert from 'node:assert/strict'
import worker from '../worker/github-save/src/index.js'
import { SHARED_CAMPAIGNS_KEY } from '../worker/github-save/src/campaignsStore.js'
import { coverBlobId, mergeCampaignChanges, sanitizeCampaignItem, campaignCanon } from '../src/lib/campaignShared.js'
import { createCampaignSync, UNSUPPORTED_RETRY_MS } from '../src/lib/campaignSync.js'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const jay = (extra = {}) => ({
  id: 'mt-jay',
  name: 'Jay Tamjit Sukod Desk',
  tool: 'KOL',
  brand: 'Brutti',
  location: '',
  startDate: '2026-12-10',
  endDate: '2026-12-20',
  cost: 0,
  costNote: '',
  status: 'Idea',
  notes: '[ ] Brief Jay on Sukod Desk\n[ ] Shoot at KKIP showroom\n[x] Post TikTok cut',
  kolName: 'Jay Tamjit',
  collab: 'product review',
  place: 'KKIP, Kota Kinabalu',
  extraImageIds: [{ id: 'img-jay-2', name: 'kkip.jpg' }],
  imageUrl: PNG,
  ...extra,
})

let m = mergeCampaignChanges(null, [{ id: 'mt-jay', updatedAt: 10, item: jay() }], 1000)
assert.equal(m.accepted, 1)
assert.equal(m.doc.items['mt-jay'].item.kolName, 'Jay Tamjit')
assert.equal(m.doc.items['mt-jay'].item.coverBlob, true)
assert.equal(m.doc.items['mt-jay'].item.imageUrl, '', 'data URLs stay out of the shared JSON')
assert.match(m.doc.items['mt-jay'].item.notes, /Brief Jay/)
m = mergeCampaignChanges(m.doc, [{ id: 'mt-jay', updatedAt: 5, item: jay({ notes: 'older' }) }], 1000)
assert.equal(m.accepted, 0, 'older notes lose')
m = mergeCampaignChanges(m.doc, [{ id: 'mt-jay', updatedAt: 20, deleted: true }], 1000)
m = mergeCampaignChanges(m.doc, [{ id: 'mt-jay', updatedAt: 1, item: jay() }], 1000)
assert.equal(m.doc.items['mt-jay'].deleted, true, 'a joining phone cannot bring back a deleted campaign')
assert.equal(sanitizeCampaignItem({ id: 'x', tool: 'KOL', name: '' }), null)
assert.equal(campaignCanon(jay()), campaignCanon({ ...jay(), extra: true }))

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

assert.equal((await worker.fetch(new Request('https://w.example/v1/data/campaigns', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'wrong' } }), env)).status, 401)
assert.equal((await worker.fetch(new Request('https://w.example/v1/data/campaigns', { headers: { Origin: 'https://evil.example', 'X-Brutti-Workspace-Key': 'test-key' } }), env)).status, 403)
const empty = await (await worker.fetch(new Request('https://w.example/v1/data/campaigns', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)).json()
assert.equal(empty.exists, false)
assert.equal(kvData.has(SHARED_CAMPAIGNS_KEY), false, 'a read never creates the shared campaigns doc')

let clock = Date.parse('2026-12-16T08:00:00Z')
function device(name, items = [], photos = {}) {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  const dev = { name, items, photos }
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
  dev.sync = createCampaignSync({
    storage,
    fetchImpl,
    settings: () => ({ url: 'https://w.example', key: 'test-key' }),
    now: () => clock,
    online: () => networkUp,
    readPhotos: async (item) => {
      const rows = []
      if (dev.photos[coverBlobId(item.id)]) rows.push({ id: coverBlobId(item.id), photo: dev.photos[coverBlobId(item.id)] })
      for (const extra of item.extraImageIds || []) {
        if (dev.photos[extra.id]) rows.push({ id: extra.id, photo: dev.photos[extra.id] })
      }
      return rows
    },
  })
  dev.sync.setHooks({
    getItems: () => dev.items,
    applyShared: async (payload) => applyList(payload),
    readPhotos: async (item) => {
      const rows = []
      if (dev.photos[coverBlobId(item.id)]) rows.push({ id: coverBlobId(item.id), photo: dev.photos[coverBlobId(item.id)] })
      for (const extra of item.extraImageIds || []) {
        if (dev.photos[extra.id]) rows.push({ id: extra.id, photo: dev.photos[extra.id] })
      }
      return rows
    },
  })
  dev.edit = (fn) => { dev.items = fn(dev.items); clock += 1000; return dev.sync.noteLocalChange(dev.items) }
  return dev
}

const laptop = device('laptop', [jay()], { [coverBlobId('mt-jay')]: PNG, 'img-jay-2': PNG })
const phone = device('phone', [])

let r = await laptop.sync.sync()
assert.equal(r.applied, true)
r = await phone.sync.sync()
assert.equal(phone.items.length, 1, 'empty phone gets the laptop KOL campaign')
assert.equal(phone.items[0].kolName, 'Jay Tamjit')
assert.match(phone.items[0].notes, /Shoot at KKIP/)
assert.equal(phone.items[0].extraImageIds[0].id, 'img-jay-2')

const coverRes = await worker.fetch(new Request(`https://w.example/v1/data/campaigns/blob/${encodeURIComponent(coverBlobId('mt-jay'))}`, { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)
assert.equal(coverRes.status, 200)
assert.ok((await coverRes.arrayBuffer()).byteLength > 0, 'cover photo bytes are on the shared copy')
const extraRes = await worker.fetch(new Request('https://w.example/v1/data/campaigns/blob/img-jay-2', { headers: { Origin: ORIGIN, 'X-Brutti-Workspace-Key': 'test-key' } }), env)
assert.equal(extraRes.status, 200)

phone.edit((list) => list.map((row) => (row.id === 'mt-jay' ? { ...row, notes: '[x] Brief Jay on Sukod Desk\n[x] Shoot at KKIP showroom\n[x] Post TikTok cut' } : row)))
await phone.sync.sync()
await laptop.sync.sync()
assert.match(laptop.items[0].notes, /\[x\] Brief Jay/, 'phone checklist ticks show on laptop')

const tablet = device('tablet', [])
await tablet.sync.sync()
assert.equal(tablet.items[0].kolName, 'Jay Tamjit', 'a later empty device still receives the campaign')

const raw = String(kvData.get(SHARED_CAMPAIGNS_KEY) || '')
assert.doesNotMatch(raw, /data:image/, 'photo bytes stay in blob keys, not the campaigns JSON')

const ghostFetch = async (url, init = {}) => {
  if (String(url).includes('/v1/data/campaigns') && !String(url).includes('/blob/')) {
    return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
  }
  return fetchImpl(url, init)
}
const ghost = device('ghost', [jay({ id: 'mt-ghost', name: 'Ghost' })])
ghost.sync = createCampaignSync({
  storage: { getItem: () => null, setItem() {}, removeItem() {} },
  fetchImpl: ghostFetch,
  settings: () => ({ url: 'https://w.example', key: 'test-key' }),
  now: () => clock + UNSUPPORTED_RETRY_MS + 1,
})
ghost.sync.setHooks({ getItems: () => ghost.items, applyShared: async () => {} })
assert.equal((await ghost.sync.sync()).skipped, 'unsupported')

console.log('PASS: KOL campaign Notes, Checklist, and Picture sync between laptop and phone.')
