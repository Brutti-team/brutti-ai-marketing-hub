// BD-79: keep a photo save from failing on a gallery entry the Worker refuses.
// The Worker rejects a gallery that holds a data:, blob: or javascript: link
// ("Invalid gallery URL."). Photos that live on this device travel in `photos`,
// never in the gallery list, so such an entry is only ever a leftover. Clean it
// up right before sending so a stuck queued edit heals itself on the next sync.
// Pure helpers. Price is never read or written here.

export const UNSAFE_GALLERY_URL = /^(data:|blob:|javascript:)/i
const REPO_URL = /^https:\/\/(?:brutti-team\.github\.io\/brutti-hub-data|raw\.githubusercontent\.com\/Brutti-team\/brutti-hub-data\/main)\//i
const DATA_IMAGE = /^data:image\/[a-z0-9.+-]+;base64,/i
const MAX_SLOT = 6

// Public repo links become the plain repo path the Worker stores (no host, no ?rev=/?v=).
export function cleanGalleryUrl(value) {
  const url = String(value ?? '').trim()
  if (!url || UNSAFE_GALLERY_URL.test(url)) return url
  if (REPO_URL.test(url)) return url.replace(REPO_URL, '').replace(/[?#].*$/, '')
  return url
}

export function isUnsafeGalleryUrl(value) {
  return UNSAFE_GALLERY_URL.test(String(value ?? '').trim())
}

export function galleryHasUnsafeUrl(gallery) {
  if (!gallery) return false
  return [gallery.cover, ...(Array.isArray(gallery.extras) ? gallery.extras : [])].some(isUnsafeGalleryUrl)
}

function cleanList(gallery) {
  return {
    cover: cleanGalleryUrl(gallery?.cover),
    extras: (Array.isArray(gallery?.extras) ? gallery.extras : []).map(cleanGalleryUrl),
  }
}

// gallery: { cover, extras } as queued. baseGallery: the gallery the edit started from.
// photos: unpacked upload entries ({ slot, dataUrl, name }).
// Unsafe entries are removed. A data: image that is not already uploaded in `photos`
// is turned into an upload so the picture is kept instead of lost.
export function prepareGalleryPayload({ gallery = null, baseGallery = null, photos = [] } = {}) {
  const out = { gallery, baseGallery, photos, salvaged: 0, dropped: 0 }
  if (baseGallery) {
    const base = cleanList(baseGallery)
    const before = [base.cover, ...base.extras]
    out.baseGallery = { cover: isUnsafeGalleryUrl(base.cover) ? '' : base.cover, extras: base.extras.filter((url) => url && !isUnsafeGalleryUrl(url)) }
    out.dropped += before.filter(isUnsafeGalleryUrl).length
  }
  if (!gallery) return out
  const clean = cleanList(gallery)
  const unsafe = []
  let cover = clean.cover
  if (isUnsafeGalleryUrl(cover)) { unsafe.push({ url: cover, cover: true }); cover = '' }
  const extras = []
  for (const url of clean.extras) {
    if (!url) continue
    if (isUnsafeGalleryUrl(url)) unsafe.push({ url, cover: false })
    else extras.push(url)
  }
  const nextPhotos = [...(photos || [])]
  const used = new Set(nextPhotos.map((photo) => Number(photo?.slot)).filter(Number.isInteger))
  let nextSlot = Math.max(1 + extras.length, ...used)
  const sameImage = (url) => nextPhotos.some((photo) => (photo?.dataUrl || photo?.dataURL) === url)
  for (const item of unsafe) {
    if (!DATA_IMAGE.test(item.url) || sameImage(item.url)) { out.dropped += 1; continue }
    let slot = 0
    if (item.cover && !used.has(1)) slot = 1
    else { nextSlot += 1; slot = nextSlot }
    if (slot > MAX_SLOT) { out.dropped += 1; continue }
    used.add(slot)
    nextPhotos.push({ slot, dataUrl: item.url, name: `photo-${slot}.jpg` })
    out.salvaged += 1
  }
  out.gallery = { cover, extras }
  out.photos = nextPhotos
  return out
}
