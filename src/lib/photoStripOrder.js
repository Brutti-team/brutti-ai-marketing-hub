export const DEFAULT_PHOTO_LIMIT_HINT = 'You can add up to 6 images.'
export const DEMOTE_COVER_ID = '__demote_cover__'

/** Stop the browser's native image / link drag so thumbnail reorder can finish. */
export function preventNativeImageDrag(event) {
  if (!event) return false
  if (typeof event.preventDefault === 'function') event.preventDefault()
  if (typeof event.stopPropagation === 'function') event.stopPropagation()
  return false
}


export function moveItem(list, fromIndex, toIndex) {
  if (!Array.isArray(list)) return []
  const from = Number(fromIndex)
  const to = Number(toIndex)
  if (!Number.isInteger(from) || !Number.isInteger(to)) return list.slice()
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list.slice()
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function isRemoteId(id) {
  return String(id || '').startsWith('remote-')
}

function isPrimaryId(id) {
  return String(id || '') === 'primary'
}

function coverIsDataUrl(value) {
  return String(value || '').startsWith('data:')
}

/**
 * Map a visually reordered photo strip back to the product form fields.
 * Cover is always items[0]. Remaining public URLs stay in extraImageUrls and
 * remaining local blobs stay in extraImageIds (the existing save path).
 */
export function planGalleryReorder(items, current = {}) {
  // A cover that was kept on this device after an earlier save sits in
  // existingImageUrl as a data: link. It is still a local photo, never a public URL.
  const rawExisting = String(current.existingImageUrl || current.imageUrl || '')
  const imageDataUrl = String(current.imageDataUrl || '') || (coverIsDataUrl(rawExisting) ? rawExisting : '')
  const existingImageUrl = coverIsDataUrl(rawExisting) ? '' : rawExisting
  const currentName = current.imageName || ''
  const extras = Array.isArray(current.extraImageIds) ? current.extraImageIds : []
  const extraById = new Map(extras.map((entry) => [entry.id, entry]))
  const coverIsData = coverIsDataUrl(imageDataUrl)

  if (!Array.isArray(items) || !items.length) {
    return {
      imageDataUrl: '',
      existingImageUrl: '',
      imageName: '',
      extraImageUrls: [],
      extraImageIds: [],
      promoteLocal: null,
      demoteCoverToLocal: coverIsData && imageDataUrl ? { dataUrl: imageDataUrl, name: currentName } : null,
    }
  }

  const first = items[0]
  let imageDataUrlOut = ''
  let existingImageUrlOut = ''
  let imageNameOut = currentName
  let promoteLocal = null
  let demoteCoverToLocal = null

  if (isPrimaryId(first?.id)) {
    if (coverIsData) imageDataUrlOut = imageDataUrl
    else existingImageUrlOut = existingImageUrl || (coverIsDataUrl(first.src) ? '' : first.src || '')
  } else if (isRemoteId(first?.id)) {
    existingImageUrlOut = first.src || ''
    imageNameOut = first.name || ''
    if (coverIsData && imageDataUrl) demoteCoverToLocal = { dataUrl: imageDataUrl, name: currentName }
  } else if (first?.id) {
    promoteLocal = { id: first.id, name: first.name || extraById.get(first.id)?.name || '' }
    imageNameOut = promoteLocal.name
    if (coverIsData && imageDataUrl) demoteCoverToLocal = { dataUrl: imageDataUrl, name: currentName }
  }

  const extraImageUrls = []
  const extraImageIds = []
  const pushRest = (item) => {
    if (!item) return
    if (isPrimaryId(item.id)) {
      if (coverIsData && imageDataUrl) extraImageIds.push({ id: DEMOTE_COVER_ID, name: currentName })
      else if (existingImageUrl || (item.src && !coverIsDataUrl(item.src))) extraImageUrls.push(existingImageUrl || item.src)
      return
    }
    if (isRemoteId(item.id)) {
      if (item.src) extraImageUrls.push(item.src)
      return
    }
    if (item.id && item.id !== promoteLocal?.id) {
      extraImageIds.push({ id: item.id, name: item.name || extraById.get(item.id)?.name || '' })
    }
  }
  items.slice(1).forEach(pushRest)

  return {
    imageDataUrl: imageDataUrlOut,
    existingImageUrl: existingImageUrlOut,
    imageName: imageNameOut,
    extraImageUrls,
    extraImageIds,
    promoteLocal,
    demoteCoverToLocal,
  }
}

export function visiblePhotoStripMessages({ busy = false, helper = '', error = '', info = '' } = {}) {
  const hint = String(helper || DEFAULT_PHOTO_LIMIT_HINT).trim()
  const err = String(error || '').trim()
  const sameLimit = err && hint && err.toLowerCase() === hint.toLowerCase()
  return {
    status: busy ? 'Shrinking image…' : '',
    hint: busy || sameLimit ? '' : hint,
    error: err,
    info: String(info || ''),
  }
}
