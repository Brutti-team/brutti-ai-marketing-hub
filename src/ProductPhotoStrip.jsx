import ProductImageGallery from './ProductImageGallery'
import { gallerySourcesForProduct, useGalleryUrls } from './lib/productGallery'
import { MAX_GALLERY_IMAGES } from './lib/productImageStore'

export default function ProductPhotoStrip({
  primarySrc = '',
  primaryName = '',
  extraImageIds = [],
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
  const sources = gallerySourcesForProduct(primarySrc, extras, urls, primaryName)
  const count = sources.length
  const atMax = count >= MAX_GALLERY_IMAGES

  return (
    <div className="photo-editor">
      {sources.length > 1 ? (
        <div className="photo-editor-preview" style={{ height: 180, maxWidth: 280, margin: '0 auto 0.7rem', borderRadius: 12, overflow: 'hidden', background: '#111' }}>
          <ProductImageGallery sources={sources} alt={primaryName || 'Photos'} fit="contain" showDownload={false} plainImg imgClassName="photo-editor-preview-img" />
        </div>
      ) : null}
      <div className="photo-strip">
        {sources.map((item, index) => (
          <div key={item.id || item.src} className={`photo-strip-item${index === 0 ? ' is-primary' : ''}`}>
            <img src={item.src} alt={item.name || `Photo ${index + 1}`} />
            <button type="button" className="photo-strip-remove" aria-label="Remove photo" disabled={disabled || busy} onClick={() => onRemoveAt(index)}>×</button>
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
      <p className="photo-strip-hint">{busy ? 'Shrinking image…' : `${helper || 'You can add up to 6 images.'} ${count} / ${MAX_GALLERY_IMAGES}`}</p>
      {error ? <p className="photo-strip-error">{error}</p> : null}
    </div>
  )
}
