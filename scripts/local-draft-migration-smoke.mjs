import assert from 'node:assert/strict'
import {
  findCatalogDuplicate,
  migrateLocalOnlyProducts,
  nameKey,
  photoKeys,
  prepareLocalDraftForUpload,
  recordMigration,
  recordSkippedMigrationDuplicate,
  selectLocalDraftsToMigrate,
  stripPriceFields,
} from '../src/lib/localDraftMigration.js'
import { galleryConflictMessage, findCatalogRow, isOrphanedParkedJob, isSupersededByReceipt, pendingGalleryConflictError, shouldDropStaleGalleryJob } from '../src/lib/galleryConflict.js'

const shared = [
  { id: 'BR-001', name: 'Panel', imageUrl: 'images/products/BR-001.jpg' },
  { id: 'BR-039', name: 'Tomodon', imageUrl: 'images/products/BR-039.jpg' },
  { id: 'BR-119', name: 'Beeline Backdrop', hidden: true, imageUrl: 'images/products/BR-119.jpg' },
]

assert.deepEqual(photoKeys({ imageUrl: 'https://brutti-team.github.io/brutti-hub-data/images/products/BR-001.jpg?rev=1', extraImageUrls: ['images/products/BR-001.jpg'] }), ['images/products/BR-001.jpg'])
assert.equal(findCatalogDuplicate({ id: 'BR-001', name: 'Other' }, shared).reason, 'id')
assert.equal(findCatalogDuplicate({ id: 'reference-1', name: '  Panel ' }, shared).reason, 'name')
assert.equal(findCatalogDuplicate({ id: 'reference-2', name: 'Custom rack', imageUrl: 'images/products/BR-001.jpg' }, shared).reason, 'photo')
assert.equal(findCatalogDuplicate({ id: 'reference-3', name: 'Beeline Backdrop' }, shared).reason, 'name')
assert.equal(findCatalogDuplicate({ id: 'reference-4', name: 'Unique kiosk' }, shared), null)
assert.equal(
  findCatalogDuplicate({ id: 'reference-5', name: 'TOMODON Shawl/Sampin Organizer' }, shared, { canonicalName: (name) => nameKey(name) === nameKey('TOMODON Shawl/Sampin Organizer') ? nameKey('Tomodon') : nameKey(name) }).reason,
  'name',
)

const priced = prepareLocalDraftForUpload({ id: 'reference-legacy', name: 'Unique kiosk', price: 'RM 88', notes: 'Local only' }, { revision: 'rev-m' })
assert.equal(priced.syncDraftRevision, 'rev-m')
assert.equal(priced.price, 'RM 88')
assert.equal(stripPriceFields(priced).price, undefined)
assert.equal(stripPriceFields(priced).notes, 'Local only')
const strippedPrices = stripPriceFields({ ...priced, unitPrice: '1', internalPrice: '2' })
assert.ok(!Object.hasOwn(strippedPrices, 'unitPrice'))
assert.ok(!Object.hasOwn(strippedPrices, 'internalPrice'))

const now = Date.now()
const localOnly = { id: 'reference-legacy', name: 'Unique kiosk', notes: 'Mine', localOnly: true, price: 'RM 88' }
const selected = selectLocalDraftsToMigrate({
  products: [
    localOnly,
    { id: 'reference-panel', name: 'Panel', localOnly: true },
    { id: 'BR-001', name: 'Panel', notes: 'Shared' },
    { id: 'reference-pending', name: 'Waiting', localOnly: true },
  ],
  shared,
  pending: [{ id: 'reference-pending', type: 'upsert' }],
  receipts: [],
  history: {},
  now,
})
assert.deepEqual(selected.migrate.map(row => row.id), ['reference-legacy'])
assert.equal(selected.skip.find(row => row.product.id === 'reference-panel').reason, 'skipped-duplicate')
assert.equal(selected.skip.find(row => row.product.id === 'reference-pending').reason, 'pending')

const remembered = []
const queued = []
const storage = new Map()
const memoryStorage = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, value),
}

const first = await migrateLocalOnlyProducts({
  configured: true,
  products: [localOnly, { id: 'reference-panel', name: 'Panel', localOnly: true }],
  shared,
  pending: [],
  receipts: [],
  storage: memoryStorage,
  now,
  queueSave: async (product) => {
    queued.push(product)
    assert.equal(product.price, undefined)
    assert.equal(product.notes, 'Mine')
    return { queued: true }
  },
  rememberDraft: async (product) => {
    remembered.push(product)
    assert.equal(product.price, 'RM 88')
  },
})
assert.equal(first.queued, 1)
assert.equal(first.failed, 0)
assert.equal(first.skipped, 1)
assert.equal(remembered.length, 1)
assert.equal(queued.length, 1)
assert.equal(JSON.parse(storage.get('brutti-local-draft-migration-v1'))['reference-legacy'].status, 'queued')
assert.equal(JSON.parse(storage.get('brutti-local-draft-migration-v1'))['reference-panel'].status, 'skipped-duplicate')

const again = await migrateLocalOnlyProducts({
  configured: true,
  products: [localOnly, { id: 'reference-panel', name: 'Panel', localOnly: true }],
  shared,
  pending: [{ id: 'reference-legacy', type: 'upsert' }],
  receipts: [],
  storage: memoryStorage,
  now: now + 1000,
  queueSave: async () => { throw new Error('should not queue again') },
})
assert.equal(again.queued, 0)
assert.equal(again.attempted, 0)

const idle = await migrateLocalOnlyProducts({
  configured: false,
  products: [localOnly],
  shared,
  queueSave: async () => { throw new Error('must not upload when GitHub save is not set up') },
  rememberDraft: async () => { throw new Error('must not rewrite local drafts when GitHub save is not set up') },
})
assert.deepEqual(idle, { attempted: 0, queued: 0, skipped: 0, failed: 0, skippedReasons: {} })

let attempts = 0
const failingStorage = {
  data: {},
  getItem(key) { return this.data[key] || null },
  setItem(key, value) { this.data[key] = value },
}
const failedRun = await migrateLocalOnlyProducts({
  configured: true,
  products: [{ id: 'reference-retry', name: 'Need retry', localOnly: true }],
  shared,
  storage: failingStorage,
  now,
  queueSave: async () => { attempts += 1; throw new Error('Worker unavailable') },
})
assert.equal(failedRun.failed, 1)
assert.equal(attempts, 1)
const duringBackoff = await migrateLocalOnlyProducts({
  configured: true,
  products: [{ id: 'reference-retry', name: 'Need retry', localOnly: true }],
  shared,
  storage: failingStorage,
  now: now + 1000,
  retryAfter: 60_000,
  queueSave: async () => { attempts += 1; return { queued: true } },
})
assert.equal(duringBackoff.attempted, 0)
assert.equal(attempts, 1)
const afterBackoff = await migrateLocalOnlyProducts({
  configured: true,
  products: [{ id: 'reference-retry', name: 'Need retry', localOnly: true }],
  shared,
  storage: failingStorage,
  now: now + 61_000,
  retryAfter: 60_000,
  queueSave: async () => { attempts += 1; return { queued: true } },
})
assert.equal(afterBackoff.queued, 1)
assert.equal(attempts, 2)

const alreadyShared = await selectLocalDraftsToMigrate({
  products: [{ id: 'reference-camp', name: 'Camping Table', localOnly: true }],
  shared: [...shared, { id: 'BR-278', name: 'Camping Table' }],
  receipts: [{ localId: 'reference-camp', id: 'BR-278', type: 'upsert' }],
  now,
})
assert.equal(alreadyShared.migrate.length, 0)
assert.equal(alreadyShared.skip[0].reason, 'uploaded')

const history = recordMigration({}, 'reference-legacy', 'uploaded', { at: now })
assert.equal(history['reference-legacy'].status, 'uploaded')


const withPhotos = prepareLocalDraftForUpload({ id: 'reference-x', name: 'Unique', imageUrl: 'images/draft.jpg', extraImageUrls: ['images/draft-2.jpg'] })
assert.deepEqual(withPhotos.syncBaseGallery, { cover: '', extras: [] })
const againstCatalog = prepareLocalDraftForUpload(
  { id: 'reference-x', name: 'Panel', imageUrl: 'images/draft.jpg', extraImageUrls: ['images/draft-2.jpg'] },
  { catalogRow: { id: 'BR-001', name: 'Panel', imageUrl: 'images/products/BR-001.jpg', extraImageUrls: ['images/products/BR-001-2.jpg'] } },
)
assert.deepEqual(againstCatalog.syncBaseGallery, { cover: 'images/products/BR-001.jpg', extras: ['images/products/BR-001-2.jpg'] })
assert.notEqual(againstCatalog.syncBaseGallery.cover, 'images/draft.jpg')

const staleStorage = {
  data: {},
  getItem(key) { return this.data[key] || null },
  setItem(key, value) { this.data[key] = value },
}
const lateShared = []
const refreshed = await migrateLocalOnlyProducts({
  configured: true,
  products: [{ id: 'reference-camp', name: 'Camping Table', localOnly: true, imageUrl: 'images/draft-camp.jpg', price: 'RM 10' }],
  shared,
  storage: staleStorage,
  now: now + 120_000,
  loadShared: async () => [...shared, { id: 'BR-278', name: 'Camping Table', imageUrl: 'images/products/BR-278.jpg' }],
  queueSave: async (product) => { lateShared.push(product); return { queued: true } },
})
assert.equal(refreshed.queued, 0)
assert.equal(refreshed.skipped, 1)
assert.equal(lateShared.length, 0)
assert.equal(JSON.parse(staleStorage.data['brutti-local-draft-migration-v1'])['reference-camp'].status, 'skipped-duplicate')

const marked = recordSkippedMigrationDuplicate(staleStorage, 'reference-dup', { at: now })
assert.equal(marked['reference-dup'].status, 'skipped-duplicate')

assert.match(galleryConflictMessage([{ product: { name: 'Tomodon' } }]), /on Tomodon/)
assert.match(galleryConflictMessage([{ name: 'Slim Kiosk' }, { name: 'Tomodon' }]), /on Slim Kiosk, Tomodon/)
assert.equal(galleryConflictMessage([]), 'A gallery changed. Open the latest product and save again to resolve the old photo edit.')
assert.match(pendingGalleryConflictError([{ product: { name: 'Tomodon' }, galleryConflict: true }]).message, /1 pending\. A gallery changed on Tomodon/)

const catalogRow = { id: 'BR-039', name: 'Tomodon', imageUrl: 'images/products/BR-039.jpg', extraImageUrls: ['images/products/BR-039-2.jpg'] }
assert.equal(shouldDropStaleGalleryJob({
  id: 'BR-039',
  name: 'Tomodon',
  gallery: { cover: 'https://brutti-team.github.io/brutti-hub-data/images/products/BR-039.jpg', extras: ['images/products/BR-039-2.jpg'] },
}, catalogRow), true)
assert.equal(shouldDropStaleGalleryJob({
  id: 'BR-039',
  name: 'Tomodon',
  gallery: { cover: 'images/products/old.jpg', extras: [] },
}, catalogRow), false)
assert.equal(shouldDropStaleGalleryJob({ id: 'BR-039', gallery: { cover: 'images/products/old.jpg', extras: [] } }, null), false)
assert.equal(findCatalogRow([catalogRow], { id: 'reference-1', name: 'Tomodon' }).id, 'BR-039')

const parkedRef = { type: 'upsert', id: 'reference-1', product: { id: 'reference-1', name: 'Custom Kiosk with Led light' }, queuedAt: 100, galleryConflict: true }
assert.equal(isSupersededByReceipt(parkedRef, [{ localId: 'BR-285', id: 'BR-285', name: 'Custom Kiosk with LED light', type: 'upsert', acknowledgedAt: 200 }]), true)
assert.equal(isSupersededByReceipt(parkedRef, [{ localId: 'BR-285', id: 'BR-285', name: 'Custom Kiosk with LED light', type: 'upsert', acknowledgedAt: 50 }]), false)
assert.equal(isSupersededByReceipt(parkedRef, [{ localId: 'BR-001', id: 'BR-001', name: 'Panel', type: 'upsert', acknowledgedAt: 200 }]), false)
assert.equal(isSupersededByReceipt(parkedRef, [{ localId: 'BR-285', id: 'BR-285', name: 'Custom Kiosk with LED light', type: 'delete', acknowledgedAt: 200 }]), false)

const iceJob = { type: 'upsert', id: 'reference-9', product: { id: 'reference-9', name: 'Ice Cream Kiosk' }, queuedAt: 100, galleryConflict: true }
const iceCatalog = [{ id: 'BR-127', name: 'Ice Cream Frame' }]
assert.equal(isOrphanedParkedJob(iceJob, iceCatalog, []), true)
assert.equal(isOrphanedParkedJob(iceJob, [], []), false)
assert.equal(isOrphanedParkedJob(iceJob, null, []), false)
assert.equal(isOrphanedParkedJob(iceJob, [{ id: 'BR-127', name: 'ice cream  kiosk' }], []), false)
assert.equal(isOrphanedParkedJob(iceJob, iceCatalog, [{ localId: 'reference-9', id: 'BR-127', type: 'upsert', acknowledgedAt: 1 }]), false)
assert.equal(isSupersededByReceipt(iceJob, [{ localId: 'reference-9', id: 'BR-127', name: 'Ice Cream Kiosk', type: 'upsert', acknowledgedAt: 50 }, { localId: 'BR-127', id: 'BR-127', name: 'Ice Cream Frame', type: 'upsert', acknowledgedAt: 500 }]), true)
assert.equal(isSupersededByReceipt(iceJob, [{ localId: 'BR-127', id: 'BR-127', name: 'Ice Cream Frame', type: 'upsert', acknowledgedAt: 500 }], iceCatalog[0]), true)
assert.equal(isSupersededByReceipt(iceJob, [{ localId: 'BR-127', id: 'BR-127', name: 'Ice Cream Frame', type: 'upsert', acknowledgedAt: 500 }]), false)

console.log('PASS: local draft migration selects unique drafts, strips price, skips catalog duplicates, and retries failures.')
