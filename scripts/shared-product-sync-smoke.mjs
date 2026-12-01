import assert from 'node:assert/strict'
import { reconcileProducts, recoveryEdits } from '../src/lib/sharedProductSync.js'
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
  assert.equal(result.syncRecoveryNeeded,true)
  assert.equal(result.price,'RM 50')
}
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
assert.equal(restored.products.some(x=>x.id==='BR-001'),true)
const legacy = reconcileProducts({shared,drafts:[{id:'reference-legacy',name:'Unshared'}],authoritative:true})
assert.equal(legacy.products.find(x=>x.id==='reference-legacy').localOnly,true)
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
