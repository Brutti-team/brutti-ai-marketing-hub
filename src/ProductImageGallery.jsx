import { useEffect, useRef, useState } from 'react'
import { PreferWebpImg } from './lib/PreferWebpImg.jsx'
import { gallerySourcesForProduct, useGalleryUrls } from './lib/productGallery'

export default function ProductImageGallery({
  sources = [],
  alt = 'Product',
  imgClassName = 'product-real-image',
  className = '',
  fit = 'cover',
  showArrows = true,
  showDots = true,
  showDownload = false,
  downloadLabel = 'Download',
  onDownload,
  product,
  referrerPolicy,
  onImageError,
  plainImg = false,
  initialIndex = 0,
}) {
  const slides = Array.isArray(sources) ? sources.filter((item) => item?.src) : []
  const [index, setIndex] = useState(initialIndex)
  const startX = useRef(null)
  const safeIndex = slides.length ? Math.min(index, slides.length - 1) : 0
  const current = slides[safeIndex]
  const slideKey = slides.map((item) => item.src).join('|')

  useEffect(() => {
    setIndex(Math.max(0, Math.min(initialIndex, slides.length - 1)))
  }, [slideKey, initialIndex, slides.length])

  const go = (next) => {
    if (slides.length < 2) return
    setIndex((slides.length + next) % slides.length)
  }

  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    startX.current = event.clientX
  }
  const onPointerUp = (event) => {
    if (startX.current == null) return
    const dx = event.clientX - startX.current
    startX.current = null
    if (dx > 40) go(safeIndex - 1)
    else if (dx < -40) go(safeIndex + 1)
  }
  const onPointerCancel = () => { startX.current = null }

  if (!current) return null
  // The library renders ~190 cards at once: load photos only near the viewport and decode off the main thread.
  // The big editor preview (plainImg) is always on screen, so it stays eager.
  const lazyImg = plainImg ? {} : { loading: 'lazy', decoding: 'async' }

  return (
    <div
      className={`product-gallery ${className}`.trim()}
      data-gallery-index={safeIndex}
      data-gallery-sources={JSON.stringify(slides.map((item) => item.src))}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerCancel}
    >
      {plainImg || current.src.startsWith('blob:') || current.src.startsWith('data:') ? (
        <img className={imgClassName} src={current.src} alt={alt} style={{ objectFit: fit, width: '100%', height: '100%' }} draggable="false" {...lazyImg} />
      ) : (
        <PreferWebpImg className={imgClassName} src={current.src} product={product} alt={alt} style={{ objectFit: fit, width: '100%', height: '100%' }} referrerPolicy={referrerPolicy} onError={onImageError} draggable="false" {...lazyImg} />
      )}
      {showArrows && slides.length > 1 ? (
        <>
          <button type="button" className="product-gallery-arrow product-gallery-prev" aria-label="Previous photo" onClick={(event) => { event.stopPropagation(); go(safeIndex - 1) }}>‹</button>
          <button type="button" className="product-gallery-arrow product-gallery-next" aria-label="Next photo" onClick={(event) => { event.stopPropagation(); go(safeIndex + 1) }}>›</button>
        </>
      ) : null}
      {showDots && slides.length > 1 ? (
        <div className="product-gallery-dots" role="tablist" aria-label="Photos">
          {slides.map((slide, i) => (
            <button
              key={slide.id || slide.src}
              type="button"
              role="tab"
              aria-label={`Photo ${i + 1}`}
              aria-selected={i === safeIndex}
              className={i === safeIndex ? 'is-active' : ''}
              onClick={(event) => { event.stopPropagation(); setIndex(i) }}
            />
          ))}
        </div>
      ) : null}
      {showDownload && onDownload ? (
        <button
          type="button"
          className="product-gallery-download"
          onClick={(event) => { event.stopPropagation(); onDownload(current, safeIndex) }}
        >
          {downloadLabel}
        </button>
      ) : null}
    </div>
  )
}

export function StoredImageGallery({ primarySrc, extraImageIds, primaryName = '', alt = 'Photo', empty = null, ...rest }) {
  const { extras, urls } = useGalleryUrls(extraImageIds)
  const sources = gallerySourcesForProduct(primarySrc, extras, urls, primaryName)
  if (!sources.length) return empty
  return <ProductImageGallery sources={sources} alt={alt} {...rest} />
}
