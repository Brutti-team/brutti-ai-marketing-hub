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
import { moveItem, visiblePhotoStripMessages } from './lib/photoStripOrder'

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
  const nodes = [...(container?.querySelectorAll('[data-photo-index]') || [])]
  if (!nodes.length) return -1
  let best = Number(nodes[0].dataset.photoIndex)
  let bestDist = Infinity
  for (const node of nodes) {
    const rect = node.getBoundingClientRect()
    const dx = rect.left + rect.width / 2 - clientX
    const dy = rect.top + rect.height / 2 - clientY
    const dist = dx * dx + dy * dy
    if (dist < bestDist) {
      bestDist = dist
      best = Number(node.dataset.photoIndex)
    }
  }
  return Number.isInteger(best) ? best : -1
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
  sourcesRef.current = sources
  const [fileDragOver, setFileDragOver] = useState(false)
  const [info, setInfo] = useState('')
  const [drag, setDrag] = useState(null)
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

  const clearPress = () => {
    if (pressRef.current?.timer) window.clearTimeout(pressRef.current.timer)
    pressRef.current = null
  }

  const endDrag = useCallback((commit) => {
    const current = dragRef.current
    clearPress()
    if (current?.pointerId != null) {
      try { current.target?.releasePointerCapture?.(current.pointerId) } catch { /* already released */ }
    }
    if (commit && current && current.from !== current.over && current.over >= 0) {
      onReorder?.(current.from, current.over, sourcesRef.current)
    }
    dragRef.current = null
    setDrag(null)
  }, [onReorder])

  const startDrag = (event, from) => {
    const item = sources[from]
    const target = event.currentTarget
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

  const onItemPointerDown = (event, index) => {
    if (!canReorder) return
    if (event.button != null && event.button !== 0) return
    if (event.target?.closest?.('button')) return
    const start = { x: event.clientX, y: event.clientY, from: index, pointerId: event.pointerId, event }
    if (event.pointerType === 'touch' || event.pointerType === 'pen') {
      pressRef.current = {
        ...start,
        timer: window.setTimeout(() => {
          if (pressRef.current?.pointerId !== start.pointerId) return
          startDrag(pressRef.current.event || event, index)
        }, LONG_PRESS_MS),
      }
      return
    }
    pressRef.current = { ...start, timer: null }
  }

  const onItemPointerMove = (event, index) => {
    const press = pressRef.current
    const current = dragRef.current
    if (!current && press && press.pointerId === event.pointerId) {
      const moved = distance(press, { x: event.clientX, y: event.clientY })
      if (event.pointerType === 'touch' || event.pointerType === 'pen') {
        if (moved > TOUCH_CANCEL_PX) clearPress()
        return
      }
      if (moved >= MOUSE_START_PX) startDrag(event, press.from ?? index)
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
    clearPress()
  }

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
            onPointerMove={(event) => onItemPointerMove(event, index)}
            onPointerUp={onItemPointerUp}
            onPointerCancel={onItemPointerUp}
            onContextMenu={(event) => { if (drag || pressRef.current) event.preventDefault() }}
          >
            <img src={item.src} alt={item.name || `Photo ${index + 1}`} draggable={false} />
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
      {drag?.src ? (
        <div
          className="photo-strip-ghost"
          style={{
            width: drag.width,
            height: drag.height,
            transform: `translate(${drag.x - drag.width / 2}px, ${drag.y - drag.height / 2}px)`,
          }}
        >
          <img src={drag.src} alt="" />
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
