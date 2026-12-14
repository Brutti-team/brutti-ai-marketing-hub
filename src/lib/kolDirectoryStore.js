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
  return mergeKols(base, loadLocalKols())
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
