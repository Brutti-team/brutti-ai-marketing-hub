import { useCallback, useEffect, useRef, useState } from 'react'
import ProductImageGallery from './ProductImageGallery'
import { gallerySourcesForProduct, useGalleryUrls } from './lib/productGallery'
import { MAX_GALLERY_IMAGES } from './lib/productImageStore'
import {
  asFileInputEvent,
  dataTransferHasFiles,
  fileSignature,
  filesFromClipboard,
  filesFromDataTransfer,
  isLeavingDropTarget,
  isTypingTarget,
  uniqueAcceptedFiles,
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
  const inputRef = useRef(null)
  const addingRef = useRef(false)
  const ignoreChangeUntilRef = useRef(0)
  const signaturesRef = useRef(new Set())
  const [dragOver, setDragOver] = useState(false)
  const [info, setInfo] = useState('')

  useEffect(() => {
    if (count === 0) signaturesRef.current = new Set()
  }, [count])

  useEffect(() => {
    if (!busy) addingRef.current = false
  }, [busy])

  const deliverFiles = useCallback((files) => {
    if (disabled || busy || addingRef.current || !onAddFiles) return
    const { files: unique, skipped } = uniqueAcceptedFiles(files, accept, signaturesRef.current)
    if (!unique.length) {
      if (skipped) setInfo(skipped === 1 ? 'Photo already added.' : 'Those photos are already added.')
      return
    }
    unique.forEach((file) => signaturesRef.current.add(fileSignature(file)))
    addingRef.current = true
    setInfo(skipped ? (skipped === 1 ? 'Skipped a photo that was already added.' : `Skipped ${skipped} photos that were already added.`) : '')
    onAddFiles(asFileInputEvent(unique))
  }, [accept, busy, disabled, onAddFiles])

  const onDragEnter = (event) => {
    if (disabled || busy || !dataTransferHasFiles(event.dataTransfer)) return
    event.preventDefault()
    setDragOver(true)
  }

  const onDragOver = (event) => {
    if (disabled || busy) return
    if (!dataTransferHasFiles(event.dataTransfer) && !dragOver) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = (event) => {
    if (!dragOver) return
    event.preventDefault()
    if (!isLeavingDropTarget(event)) return
    setDragOver(false)
  }

  const onDrop = (event) => {
    event.preventDefault()
    event.stopPropagation()
    setDragOver(false)
    ignoreChangeUntilRef.current = Date.now() + 800
    if (inputRef.current) inputRef.current.value = ''
    if (disabled || busy) return
    deliverFiles(filesFromDataTransfer(event.dataTransfer, accept, signaturesRef.current))
  }

  const onFileChange = (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (Date.now() < ignoreChangeUntilRef.current) return
    deliverFiles(files)
  }

  const openPicker = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled || busy) return
    inputRef.current?.click()
  }

  useEffect(() => {
    if (disabled) return undefined
    const resetDrag = () => {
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
      const files = filesFromClipboard(event.clipboardData, accept, signaturesRef.current)
      if (!files.length) return
      event.preventDefault()
      deliverFiles(files)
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
  }, [accept, busy, deliverFiles, disabled, onAddFiles])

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
          <button type="button" className="photo-strip-add" disabled={disabled || busy} onClick={openPicker} aria-label={count ? 'Add photos' : 'Add photo'}>
            <span>+</span>
            {count ? 'Add photos' : 'Add photo'}
          </button>
        ) : null}
        <input
          ref={inputRef}
          className="photo-strip-file"
          type="file"
          accept={accept}
          multiple
          disabled={disabled || busy}
          tabIndex={-1}
          onChange={onFileChange}
        />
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
      {info ? <p className="photo-strip-info">{info}</p> : null}
      {error ? <p className="photo-strip-error">{error}</p> : null}
    </div>
  )
}
