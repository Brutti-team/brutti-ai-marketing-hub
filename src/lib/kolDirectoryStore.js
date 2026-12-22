// Local overlay for KOL Sabah directory records.
// New and edited rows are saved in this browser, then optionally written to
// kol.json in brutti-hub-data through the GitHub Worker. The field list is
// the existing KOL schema (see kolSabah.js); this module does not add fields.
import { displayPhone, isHiddenKol, KOL_FIELDS, normalizeKol, sampleKolSabah } from './kolSabah.js'

export const KOL_DIRECTORY_STORAGE_KEY = 'brutti-kol-sabah-v1'

const storage = () => (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null)

const nameKey = (kol) => String(kol?.name || '').trim().toLowerCase()

export function blankKol() {
  const kol = {}
  KOL_FIELDS.forEach((field) => { kol[field] = '' })
  return kol
}

export function loadLocalKols() {
  try {
    const parsed = JSON.parse(storage()?.getItem(KOL_DIRECTORY_STORAGE_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.map(normalizeKol).filter((kol) => kol.name && !isHiddenKol(kol)) : []
  } catch {
    return []
  }
}

function persist(list) {
  storage()?.setItem(KOL_DIRECTORY_STORAGE_KEY, JSON.stringify(list.map(normalizeKol)))
  return list
}

export function mergeKols(base, local) {
  const map = new Map()
  for (const kol of Array.isArray(base) ? base : []) {
    const key = nameKey(kol)
    if (key) map.set(key, normalizeKol(kol))
  }
  for (const kol of Array.isArray(local) ? local : []) {
    const key = nameKey(kol)
    if (key) map.set(key, { ...(map.get(key) || {}), ...normalizeKol(kol) })
  }
  return [...map.values()]
}

export function kolNames(list) {
  return new Set((Array.isArray(list) ? list : []).map(nameKey).filter(Boolean))
}

export function visibleDirectoryKols(remote, bundled) {
  // Keep bundled sample rows (e.g. Jay Tamjit) when live kol.json omits them.
  // Remote records still win on a matching name so Susi Shaundal and sheet edits stay.
  const sample = (Array.isArray(bundled) ? bundled : sampleKolSabah()).map(normalizeKol).filter((kol) => kol.name)
  const fromRemote = Array.isArray(remote) ? remote.map(normalizeKol).filter((kol) => kol.name) : []
  const base = fromRemote.length ? mergeKols(sample, fromRemote) : sample
  return mergeKols(base, loadPendingLocalKols(fromRemote))
    .filter((kol) => kol.name && !isHiddenKol(kol))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

export function campaignKolName(campaign, kols) {
  const saved = String(campaign?.kolName || '').trim()
  if (saved) return saved
  const phone = displayPhone(campaign?.phone)
  if (!phone) return ''
  const hit = (Array.isArray(kols) ? kols : []).find((kol) => displayPhone(kol.businessContact) === phone)
  return hit ? hit.name : ''
}

export function campaignFieldsFromKol(kol) {
  if (!kol?.name) return { kolName: '', phone: '' }
  return {
    kolName: kol.name,
    phone: displayPhone(kol.businessContact),
    tiktok: String(kol.tiktok || '').trim(),
    instagram: String(kol.instagram || '').trim(),
    facebook: String(kol.facebook || '').trim(),
    youtube: String(kol.youtube || '').trim(),
  }
}

// A KOL saved on this device keeps its local copy on top of the shared kol.json only until
// the shared copy shows that save. After that the shared copy wins, so an edit made later
// on the other device is no longer hidden by an old local copy (22 Dec 2026).
export const KOL_SYNCED_STORAGE_KEY = 'brutti-kol-sabah-synced-v1'

function readSynced() {
  try {
    const parsed = JSON.parse(storage()?.getItem(KOL_SYNCED_STORAGE_KEY) || 'null')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch { return null }
}

// Older local copies were already sent (or kept only on this device); treat them as synced
// so the shared list can update them, unless the shared list does not have them at all.
function legacySynced() {
  return Object.fromEntries(loadLocalKols().map((kol) => [nameKey(kol), true]))
}

// Local copy saved on this device: the shared list may lag, so keep showing it.
export function markKolSavedLocally(name) {
  const synced = readSynced() || legacySynced()
  synced[nameKey(name)] = false
  try { storage()?.setItem(KOL_SYNCED_STORAGE_KEY, JSON.stringify(synced)) } catch { /* storage full */ }
}

// GitHub confirmed the save.
export function markKolSynced(name) {
  const synced = readSynced() || legacySynced()
  synced[nameKey(name)] = true
  try { storage()?.setItem(KOL_SYNCED_STORAGE_KEY, JSON.stringify(synced)) } catch { /* storage full */ }
}

// Local copies that still override the shared list.
export function loadPendingLocalKols(remote) {
  const local = loadLocalKols()
  const stored = readSynced()
  // Devices that saved KOLs before this change: their local copies count as synced.
  const synced = stored || (Array.isArray(remote) && remote.length ? legacySynced() : null)
  if (!synced) return local
  const remoteByName = new Map((Array.isArray(remote) ? remote : []).map((kol) => [nameKey(kol), normalizeKol(kol)]))
  return local.filter((kol) => {
    const key = nameKey(kol)
    if (synced[key] !== true) return true // not confirmed on GitHub yet
    const shared = remoteByName.get(key)
    if (!shared) return true // shared copy not loaded or still catching up: keep the local save
    return false // GitHub confirmed this save: the shared copy is the source of truth
  })
}

export function saveLocalKol(record, existing = []) {
  const clean = normalizeKol(record)
  if (!clean.name) throw new Error('KOL name is required.')
  if (isHiddenKol(clean)) throw new Error('A KOL with this name is already in the directory.')
  const key = nameKey(clean)
  const local = loadLocalKols()
  if (local.some((item) => nameKey(item) === key)) {
    return persist(local.map((item) => (nameKey(item) === key ? clean : item)))
  }
  if (kolNames(existing).has(key)) throw new Error('A KOL with this name is already in the directory.')
  return persist([...local, clean])
}

// Payload for kol.json. Only existing KOL fields are sent. Data-URL images
// stay on this device so the data file does not grow with unsynced photos.
export function kolPayloadForGithub(record) {
  const kol = normalizeKol(record)
  if (/^data:/i.test(kol.image)) kol.image = ''
  return kol
}

export { KOL_FIELDS }
