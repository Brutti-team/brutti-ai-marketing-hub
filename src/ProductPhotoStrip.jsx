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
import { moveItem, preventNativeImageDrag, visiblePhotoStripMessages } from './lib/photoStripOrder'

const DROP_HINT = 'Drag, paste (Ctrl+V) or choose a photo'
// Hidden on Michelle's request (30 Nov 2026); drag/paste still works.
const SHOW_DROP_HINT = false
const SHOW_PHOTO_COUNT = false
const LONG_PRESS_MS = 320
const TOUCH_CANCEL_PX = 10
const MOUSE_START_PX = 5

function distance(a, b) {
  return Math.hypot((a?.x || 0) - (b?.x || 0), (a?.y || 0) - (b?.y || 0))
}

function indexFromPoint(clientX, clientY, container) {
  const nodes = [...(container?.querySelectorAll('.photo-strip-item') || [])]
  if (!nodes.length) return -1
  // Use the visual slot, not the original data-photo-index. During a live
  // preview the dragged thumb has already moved, so the original index would
  // look like a no-op drop and snap the strip back.
  let best = 0
  let bestDist = Infinity
  nodes.forEach((node, visualIndex) => {
    const rect = node.getBoundingClientRect()
    const dx = rect.left + rect.width / 2 - clientX
    const dy = rect.top + rect.height / 2 - clientY
    const dist = dx * dx + dy * dy
    if (dist < bestDist) {
      bestDist = dist
      best = visualIndex
    }
  })
  return best
}

export default function ProductPhotoStrip({
  primarySrc = '',
  primaryName = '',
  extraImageIds = [],
  remoteImageUrls = [],
  onAddFiles,
  onRemoveAt,
  onReorder,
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
  const canReorder = Boolean(onReorder) && sources.length > 1 && !disabled && !busy
  const rootRef = useRef(null)
  const inputRef = useRef(null)
  const addingRef = useRef(false)
  const ignoreChangeUntilRef = useRef(0)
  const signaturesRef = useRef(new Set())
  const pressRef = useRef(null)
  const dragRef = useRef(null)
  const sourcesRef = useRef(sources)
  const endingRef = useRef(false)
  const docBoundRef = useRef(null)
  sourcesRef.current = sources
  const [fileDragOver, setFileDragOver] = useState(false)
  const [info, setInfo] = useState('')
  const [drag, setDrag] = useState(null)
  const [fullView, setFullView] = useState(null)
  const messages = visiblePhotoStripMessages({ busy, helper, error, info })

  useEffect(() => {
    if (count === 0) signaturesRef.current = new Set()
  }, [count])

  useEffect(() => {
    if (!busy) addingRef.current = false
  }, [busy])

  useEffect(() => {
    dragRef.current = drag
  }, [drag])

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
    setFileDragOver(true)
  }

  const onDragOver = (event) => {
    if (disabled || busy) return
    if (!dataTransferHasFiles(event.dataTransfer) && !fileDragOver) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = (event) => {
    if (!fileDragOver) return
    event.preventDefault()
    if (!isLeavingDropTarget(event)) return
    setFileDragOver(false)
  }

  const onDrop = (event) => {
    event.preventDefault()
    event.stopPropagation()
    setFileDragOver(false)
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

  const unbindDocPointers = () => {
    const bound = docBoundRef.current
    if (!bound) return
    document.removeEventListener('pointermove', bound.move)
    document.removeEventListener('pointerup', bound.up)
    document.removeEventListener('pointercancel', bound.up)
    document.removeEventListener('lostpointercapture', bound.lost)
    docBoundRef.current = null
  }

  const clearPress = () => {
    if (pressRef.current?.timer) window.clearTimeout(pressRef.current.timer)
    pressRef.current = null
  }

  const releaseCapture = (pointerId, target) => {
    endingRef.current = true
    unbindDocPointers()
    if (pointerId != null) {
      try { target?.releasePointerCapture?.(pointerId) } catch { /* already released */ }
    }
    endingRef.current = false
  }

  const endDrag = (commit) => {
    const current = dragRef.current
    const target = current?.target || pressRef.current?.target
    const pointerId = current?.pointerId ?? pressRef.current?.pointerId
    clearPress()
    releaseCapture(pointerId, target)
    if (commit && current && current.from !== current.over && current.over >= 0) {
      onReorder?.(current.from, current.over, sourcesRef.current)
    }
    dragRef.current = null
    setDrag(null)
  }

  const startDrag = (event, from, el) => {
    const item = sourcesRef.current[from]
    const target = el || pressRef.current?.target || event.currentTarget
    if (!target) return
    const rect = target.getBoundingClientRect()
    const next = {
      from,
      over: from,
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
      src: item?.src || '',
      width: rect.width,
      height: rect.height,
      target,
    }
    dragRef.current = next
    setDrag(next)
    try { target.setPointerCapture(event.pointerId) } catch { /* pointer capture is optional */ }
  }

  const onLostPointerCapture = (event) => {
    if (endingRef.current) return
    const current = dragRef.current
    const press = pressRef.current
    const active = current || press
    if (!active || active.pointerId !== event.pointerId) return
    const target = current?.target || press?.target
    if (!target) return
    try { target.setPointerCapture(event.pointerId) } catch { /* browser may refuse while a native drag is running */ }
  }

  const bindDocPointers = (pointerId) => {
    unbindDocPointers()
    const move = (event) => {
      if (event.pointerId !== pointerId) return
      onItemPointerMove(event)
    }
    const up = (event) => {
      if (event.pointerId !== pointerId) return
      onItemPointerUp(event)
    }
    const lost = (event) => {
      if (event.pointerId !== pointerId) return
      onLostPointerCapture(event)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', up)
    document.addEventListener('lostpointercapture', lost)
    docBoundRef.current = { move, up, lost }
  }

  const onItemPointerDown = (event, index) => {
    if (!canReorder) return
    if (event.button != null && event.button !== 0) return
    if (event.target?.closest?.('button')) return
    const target = event.currentTarget
    // Mouse: block the browser's delayed native image-drag. Touch waits so the page can still scroll.
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') event.preventDefault()
    try { target.setPointerCapture(event.pointerId) } catch { /* pointer capture is optional */ }
    const start = { x: event.clientX, y: event.clientY, from: index, pointerId: event.pointerId, event, target }
    bindDocPointers(event.pointerId)
    if (event.pointerType === 'touch' || event.pointerType === 'pen') {
      pressRef.current = {
        ...start,
        timer: window.setTimeout(() => {
          if (pressRef.current?.pointerId !== start.pointerId) return
          startDrag(pressRef.current.event || event, index, target)
        }, LONG_PRESS_MS),
      }
      return
    }
    pressRef.current = { ...start, timer: null }
  }

  const onItemPointerMove = (event) => {
    const press = pressRef.current
    const current = dragRef.current
    if (!current && press && press.pointerId === event.pointerId) {
      const moved = distance(press, { x: event.clientX, y: event.clientY })
      if (event.pointerType === 'touch' || event.pointerType === 'pen') {
        if (moved > TOUCH_CANCEL_PX) {
          releaseCapture(press.pointerId, press.target)
          clearPress()
        }
        return
      }
      if (moved >= MOUSE_START_PX) startDrag(event, press.from, press.target)
      return
    }
    if (!current || current.pointerId !== event.pointerId) return
    event.preventDefault()
    const over = indexFromPoint(event.clientX, event.clientY, rootRef.current)
    const next = { ...current, x: event.clientX, y: event.clientY, over: over < 0 ? current.over : over }
    dragRef.current = next
    setDrag(next)
  }

  const onItemPointerUp = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      event.preventDefault()
      endDrag(true)
      return
    }
    if (pressRef.current?.pointerId === event.pointerId) {
      releaseCapture(pressRef.current.pointerId, pressRef.current.target)
    }
    clearPress()
  }

  useEffect(() => () => {
    endingRef.current = true
    unbindDocPointers()
  }, [])

  useEffect(() => {
    if (!fullView) return undefined
    const onKeyDown = (event) => { if (event.key === 'Escape') setFullView(null) }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [fullView])

  useEffect(() => {
    if (!drag) return undefined
    const blockScroll = (event) => event.preventDefault()
    document.addEventListener('touchmove', blockScroll, { passive: false })
    document.body.classList.add('is-photo-reorder')
    return () => {
      document.removeEventListener('touchmove', blockScroll)
      document.body.classList.remove('is-photo-reorder')
    }
  }, [drag])

  useEffect(() => {
    if (disabled) return undefined
    const resetDrag = () => {
      setFileDragOver(false)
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

  const shown = drag && drag.over >= 0 && drag.from !== drag.over
    ? moveItem(sources.map((item, index) => ({ item, index })), drag.from, drag.over)
    : sources.map((item, index) => ({ item, index }))

  return (
    <div
      ref={rootRef}
      className={`photo-editor${fileDragOver ? ' is-drop-target' : ''}${drag ? ' is-reordering' : ''}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragStart={preventNativeImageDrag}
    >
      {sources.length > 1 ? (
        <div className="photo-editor-preview" style={{ height: 180, maxWidth: 280, margin: '0 auto 0.7rem', borderRadius: 12, overflow: 'hidden', background: '#111' }}>
          <ProductImageGallery sources={sources} alt={primaryName || 'Photos'} fit="contain" showDownload={false} plainImg imgClassName="photo-editor-preview-img" />
        </div>
      ) : null}
      <div className="photo-strip">
        {shown.map(({ item, index }) => (
          <div
            key={item.id || item.src}
            data-photo-index={index}
            className={`photo-strip-item${index === 0 && !drag ? ' is-primary' : ''}${shown[0]?.index === index && drag ? ' is-primary' : ''}${drag?.from === index ? ' is-dragging' : ''}${canReorder ? ' is-reorderable' : ''}`}
            style={canReorder ? { touchAction: drag ? 'none' : 'pan-y' } : undefined}
            onPointerDown={(event) => onItemPointerDown(event, index)}
            onPointerMove={onItemPointerMove}
            onPointerUp={onItemPointerUp}
            onPointerCancel={onItemPointerUp}
            onLostPointerCapture={onLostPointerCapture}
            onDragStart={preventNativeImageDrag}
            onContextMenu={(event) => { if (drag || pressRef.current) event.preventDefault() }}
          >
            <button type="button" className="photo-strip-full-view" aria-label={`View photo ${index + 1} full size`} onPointerDown={(event) => event.stopPropagation()} onClick={() => setFullView(item)}><img src={item.src} alt={item.name || `Photo ${index + 1}`} draggable={false} onDragStart={preventNativeImageDrag} /></button>
            <button type="button" className="photo-strip-remove" aria-label="Remove photo" disabled={disabled || busy} onPointerDown={(event) => event.stopPropagation()} onClick={() => onRemoveAt(index, item)}>×</button>
            {onDownload ? <button type="button" className="photo-strip-download" aria-label="Download" disabled={disabled || busy} onPointerDown={(event) => event.stopPropagation()} onClick={() => onDownload(item, index)}>↓</button> : null}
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
      {fullView ? (
        <div className="photo-fullview-overlay" role="dialog" aria-modal="true" aria-label="Full size product photo" onClick={() => setFullView(null)}>
          <button type="button" className="photo-fullview-close" aria-label="Close full view" onClick={() => setFullView(null)}>×</button>
          <img className="photo-fullview-image" src={fullView.src} alt={fullView.name || 'Product photo'} onClick={(event) => event.stopPropagation()} />
        </div>
      ) : null}
      {drag?.src ? (
        <div
          className="photo-strip-ghost"
          style={{
            width: drag.width,
            height: drag.height,
            transform: `translate(${drag.x - drag.width / 2}px, ${drag.y - drag.height / 2}px)`,
          }}
        >
          <img src={drag.src} alt="" draggable={false} onDragStart={preventNativeImageDrag} />
        </div>
      ) : null}
      {(messages.status || messages.hint || SHOW_DROP_HINT || SHOW_PHOTO_COUNT) ? (
        <p className="photo-strip-hint">
          {messages.status ? messages.status : (
            <>
              {SHOW_DROP_HINT ? <span className="photo-strip-drop-hint">{DROP_HINT}</span> : null}
              {messages.hint ? <span>{messages.hint}</span> : null}
              {SHOW_PHOTO_COUNT ? ` ${count} / ${MAX_GALLERY_IMAGES}` : null}
            </>
          )}
        </p>
      ) : null}
      {messages.info ? <p className="photo-strip-info">{messages.info}</p> : null}
      {messages.error ? <p className="photo-strip-error">{messages.error}</p> : null}
    </div>
  )
}
