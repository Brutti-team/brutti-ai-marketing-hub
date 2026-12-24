import { useEffect, useRef, useState } from 'react'
import { USE_GITHUB_AUTOSAVE } from './lib/dataSource.js'
import { isGithubAutosaveActive, notifyGithubSaveResult, queueGithubKolPhotos } from './lib/githubAutosave.js'
import { blankMarketingCampaign, deleteMarketingCampaign, saveMarketingCampaign } from './lib/marketingToolsStore.js'
import { formatDisplayDateFromKey } from './lib/formatDate.js'
import { KOL_IMAGE_MAX_SIDE, UPLOAD_ORIGINAL_MAX_BYTES, prepareExtraImage, resolvePlannedReorder, shrinkKolImage } from './lib/imageUpload.js'
import { looseFileSignature, normalizePhotoSrc } from './lib/imagePickerFiles'
import { moveItem, planGalleryReorder } from './lib/photoStripOrder.js'
import { MAX_GALLERY_IMAGES, blobToDataUrl, deleteGalleryImage, getGalleryImage, normalizeExtraImageIds, readKolExtraImages, saveGalleryImage, writeKolExtraImages } from './lib/productImageStore'
import { PreferWebpImg } from './lib/PreferWebpImg.jsx'
import { SearchField } from './SearchField.jsx'
import { CardEditButton } from './CardEditButton.jsx'
import HubDatePicker from './HubDatePicker.jsx'
import NotesChecklistField from './NotesChecklistField.jsx'
import ProductPhotoStrip from './ProductPhotoStrip.jsx'

const SITE_TOOLS = ['Bunting', 'Billboard']

function Field({ label, children }) {
  return (
    <label>
      <span className="kol-add-label">{label}</span>
      {children}
    </label>
  )
}

function initials(name) {
  return (String(name || '').match(/[A-Za-z0-9]+/g) || ['?']).map((word) => word[0]).join('').slice(0, 2).toUpperCase()
}

function listingPhoto(item) {
  return String(item?.imageDataUrl || item?.imageUrl || '').trim()
}

function isSiteCampaign(item) {
  return SITE_TOOLS.includes(item?.tool)
}

export default function BuntingBillboardDirectory({
  campaigns = [],
  onCampaignsChange,
  workspaceActive,
  adding = false,
  onCloseAdd,
  toast,
}) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [draft, setDraft] = useState(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notesMode, setNotesMode] = useState('text')
  const [imageError, setImageError] = useState('')
  const [imageBusy, setImageBusy] = useState(false)
  const imageLock = useRef(false)
  const seenPhotoKeys = useRef(new Set())

  const listings = (Array.isArray(campaigns) ? campaigns : []).filter(isSiteCampaign)
  const openDraft = (item, isEdit) => {
    const extras = normalizeExtraImageIds(item?.extraImageIds?.length ? item.extraImageIds : readKolExtraImages(item?.id))
    setEditing(Boolean(isEdit))
    seenPhotoKeys.current = new Set()
    setImageError('')
    setNotesMode(listingPhoto(item) || extras.length ? 'image' : 'text')
    setDraft({
      ...blankMarketingCampaign(),
      ...item,
      tool: SITE_TOOLS.includes(item?.tool) ? item.tool : 'Bunting',
      extraImageIds: extras,
    })
  }

  useEffect(() => {
    if (!adding) return undefined
    seenPhotoKeys.current = new Set()
    setImageError('')
    setNotesMode('text')
    setEditing(false)
    setDraft({ ...blankMarketingCampaign(), tool: 'Bunting', extraImageIds: [] })
    return undefined
  }, [adding])

  const closeDraft = () => { setDraft(null); setEditing(false); setNotesMode('text'); onCloseAdd?.() }
  const update = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }))

  const pickImage = async (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length || imageLock.current || !draft) return
    const extras = normalizeExtraImageIds(draft.extraImageIds)
    const hasPrimary = Boolean(draft.imageDataUrl || draft.imageUrl)
    const room = MAX_GALLERY_IMAGES - ((hasPrimary ? 1 : 0) + extras.length)
    if (room <= 0) { setImageError('You can add up to 6 images.'); return }
    const picked = files.slice(0, room)
    imageLock.current = true
    setImageBusy(true)
    try {
      let imageDataUrl = draft.imageDataUrl || ''
      let imageName = draft.imageName || ''
      let imageUrl = draft.imageUrl || ''
      let removeImage = draft.removeImage
      const nextExtras = [...extras]
      const seenSrc = new Set([imageDataUrl, imageUrl].map(normalizePhotoSrc).filter(Boolean))
      let skipped = 0
      for (const file of picked) {
        if (!file.type.startsWith('image/')) throw new Error('Pilih fail gambar (PNG, JPG, WEBP atau GIF).')
        if (file.size > UPLOAD_ORIGINAL_MAX_BYTES) throw new Error('Use an image file up to 30 MB.')
        const key = looseFileSignature(file)
        if (key && seenPhotoKeys.current.has(key)) { skipped += 1; continue }
        if (!imageDataUrl && !imageUrl) {
          const dataUrl = await shrinkKolImage(file)
          if (seenSrc.has(normalizePhotoSrc(dataUrl))) { skipped += 1; continue }
          imageDataUrl = dataUrl
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'bunting'
          imageName = `${baseName}.jpg`
          removeImage = false
          seenSrc.add(normalizePhotoSrc(dataUrl))
          if (key) seenPhotoKeys.current.add(key)
        } else {
          const prepared = await prepareExtraImage(file, KOL_IMAGE_MAX_SIDE)
          if (seenSrc.has(normalizePhotoSrc(prepared.dataUrl))) { skipped += 1; continue }
          nextExtras.push(await saveGalleryImage({ blob: prepared.blob, name: prepared.name, mimeType: prepared.blob.type }))
          seenSrc.add(normalizePhotoSrc(prepared.dataUrl))
          if (key) seenPhotoKeys.current.add(key)
        }
      }
      setDraft((item) => (item ? { ...item, imageDataUrl, imageName, imageUrl, removeImage, extraImageIds: nextExtras } : item))
      setImageError(files.length > room ? 'You can add up to 6 images.' : '')
      if (skipped) toast?.(skipped === 1 ? 'Photo already added.' : 'Those photos are already added.')
    } catch (error) { setImageError(error.message || 'This image could not be used.') }
    finally { imageLock.current = false; setImageBusy(false) }
  }

  const removePhotoAt = async (index) => {
    const extras = normalizeExtraImageIds(draft?.extraImageIds)
    if (index <= 0) {
      if (extras[0]) {
        const rec = await getGalleryImage(extras[0].id)
        if (rec?.blob) {
          const dataUrl = await blobToDataUrl(rec.blob)
          await deleteGalleryImage(extras[0].id)
          setDraft((item) => (item ? { ...item, imageDataUrl: dataUrl, imageName: extras[0].name, imageUrl: '', removeImage: false, extraImageIds: extras.slice(1) } : item))
          return
        }
      }
      setDraft((item) => (item ? { ...item, imageDataUrl: '', imageName: '', imageUrl: '', removeImage: true, extraImageIds: extras } : item))
      return
    }
    const removed = extras[index - 1]
    if (removed) await deleteGalleryImage(removed.id)
    setDraft((item) => (item ? { ...item, extraImageIds: extras.filter((_, i) => i !== index - 1) } : item))
  }

  const reorderPhotos = async (from, to, sources) => {
    if (!draft || from === to || imageLock.current) return
    imageLock.current = true
    setImageBusy(true)
    try {
      const planned = planGalleryReorder(moveItem(sources, from, to), {
        imageDataUrl: draft.imageDataUrl,
        existingImageUrl: draft.imageUrl,
        imageName: draft.imageName,
        extraImageIds: draft.extraImageIds,
      })
      const next = await resolvePlannedReorder(planned)
      setDraft((item) => (item ? {
        ...item,
        imageDataUrl: next.imageDataUrl,
        imageUrl: next.existingImageUrl,
        imageName: next.imageName,
        removeImage: false,
        extraImageIds: next.extraImageIds,
      } : item))
    } catch (error) { setImageError(error.message || 'This image could not be moved.') }
    finally { imageLock.current = false; setImageBusy(false) }
  }

  const save = async (event) => {
    event.preventDefault()
    if (!draft || busy || workspaceActive) return
    setBusy(true)
    try {
      const extras = normalizeExtraImageIds(draft.extraImageIds)
      const record = {
        ...draft,
        tool: SITE_TOOLS.includes(draft.tool) ? draft.tool : 'Bunting',
        extraImageIds: extras,
      }
      const next = saveMarketingCampaign(campaigns, record)
      const saved = next.find((item) => item.id === record.id) || next[next.length - 1]
      if (saved?.id) writeKolExtraImages(saved.id, extras)
      onCampaignsChange?.(next)
      closeDraft()
      if (USE_GITHUB_AUTOSAVE && isGithubAutosaveActive()) {
        toast?.('Saved on this device, waiting for GitHub')
        notifyGithubSaveResult(toast, await queueGithubKolPhotos({ ...saved, extraImageIds: extras, imageDataUrl: record.imageDataUrl, imageName: record.imageName }))
      } else {
        toast?.('Bunting saved on this device.')
      }
    } catch (error) {
      toast?.(error.message || 'Could not save campaign.')
    } finally {
      setBusy(false)
    }
  }

  const visible = listings
    .filter((item) => {
      const hay = `${item.name || ''} ${item.location || ''} ${item.tool || ''}`.toLowerCase()
      return !query.trim() || hay.includes(query.trim().toLowerCase())
    })
    .slice()
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))

  const dateRange = selected
    ? [formatDisplayDateFromKey(selected.startDate), formatDisplayDateFromKey(selected.endDate)].filter(Boolean).join(' – ')
    : ''

  return (
    <section className="panel kol-directory">
      <div className="panel-heading"><div><span className="eyebrow">BUNTING & BILLBOARD DIRECTORY</span><h3>{visible.length} of {listings.length}</h3></div></div>
      <div className="kol-controls">
        <SearchField placeholder="Search" value={query} onChange={setQuery} aria-label="Search bunting and billboard"/>
      </div>
      {visible.length === 0 ? <div className="mt-empty"><strong>No buntings match.</strong></div> : (
        <div className="kol-grid">
          {visible.map((item) => {
            const photo = listingPhoto(item)
            return (
              <article key={item.id} className="kol-card">
                <header><strong>{item.name}</strong></header>
                <div className="kol-photo">{photo ? <PreferWebpImg src={photo} alt={item.name} loading="lazy"/> : <span>{initials(item.name)}</span>}</div>
                <footer className="card-actions-row">
                  <button type="button" className="button secondary small" onClick={() => setSelected(item)}>Details</button>
                  <a
                    className="button secondary small"
                    href={`https://wa.me/?text=${encodeURIComponent(
                      item.tool === 'Billboard'
                        ? `Hi ${item.name || '[Nama]'}, boleh tanya ada tapak yang kosong untuk Billboard di area ${item.location || '[Area]'}?`
                        : `Hi ${item.name || '[Nama]'}, boleh tanya kalau tempah ${item.tool === 'Bunting' ? 'Bunting/Banner' : '[Bunting/Banner]'} berapa harga ya?`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`WhatsApp about ${item.name}`}
                    title="WhatsApp"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H8l-5 3 1.4-4.2A8 8 0 1 1 21 12Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg>
                  </a>
                  <CardEditButton label={`Edit ${item.name}`} onClick={() => openDraft(item, true)} />
                </footer>
              </article>
            )
          })}
        </div>
      )}
      {selected ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}>
          <div className="modal plan-modal kol-modal" role="dialog" aria-modal="true" aria-label={`${selected.name} details`}>
            <div className="modal-head"><div><span className="eyebrow">BUNTING & BILLBOARD</span><h2>{selected.name}</h2></div><button type="button" className="icon-button" aria-label="Close" onClick={() => setSelected(null)}>✕</button></div>
            <dl className="kol-details">
              <div><dt>Tool</dt><dd>{selected.tool || '-'}</dd></div>
              <div><dt>Location</dt><dd>{selected.location || '-'}</dd></div>
              <div><dt>Dates</dt><dd>{dateRange || '-'}</dd></div>
              <div><dt>Kos (RM)</dt><dd>{selected.costNote || selected.cost || '-'}</dd></div>
              <div><dt>Phone No.</dt><dd>{selected.phone || '-'}</dd></div>
            </dl>
          </div>
        </div>
      ) : null}
      {draft ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closeDraft()}>
          <form className="modal plan-modal kol-modal kol-add-modal" onSubmit={save} aria-label={editing ? 'Edit Bunting' : 'Add Bunting'}>
            <div className="modal-head"><div><h2>{editing ? 'Edit Bunting' : 'Add Bunting'}</h2></div><button type="button" className="icon-button" aria-label="Close" onClick={closeDraft}>✕</button></div>
            <div className="kol-add-body">
              <Field label="Name"><input required value={draft.name} onChange={update('name')} placeholder="e.g. Jalan Tuaran roadside"/></Field>
              <Field label="Location"><input value={draft.location} onChange={update('location')} placeholder="e.g. Jalan Tuaran / Instagram"/></Field>
              <div className="two-fields kol-cost-phone-fields">
                <Field label="Tool">
                  <select className="mt-select" aria-label="Tool" value={draft.tool} onChange={update('tool')}>
                    {SITE_TOOLS.map((tool) => <option key={tool}>{tool}</option>)}
                  </select>
                </Field>
                <Field label="Kos (RM)"><input type="text" value={draft.costNote || ''} onChange={update('costNote')} placeholder="e.g. 500 / Barter: 1 Sukod Desk"/></Field>
                <Field label="Phone No."><input type="tel" inputMode="tel" value={draft.phone || ''} onChange={update('phone')} placeholder="e.g. 01X-XXXXXXX"/></Field>
              </div>
              <div className="two-fields">
                <Field label="Start date"><HubDatePicker value={draft.startDate} onChange={(next) => setDraft((current) => ({ ...current, startDate: next }))}/></Field>
                <Field label="End date"><HubDatePicker min={draft.startDate || undefined} value={draft.endDate} onChange={(next) => setDraft((current) => ({ ...current, endDate: next }))}/></Field>
              </div>
              <NotesChecklistField
                value={draft.notes}
                onChange={(notes) => setDraft((current) => ({ ...current, notes }))}
                rows={2}
                className="kol-notes-field"
                extra={{
                  label: 'Picture',
                  active: notesMode === 'image',
                  onSelect: () => setNotesMode('image'),
                  onLeave: () => setNotesMode('text'),
                  content: (
                    <div className="kol-notes-image">
                      <ProductPhotoStrip
                        primarySrc={draft.imageDataUrl || draft.imageUrl || ''}
                        primaryName={draft.imageName || ''}
                        extraImageIds={draft.extraImageIds}
                        onAddFiles={pickImage}
                        onRemoveAt={removePhotoAt}
                        onReorder={reorderPhotos}
                        busy={imageBusy}
                        error={imageError}
                        helper="You can add up to 6 images."
                      />
                    </div>
                  ),
                }}
              />
            </div>
            <div className="modal-actions">
              <div>{draft.id ? <button type="button" className="button danger-subtle" onClick={() => { onCampaignsChange?.(deleteMarketingCampaign(campaigns, draft.id)); closeDraft() }}>Delete</button> : null}</div>
              <div><button type="button" className="button secondary" onClick={closeDraft}>Cancel</button><button className="button primary" type="submit" disabled={busy || imageBusy}>{busy ? 'Saving…' : 'Save'}</button></div>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  )
}
