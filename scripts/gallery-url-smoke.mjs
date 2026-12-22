// BD-79: "Invalid gallery URL." on a product photo save. Covers the three layers:
// photo reorder planning, the send-time gallery clean-up, and the Worker itself.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { moveItem, planGalleryReorder } from '../src/lib/photoStripOrder.js'
import { cleanGalleryUrl, galleryHasUnsafeUrl, prepareGalleryPayload } from '../src/lib/galleryPayload.js'
import worker from '../worker/github-save/src/index.js'

const DATA = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEB'
const DATA2 = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEC'

// 1. A cover kept on this device sits in existingImageUrl as a data: link. Moving it
//    must keep it a local photo, never turn it into a public extra URL.
const kept = [
  { id: 'primary', src: DATA },
  { id: 'img-2', src: 'blob:x', name: 'two.jpg' },
]
const moved = planGalleryReorder(moveItem(kept, 0, 1), { existingImageUrl: DATA, imageName: 'one.jpg', extraImageIds: [{ id: 'img-2', name: 'two.jpg' }] })
assert.deepEqual(moved.extraImageUrls, [], 'a data: cover must not land in extraImageUrls')
assert.equal(moved.existingImageUrl, '')
assert.deepEqual(moved.promoteLocal, { id: 'img-2', name: 'two.jpg' })
assert.deepEqual(moved.demoteCoverToLocal, { dataUrl: DATA, name: 'one.jpg' })
const stay = planGalleryReorder(kept, { existingImageUrl: DATA, imageName: 'one.jpg', extraImageIds: [{ id: 'img-2', name: 'two.jpg' }] })
assert.equal(stay.imageDataUrl, DATA)
assert.equal(stay.existingImageUrl, '')
assert.deepEqual(stay.extraImageUrls, [])
const mixed = planGalleryReorder(moveItem([{ id: 'primary', src: DATA }, { id: 'remote-0', src: 'images/products/b.jpg' }], 0, 1), { existingImageUrl: DATA })
assert.equal(mixed.existingImageUrl, 'images/products/b.jpg')
assert.deepEqual(mixed.extraImageUrls, [])
assert.deepEqual(mixed.demoteCoverToLocal, { dataUrl: DATA, name: '' })
console.log('PASS: reorder keeps a device-kept cover local.')

// 2. Send-time clean-up.
assert.equal(cleanGalleryUrl('https://raw.githubusercontent.com/Brutti-team/brutti-hub-data/main/images/products/a.jpg?rev=1796609904474'), 'images/products/a.jpg')
assert.equal(cleanGalleryUrl('https://brutti-team.github.io/brutti-hub-data/images/products/a.jpg?v=3'), 'images/products/a.jpg')
assert.equal(cleanGalleryUrl('/brutti-ai-marketing-hub/product-photos/BR-008-photo.jpg'), '/brutti-ai-marketing-hub/product-photos/BR-008-photo.jpg')
assert.equal(cleanGalleryUrl(DATA), DATA)
assert.equal(galleryHasUnsafeUrl({ cover: '', extras: [DATA] }), true)
assert.equal(galleryHasUnsafeUrl({ cover: 'images/a.jpg', extras: [] }), false)

// The exact stuck payload from the hub: cover '', the old cover as a data: extra.
let out = prepareGalleryPayload({
  gallery: { cover: '', extras: [DATA] },
  baseGallery: { cover: 'https://raw.githubusercontent.com/Brutti-team/brutti-hub-data/main/images/products/BR-901-1.jpg?rev=9', extras: [] },
  photos: [{ slot: 2, dataUrl: DATA2, name: 'two.jpg' }],
})
assert.equal(galleryHasUnsafeUrl(out.gallery), false)
assert.deepEqual(out.gallery, { cover: '', extras: [] })
assert.deepEqual(out.baseGallery, { cover: 'images/products/BR-901-1.jpg', extras: [] })
assert.equal(out.salvaged, 1)
assert.deepEqual(out.photos.map((p) => p.slot).sort(), [2, 3], 'the kept picture is re-uploaded instead of lost')
assert.ok(out.photos.some((p) => p.dataUrl === DATA))
// A data: cover with no slot-1 upload becomes slot 1.
out = prepareGalleryPayload({ gallery: { cover: DATA, extras: ['images/products/b.jpg'] }, photos: [] })
assert.deepEqual(out.gallery, { cover: '', extras: ['images/products/b.jpg'] })
assert.deepEqual(out.photos.map((p) => p.slot), [1])
// Already uploaded in photos: just dropped, no duplicate.
out = prepareGalleryPayload({ gallery: { cover: DATA, extras: [] }, photos: [{ slot: 1, dataUrl: DATA }] })
assert.equal(out.photos.length, 1)
assert.equal(out.dropped, 1)
// blob:/javascript: and non-image data: are dropped.
out = prepareGalleryPayload({ gallery: { cover: 'blob:abc', extras: ['javascript:alert(1)', 'data:text/html;base64,AAAA', 'images/ok.jpg'] }, photos: [] })
assert.deepEqual(out.gallery, { cover: '', extras: ['images/ok.jpg'] })
assert.equal(out.photos.length, 0)
assert.equal(out.dropped, 3)
// Clean galleries and a missing gallery pass through untouched.
const same = { cover: 'images/a.jpg', extras: ['images/b.jpg'] }
assert.deepEqual(prepareGalleryPayload({ gallery: same, photos: [] }).gallery, same)
assert.equal(prepareGalleryPayload({ gallery: null, photos: [] }).gallery, null)
console.log('PASS: send-time clean-up drops/salvages unsafe entries and normalizes repo links.')

// 3. Worker: the same payload is accepted, never stores an unsafe link, and a raw/?rev= base still matches.
const files = new Map()
function setFile(path, bytes) {
  const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
  files.set(path, { sha, encoding: 'base64', content: bytes.toString('base64') })
}
setFile('products.json', Buffer.from(JSON.stringify({ exportedAt: '2026-12-07T00:00:00Z', count: 1, products: [{ id: 'BR-901', name: 'Gallery Probe Rack', category: 'Racks & Shelves', imageUrl: 'images/products/BR-901-1.jpg', extraImageUrls: [], photoConfirmed: true, imageSource: 'GitHub Pages' }] }, null, 2) + '\n'))
const env = { GITHUB_OWNER: 'test', GITHUB_REPO: 'data', GITHUB_TOKEN: 'fixture', WORKSPACE_KEY: 'test-key' }
globalThis.fetch = async (url, options = {}) => {
  const target = new URL(url)
  assert.equal(target.origin, 'https://api.github.com')
  const path = decodeURIComponent(target.pathname.replace('/repos/test/data/contents/', ''))
  const current = files.get(path)
  if (options.method !== 'PUT') {
    if (!current) return Response.json({ message: 'Not found' }, { status: 404 })
    return Response.json({ sha: current.sha, encoding: 'base64', content: current.content })
  }
  const put = JSON.parse(options.body)
  assert.equal(put.sha, current?.sha)
  setFile(path, Buffer.from(put.content, 'base64'))
  return Response.json({ content: { path } })
}
const post = (route, body) => worker.fetch(new Request(`https://worker.example${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brutti-Workspace-Key': 'test-key' }, body: JSON.stringify(body) }), env)
const products = () => JSON.parse(Buffer.from(files.get('products.json').content, 'base64').toString('utf8')).products
const product = { id: 'BR-901', name: 'Gallery Probe Rack', category: 'Racks & Shelves' }

let res = await post('/v1/product/update', {
  product, editId: 'edit-1', photos: [{ slot: 2, dataUrl: DATA2, name: 'two.jpg' }],
  gallery: { cover: '', extras: [DATA] },
  baseGallery: { cover: 'https://raw.githubusercontent.com/Brutti-team/brutti-hub-data/main/images/products/BR-901-1.jpg?rev=9', extras: [] },
})
const body = await res.json()
assert.equal(res.status, 200, JSON.stringify(body))
assert.equal(body.ok, true)
const row = products().find((item) => item.id === 'BR-901')
for (const url of [row.imageUrl, ...row.extraImageUrls]) assert.ok(!/^(data:|blob:|javascript:)/i.test(url) && !/[?#]/.test(url) && !/^https?:/.test(url), `stored link is clean: ${url}`)
assert.ok([row.imageUrl, ...row.extraImageUrls].some((url) => url.startsWith('images/products/BR-901-2-')), 'the new photo is attached')
assert.equal(row.price, undefined, 'price is never stored')
console.log('PASS: Worker accepts the stuck payload, stores only clean repo paths, and matches a raw/?rev= base.')

// 4. BD-79b: a parked photo job that used its rebase is retried later instead of dead-ending.
const { shouldRebaseGalleryJob, rebaseGalleryJob } = await import('../src/lib/galleryConflict.js')
const catalogRow = { id: 'BR-901', name: 'Gallery Probe Rack', imageUrl: 'images/products/BR-901-1.jpg', extraImageUrls: [] }
const parkedJob = { type: 'upsert', product: { id: 'BR-901', name: 'Gallery Probe Rack' }, galleryConflict: true, rebaseCount: 1, lastRebaseAt: Date.now() - 60000, gallery: { cover: 'images/products/BR-901-1.jpg', extras: [] }, photos: [{ slot: 2, dataUrl: DATA }] }
assert.equal(shouldRebaseGalleryJob(parkedJob, catalogRow), false, 'default: one rebase only')
assert.equal(shouldRebaseGalleryJob(parkedJob, catalogRow, { retryAfterMs: 45000 }), true, 'retry once the wait has passed')
assert.equal(shouldRebaseGalleryJob({ ...parkedJob, lastRebaseAt: Date.now() - 5000 }, catalogRow, { retryAfterMs: 45000 }), false, 'but not in a tight loop')
assert.equal(shouldRebaseGalleryJob({ ...parkedJob, photos: [] }, catalogRow, { retryAfterMs: 45000 }), false, 'URL-only leftovers are still not re-applied')
assert.equal(shouldRebaseGalleryJob(parkedJob, catalogRow, { retryAfterMs: 45000, catalogAvailable: false }), false, 'no catalog, no rebase')
const again = rebaseGalleryJob(parkedJob, catalogRow)
assert.equal(again.galleryConflict, false)
assert.equal(again.rebaseCount, 2)
assert.ok(again.lastRebaseAt > parkedJob.lastRebaseAt)
assert.deepEqual(again.baseGallery, { cover: 'images/products/BR-901-1.jpg', extras: [] })
assert.equal(again.photos.length, 1, 'the unsaved photo bytes stay with the job')
console.log('PASS: parked photo jobs are retried with a wait, keep their photos, and never loop tightly.')
