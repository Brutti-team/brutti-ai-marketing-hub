// GitHub is authoritative for shared fields; local drafts are overlays only
// until the shared snapshot actually contains the saved row and gallery.
// Legacy drafts stay in IndexedDB for recovery. Price stays local-only.
const nameKey = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
const idOf = value => String(value?.id || '')
const hidden = row => row?.hidden || row?.status === 'Hidden'
const isCanonical = id => /^BR-\d+$/i.test(id)
const PAGES_PREFIX = 'https://brutti-team.github.io/brutti-hub-data/'
const RAW_PREFIX = 'https://raw.githubusercontent.com/Brutti-team/brutti-hub-data/main/'

export function normalizePhotoPath(value) {
  return String(value || '').trim()
    .replace(/^https:\/\/brutti-team\.github\.io\/brutti-hub-data\//, '')
    .replace(/^https:\/\/raw\.githubusercontent\.com\/Brutti-team\/brutti-hub-data\/main\//, '')
    .replace(/[?#].*$/, '')
}

// Prefer raw.githubusercontent.com so GitHub Pages lag does not blank a card.
export function rawPhotoUrl(value, revision) {
  if (!value || /^(data:|blob:|\/)/i.test(value)) return value || ''
  let path = String(value)
  if (path.startsWith(PAGES_PREFIX)) path = path.slice(PAGES_PREFIX.length)
  else if (path.startsWith(RAW_PREFIX)) path = path.slice(RAW_PREFIX.length)
  else if (/^https?:/i.test(path)) return path
  path = path.replace(/^\.?\//, '').replace(/[?#].*$/, '')
  return RAW_PREFIX + path + (revision ? `?rev=${encodeURIComponent(revision)}` : '')
}

function galleryMatchesReceipt(remote, receipt) {
  if (!remote) return false
  if (receipt.galleryCleared) return !normalizePhotoPath(remote.imageUrl) && !(remote.extraImageUrls || []).map(normalizePhotoPath).filter(Boolean).length
  if (!receipt.galleryReplaced) return true
  if (normalizePhotoPath(remote.imageUrl) !== normalizePhotoPath(receipt.imageUrl)) return false
  const remoteExtras = (remote.extraImageUrls || []).map(normalizePhotoPath).filter(Boolean)
  const receiptExtras = (receipt.extraImageUrls || []).map(normalizePhotoPath).filter(Boolean)
  return remoteExtras.length === receiptExtras.length && remoteExtras.every((url, index) => url === receiptExtras[index])
}

function snapshotStaleFor(receipt, stamp) {
  return !Number.isFinite(stamp) || stamp < receipt.acknowledgedAt - 3000
}

// Keep the acknowledged local view until the shared snapshot has this id and
// (when the receipt replaced the gallery) the same photos. Do not time out
// after 120s and revert to a stale catalog row.
function upsertAwaitingSnapshot(receipt, remote, stamp) {
  if (!receipt || receipt.type !== 'upsert') return false
  if (!remote || hidden(remote) || snapshotStaleFor(receipt, stamp)) return true
  return !galleryMatchesReceipt(remote, receipt)
}

function deleteAwaitingSnapshot(receipt, remote, stamp) {
  if (!receipt || receipt.type !== 'delete') return false
  if (!remote || hidden(remote)) return false
  return snapshotStaleFor(receipt, stamp)
}

export function reconcileProducts({ shared = [], drafts = [], pending = [], receipts = [], localDeleted = [], authoritative = false, exportedAt = null }) {
  const source = shared.filter(Boolean)
  const rows = new Map(source.filter(row => !hidden(row)).map(row => [idOf(row), { ...row }]))
  const hiddenIds = new Set(source.filter(hidden).map(idOf))
  const hiddenNames = new Set(source.filter(hidden).map(row => nameKey(row.name)).filter(Boolean))
  const byId = new Map(source.map(row => [idOf(row), row]))
  const byName = new Map(source.map(row => [nameKey(row.name), row]))
  const receiptByLocal = new Map(receipts.map(row => [String(row.localId), row]))
  const jobById = new Map(pending.map(row => [idOf(row), row]))
  const stamp = Date.parse(exportedAt || '')
  const resolveId = (id, name) => {
    const receipt = receiptByLocal.get(id)
    if (receipt?.id) return receipt.id
    if (byId.has(id)) return id
    // Never silently map a new local (reference-*) row onto a hidden catalog
    // product that happens to share the same name.
    if (!isCanonical(id)) {
      const named = byName.get(nameKey(name))
      if (named && !hidden(named)) return named.id
    }
    return id
  }
  const draftIds = new Set(drafts.filter(Boolean).map(idOf))
  const reveal = (id, name) => {
    hiddenIds.delete(id)
    if (name) hiddenNames.delete(nameKey(name))
  }
  for (const draft of drafts.filter(Boolean)) {
    const id = idOf(draft)
    if (!id) continue
    const receipt = receiptByLocal.get(id)
    const canonicalId = String(resolveId(id, draft.name))
    if (canonicalId !== id && draftIds.has(canonicalId)) continue
    const remote = byId.get(canonicalId)
    const job = jobById.get(id) || jobById.get(canonicalId)
    const unacknowledged = Boolean(draft.syncDraftRevision && draft.syncDraftRevision !== receipt?.draftRevision)
    const awaiting = upsertAwaitingSnapshot(receipt, remote, stamp)
    // A rejected gallery or an unqueued older draft must not mask the
    // shared record. Keep the draft for recovery, including its private price.
    const recovering = Boolean(remote && (job?.galleryConflict || (remote.galleryCleared && job?.type === 'upsert' && !job.protectedUpdate) || (unacknowledged && !job)))
    const overlay = !recovering && (!authoritative || job?.type === 'upsert' || unacknowledged || awaiting)
    if (overlay && job?.type !== 'delete') {
      const value = { ...remote, ...draft, id: canonicalId }
      // The review flag is derived from the queue each time; a copy saved in an old draft is stale.
      delete value.syncRecoveryNeeded
      delete value.syncRecoveryJobId
      if (receipt?.type === 'upsert' && !unacknowledged && !job) {
        const rev = receipt.acknowledgedAt || exportedAt || ''
        value.imageUrl = receipt.galleryReplaced ? rawPhotoUrl(receipt.imageUrl, rev) : (rawPhotoUrl(receipt.imageUrl, rev) || value.imageUrl)
        value.extraImageUrls = (receipt.extraImageUrls || []).map(url => rawPhotoUrl(url, rev))
        if (receipt.galleryReplaced) {
          // Keep local preview blobs until the shared snapshot actually has
          // this gallery. Only drop them when the user cleared the gallery.
          if (receipt.galleryCleared === true) {
            value.imageDataUrl = ''
            value.extraImageIds = []
          }
          value.galleryCleared = receipt.galleryCleared === true
          value.galleryChanged = false
        }
        value.isReference = false
      }
      rows.set(canonicalId, value)
      if (canonicalId !== id) rows.delete(id)
      if (job?.type === 'upsert' || unacknowledged || awaiting) reveal(canonicalId, draft.name)
    } else if (remote && !hidden(remote)) {
      // Price is deliberately private; do not copy stale shared fields.
      if (Object.hasOwn(draft, 'price') || recovering) rows.set(canonicalId, {
        ...rows.get(canonicalId),
        ...(Object.hasOwn(draft, 'price') ? { price: draft.price } : {}),
        ...(recovering ? { syncRecoveryNeeded: true, ...(job?.galleryConflict && job.queueId ? { syncRecoveryJobId: job.queueId } : {}) } : {}),
      })
    } else if (!remote && receipt?.type === 'upsert') {
      // A successful save must stay visible even when the snapshot has not
      // caught up yet, including after the old 120s window.
      const rev = receipt.acknowledgedAt || exportedAt || ''
      rows.set(canonicalId, {
        ...draft,
        id: canonicalId,
        imageUrl: receipt.galleryReplaced ? rawPhotoUrl(receipt.imageUrl, rev) : (rawPhotoUrl(receipt.imageUrl, rev) || draft.imageUrl || ''),
        extraImageUrls: (receipt.extraImageUrls || []).map(url => rawPhotoUrl(url, rev)),
        isReference: false,
        localOnly: !isCanonical(canonicalId),
      })
      if (canonicalId !== id) rows.delete(id)
      reveal(canonicalId, draft.name)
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
    if (deleteAwaitingSnapshot(receipt, byId.get(String(receipt.id)), stamp) && !jobById.has(String(receipt.localId))) {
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
