// GitHub is authoritative for shared fields; local drafts are overlays only
// while genuinely pending. Legacy drafts stay in IndexedDB for recovery.
const nameKey = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
const idOf = value => String(value?.id || '')
const hidden = row => row?.hidden || row?.status === 'Hidden'
const isCanonical = id => /^BR-\d+$/i.test(id)
const photoUrl = value => {
  if (!value || /^(https?:|data:|blob:|\/)/i.test(value)) return value || ''
  return 'https://brutti-team.github.io/brutti-hub-data/' + value
}

export function reconcileProducts({ shared = [], drafts = [], pending = [], receipts = [], localDeleted = [], authoritative = false, exportedAt = null, now = Date.now() }) {
  const source = shared.filter(Boolean)
  const rows = new Map(source.filter(row => !hidden(row)).map(row => [idOf(row), { ...row }]))
  const hiddenIds = new Set(source.filter(hidden).map(idOf))
  const hiddenNames = new Set(source.filter(hidden).map(row => nameKey(row.name)).filter(Boolean))
  const byId = new Map(source.map(row => [idOf(row), row]))
  const byName = new Map(source.map(row => [nameKey(row.name), row]))
  const receiptByLocal = new Map(receipts.map(row => [String(row.localId), row]))
  const jobById = new Map(pending.map(row => [idOf(row), row]))
  const stamp = Date.parse(exportedAt || '')
  // Retain an acknowledged local view briefly while CDN replication catches up.
  // A newer snapshot always wins; never replay the acknowledged draft.
  const awaitingSnapshot = receipt => receipt && now - receipt.acknowledgedAt < 120000 && (!Number.isFinite(stamp) || stamp < receipt.acknowledgedAt - 3000)
  const resolveId = (id, name) => {
    const receipt = receiptByLocal.get(id)
    return receipt?.id || (byId.has(id) ? id : (!isCanonical(id) && byName.get(nameKey(name))?.id) || id)
  }
  const draftIds = new Set(drafts.filter(Boolean).map(idOf))
  for (const draft of drafts.filter(Boolean)) {
    const id = idOf(draft)
    if (!id) continue
    const receipt = receiptByLocal.get(id)
    const canonicalId = String(resolveId(id, draft.name))
    if (canonicalId !== id && draftIds.has(canonicalId)) continue
    const remote = byId.get(canonicalId)
    const job = jobById.get(id) || jobById.get(canonicalId)
    const unacknowledged = Boolean(draft.syncDraftRevision && draft.syncDraftRevision !== receipt?.draftRevision)
    // A rejected gallery or an unqueued older draft must not mask the
    // shared record. Keep the draft for recovery, including its private price.
    const recovering = Boolean(remote && (job?.galleryConflict || (remote.galleryCleared && job?.type === 'upsert' && !job.protectedUpdate) || (unacknowledged && !job)))
    const overlay = !recovering && (!authoritative || job?.type === 'upsert' || unacknowledged || (receipt?.type === 'upsert' && awaitingSnapshot(receipt)))
    if (overlay && job?.type !== 'delete') {
      const value = { ...remote, ...draft, id: canonicalId }
      if (receipt?.type === 'upsert' && !unacknowledged && !job) {
        value.imageUrl = receipt.galleryReplaced ? photoUrl(receipt.imageUrl) : (photoUrl(receipt.imageUrl) || value.imageUrl)
        value.extraImageUrls = (receipt.extraImageUrls || []).map(photoUrl)
        if (receipt.galleryReplaced) {
          value.imageDataUrl = ''
          value.extraImageIds = []
          value.galleryCleared = receipt.galleryCleared === true
          value.galleryChanged = false
        }
        value.isReference = false
      }
      rows.set(canonicalId, value)
      if (canonicalId !== id) rows.delete(id)
      if (job?.type === 'upsert' || unacknowledged) { hiddenIds.delete(canonicalId); hiddenNames.delete(nameKey(draft.name)) }
    } else if (remote && !hidden(remote)) {
      // Price is deliberately private; do not copy stale shared fields.
      if (Object.hasOwn(draft, 'price') || recovering) rows.set(canonicalId, {
        ...rows.get(canonicalId),
        ...(Object.hasOwn(draft, 'price') ? { price: draft.price } : {}),
        ...(recovering ? { syncRecoveryNeeded: true } : {}),
      })
    } else if (!remote && !receipt && !isCanonical(id)) {
      // Ambiguous pre-upgrade local-only records are preserved, never uploaded
      // automatically and never used to replace an existing shared product.
      rows.set(id, { ...draft, localOnly: true })
    }
  }
  for (const job of pending) {
    if (job.type !== 'delete') continue
    const id = String(resolveId(idOf(job), job.name))
    hiddenIds.add(id)
    if (job.name) hiddenNames.add(nameKey(job.name))
  }
  for (const receipt of receipts) {
    if (receipt.type === 'delete' && awaitingSnapshot(receipt) && !jobById.has(String(receipt.localId))) {
      hiddenIds.add(String(receipt.id))
      if (receipt.name) hiddenNames.add(nameKey(receipt.name))
    }
  }
  if (!authoritative) for (const id of localDeleted) hiddenIds.add(String(id))
  return {
    products: [...rows.values()].filter(row => !hiddenIds.has(idOf(row)) && !hiddenNames.has(nameKey(row.name))),
    hiddenIds: [...hiddenIds],
    hiddenNames: [...hiddenNames],
  }
}

export function recoveryEdits(drafts, pending, receipts) {
  const queued = new Set(pending.map(row => idOf(row)))
  const ack = new Map(receipts.map(row => [String(row.localId), row.draftRevision]))
  return drafts.filter(row => row.syncDraftRevision && !queued.has(idOf(row)) && ack.get(idOf(row)) !== row.syncDraftRevision)
}
