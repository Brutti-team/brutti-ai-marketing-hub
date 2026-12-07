import assert from 'node:assert/strict'
import { reconcileProducts, recoveryEdits, rawPhotoUrl } from '../src/lib/sharedProductSync.js'
import { preferIndexedDbDraft } from '../src/lib/githubSaveStorage.js'
import { loadLiveProductSnapshot } from '../src/lib/dataSource.js'

const shared = [{id:'BR-001',name:'Panel',notes:'Latest on laptop B',imageUrl:'new.jpg'}, {id:'BR-002',name:'Deleted',hidden:true}]
const stale = [{id:'BR-001',name:'Panel',notes:'Stale laptop A',price:'RM 50'}, {id:'BR-002',name:'Deleted',notes:'Old'}]
const current = reconcileProducts({shared,drafts:stale,authoritative:true})
assert.equal(current.products.length,1)
assert.equal(current.products[0].notes,'Latest on laptop B')
assert.equal(current.products[0].price,'RM 50')
assert.ok(current.hiddenIds.includes('BR-002'))
assert.ok(current.hiddenNames.includes('deleted'))
const freshDraft = {...stale[0],notes:'Pending edit',syncDraftRevision:'rev-1'}
assert.equal(reconcileProducts({shared,drafts:[freshDraft],pending:[{id:'BR-001',type:'upsert',protectedUpdate:true}],authoritative:true}).products[0].notes,'Pending edit')
const cleared = [{id:'BR-001',name:'Panel',imageUrl:'',extraImageUrls:[],galleryCleared:true,notes:'Latest'}]
const oldPhoto = {...freshDraft,imageUrl:'old.jpg',galleryCleared:false}
for (const pending of [[],[{id:'BR-001',type:'upsert'}],[{id:'BR-001',type:'upsert',protectedUpdate:true,galleryConflict:true}]]) {
  const result = reconcileProducts({shared:cleared,drafts:[oldPhoto],pending,authoritative:true}).products[0]
  assert.equal(result.imageUrl,'')
  assert.equal(result.galleryCleared,true)
  assert.equal(result.syncRecoveryNeeded, undefined)
  assert.equal(result.price,'RM 50')
}
// A review flag copied into a saved draft by an older version must not keep the card flagged.
const flaggedDraft = { ...freshDraft, syncRecoveryNeeded: true }
const noQueue = reconcileProducts({ shared, drafts: [flaggedDraft], pending: [{ id: 'BR-001', type: 'upsert', protectedUpdate: true }], authoritative: true }).products[0]
assert.equal(noQueue.syncRecoveryNeeded, undefined)
assert.equal(noQueue.notes, 'Pending edit')
// A flagged card carries the parked job id so saving it can set that job aside; the id is never copied from a draft.
const parkedFlag = reconcileProducts({ shared, drafts: [{ ...freshDraft, syncRecoveryJobId: 'stale-draft-copy' }], pending: [{ id: 'BR-001', type: 'upsert', protectedUpdate: true, galleryConflict: true, queueId: 'job-77' }], authoritative: true }).products[0]
assert.equal(parkedFlag.syncRecoveryNeeded, undefined)
assert.equal(parkedFlag.syncRecoveryJobId, undefined)
assert.equal(noQueue.syncRecoveryJobId, undefined)
const now = Date.now()
const receipt = {localId:'reference-1',id:'BR-003',name:'New product',type:'upsert',draftRevision:'rev-2',acknowledgedAt:now}
const draft = {id:'reference-1',name:'New product',notes:'Local',syncDraftRevision:'rev-2',price:'RM 75'}
const latest = [...shared,{id:'BR-003',name:'New product renamed',notes:'Later remote edit'}]
const reconciled = reconcileProducts({shared:latest,drafts:[draft],receipts:[receipt],authoritative:true,exportedAt:new Date(now+5000).toISOString(),now:now+10000})
assert.equal(reconciled.products.filter(x=>x.id==='BR-003').length,1)
assert.equal(reconciled.products.find(x=>x.id==='BR-003').notes,'Later remote edit')
assert.equal(reconciled.products.find(x=>x.id==='BR-003').price,'RM 75')
assert.equal(reconciled.products.some(x=>x.id==='reference-1'),false)
assert.deepEqual(recoveryEdits([draft,...stale],[],[receipt]),[])
assert.deepEqual(recoveryEdits([freshDraft],[],[]),[freshDraft])
assert.deepEqual(recoveryEdits([freshDraft],[{id:'BR-001',type:'upsert'}],[]),[])
assert.equal(reconcileProducts({shared:latest,drafts:[draft],receipts:[receipt],pending:[{id:'reference-1',name:'New product',type:'delete'}],authoritative:true}).products.some(x=>x.id==='BR-003'),false)
const restored = reconcileProducts({shared,drafts:[],localDeleted:['BR-001'],authoritative:true})
assert.equal(restored.products.some(x=>x.id==='BR-001'),false)
assert.ok(restored.hiddenIds.includes('BR-001'))
const legacy = reconcileProducts({shared,drafts:[{id:'reference-legacy',name:'Unshared'}],authoritative:true})
assert.equal(legacy.products.find(x=>x.id==='reference-legacy').localOnly,true)

const staleSnap = new Date(now - 60000).toISOString()
const newDraft = {id:'reference-camp',name:'Camping Table',notes:'Mine',imageDataUrl:'data:image/jpeg;base64,xxx',extraImageIds:[{id:'img-2',name:'two.jpg'}],syncDraftRevision:'rev-camp',price:'1500'}
const newReceipt = {localId:'reference-camp',id:'BR-278',name:'Camping Table',type:'upsert',draftRevision:'rev-camp',acknowledgedAt:now,imageUrl:'images/products/BR-278.jpg',extraImageUrls:['images/products/BR-278-2.jpg'],galleryReplaced:true}
const afterTimeout = reconcileProducts({shared,drafts:[newDraft],receipts:[newReceipt],authoritative:true,exportedAt:staleSnap,now:now+121000})
assert.equal(afterTimeout.products.some(x => x.id === 'BR-278' && x.name === 'Camping Table'), true)
const keptNew = afterTimeout.products.find(x => x.id === 'BR-278')
assert.equal(keptNew.imageDataUrl, 'data:image/jpeg;base64,xxx')
assert.equal(keptNew.extraImageIds[0].id, 'img-2')
assert.equal(keptNew.price, '1500')
assert.match(keptNew.imageUrl, /raw\.githubusercontent\.com\/Brutti-team\/brutti-hub-data\/main\/images\/products\/BR-278\.jpg/)
const caughtUp = reconcileProducts({
  shared: [...shared, {id:'BR-278',name:'Camping Table',imageUrl:'images/products/BR-278.jpg',extraImageUrls:['images/products/BR-278-2.jpg']}],
  drafts:[newDraft],receipts:[newReceipt],authoritative:true,exportedAt:new Date(now+5000).toISOString(),now:now+121000,
})
assert.equal(caughtUp.products.find(x => x.id === 'BR-278').imageDataUrl, undefined)
assert.equal(caughtUp.products.find(x => x.id === 'BR-278').notes, undefined)

const photoDraft = {id:'BR-001',name:'Panel',imageDataUrl:'data:image/jpeg;base64,NEW',galleryChanged:true,syncDraftRevision:'rev-p',isEdited:true,price:'RM 50'}
const photoReceipt = {localId:'BR-001',id:'BR-001',name:'Panel',type:'upsert',draftRevision:'rev-p',acknowledgedAt:now,imageUrl:'images/products/BR-001-new.jpg',extraImageUrls:[],galleryReplaced:true}
const photoAfter = reconcileProducts({shared,drafts:[photoDraft],receipts:[photoReceipt],authoritative:true,exportedAt:staleSnap,now:now+121000})
assert.equal(photoAfter.products.find(x => x.id === 'BR-001').imageDataUrl, 'data:image/jpeg;base64,NEW')
assert.match(photoAfter.products.find(x => x.id === 'BR-001').imageUrl, /BR-001-new\.jpg/)
assert.ok(!String(photoAfter.products.find(x => x.id === 'BR-001').imageUrl).endsWith('new.jpg') || String(photoAfter.products.find(x => x.id === 'BR-001').imageUrl).includes('BR-001-new'))

const hiddenShared = [...shared, {id:'BR-119',name:'Beeline Backdrop',hidden:true,imageUrl:'images/products/BR-119.jpg'}]
const hiddenDraft = {id:'reference-2',name:'Beeline Backdrop',imageDataUrl:'data:image/jpeg;base64,yyy',syncDraftRevision:'rev-3'}
const pendingHidden = reconcileProducts({shared:hiddenShared,drafts:[hiddenDraft],authoritative:true})
assert.equal(pendingHidden.products.some(x => x.name === 'Beeline Backdrop'), false)
assert.equal(pendingHidden.products.some(x => x.id === 'BR-119'), false)
assert.ok(pendingHidden.hiddenNames.includes('beeline backdrop'))
const hiddenReceipt = {localId:'reference-2',id:'BR-119',name:'Beeline Backdrop',type:'upsert',draftRevision:'rev-3',acknowledgedAt:now,imageUrl:'images/products/BR-119.jpg',galleryReplaced:true}
const hiddenAfter = reconcileProducts({shared:hiddenShared,drafts:[hiddenDraft],receipts:[hiddenReceipt],authoritative:true,exportedAt:staleSnap,now:now+1000})
assert.equal(hiddenAfter.products.some(x => x.name === 'Beeline Backdrop'), false)
assert.ok(hiddenAfter.hiddenNames.includes('beeline backdrop'))
// A delete receipt hides a catalog-only card even before the snapshot contains the tombstone.
const catalogDelete = reconcileProducts({
  shared: [{ id: 'BR-001', name: 'Panel' }],
  drafts: [],
  receipts: [{ localId: 'CAT-04', id: 'CAT-04', name: 'BESPOKE RACK', type: 'delete', acknowledgedAt: now }],
  localDeleted: ['CAT-04'],
  authoritative: true,
})
assert.ok(catalogDelete.hiddenIds.includes('CAT-04'))
assert.ok(catalogDelete.hiddenNames.includes('bespoke rack'))
assert.equal(catalogDelete.products.some(x => /bespoke rack/i.test(x.name)), false)

const existing = [{id:'idb-1',name:'IndexedDB row'}]
assert.deepEqual(preferIndexedDbDraft([{id:'ls-1',name:'Leftover'}], existing, true), existing)
assert.deepEqual(preferIndexedDbDraft([{id:'ls-1',name:'Leftover'}], [], false), [{id:'ls-1',name:'Leftover'}])
assert.match(rawPhotoUrl('images/products/x.jpg', 'rev'), /^https:\/\/raw\.githubusercontent\.com\/Brutti-team\/brutti-hub-data\/main\/images\/products\/x\.jpg\?rev=rev$/)

let requestCount=0
globalThis.fetch = async () => ({ok:true,json:async()=>({exportedAt:String(++requestCount),products:[{id:'BR-001',name:'Panel',hidden:requestCount===2,extraImageUrls:['images/products/extra.jpg']}]})})
const first = await Promise.all([loadLiveProductSnapshot(),loadLiveProductSnapshot()])
assert.equal(requestCount,1)
assert.equal(first[0],first[1])
const second=await loadLiveProductSnapshot()
assert.equal(requestCount,2)
assert.equal(second.products[0].hidden,true)
assert.match(second.products[0].extraImageUrls[0],/brutti-hub-data\/images\/products\/extra.jpg/)
console.log('PASS: shared snapshots, stale drafts, local prices, pending edits, canonical IDs, deletion, recovery and fresh reads.')
