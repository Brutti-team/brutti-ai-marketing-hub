import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { sendAllEditsToGithub, writeGithubSaveSettings, githubSaveQueueLength, queueGithubProductSave, flushGithubSaveQueue, getGithubSyncStatus, notifyGithubSaveResult, PRODUCT_RECEIPTS_KEY, DROPPED_JOBS_KEY, QUEUE_KEY, discardParkedGalleryJobs } from '../src/lib/githubAutosave.js'
import worker from '../worker/github-save/src/index.js'
import { createIndexedDBFixture } from './github-idb-fixture.mjs'
import { updateGithubQueue, updateProductDraft } from '../src/lib/githubSaveStorage.js'

const storage = new Map()
const indexedDB = createIndexedDBFixture()
let quotaFull = false
globalThis.window = {
  indexedDB,
  localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => { if (quotaFull) throw new Error('localStorage quota exceeded'); storage.set(key, value) }, removeItem: (key) => storage.delete(key) },
  setTimeout, clearTimeout, dispatchEvent() {},
}
const calls = []
let status = 200
let data = { ok: true }
globalThis.fetch = async (url, options) => {
  calls.push({ url, body: JSON.parse(options.body), key: options.headers['X-Brutti-Workspace-Key'] })
  return new Response(JSON.stringify(data), { status })
}
assert.equal((await sendAllEditsToGithub()).ok, false)
assert.equal(calls.length, 0)
writeGithubSaveSettings({ url: 'https://worker.example', key: 'test-key' })
let result = await sendAllEditsToGithub()
assert.equal(result.verified, true)
assert.equal(calls.at(-1).url, 'https://worker.example/v1/sync')
assert.deepEqual(calls.at(-1).body, { products: [], deletedIds: [], photos: [] })
status = 401
result = await sendAllEditsToGithub({ products: [{ id: 'BR-001', name: 'Test', price: 99 }] })
assert.equal(result.ok, false)
assert.match(result.error.message, /key is incorrect/)
assert.equal(githubSaveQueueLength(), 1)
assert.equal(calls.at(-1).body.product.price, undefined)
status = 200
data = {}
assert.equal((await flushGithubSaveQueue()).ok, false)
assert.equal(githubSaveQueueLength(), 1)
data = { ok: true }
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.equal(githubSaveQueueLength(), 0)
let release
const posted = []
globalThis.fetch = async (_url, options) => {
  posted.push(JSON.parse(options.body).product.name)
  if (posted.length === 1) await new Promise((resolve) => { release = resolve })
  return new Response(JSON.stringify({ ok: true }))
}
const first = queueGithubProductSave({ id: 'BR-002', name: 'Old' })
for (let attempt = 0; !release && attempt < 200; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 5))
assert.ok(release, 'First request should start')
await queueGithubProductSave({ id: 'BR-002', name: 'New' }, { flush: false })
const second = flushGithubSaveQueue()
release()
assert.equal((await first).ok, true)
assert.equal((await second).ok, true)
assert.deepEqual(posted, ['Old', 'New'])
assert.equal(githubSaveQueueLength(), 0)
const settingsUi = readFileSync(new URL('../src/GithubSaveSettings.jsx', import.meta.url), 'utf8')
assert.match(settingsUi, /verified \? 'Saved' : 'Save & Sync to GitHub'/)
assert.match(settingsUi, /useState\(\(\) => isGithubAutosaveActive\(\)\)/)
assert.match(settingsUi, /isGithubAutosaveActive\(\)/)
assert.match(settingsUi, /setVerified\(true\)/)
assert.match(settingsUi, /result\.parkedWaiting/)
assert.match(settingsUi, /clearParkedIfWaiting: true/)
assert.match(settingsUi, /result\.parkedCleared/)
const appUi = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
assert.match(appUi, /clearParkedIfWaiting: true/)
assert.match(appUi, /result\.parkedCleared/)
assert.match(appUi, /Tap to set aside queued photos on this device/)
console.log('PASS: GitHub save connection, failures, privacy and queue retry.')

// Replay a pre-existing browser job through the real Worker with a GitHub
// Contents API fixture. The JPEGs contain bytes that are invalid UTF-8.
const env = { GITHUB_OWNER: 'test', GITHUB_REPO: 'data', GITHUB_TOKEN: 'fixture', WORKSPACE_KEY: 'test-key' }
const files = new Map()
const writes = []
function setFile(path, bytes) {
  const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
  files.set(path, { sha, encoding: 'base64', content: bytes.toString('base64') })
}
const manifestPath = 'products.json'
const coverPath = 'images/products/BR-130.jpg'
const extraPath = 'images/products/BR-130-2.jpg'
const original = { count: 1, products: [{ id: 'BR-130', name: 'Panel', notes: 'Original', imageUrl: 'cover.jpg' }] }
setFile(manifestPath, Buffer.from(JSON.stringify(original)))
setFile(coverPath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
const jpeg = Buffer.from([0xff, 0xd8, 0xe1, 0xff, 0xd9])
const dataUrl = 'data:image/jpeg;base64,' + jpeg.toString('base64')
const legacyJob = {
  type: 'upsert', id: 'BR-130', product: { id: 'BR-130', name: 'Panel', notes: 'Baharu 🌿', imageUrl: 'cover.jpg' },
  photos: [{ slot: 1, dataUrl }, { slot: 2, dataUrl }], queuedAt: 1,
}
let failPhoto = true
let readsOfManifestBlob = 0
globalThis.fetch = async (url, options = {}) => {
  const target = new URL(url)
  if (target.origin === 'https://worker.example') return worker.fetch(new Request(url, options), env)
  assert.equal(target.origin, 'https://api.github.com')
  const prefix = '/repos/test/data/'
  assert.ok(target.pathname.startsWith(prefix))
  const resource = target.pathname.slice(prefix.length)
  if (resource.startsWith('git/blobs/')) {
    assert.equal(resource, 'git/blobs/' + files.get(manifestPath).sha)
    readsOfManifestBlob++
    return Response.json(files.get(manifestPath))
  }
  assert.ok(resource.startsWith('contents/'))
  const path = resource.slice('contents/'.length)
  const current = files.get(path)
  if (options.method !== 'PUT') {
    if (!current) return Response.json({ message: 'Not found' }, { status: 404 })
    if (path === manifestPath) return Response.json({ sha: current.sha, encoding: 'none', content: '' })
    return Response.json(current)
  }
  if (failPhoto && path === extraPath) return Response.json({ message: 'Upload interrupted' }, { status: 403 })
  const put = JSON.parse(options.body)
  assert.equal(put.sha, current?.sha)
  setFile(path, Buffer.from(put.content, 'base64'))
  writes.push(path)
  return Response.json({ content: { path } })
}
storage.set(QUEUE_KEY, JSON.stringify([legacyJob]))
indexedDB.failNextWrite()
assert.equal((await flushGithubSaveQueue()).ok, false)
assert.ok(storage.has(QUEUE_KEY), 'Legacy source must survive a failed migration')
assert.equal((await updateGithubQueue()).length, 1)
assert.equal(storage.has(QUEUE_KEY), false)
assert.ok(indexedDB.records.get(QUEUE_KEY).value[0].photos[0].blob instanceof Blob)
const originalSha = files.get(manifestPath).sha
assert.equal((await flushGithubSaveQueue()).ok, false)
assert.equal(githubSaveQueueLength(), 1)
assert.equal(files.get(manifestPath).sha, originalSha)
assert.deepEqual(writes, [coverPath])
failPhoto = false
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.equal(githubSaveQueueLength(), 0)
assert.deepEqual(writes, [coverPath, extraPath, manifestPath])
assert.ok(readsOfManifestBlob > 0)
const published = JSON.parse(Buffer.from(files.get(manifestPath).content, 'base64').toString('utf8')).products[0]
assert.equal(published.notes, 'Baharu 🌿')
assert.equal(published.imageUrl, coverPath)
assert.deepEqual(published.extraImageUrls, [extraPath])
assert.deepEqual(Buffer.from(files.get(coverPath).content, 'base64'), jpeg)
// A lost acknowledgement can cause the same edit to be delivered again.
storage.set(QUEUE_KEY, JSON.stringify([{ ...legacyJob, queueId: 'replayed-legacy-job' }]))
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.deepEqual(writes, [coverPath, extraPath, manifestPath])
console.log('PASS: queued JPEG replacement, interrupted upload, verified retry and duplicate delivery.')

// Gallery edits replace exactly the selected photos; product and remaining
// images stay intact. Keep old file bytes for recovery rather than deleting files.
const galleryFetch = globalThis.fetch
globalThis.fetch = async () => Response.json({ error: 'Not found.' }, { status: 404 })
await queueGithubProductSave({ id:'BR-130', name:'Panel', imageUrl:extraPath, extraImageUrls:[], galleryChanged:true }, { flush:false })
const unavailable = await flushGithubSaveQueue()
assert.equal(unavailable.ok, false)
assert.match(unavailable.error.message, /Worker needs the latest gallery update/)
assert.equal(githubSaveQueueLength(), 1)
globalThis.fetch = galleryFetch
assert.equal((await flushGithubSaveQueue()).flushed, 1)
const readProduct = () => JSON.parse(Buffer.from(files.get(manifestPath).content, 'base64').toString('utf8')).products.find(row => row.id === 'BR-130')
assert.equal(readProduct().imageUrl, extraPath)
assert.deepEqual(readProduct().extraImageUrls, [])
assert.ok(files.has(coverPath), 'Removed photo file remains recoverable')
assert.equal(readProduct().hidden, undefined)
const keptHash = files.get(extraPath).sha
await queueGithubProductSave({ id:'BR-130', name:'Panel', imageDataUrl:dataUrl, imageUrl:'', extraImageUrls:[extraPath], galleryChanged:true }, { flush:false })
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.notEqual(readProduct().imageUrl, coverPath)
assert.notEqual(readProduct().imageUrl, extraPath)
assert.deepEqual(readProduct().extraImageUrls, [extraPath])
assert.equal(files.get(extraPath).sha, keptHash)
await queueGithubProductSave({ id:'BR-130', name:'Panel', imageUrl:'', extraImageUrls:[], galleryChanged:true, galleryCleared:true }, { flush:false })
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.equal(readProduct().imageUrl, '')
assert.deepEqual(readProduct().extraImageUrls, [])
assert.equal(readProduct().galleryCleared, true)
assert.equal(readProduct().name, 'Panel')
console.log('PASS: exact gallery deletion, old Worker retry, cover promotion, collision-safe upload and empty gallery.')

// Protected updates keep empty fields and cannot reattach an old gallery.
const protectedBase = { id:'BR-130', name:'Panel', syncProtected:true, syncDraftRevision:'protected-1' }
await queueGithubProductSave({ ...protectedBase, material:'Plywood', dimensions:'4 ft', notes:'Old text', imageUrl:coverPath, extraImageUrls:[extraPath] }, { flush:false })
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.equal(readProduct().imageUrl, '')
await queueGithubProductSave({ ...protectedBase, syncDraftRevision:'protected-2', material:'', dimensions:'', notes:'', imageUrl:coverPath, extraImageUrls:[extraPath] }, { flush:false })
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.equal(readProduct().material, '')
assert.equal(readProduct().dimensions, '')
assert.equal(readProduct().notes, '')
assert.equal(readProduct().imageUrl, '')
assert.deepEqual(readProduct().extraImageUrls, [])
// A stale pending photo change is archived locally, but other saves go through.
await queueGithubProductSave({ ...protectedBase, syncDraftRevision:'stale-gallery', galleryChanged:true, syncBaseGallery:{cover:coverPath,extras:[]}, imageUrl:coverPath, extraImageUrls:[extraPath] }, { flush:false })
await queueGithubProductSave({ id:'BR-132',name:'Independent product',syncProtected:true,syncDraftRevision:'independent' }, { flush:false })
const partial = await flushGithubSaveQueue()
assert.equal(partial.ok,true)
assert.equal(partial.needsReview,undefined)
assert.equal(partial.flushed,1)
assert.equal(partial.remaining,0)
assert.ok(partial.archivedParked >= 1)
assert.equal(readProduct().imageUrl,'')
assert.equal(githubSaveQueueLength(),0)
assert.notEqual(getGithubSyncStatus().phase, 'error')
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).reason, 'auto-archived-gallery-conflict')
// A later intended edit can still be saved after the old conflict was set aside.
await queueGithubProductSave({ ...protectedBase, syncDraftRevision:'reviewed', galleryChanged:true, syncBaseGallery:{cover:'',extras:[]}, imageUrl:'', extraImageUrls:[], imageDataUrl:dataUrl }, { flush:false })
assert.equal((await flushGithubSaveQueue()).flushed,1)
assert.ok(readProduct().imageUrl)
assert.equal(readProduct().galleryCleared,false)
assert.equal(githubSaveQueueLength(),0)
console.log('PASS: empty fields, protected gallery updates and independent queue retries.')

// localStorage quota must no longer prevent queued changes or local drafts.
const draftKey = 'brutti-product-references-v1'
storage.set(draftKey, JSON.stringify([{ id: 'BR-130', price: 'RM 123', imageDataUrl: dataUrl }]))
quotaFull = true
const migratedDraft = await updateProductDraft(draftKey, [])
assert.equal(migratedDraft[0].price, 'RM 123')
assert.equal(storage.has(draftKey), false)
await updateProductDraft(draftKey, [], (rows) => [...rows, { id: 'BR-131', name: 'New' }])
assert.equal((await updateProductDraft(draftKey, [])).length, 2)
indexedDB.failNextWrite()
await assert.rejects(updateProductDraft(draftKey, [], () => []), /quota failure/)
assert.equal((await updateProductDraft(draftKey, [])).length, 2)
const bigPhoto = 'data:image/jpeg;base64,' + Buffer.alloc(1_500_000, 0xab).toString('base64')
await queueGithubProductSave({ id: 'BR-131', name: 'Large photo', imageDataUrl: bigPhoto, price: 'private' }, { flush: false })
const pending = await updateGithubQueue()
assert.equal(pending.length, 1)
assert.equal(pending[0].photos[0].blob.size, 1_500_000)
assert.equal(pending[0].photos[0].dataUrl, undefined)
assert.equal(pending[0].product.price, undefined)
const reloaded = await import('../src/lib/githubAutosave.js?reload-test')
await reloaded.refreshGithubSaveQueue()
assert.equal(reloaded.githubSaveQueueLength(), 1)
globalThis.fetch = async (_url, options) => {
  const body = JSON.parse(options.body)
  assert.equal(body.photos[0].dataUrl, bigPhoto)
  return new Response(JSON.stringify({ ok: true }))
}
assert.equal((await reloaded.flushGithubSaveQueue()).flushed, 1)
assert.equal((await updateGithubQueue()).length, 0)
console.log('PASS: legacy migration, quota failure safety, private drafts, binary photo queue and reload.')


quotaFull = false
const catalogProducts = [
  { id: 'BR-039', name: 'Tomodon', imageUrl: 'images/products/BR-039.jpg', extraImageUrls: ['images/products/BR-039-2.jpg'] },
  { id: 'BR-101', name: 'Slim Kiosk', imageUrl: 'images/products/BR-101.jpg', extraImageUrls: [] },
]
function conflictResponse() {
  return new Response(JSON.stringify({ error: 'Gallery changed since this edit.', code: 'GALLERY_CONFLICT' }), { status: 409 })
}
function stubFetch({ catalog = catalogProducts, worker } = {}) {
  globalThis.fetch = async (url, options) => {
    if (String(url).includes('products.json')) return new Response(JSON.stringify({ products: catalog }), { status: 200 })
    if (worker) return worker(url, options)
    return conflictResponse()
  }
}

await updateGithubQueue(() => [])
stubFetch({ catalog: catalogProducts })
await queueGithubProductSave({
  id: 'BR-039',
  name: 'Tomodon',
  imageUrl: 'images/products/BR-039.jpg',
  extraImageUrls: ['images/products/BR-039-2.jpg'],
  syncProtected: true,
  syncBaseGallery: { cover: 'images/products/old.jpg', extras: [] },
  galleryChanged: true,
  price: 'private',
}, { flush: false })
let conflictResult = await flushGithubSaveQueue()
assert.equal(conflictResult.ok, true)
assert.equal(conflictResult.needsReview, undefined)
assert.equal(conflictResult.flushed ?? 0, 0)
assert.equal(githubSaveQueueLength(), 0)
assert.equal(getGithubSyncStatus().phase !== 'error', true)

await updateGithubQueue(() => [])
stubFetch({
  catalog: [{ id: 'BR-101', name: 'Slim Kiosk', imageUrl: 'images/products/BR-101-new.jpg', extraImageUrls: [] }],
})
await queueGithubProductSave({
  id: 'BR-101',
  name: 'Slim Kiosk',
  imageUrl: 'images/products/BR-101-old.jpg',
  extraImageUrls: [],
  syncProtected: true,
  syncBaseGallery: { cover: 'images/products/BR-101.jpg', extras: [] },
  galleryChanged: true,
}, { flush: false })
conflictResult = await flushGithubSaveQueue()
assert.equal(conflictResult.ok, true)
assert.equal(conflictResult.needsReview, undefined)
assert.equal(githubSaveQueueLength(), 0)
assert.ok(conflictResult.archivedParked >= 1)
assert.equal(getGithubSyncStatus().parked, 0)
assert.notEqual(getGithubSyncStatus().phase, 'error')
const toasts = []
notifyGithubSaveResult((message) => toasts.push(message), conflictResult)
assert.equal(toasts[0], 'GitHub connected. No edits waiting.')
assert.doesNotMatch(toasts[0], /Open the latest product|save again|set aside/)
const archivedSlim = await updateProductDraft(DROPPED_JOBS_KEY, [])
assert.equal(archivedSlim.at(-1).reason, 'auto-archived-gallery-conflict')
assert.equal(archivedSlim.at(-1).job.product.name, 'Slim Kiosk')
assert.equal(archivedSlim.at(-1).job.protectedUpdate, true)

// If the catalog already has those photos, a retry still drops the job as stale
// (or finds nothing left after the auto-archive above).
stubFetch({
  catalog: [{ id: 'BR-101', name: 'Slim Kiosk', imageUrl: 'images/products/BR-101-old.jpg', extraImageUrls: [] }],
})
conflictResult = await flushGithubSaveQueue()
assert.equal(conflictResult.ok, true)
assert.equal(conflictResult.needsReview, undefined)
assert.equal(githubSaveQueueLength(), 0)
assert.notEqual(getGithubSyncStatus().phase, 'error')

// A migration duplicate 409 is dropped even when the photos still differ.
await updateGithubQueue(() => [])
storage.delete('brutti-local-draft-migration-v1')
stubFetch({
  catalog: [{ id: 'BR-090', name: 'Custom Kiosk with Frame', imageUrl: 'images/products/BR-090.jpg', extraImageUrls: [] }],
})
await queueGithubProductSave({
  id: 'reference-frame',
  name: 'Custom Kiosk with Frame',
  imageUrl: 'images/products/draft-frame.jpg',
  extraImageUrls: [],
  syncProtected: true,
  syncBaseGallery: { cover: '', extras: [] },
  galleryChanged: true,
}, { flush: false, migration: true })
conflictResult = await flushGithubSaveQueue()
assert.equal(conflictResult.ok, true)
assert.equal(githubSaveQueueLength(), 0)
assert.equal(JSON.parse(storage.get('brutti-local-draft-migration-v1') || '{}')['reference-frame'].status, 'skipped-duplicate')
assert.notEqual(getGithubSyncStatus().phase, 'error')

console.log('PASS: gallery conflicts auto-archive parked photo edits, drop stale or migration jobs, and never overwrite GitHub.')


// A parked photo edit stored under an older local id must clear once the same
// product (spelled differently) was saved successfully afterwards.
await updateGithubQueue(() => [])
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [])
stubFetch({ catalog: [{ id: 'BR-285', name: 'Custom Kiosk with LED light', imageUrl: 'images/products/BR-285-new.jpg', extraImageUrls: [] }] })
const staleJob = {
  type: 'upsert', id: 'reference-111', product: { id: 'reference-111', name: 'Custom Kiosk with Led light' }, draftRevision: 'rev-old',
  protectedUpdate: true, baseGallery: { cover: '', extras: [] }, gallery: { cover: 'images/products/BR-285-old.jpg', extras: [] },
  galleryConflict: true, photos: [], queuedAt: 1000, queueId: 'stale-ref-job',
}
await updateGithubQueue(() => [staleJob])
// Older receipt (before the stale edit) must not drop it.
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [{ localId: 'BR-285', id: 'BR-285', name: 'Custom Kiosk with LED light', type: 'upsert', acknowledgedAt: 500 }])
// An older receipt must not classify this as superseded, but the parked job
// is still auto-archived so Pending cannot stay stuck. GitHub is not written.
const workerWrites = []
const catalogFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  if (String(url).includes('products.json')) return catalogFetch(url, options)
  workerWrites.push(String(url))
  return catalogFetch(url, options)
}
let kept = await flushGithubSaveQueue()
assert.equal(kept.needsReview, undefined)
assert.equal(githubSaveQueueLength(), 0)
assert.ok(kept.archivedParked >= 1)
assert.equal(workerWrites.length, 0)
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).reason, 'auto-archived-gallery-conflict')
globalThis.fetch = catalogFetch
// A newer successful save of the same product still supersedes a parked job,
// with a recoverable archive, when the job is still in the queue at flush time.
await updateGithubQueue(() => [staleJob])
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [{ localId: 'BR-285', id: 'BR-285', name: 'Custom Kiosk with LED light', type: 'upsert', acknowledgedAt: 5000 }])
const cleared = await flushGithubSaveQueue()
assert.equal(cleared.ok, true)
assert.equal(cleared.needsReview, undefined)
assert.equal(githubSaveQueueLength(), 0)
assert.notEqual(getGithubSyncStatus().phase, 'error')
const archived = await updateProductDraft(DROPPED_JOBS_KEY, [])
assert.equal(archived.at(-1).reason, 'superseded-by-newer-save')
assert.equal(archived.at(-1).job.queueId, 'stale-ref-job')
// A different product with a newer receipt does not drop it.
await updateGithubQueue(() => [staleJob])
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [{ localId: 'BR-001', id: 'BR-001', name: 'Other Panel', type: 'upsert', acknowledgedAt: 5000 }])
stubFetch({ catalog: [{ id: 'BR-285', name: 'Custom Kiosk with LED light', imageUrl: 'images/products/BR-285-new.jpg', extraImageUrls: [] }] })
kept = await flushGithubSaveQueue()
assert.equal(kept.needsReview, undefined)
assert.equal(githubSaveQueueLength(), 0)
assert.ok(kept.archivedParked >= 1)
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).reason, 'auto-archived-gallery-conflict')
await updateGithubQueue(() => [])
console.log('PASS: a stuck photo edit under an old local id clears after a newer save of the same product, and is archived.')

// Ice Cream Kiosk case: the product was renamed after the conflict, so the parked
// job's name no longer exists on GitHub. It must self-clear (archived), not strand a card.
const renamedJob = {
  type: 'upsert', id: 'reference-222', product: { id: 'reference-222', name: 'Ice Cream Kiosk' }, draftRevision: 'rev-ice',
  protectedUpdate: true, baseGallery: { cover: '', extras: [] }, gallery: { cover: 'images/products/ice-old.jpg', extras: [] },
  galleryConflict: true, photos: [], queuedAt: 1000, queueId: 'renamed-ref-job',
}
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [])
stubFetch({ catalog: [{ id: 'BR-127', name: 'Ice Cream Frame', imageUrl: 'images/products/BR-127-a.jpg', extraImageUrls: [] }, { id: 'BR-285', name: 'Custom Kiosk with LED light', imageUrl: 'x.jpg', extraImageUrls: [] }] })
await updateGithubQueue(() => [renamedJob])
let orphanResult = await flushGithubSaveQueue()
assert.equal(orphanResult.needsReview, undefined)
assert.equal(githubSaveQueueLength(), 0)
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).reason, 'product-renamed-or-removed')
// If the catalog is unavailable, orphan/stale guesses are skipped. A URL-only
// parked conflict is still archived so Pending cannot stay stuck; unsaved photo
// bytes stay queued.
stubFetch({ catalog: null })
await updateGithubQueue(() => [renamedJob])
orphanResult = await flushGithubSaveQueue()
assert.equal(githubSaveQueueLength(), 0)
assert.ok(orphanResult.archivedParked >= 1)
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).reason, 'auto-archived-gallery-conflict')
// A receipt that maps the old local id to the renamed row supersedes it, even though the name differs.
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [
  { localId: 'reference-222', id: 'BR-127', name: 'Ice Cream Kiosk', type: 'upsert', acknowledgedAt: 500 },
  { localId: 'BR-127', id: 'BR-127', name: 'Ice Cream Frame', type: 'upsert', acknowledgedAt: 5000 },
])
stubFetch({ catalog: [{ id: 'BR-127', name: 'Ice Cream Frame', imageUrl: 'images/products/BR-127-a.jpg', extraImageUrls: [] }] })
orphanResult = await flushGithubSaveQueue()
assert.equal(githubSaveQueueLength(), 0)
// Auto-archive (and the leftover discard helper) drops parked jobs only,
// never a waiting normal job, and never calls GitHub for the parked edit.
const normalJob = { type: 'upsert', id: 'BR-001', product: { id: 'BR-001', name: 'Panel' }, photos: [], queuedAt: 1, queueId: 'normal-job' }
const writeCalls = []
stubFetch({
  catalog: [
    { id: 'reference-222', name: 'Ice Cream Kiosk', imageUrl: 'images/products/ice-new.jpg', extraImageUrls: [] },
    { id: 'BR-001', name: 'Panel', imageUrl: '', extraImageUrls: [] },
  ],
  worker: async (url) => {
    writeCalls.push(String(url))
    return new Response(JSON.stringify({ ok: true, id: 'BR-001', protectedUpdate: true }), { status: 200 })
  },
})
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [])
await updateGithubQueue(() => [renamedJob, normalJob])
assert.deepEqual(await discardParkedGalleryJobs({ queueIds: ['nope'] }), { discarded: 0 })
assert.deepEqual(await discardParkedGalleryJobs(), { discarded: 1 })
assert.equal(githubSaveQueueLength(), 1)
assert.equal((await updateGithubQueue()).at(0).queueId, 'normal-job')
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).reason, 'discarded-by-user')
assert.equal(getGithubSyncStatus().parked, 0)
// Flushing a URL-only parked job beside a valid job archives the parked one
// automatically and still sends the valid save.
await updateGithubQueue(() => [renamedJob, normalJob])
const mixed = await flushGithubSaveQueue()
assert.equal(mixed.ok, true)
assert.ok(mixed.archivedParked >= 1)
assert.equal(githubSaveQueueLength(), 0)
assert.equal(writeCalls.some((url) => url.includes('/v1/product')), true)
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).reason, 'auto-archived-gallery-conflict')
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).job.queueId, 'renamed-ref-job')
await updateGithubQueue(() => [])
console.log('PASS: renamed or removed products self-clear parked jobs, and parked conflicts auto-archive without touching GitHub.')

// A 409 on a save that still has photo bytes must rebase onto the latest
// GitHub gallery and retry, not auto-archive the upload.
await updateGithubQueue(() => [])
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [])
await updateProductDraft(DROPPED_JOBS_KEY, [], () => [])
const rebaseCalls = []
stubFetch({
  catalog: [{ id: 'BR-260', name: 'Bungadau', imageUrl: '', extraImageUrls: [] }],
  worker: async (_url, options) => {
    rebaseCalls.push(JSON.parse(options.body))
    if (rebaseCalls.length === 1) return conflictResponse()
    return new Response(JSON.stringify({ ok: true, id: 'BR-260', protectedUpdate: true, galleryReplaced: true, imageUrl: 'images/products/BR-260-new.jpg', extraImageUrls: [] }), { status: 200 })
  },
})
await queueGithubProductSave({
  id: 'BR-260',
  name: 'Bungadau',
  imageUrl: '',
  extraImageUrls: [],
  imageDataUrl: dataUrl,
  syncProtected: true,
  syncBaseGallery: { cover: 'images/products/old.jpg', extras: [] },
  galleryChanged: true,
}, { flush: false })
const rebaseResult = await flushGithubSaveQueue()
assert.equal(rebaseResult.ok, true)
assert.equal(rebaseResult.flushed, 1)
assert.equal(githubSaveQueueLength(), 0)
assert.equal(rebaseCalls.length, 2)
assert.deepEqual(rebaseCalls[1].baseGallery, { cover: '', extras: [] })
assert.equal(rebaseCalls[1].photos.length, 1)
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).some((row) => row.job?.product?.name === 'Bungadau'), false)
console.log('PASS: a conflicting photo upload rebases onto the latest gallery and saves.')

// Jobs that #309 auto-archived are restored once when they still have unsaved
// photo bytes (or the GitHub gallery is still empty), then retried.
await updateGithubQueue(() => [])
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [])
const droppedPhotoJob = {
  type: 'upsert', id: 'BR-253', product: { id: 'BR-253', name: 'Custom Shoe Rack Cabinet' },
  protectedUpdate: true, baseGallery: { cover: 'images/products/stale.jpg', extras: [] },
  gallery: { cover: '', extras: [] }, photos: [{ slot: 1, dataUrl }],
  galleryConflict: true, queuedAt: 1000, queueId: 'dropped-photo-job',
}
await updateProductDraft(DROPPED_JOBS_KEY, [], () => [{ archivedAt: 1, reason: 'auto-archived-gallery-conflict', job: droppedPhotoJob }])
const restoreCalls = []
stubFetch({
  catalog: [{ id: 'BR-253', name: 'Custom Shoe Rack Cabinet', imageUrl: '', extraImageUrls: [] }],
  worker: async (_url, options) => {
    restoreCalls.push(JSON.parse(options.body))
    return new Response(JSON.stringify({ ok: true, id: 'BR-253', protectedUpdate: true, galleryReplaced: true, imageUrl: 'images/products/BR-253.jpg', extraImageUrls: [] }), { status: 200 })
  },
})
const restoreResult = await flushGithubSaveQueue()
assert.equal(restoreResult.ok, true)
assert.equal(restoreResult.restored, 1)
assert.equal(restoreResult.flushed, 1)
assert.equal(githubSaveQueueLength(), 0)
assert.equal(restoreCalls.length, 1)
assert.deepEqual(restoreCalls[0].baseGallery, { cover: '', extras: [] })
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).some((row) => row.job?.queueId === 'dropped-photo-job'), false)
console.log('PASS: auto-archived unsaved photo jobs restore once and retry.')

// URL-only stale archives stay in local recovery storage and are not retried.
await updateGithubQueue(() => [])
await updateProductDraft(DROPPED_JOBS_KEY, [], () => [{
  archivedAt: 1,
  reason: 'auto-archived-gallery-conflict',
  job: {
    type: 'upsert', id: 'BR-101', product: { id: 'BR-101', name: 'Slim Kiosk', imageUrl: 'images/products/BR-101-old.jpg' },
    gallery: { cover: 'images/products/BR-101-old.jpg', extras: [] }, photos: [], galleryConflict: true, queuedAt: 1, queueId: 'stale-url-job',
  },
}])
let wroteStale = false
stubFetch({
  catalog: [{ id: 'BR-101', name: 'Slim Kiosk', imageUrl: 'images/products/BR-101-new.jpg', extraImageUrls: [] }],
  worker: async () => {
    wroteStale = true
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  },
})
const skippedRestore = await flushGithubSaveQueue()
assert.equal(skippedRestore.restored || 0, 0)
assert.equal(githubSaveQueueLength(), 0)
assert.equal(wroteStale, false)
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).job.queueId, 'stale-url-job')
console.log('PASS: URL-only stale archives are not restored or written to GitHub.')

// Unsaved photo bytes stay queued when the catalog cannot be loaded.
await updateGithubQueue(() => [{
  type: 'upsert', id: 'BR-260', product: { id: 'BR-260', name: 'Bungadau' },
  protectedUpdate: true, gallery: { cover: '', extras: [] }, photos: [{ slot: 1, dataUrl }],
  galleryConflict: true, queuedAt: 1, queueId: 'keep-payload',
}])
stubFetch({ catalog: null })
const keptPayload = await flushGithubSaveQueue()
assert.equal(githubSaveQueueLength(), 1)
assert.equal((await updateGithubQueue()).at(0).queueId, 'keep-payload')
assert.equal((await updateGithubQueue()).at(0).galleryConflict, true)
assert.equal(keptPayload.ok, false)
assert.equal(keptPayload.remaining, 1)
await updateGithubQueue(() => [])
console.log('PASS: unsaved photo bytes stay queued when the catalog is unavailable.')

// Deletes win: a later restore of an auto-archived photo must not resurrect a hidden product.
await updateGithubQueue(() => [])
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [{ localId: 'CAT-04', id: 'CAT-04', name: 'BESPOKE RACK', type: 'delete', acknowledgedAt: Date.now() }])
await updateProductDraft(DROPPED_JOBS_KEY, [], () => [{
  archivedAt: 1,
  reason: 'auto-archived-gallery-conflict',
  job: {
    type: 'upsert', id: 'CAT-04', product: { id: 'CAT-04', name: 'BESPOKE RACK' },
    protectedUpdate: true, gallery: { cover: '', extras: [] }, photos: [{ slot: 1, dataUrl }],
    galleryConflict: true, queuedAt: 1, queueId: 'resurrect-bespoke',
  },
}])
let resurrected = false
stubFetch({
  catalog: [{ id: 'CAT-04', name: 'BESPOKE RACK', hidden: true, status: 'Hidden' }],
  worker: async () => {
    resurrected = true
    return new Response(JSON.stringify({ ok: true, id: 'CAT-04', protectedUpdate: true, galleryReplaced: true }), { status: 200 })
  },
})
const noResurrect = await flushGithubSaveQueue()
assert.equal(resurrected, false)
assert.equal(noResurrect.ok, true)
assert.equal(githubSaveQueueLength(), 0)
console.log('PASS: deleted products are not restored or written back to GitHub.')

// Worker hides stay hidden when an older photo edit is retried.
const hideEnv = { GITHUB_OWNER: 'test', GITHUB_REPO: 'data', GITHUB_TOKEN: 'fixture', WORKSPACE_KEY: 'test-key' }
const hideFiles = new Map()
function setHideFile(path, bytes) {
  const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
  hideFiles.set(path, { sha, encoding: 'base64', content: bytes.toString('base64') })
}
setHideFile('products.json', Buffer.from(JSON.stringify({ count: 1, products: [{ id: 'CAT-04', name: 'BESPOKE RACK', hidden: true, status: 'Hidden' }] })))
writeGithubSaveSettings({ url: 'https://worker.example', key: 'test-key' })
globalThis.fetch = async (url, options = {}) => {
  const target = new URL(url)
  if (target.origin === 'https://worker.example') return worker.fetch(new Request(url, options), hideEnv)
  if (String(url).includes('products.json') && target.origin !== 'https://api.github.com') {
    return new Response(JSON.stringify({ products: [{ id: 'CAT-04', name: 'BESPOKE RACK', hidden: true, status: 'Hidden' }] }), { status: 200 })
  }
  const resource = target.pathname.replace('/repos/test/data/', '')
  if (resource.startsWith('git/blobs/')) return Response.json(hideFiles.get('products.json'))
  const path = resource.slice('contents/'.length)
  const current = hideFiles.get(path)
  if (options.method !== 'PUT') {
    if (!current) return Response.json({ message: 'Not found' }, { status: 404 })
    if (path === 'products.json') return Response.json({ sha: current.sha, encoding: 'none', content: '' })
    return Response.json(current)
  }
  const put = JSON.parse(options.body)
  setHideFile(path, Buffer.from(put.content, 'base64'))
  return Response.json({ content: { path } })
}
await updateGithubQueue(() => [])
await updateProductDraft(PRODUCT_RECEIPTS_KEY, [], () => [])
await queueGithubProductSave({
  id: 'CAT-04', name: 'BESPOKE RACK', imageUrl: '', extraImageUrls: [], imageDataUrl: dataUrl,
  syncProtected: true, syncBaseGallery: { cover: '', extras: [] }, galleryChanged: true,
}, { flush: false })
assert.equal((await flushGithubSaveQueue()).ok, true)
const hiddenRow = JSON.parse(Buffer.from(hideFiles.get('products.json').content, 'base64').toString()).products[0]
assert.equal(hiddenRow.hidden, true)
assert.equal(hiddenRow.status, 'Hidden')
console.log('PASS: Worker photo saves do not un-hide a deleted product.')

// Retry sync recovers from a transient Worker 503 by itself.
await updateGithubQueue(() => [])
let busyTries = 0
writeGithubSaveSettings({ url: 'https://worker.example', key: 'test-key' })
globalThis.fetch = async (url) => {
  if (String(url).includes('products.json') && !String(url).includes('worker.example')) {
    return new Response(JSON.stringify({ products: [{ id: 'BR-001', name: 'Panel', imageUrl: '', extraImageUrls: [] }] }), { status: 200 })
  }
  if (String(url).includes('/v1/product')) {
    busyTries += 1
    if (busyTries < 3) return new Response(JSON.stringify({ error: 'busy' }), { status: 503 })
    return new Response(JSON.stringify({ ok: true, id: 'BR-001', protectedUpdate: true, galleryReplaced: true, imageUrl: 'images/products/BR-001.jpg', extraImageUrls: [] }), { status: 200 })
  }
  return new Response(JSON.stringify({ ok: true }), { status: 200 })
}
await queueGithubProductSave({
  id: 'BR-001', name: 'Panel', imageUrl: '', extraImageUrls: [], imageDataUrl: dataUrl,
  syncProtected: true, syncBaseGallery: { cover: '', extras: [] }, galleryChanged: true,
}, { flush: false })
const retried = await flushGithubSaveQueue()
assert.equal(retried.ok, true)
assert.equal(retried.flushed, 1)
assert.ok(busyTries >= 3)
assert.equal(githubSaveQueueLength(), 0)
console.log('PASS: Retry sync recovers from a transient 503 by itself.')

// Photo bytes that 409 stay queued. Background flushes retry after the wait
// window without toasting. Retry / Save & Sync rebases immediately, still quiet.
await updateGithubQueue(() => [])
globalThis.__bruttiParkedRetryMs = 60_000
stubFetch({
  catalog: [{ id: 'BR-200', name: 'Custom Floating Table', imageUrl: 'images/products/BR-200.jpg', extraImageUrls: [] }],
})
await queueGithubProductSave({
  id: 'BR-200',
  name: 'Custom Floating Table',
  imageUrl: '',
  extraImageUrls: [],
  imageDataUrl: dataUrl,
  syncProtected: true,
  syncBaseGallery: { cover: 'images/products/old.jpg', extras: [] },
  galleryChanged: true,
}, { flush: false })
const firstPark = await flushGithubSaveQueue()
assert.equal(firstPark.ok, false)
assert.equal(firstPark.parkedWaiting, true)
assert.equal(firstPark.parkedAttempted, true)
assert.ok(githubSaveQueueLength() >= 1)
assert.equal(getGithubSyncStatus().phase, 'waiting')
const parkedToasts = []
notifyGithubSaveResult((message) => parkedToasts.push(message), firstPark)
assert.deepEqual(parkedToasts, [])
const secondPark = await flushGithubSaveQueue()
assert.equal(secondPark.parkedWaiting, true)
assert.equal(secondPark.parkedAttempted, false)
assert.notEqual(getGithubSyncStatus().phase, 'error')
const quietToasts = []
notifyGithubSaveResult((message) => quietToasts.push(message), secondPark)
assert.deepEqual(quietToasts, [])
const retriedPark = await flushGithubSaveQueue({ forceParkedRetry: true })
assert.equal(retriedPark.parkedWaiting, true)
assert.equal(retriedPark.parkedAttempted, true)
assert.notEqual(getGithubSyncStatus().phase, 'error')
const retryToasts = []
notifyGithubSaveResult((message) => retryToasts.push(message), retriedPark)
assert.deepEqual(retryToasts, [])
const stillParked = await sendAllEditsToGithub()
assert.equal(stillParked.parkedWaiting, true)
assert.ok(githubSaveQueueLength() >= 1)
const clearedParked = await sendAllEditsToGithub({ clearParkedIfWaiting: true })
assert.equal(clearedParked.ok, true)
assert.equal(clearedParked.parkedCleared, 1)
assert.equal(clearedParked.parkedNames[0], 'Custom Floating Table')
assert.equal(githubSaveQueueLength(), 0)
assert.notEqual(getGithubSyncStatus().phase, 'error')
assert.equal((await updateProductDraft(DROPPED_JOBS_KEY, [])).at(-1).reason, 'cleared-from-sync-button')
const clearToasts = []
notifyGithubSaveResult((message) => clearToasts.push(message), clearedParked)
assert.match(clearToasts[0], /set aside on this device/)
console.log('PASS: parked photo saves wait quietly without a queued toast.')
console.log('PASS: tapping Pending archives parked photo jobs without writing GitHub.')
