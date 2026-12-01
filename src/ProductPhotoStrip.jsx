import { useEffect, useRef, useState } from 'react'
import ProductImageGallery from './ProductImageGallery'
import { gallerySourcesForProduct, useGalleryUrls } from './lib/productGallery'
import { MAX_GALLERY_IMAGES } from './lib/productImageStore'
import {
  asFileInputEvent,
  dataTransferHasFiles,
  filesFromClipboard,
  filesFromDataTransfer,
  isTypingTarget,
} from './lib/imagePickerFiles'

const DROP_HINT = 'Drag, paste (Ctrl+V) or choose a photo'
// Hidden on Michelle's request (30 Nov 2026); drag/paste still works.
const SHOW_DROP_HINT = false
const SHOW_PHOTO_COUNT = false

export default function ProductPhotoStrip({
  primarySrc = '',
  primaryName = '',
  extraImageIds = [],
  remoteImageUrls = [],
  onAddFiles,
  onRemoveAt,
  busy = false,
  error = '',
  helper = '',
  disabled = false,
  accept = 'image/*',
  onDownload,
}) {
  const { extras, urls } = useGalleryUrls(extraImageIds)
  const localSources = gallerySourcesForProduct(primarySrc, extras, urls, primaryName)
  const sharedSources = remoteImageUrls.map((src, i) => ({ src, id: `remote-${i}`, name: '' })).filter(item => item.src)
  const sources = primarySrc ? [localSources[0], ...sharedSources, ...localSources.slice(1)] : [...sharedSources, ...localSources]
  const count = (primarySrc ? 1 : 0) + sharedSources.length + extras.length
  const atMax = count >= MAX_GALLERY_IMAGES
  const rootRef = useRef(null)
  const dragDepth = useRef(0)
  const [dragOver, setDragOver] = useState(false)

  const deliverFiles = (files) => {
    if (disabled || busy || !onAddFiles || !files.length) return
    onAddFiles(asFileInputEvent(files))
  }

  const onDragEnter = (event) => {
    if (disabled || !dataTransferHasFiles(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current += 1
    setDragOver(true)
  }

  const onDragOver = (event) => {
    if (disabled || !dataTransferHasFiles(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = (event) => {
    if (!dataTransferHasFiles(event.dataTransfer) && dragDepth.current === 0) return
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragOver(false)
  }

  const onDrop = (event) => {
    event.preventDefault()
    dragDepth.current = 0
    setDragOver(false)
    if (disabled || busy) return
    deliverFiles(filesFromDataTransfer(event.dataTransfer, accept))
  }

  useEffect(() => {
    if (disabled) return undefined
    const resetDrag = () => {
      dragDepth.current = 0
      setDragOver(false)
    }
    const onDocDragOver = (event) => {
      if (!dataTransferHasFiles(event.dataTransfer)) return
      event.preventDefault()
    }
    const onDocDrop = (event) => {
      if (!dataTransferHasFiles(event.dataTransfer)) return
      if (!rootRef.current?.contains(event.target)) event.preventDefault()
    }
    const onPaste = (event) => {
      if (disabled || busy || !onAddFiles) return
      if (isTypingTarget(event.target)) return
      const files = filesFromClipboard(event.clipboardData, accept)
      if (!files.length) return
      event.preventDefault()
      onAddFiles(asFileInputEvent(files))
    }
    document.addEventListener('dragover', onDocDragOver)
    document.addEventListener('drop', onDocDrop)
    document.addEventListener('paste', onPaste)
    window.addEventListener('dragend', resetDrag)
    return () => {
      document.removeEventListener('dragover', onDocDragOver)
      document.removeEventListener('drop', onDocDrop)
      document.removeEventListener('paste', onPaste)
      window.removeEventListener('dragend', resetDrag)
    }
  }, [accept, busy, disabled, onAddFiles])

  return (
    <div
      ref={rootRef}
      className={`photo-editor${dragOver ? ' is-drop-target' : ''}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {sources.length > 1 ? (
        <div className="photo-editor-preview" style={{ height: 180, maxWidth: 280, margin: '0 auto 0.7rem', borderRadius: 12, overflow: 'hidden', background: '#111' }}>
          <ProductImageGallery sources={sources} alt={primaryName || 'Photos'} fit="contain" showDownload={false} plainImg imgClassName="photo-editor-preview-img" />
        </div>
      ) : null}
      <div className="photo-strip">
        {sources.map((item, index) => (
          <div key={item.id || item.src} className={`photo-strip-item${index === 0 ? ' is-primary' : ''}`}>
            <img src={item.src} alt={item.name || `Photo ${index + 1}`} />
            <button type="button" className="photo-strip-remove" aria-label="Remove photo" disabled={disabled || busy} onClick={() => onRemoveAt(index, item)}>×</button>
            {onDownload ? <button type="button" className="photo-strip-download" aria-label="Download" disabled={disabled || busy} onClick={() => onDownload(item, index)}>↓</button> : null}
          </div>
        ))}
        {!atMax ? (
          <label className="photo-strip-add">
            <span>+</span>
            {count ? 'Add photos' : 'Add photo'}
            <input type="file" accept={accept} multiple disabled={disabled || busy} onChange={onAddFiles} />
          </label>
        ) : null}
      </div>
      <p className="photo-strip-hint">
        {busy ? 'Shrinking image…' : (
          <>
            {SHOW_DROP_HINT ? <span className="photo-strip-drop-hint">{DROP_HINT}</span> : null}
            <span>{helper || 'You can add up to 6 images.'}</span>
            {SHOW_PHOTO_COUNT ? ` ${count} / ${MAX_GALLERY_IMAGES}` : null}
          </>
        )}
      </p>
      {error ? <p className="photo-strip-error">{error}</p> : null}
    </div>
  )
}
