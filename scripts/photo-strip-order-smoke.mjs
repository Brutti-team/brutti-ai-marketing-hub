import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DEMOTE_COVER_ID,
  DEFAULT_PHOTO_LIMIT_HINT,
  moveItem,
  planGalleryReorder,
  preventNativeImageDrag,
  visiblePhotoStripMessages,
} from '../src/lib/photoStripOrder.js'

const list = ['a', 'b', 'c', 'd']
assert.deepEqual(moveItem(list, 3, 0), ['d', 'a', 'b', 'c'])
assert.deepEqual(moveItem(list, 0, 2), ['b', 'c', 'a', 'd'])
assert.deepEqual(moveItem(list, 1, 1), list)
assert.deepEqual(moveItem(list, -1, 2), list)
assert.deepEqual(moveItem(list, 1, 9), list)
assert.notEqual(moveItem(list, 0, 1), list)

const urls = [
  { id: 'primary', src: 'https://cdn.example/cover.jpg' },
  { id: 'remote-0', src: 'https://cdn.example/two.jpg' },
  { id: 'remote-1', src: 'https://cdn.example/three.jpg' },
]
const urlReorder = planGalleryReorder(moveItem(urls, 2, 0), {
  existingImageUrl: 'https://cdn.example/cover.jpg',
  imageName: 'cover.jpg',
})
assert.equal(urlReorder.existingImageUrl, 'https://cdn.example/three.jpg')
assert.equal(urlReorder.imageDataUrl, '')
assert.deepEqual(urlReorder.extraImageUrls, ['https://cdn.example/cover.jpg', 'https://cdn.example/two.jpg'])
assert.deepEqual(urlReorder.extraImageIds, [])
assert.equal(urlReorder.promoteLocal, null)
assert.equal(urlReorder.demoteCoverToLocal, null)

const locals = [
  { id: 'primary', src: 'data:image/jpeg;base64,aaa' },
  { id: 'img-2', src: 'blob:local-2', name: 'side.jpg' },
  { id: 'img-3', src: 'blob:local-3', name: 'back.jpg' },
]
const localReorder = planGalleryReorder(moveItem(locals, 1, 0), {
  imageDataUrl: 'data:image/jpeg;base64,aaa',
  imageName: 'cover.jpg',
  extraImageIds: [{ id: 'img-2', name: 'side.jpg' }, { id: 'img-3', name: 'back.jpg' }],
})
assert.deepEqual(localReorder.promoteLocal, { id: 'img-2', name: 'side.jpg' })
assert.deepEqual(localReorder.demoteCoverToLocal, { dataUrl: 'data:image/jpeg;base64,aaa', name: 'cover.jpg' })
assert.equal(localReorder.imageDataUrl, '')
assert.equal(localReorder.existingImageUrl, '')
assert.deepEqual(localReorder.extraImageIds, [{ id: DEMOTE_COVER_ID, name: 'cover.jpg' }, { id: 'img-3', name: 'back.jpg' }])

const mixed = planGalleryReorder(moveItem([
  { id: 'primary', src: 'https://cdn.example/cover.jpg' },
  { id: 'remote-0', src: 'https://cdn.example/two.jpg' },
  { id: 'img-2', src: 'blob:local-2', name: 'new.jpg' },
], 2, 1), {
  existingImageUrl: 'https://cdn.example/cover.jpg',
  extraImageIds: [{ id: 'img-2', name: 'new.jpg' }],
})
assert.equal(mixed.existingImageUrl, 'https://cdn.example/cover.jpg')
assert.deepEqual(mixed.extraImageUrls, ['https://cdn.example/two.jpg'])
assert.deepEqual(mixed.extraImageIds, [{ id: 'img-2', name: 'new.jpg' }])

const same = visiblePhotoStripMessages({
  helper: DEFAULT_PHOTO_LIMIT_HINT,
  error: DEFAULT_PHOTO_LIMIT_HINT,
})
assert.equal(same.hint, '')
assert.equal(same.error, DEFAULT_PHOTO_LIMIT_HINT)

const helperOnly = visiblePhotoStripMessages({ helper: DEFAULT_PHOTO_LIMIT_HINT, error: '' })
assert.equal(helperOnly.hint, DEFAULT_PHOTO_LIMIT_HINT)
assert.equal(helperOnly.error, '')

const otherError = visiblePhotoStripMessages({
  helper: DEFAULT_PHOTO_LIMIT_HINT,
  error: 'Use an image file up to 30 MB.',
})
assert.equal(otherError.hint, DEFAULT_PHOTO_LIMIT_HINT)
assert.equal(otherError.error, 'Use an image file up to 30 MB.')

const shrinking = visiblePhotoStripMessages({ busy: true, helper: DEFAULT_PHOTO_LIMIT_HINT, error: DEFAULT_PHOTO_LIMIT_HINT })
assert.equal(shrinking.status, 'Shrinking image…')
assert.equal(shrinking.hint, '')

const dragEvent = {
  prevented: false,
  stopped: false,
  preventDefault() { this.prevented = true },
  stopPropagation() { this.stopped = true },
}
assert.equal(preventNativeImageDrag(dragEvent), false)
assert.equal(dragEvent.prevented, true, 'dragstart must call preventDefault so the browser does not drag the image')
assert.equal(dragEvent.stopped, true)
assert.equal(preventNativeImageDrag(null), false)

const stripSource = readFileSync(new URL('../src/ProductPhotoStrip.jsx', import.meta.url), 'utf8')
assert.match(stripSource, /<img[^>]*draggable=\{false\}/, 'thumbnail images must not be natively draggable')
assert.match(stripSource, /onDragStart=\{preventNativeImageDrag\}/, 'dragstart on the strip must be prevented')
assert.match(stripSource, /onLostPointerCapture=\{onLostPointerCapture\}/, 'lost pointer capture must be handled')
assert.match(stripSource, /target\.setPointerCapture\(event\.pointerId\)/, 'pointer capture must start on pointerdown')

const stripCss = readFileSync(new URL('../src/product-gallery.css', import.meta.url), 'utf8')
assert.match(stripCss, /-webkit-user-drag:\s*none/, 'thumbnails must opt out of WebKit native image drag')
assert.match(stripCss, /user-select:\s*none/)

console.log('photo-strip-order-smoke: ok')
