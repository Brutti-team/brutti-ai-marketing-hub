// Shared "notification is read" list (Michelle, 10 Dec 2026): mark read once, read on every device.
// Same rules in the app and in the Worker: a read mark is only ever added (union), never undone,
// so an old or empty device can never bring back a notification another device already cleared.
export const MAX_READ_KEYS = 300
export const MAX_KEY_LENGTH = 300
export const READ_TTL_MS = 120 * 24 * 60 * 60 * 1000

export function cleanReadMap(value, now = Date.now()) {
  const out = {}
  const source = Array.isArray(value) ? Object.fromEntries(value.map((key) => [key, now])) : (value && typeof value === 'object' ? value : {})
  for (const [key, stamp] of Object.entries(source)) {
    const text = String(key || '')
    if (!text || text.length > MAX_KEY_LENGTH) continue
    const at = Number(stamp)
    out[text] = Number.isFinite(at) && at > 0 ? Math.min(at, now + 60000) : now
  }
  return out
}

export function pruneReadMap(map, now = Date.now()) {
  const entries = Object.entries(map).filter(([, at]) => now - at < READ_TTL_MS)
  entries.sort((a, b) => b[1] - a[1])
  return Object.fromEntries(entries.slice(0, MAX_READ_KEYS))
}

// Union of two maps; the newest time wins per key.
export function mergeReadMaps(a, b, now = Date.now()) {
  const out = { ...cleanReadMap(a, now) }
  for (const [key, at] of Object.entries(cleanReadMap(b, now))) out[key] = Math.max(out[key] || 0, at)
  return pruneReadMap(out, now)
}
