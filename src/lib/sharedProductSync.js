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
  void stamp
  if (!receipt || receipt.type !== 'delete') return false
  // A successful hide must stay hidden even before the snapshot contains the
  // tombstone (for example a catalog-only card like CAT-04 / BESPOKE RACK).
  if (!remote) return true
  if (hidden(remote)) return false
  return true
}

function refsSameProduct(id, name, otherId, otherName) {
  if (id && otherId && String(id) === String(otherId)) return true
  if (name && otherName && nameKey(name) === nameKey(otherName)) return true
  return false
}

export function productIsDeleteLocked({ id, name, receipts = [], pending = [], localDeleted = [] } = {}) {
  const local = new Set((localDeleted || []).map((value) => String(value)))
  if (id && local.has(String(id))) return true
  for (const job of pending || []) {
    if (job?.type !== 'delete') continue
    if (refsSameProduct(id, name, job.product?.id || job.id, job.product?.name || job.name)) return true
  }
  for (const receipt of receipts || []) {
    if (receipt?.type !== 'delete') continue
    if (refsSameProduct(id, name, receipt.id, receipt.name) || refsSameProduct(id, name, receipt.localId, receipt.name)) return true
  }
  return false
}

export function reconcileProducts({ shared = [], drafts = [], pending = [], receipts = [], localDeleted = [], authoritative = false, exportedAt = null }) {
  const source = shared.filter(Boolean)
  const rows = new Map(source.filter(row => !hidden(row)).map(row => [idOf(row), { ...row }]))
  const hiddenIds = new Set(source.filter(hidden).map(idOf))
  const hiddenNames = new Set(source.filter(hidden).map(row => nameKey(row.name)).filter(Boolean))
  const lockedHiddenIds = new Set(hiddenIds)
  const lockedHiddenNames = new Set(hiddenNames)
  const byId = new Map(source.map(row => [idOf(row), row]))
  const byName = new Map(source.map(row => [nameKey(row.name), row]))
  const receiptByLocal = new Map(receipts.map(row => [String(row.localId), row]))
  const jobById = new Map(pending.map(row => [idOf(row), row]))
  const stamp = Date.parse(exportedAt || '')
  const lockHidden = (id, name) => {
    if (id) {
      hiddenIds.add(String(id))
      lockedHiddenIds.add(String(id))
    }
    if (name && nameKey(name)) {
      hiddenNames.add(nameKey(name))
      lockedHiddenNames.add(nameKey(name))
    }
  }
  // Apply deletes first so a later restore or unacknowledged draft cannot
  // reveal a product the user already removed.
  for (const id of localDeleted || []) lockHidden(String(id), '')
  for (const job of pending) {
    if (job.type === 'delete') lockHidden(String(resolveIdEarly(job.product?.id || job.id, job.product?.name || job.name)), job.product?.name || job.name)
  }
  for (const receipt of receipts) {
    if (deleteAwaitingSnapshot(receipt, byId.get(String(receipt.id)) || byId.get(String(receipt.localId)), stamp)) {
      lockHidden(String(receipt.id || ''), receipt.name)
      lockHidden(String(receipt.localId || ''), receipt.name)
    }
  }
  function resolveIdEarly(id, name) {
    const receipt = receiptByLocal.get(String(id || ''))
    if (receipt?.id) return receipt.id
    if (byId.has(String(id || ''))) return String(id)
    if (!isCanonical(id)) {
      const named = byName.get(nameKey(name))
      if (named && !hidden(named) && !lockedHiddenIds.has(idOf(named))) return named.id
    }
    return String(id || '')
  }
  const resolveId = resolveIdEarly
  const draftIds = new Set(drafts.filter(Boolean).map(idOf))
  const isLocked = (id, name) => lockedHiddenIds.has(String(id || '')) || (name && lockedHiddenNames.has(nameKey(name)))
  const reveal = (id, name) => {
    // Deletes and GitHub hides win. Never resurrect a removed product.
    if (isLocked(id, name)) return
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
    } else if (remote && !hidden(remote) && !isLocked(canonicalId, draft.name)) {
      // Price is deliberately private; do not copy stale shared fields.
      // Do not flag cards for manual review — the save queue rebases and retries itself.
      if (Object.hasOwn(draft, 'price')) rows.set(canonicalId, {
        ...rows.get(canonicalId),
        price: draft.price,
      })
    } else if (!remote && receipt?.type === 'upsert') {
      // A successful save must stay visible even when the snapshot has not
      // caught up yet, including after the old 120s window — unless the user
      // already deleted this product.
      if (isLocked(canonicalId, draft.name) || hidden(byId.get(canonicalId))) {
        // keep hidden
      } else {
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
      }
    } else if (!remote && !receipt && !isCanonical(id)) {
      // Ambiguous pre-upgrade local-only records are preserved, never uploaded
      // automatically and never used to replace an existing shared product.
      // A draft that only restates a hidden/deleted product must stay gone.
      if (!isLocked(id, draft.name) && !hidden(byName.get(nameKey(draft.name)))) {
        rows.set(id, { ...draft, localOnly: true })
      }
    }
  }
  for (const job of pending) {
    if (job.type !== 'delete') continue
    const id = String(resolveId(idOf(job), job.name || job.product?.name))
    lockHidden(id, job.name || job.product?.name)
  }
  for (const receipt of receipts) {
    if (deleteAwaitingSnapshot(receipt, byId.get(String(receipt.id)), stamp)) {
      lockHidden(String(receipt.id || ''), receipt.name)
      lockHidden(String(receipt.localId || ''), receipt.name)
    }
  }
  for (const id of localDeleted || []) lockHidden(String(id), '')
  return {
    products: [...rows.values()].filter(row => !hiddenIds.has(idOf(row)) && !hiddenNames.has(nameKey(row.name)) && !isLocked(idOf(row), row.name)),
    hiddenIds: [...hiddenIds],
    hiddenNames: [...hiddenNames],
  }
}

export function recoveryEdits(drafts, pending, receipts) {
  const queued = new Set(pending.map(row => idOf(row)))
  const ack = new Map(receipts.map(row => [String(row.localId), row.draftRevision]))
  return drafts.filter(row => row.syncDraftRevision && !queued.has(idOf(row)) && ack.get(idOf(row)) !== row.syncDraftRevision)
}
