// Read arrays from localStorage without wiping data, and skip entries that
// would crash render (null / non-objects). Valid product records are kept
// as-is, including unusual fields and imageDataUrl values.

export function isPlainRecord(item) {
  return Boolean(item) && typeof item === 'object' && !Array.isArray(item)
}

export function sanitizeRecordList(value) {
  if (Array.isArray(value)) return value.filter(isPlainRecord)
  if (value && Array.isArray(value.edits)) return value.edits.filter(isPlainRecord)
  return []
}

export function sanitizeIdList(value) {
  if (!Array.isArray(value)) return []
  return value.map((id) => String(id || '')).filter(Boolean)
}

export function readStoredJson(key) {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: true, missing: true, value: null }
  }
  try {
    const saved = window.localStorage.getItem(key)
    if (saved == null || saved === '') return { ok: true, missing: true, value: null }
    return { ok: true, missing: false, value: JSON.parse(saved) }
  } catch (error) {
    return { ok: false, missing: false, value: null, error }
  }
}
