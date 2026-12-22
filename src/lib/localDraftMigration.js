// Move browser-only Product Library drafts into the shared GitHub catalog
// through the existing Worker save path. Runs only when GitHub save is set up.
// Price is never included in the upload payload.
import { normalizePhotoPath } from './sharedProductSync.js'

export const MIGRATION_HISTORY_KEY = 'brutti-local-draft-migration-v1'
export const MIGRATION_RETRY_MS = 5 * 60 * 1000

export function nameKey(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s\u00a0]+/g, ' ')
}

export function photoKeys(row) {
  const urls = [row?.imageUrl, row?.existingImageUrl, ...(row?.extraImageUrls || [])]
  return [...new Set(urls
    .map(value => normalizePhotoPath(value))
    .filter(value => value && !/^(data:|blob:)/i.test(value)))]
}

export function findCatalogDuplicate(draft, shared = [], { canonicalName = nameKey } = {}) {
  const rows = (shared || []).filter(Boolean)
  const id = String(draft?.id || '')
  if (id) {
    const byId = rows.find(row => String(row.id) === id)
    if (byId) return { reason: 'id', product: byId }
  }
  const draftName = canonicalName(draft?.name)
  if (draftName) {
    const byName = rows.find(row => canonicalName(row.name) === draftName)
    if (byName) return { reason: 'name', product: byName }
  }
  const photos = photoKeys(draft)
  if (photos.length) {
    const byPhoto = rows.find(row => photoKeys(row).some(url => photos.includes(url)))
    if (byPhoto) return { reason: 'photo', product: byPhoto }
  }
  return null
}

export function stripPriceFields(product) {
  if (!product || typeof product !== 'object' || Array.isArray(product)) return product
  const out = {}
  for (const [field, value] of Object.entries(product)) {
    const compact = field.replace(/[\s-]+/g, '')
    if (/^price$/i.test(field) || /price/i.test(compact)) continue
    out[field] = value
  }
  return out
}

export function catalogGallery(row) {
  return { cover: row?.imageUrl || '', extras: [...(row?.extraImageUrls || [])] }
}

export function prepareLocalDraftForUpload(draft, { now = Date.now(), revision, catalogRow } = {}) {
  const syncDraftRevision = draft?.syncDraftRevision || revision || (globalThis.crypto?.randomUUID?.() || `migrate-${now}`)
  // New local drafts use an empty base. If this save may attach to an existing
  // catalog row, the base must be that row's gallery, never the draft's own photos.
  const syncBaseGallery = catalogRow
    ? catalogGallery(catalogRow)
    : { cover: '', extras: [] }
  return {
    ...draft,
    syncDraftRevision,
    syncProtected: true,
    syncBaseGallery,
  }
}

export function readMigrationHistory(storage) {
  try {
    const raw = storage?.getItem?.(MIGRATION_HISTORY_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function writeMigrationHistory(storage, history) {
  try {
    storage?.setItem?.(MIGRATION_HISTORY_KEY, JSON.stringify(history || {}))
  } catch {
    // Storage blocked; the next session will retry safely.
  }
}

export function recordMigration(history, id, status, { at = Date.now(), error = '' } = {}) {
  const next = { ...(history || {}) }
  next[String(id)] = { status, at, ...(error ? { error: String(error) } : {}) }
  return next
}

function pendingIds(pending = []) {
  return new Set((pending || []).map(job => String(job?.id || job?.product?.id || '')).filter(Boolean))
}

function receiptFor(draft, receipts = []) {
  const id = String(draft?.id || '')
  return (receipts || []).find(row => String(row.localId) === id || String(row.id) === id) || null
}

function canRetry(entry, now, retryAfter) {
  if (!entry || entry.status !== 'failed') return true
  return !Number.isFinite(entry.at) || now >= entry.at + retryAfter
}

export function selectLocalDraftsToMigrate({
  products = [],
  shared = [],
  pending = [],
  receipts = [],
  history = {},
  now = Date.now(),
  retryAfter = MIGRATION_RETRY_MS,
  canonicalName = nameKey,
} = {}) {
  const queued = pendingIds(pending)
  const migrate = []
  const skip = []
  for (const product of products || []) {
    if (!product?.localOnly) continue
    const id = String(product.id || '')
    if (!id) continue
    const receipt = receiptFor(product, receipts)
    if (receipt?.id && /^BR-\d+$/i.test(String(receipt.id))) {
      skip.push({ product, reason: 'uploaded' })
      continue
    }
    if (queued.has(id)) {
      skip.push({ product, reason: 'pending' })
      continue
    }
    const previous = history[id]
    if (previous?.status === 'skipped-duplicate' || previous?.status === 'uploaded') {
      skip.push({ product, reason: previous.status })
      continue
    }
    if (!canRetry(previous, now, retryAfter)) {
      skip.push({ product, reason: 'backoff' })
      continue
    }
    const duplicate = findCatalogDuplicate(product, shared, { canonicalName })
    if (duplicate) {
      skip.push({ product, reason: 'skipped-duplicate', match: duplicate })
      continue
    }
    migrate.push(product)
  }
  return { migrate, skip }
}

export function recordSkippedMigrationDuplicate(storage, id, { at = Date.now() } = {}) {
  if (!id) return readMigrationHistory(storage)
  const nextHistory = recordMigration(readMigrationHistory(storage), id, 'skipped-duplicate', { at })
  if (storage) writeMigrationHistory(storage, nextHistory)
  return nextHistory
}

export async function migrateLocalOnlyProducts({
  configured,
  products = [],
  shared = [],
  pending = [],
  receipts = [],
  history,
  storage,
  now = Date.now(),
  retryAfter = MIGRATION_RETRY_MS,
  canonicalName = nameKey,
  queueSave,
  rememberDraft,
  loadShared,
} = {}) {
  if (!configured) return { attempted: 0, queued: 0, skipped: 0, failed: 0, skippedReasons: {} }
  let sharedRows = shared || []
  if (loadShared) {
    try {
      const fresh = await loadShared()
      if (Array.isArray(fresh) && fresh.length) sharedRows = fresh
    } catch {
      // Keep the snapshot already in memory if a live refresh fails.
    }
  }
  let nextHistory = { ...(history || (storage ? readMigrationHistory(storage) : {})) }
  const selected = selectLocalDraftsToMigrate({ products, shared: sharedRows, pending, receipts, history: nextHistory, now, retryAfter, canonicalName })
  for (const item of selected.skip) {
    if (item.reason === 'skipped-duplicate' || item.reason === 'uploaded') {
      nextHistory = recordMigration(nextHistory, item.product.id, item.reason, { at: now })
    }
  }
  let queued = 0
  let failed = 0
  let skipped = selected.skip.length
  for (const product of selected.migrate) {
    const match = findCatalogDuplicate(product, sharedRows, { canonicalName })
    if (match) {
      nextHistory = recordMigration(nextHistory, product.id, 'skipped-duplicate', { at: now })
      skipped += 1
      continue
    }
    const prepared = prepareLocalDraftForUpload(product, { now, catalogRow: null })
    try {
      if (rememberDraft) await rememberDraft(prepared)
      if (!queueSave) throw new Error('GitHub save path is missing.')
      const result = await queueSave(stripPriceFields(prepared))
      if (result && result.queued === false) throw result.error || new Error('Could not queue the change. Please retry.')
      nextHistory = recordMigration(nextHistory, prepared.id, 'queued', { at: now })
      queued += 1
    } catch (error) {
      nextHistory = recordMigration(nextHistory, product.id, 'failed', { at: now, error: error?.message || 'Queue failed' })
      failed += 1
    }
  }
  if (storage) writeMigrationHistory(storage, nextHistory)
  const skippedReasons = {}
  for (const item of selected.skip) skippedReasons[item.reason] = (skippedReasons[item.reason] || 0) + 1
  if (skipped > selected.skip.length) skippedReasons['skipped-duplicate'] = (skippedReasons['skipped-duplicate'] || 0) + (skipped - selected.skip.length)
  return {
    attempted: selected.migrate.length,
    queued,
    failed,
    skipped,
    skippedReasons,
    history: nextHistory,
  }
}
