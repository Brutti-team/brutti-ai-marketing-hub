// Collect image (or accepted media) files from a file picker, drag-and-drop,
// or clipboard paste so every add-photo path can reuse the same compress / save handlers.

export function isImageFile(file) {
  if (!file) return false
  if (file.type && file.type.startsWith('image/')) return true
  return /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name || '')
}

export function isVideoFile(file) {
  if (!file) return false
  if (file.type && file.type.startsWith('video/')) return true
  return /\.(mp4|mov|webm|m4v|avi|mpeg|mpg)$/i.test(file.name || '')
}

export function isAcceptedFile(file, accept = 'image/*') {
  if (!file) return false
  const tokens = String(accept || 'image/*').split(',').map((token) => token.trim()).filter(Boolean)
  if (!tokens.length) return isImageFile(file)
  return tokens.some((token) => {
    if (token === 'image/*') return isImageFile(file)
    if (token === 'video/*') return isVideoFile(file)
    if (token.endsWith('/*')) return Boolean(file.type) && file.type.startsWith(token.slice(0, -1))
    if (file.type && file.type === token) return true
    const ext = token.includes('/') ? token.split('/')[1] : token.replace(/^\./, '')
    if (!ext) return false
    const aliases = ext === 'jpeg' ? '(jpe?g)' : ext.replace(/x-/, '')
    return new RegExp(`\\.${aliases}$`, 'i').test(file.name || '')
  })
}

export function dataTransferHasFiles(dataTransfer) {
  if (!dataTransfer) return false
  const types = dataTransfer.types
  if (types) {
    const list = typeof types.contains === 'function'
      ? ['Files', 'application/x-moz-file', 'public.file-url'].filter((type) => types.contains(type))
      : Array.from(types)
    if (list.includes('Files') || list.includes('application/x-moz-file') || list.includes('public.file-url')) return true
  }
  const items = dataTransfer.items
  if (items && items.length) {
    for (let i = 0; i < items.length; i += 1) {
      if (items[i]?.kind === 'file') return true
    }
  }
  return Boolean(dataTransfer.files && dataTransfer.files.length)
}

/** True when a dragleave has actually left the dropzone, not just moved onto a child. */
export function isLeavingDropTarget(event) {
  const root = event?.currentTarget
  if (!root) return true
  const related = event.relatedTarget
  if (related && typeof root.contains === 'function' && root.contains(related)) return false
  if (typeof root.getBoundingClientRect === 'function' && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
    const rect = root.getBoundingClientRect()
    if (event.clientX > rect.left && event.clientX < rect.right && event.clientY > rect.top && event.clientY < rect.bottom) {
      return false
    }
  }
  return true
}

function withInferredType(file) {
  if (!file || file.type) return file
  const match = /\.(png|jpe?g|webp|gif|bmp|mp4|mov|webm|m4v)$/i.exec(file.name || '')
  if (!match) return file
  const ext = match[1].toLowerCase()
  const mime = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    m4v: 'video/mp4',
  }[ext]
  if (!mime) return file
  return new File([file], file.name, { type: mime, lastModified: file.lastModified })
}

function namedFile(file, fallback = 'pasted-image') {
  const typed = withInferredType(file)
  if (typed.name) return typed
  const subtype = (typed.type && typed.type.split('/')[1]) || 'png'
  const ext = subtype === 'jpeg' ? 'jpg' : subtype.replace(/[^a-z0-9]+/gi, '') || 'png'
  return new File([typed], `${fallback}.${ext}`, { type: typed.type || 'image/png', lastModified: typed.lastModified })
}

export function fileSignature(file) {
  if (!file) return ''
  return `${file.name || ''}:${file.size || 0}:${file.lastModified || 0}:${file.type || ''}`
}

/** Signature that still matches after IndexedDB stores a File as a Blob (lastModified may be lost). */
export function looseFileSignature(file) {
  if (!file) return ''
  return `${file.name || ''}:${file.size || 0}:${file.type || ''}`
}

export function normalizePhotoSrc(src) {
  return String(src || '').trim()
}

export function isSamePhotoSrc(a, b) {
  const left = normalizePhotoSrc(a)
  const right = normalizePhotoSrc(b)
  return Boolean(left && right && left === right)
}

function signatureList(existingSignatures) {
  if (!existingSignatures) return []
  return Array.from(existingSignatures).filter(Boolean)
}

export function uniqueAcceptedFiles(files, accept = 'image/*', existingSignatures = []) {
  const seen = new Set(signatureList(existingSignatures))
  const out = []
  let skipped = 0
  for (const raw of files || []) {
    const file = namedFile(raw)
    if (!isAcceptedFile(file, accept)) continue
    const key = fileSignature(file)
    if (seen.has(key)) {
      skipped += 1
      continue
    }
    seen.add(key)
    out.push(file)
  }
  return { files: out, skipped }
}

function uniqueAccepted(files, accept, existingSignatures) {
  return uniqueAcceptedFiles(files, accept, existingSignatures).files
}

function collectFromList(data, accept, existingSignatures) {
  if (!data) return []
  const fromItems = []
  for (const item of Array.from(data.items || [])) {
    if (item.kind !== 'file') continue
    if (item.type && accept && !isAcceptedFile({ type: item.type, name: '' }, accept) && !item.type.startsWith('image/')) continue
    const file = item.getAsFile()
    if (file) fromItems.push(file)
  }
  // Prefer DataTransferItemList. `files` is usually the same list and must not be concatenated
  // (that is what made one dropped photo appear twice).
  const source = fromItems.length ? fromItems : Array.from(data.files || [])
  return uniqueAccepted(source, accept, existingSignatures)
}

export function filesFromDataTransfer(dataTransfer, accept = 'image/*', existingSignatures = []) {
  return collectFromList(dataTransfer, accept, existingSignatures)
}

export function filesFromClipboard(clipboardData, accept = 'image/*', existingSignatures = []) {
  return collectFromList(clipboardData, accept, existingSignatures)
}

export function asFileInputEvent(files) {
  return { target: { files: Array.from(files || []), value: '' } }
}

export function isTypingTarget(target) {
  if (!target || typeof target.closest !== 'function') return false
  const el = target.closest('input, textarea, select, [contenteditable="true"]')
  if (!el) return false
  return el.getAttribute('type') !== 'file'
}
