import { useEffect, useRef, useState } from 'react'
import { listGoogleKolSabah } from './lib/googleWorkspace'
import { USE_GITHUB_AUTOSAVE, USE_GITHUB_DATA, loadGitHubKols } from './lib/dataSource.js'
import { isGithubAutosaveActive, notifyGithubSaveResult, saveKolDirectoryToGithub } from './lib/githubAutosave.js'
import { blankKol, markKolSavedLocally, markKolSynced, mergeKols, saveLocalKol, visibleDirectoryKols } from './lib/kolDirectoryStore.js'
import { KOL_REFRESH_EVENT } from './lib/syncAll.js'
import { displayPhone, filterKols, isHiddenKol, normalizeKol, profileHref, profileLinks } from './lib/kolSabah'
import { KOL_IMAGE_MAX_SIDE, UPLOAD_ORIGINAL_MAX_BYTES, prepareExtraImage } from './lib/imageUpload.js'
import { looseFileSignature, normalizePhotoSrc } from './lib/imagePickerFiles'
import { moveItem } from './lib/photoStripOrder.js'
import { MAX_GALLERY_IMAGES, deleteGalleryImage, normalizeExtraImageIds, readKolExtraImages, saveGalleryImage, writeKolExtraImages } from './lib/productImageStore'
import { PreferWebpImg } from './lib/PreferWebpImg.jsx'
import { SearchField } from './SearchField.jsx'
import { CardEditButton } from './CardEditButton.jsx'
import { KolApproachTemplateModal } from './KolApproachTemplateModal.jsx'
import NotesChecklistField from './NotesChecklistField.jsx'
import ProductPhotoStrip from './ProductPhotoStrip.jsx'

const PLATFORM_FIELDS = [['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube']]
const PLATFORM_LOGOS = {
  tiktok: 'icons/tiktok-logo.png',
  instagram: 'icons/instagram-logo.png',
  facebook: 'icons/facebook-logo.png',
  youtube: 'icons/youtube-logo.png',
}

function notesPhotoKey(kol) {
  return `notes:${String(kol?.name || '').trim().toLowerCase()}`
}

function KolField({ label, children }) {
  return (
    <label>
      <span className="kol-add-label">{label}</span>
      {children}
    </label>
  )
}

function KolProfileField({ field, label, value, onChange }) {
  const href = profileHref(field, value)
  const id = `kol-url-${field}`
  const inputRef = useRef(null)
  const [editingUrl, setEditingUrl] = useState(!href)

  const toggleUrlEdit = () => {
    if (editingUrl) {
      if (href) setEditingUrl(false)
      return
    }
    setEditingUrl(true)
    window.setTimeout(() => {
      const input = inputRef.current
      if (!input) return
      input.focus()
      input.scrollLeft = 0
    }, 0)
  }

  return (
    <div className="kol-profile-block">
      <span className="kol-add-label">
        <label htmlFor={id} className="kol-platform-name" data-brutti-platform-decorated="true">
          <img className="brutti-platform-icon kol-platform-logo" src={`${import.meta.env.BASE_URL}${PLATFORM_LOGOS[field]}`} alt="" />
          {label}
        </label>
      </span>
      <span className="kol-profile-row">
        {editingUrl ? (
          <input
            ref={inputRef}
            id={id}
            value={value || ''}
            onChange={onChange}
            placeholder="https://"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={`${label} URL`}
          />
        ) : href ? (
          <a className="button secondary kol-profile-open" href={href} target="_blank" rel="noreferrer">Open profile</a>
        ) : (
          <button type="button" className="button secondary kol-profile-open" disabled>Open profile</button>
        )}
        <CardEditButton label={`Edit ${label} URL`} onClick={toggleUrlEdit} />
      </span>
    </div>
  )
}

export default function KolSabahDirectory({ workspaceActive, adding = false, onCloseAdd, toast }) {
  const [kols, setKols] = useState(() => visibleDirectoryKols())
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [draft, setDraft] = useState(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [templateKol, setTemplateKol] = useState(null)
  const [notesMode, setNotesMode] = useState('text')
  const [imageError, setImageError] = useState('')
  const [imageBusy, setImageBusy] = useState(false)
  const imageLock = useRef(false)
  const seenPhotoKeys = useRef(new Set())
  const originalName = useRef('')
  const originalImage = useRef('')

  const openDraft = (kol, isEdit) => {
    setEditing(Boolean(isEdit))
    originalName.current = isEdit ? String(kol?.name || '') : ''
    originalImage.current = String(kol?.image || '')
    seenPhotoKeys.current = new Set()
    setImageError('')
    setNotesMode('text')
    setDraft({
      ...blankKol(),
      ...kol,
      notes: '',
      businessContact: displayPhone(kol?.businessContact),
      noteExtraImageIds: readKolExtraImages(notesPhotoKey(kol)),
    })
  }

  useEffect(() => {
    if (!adding) return undefined
    originalName.current = ''
    originalImage.current = ''
    seenPhotoKeys.current = new Set()
    setImageError('')
    setNotesMode('text')
    setEditing(false)
    setDraft({ ...blankKol(), noteExtraImageIds: [], notes: '', businessContact: '' })
    return undefined
  }, [adding])
  useEffect(() => {
    if (!workspaceActive && !USE_GITHUB_DATA) return undefined
    let cancelled = false
    let busy = false
    // Refresh kol.json on open, focus, pageshow, when the tab is shown again, and every
    // 30 s while visible, so a KOL added on the other device appears without a reload.
    const load = () => {
      if (busy || cancelled) return
      busy = true
      ;(workspaceActive ? listGoogleKolSabah() : loadGitHubKols({ fresh: true }))
        .then((rows) => {
          if (cancelled || !Array.isArray(rows) || !rows.length) return
          setKols(visibleDirectoryKols(rows))
        })
        .catch(() => { /* Apps Script action not deployed yet: keep bundled sample data. */ })
        .finally(() => { busy = false })
    }
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    load()
    const timer = workspaceActive ? 0 : window.setInterval(onVisible, 30 * 1000)
    window.addEventListener('focus', onVisible)
    window.addEventListener('pageshow', onVisible)
    window.addEventListener(KOL_REFRESH_EVENT, load)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('pageshow', onVisible)
      window.removeEventListener(KOL_REFRESH_EVENT, load)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [workspaceActive])
  const closeDraft = () => { setDraft(null); setEditing(false); setNotesMode('text'); onCloseAdd?.() }
  const update = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }))

  const pickImage = async (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length || imageLock.current || !draft) return
    const extras = normalizeExtraImageIds(draft.noteExtraImageIds)
    const room = MAX_GALLERY_IMAGES - extras.length
    if (room <= 0) { setImageError('You can add up to 6 images.'); return }
    const picked = files.slice(0, room)
    imageLock.current = true
    setImageBusy(true)
    try {
      const nextExtras = [...extras]
      const seenSrc = new Set()
      let skipped = 0
      for (const file of picked) {
        if (!file.type.startsWith('image/')) throw new Error('Pilih fail gambar (PNG, JPG, WEBP atau GIF).')
        if (file.size > UPLOAD_ORIGINAL_MAX_BYTES) throw new Error('Use an image file up to 30 MB.')
        const key = looseFileSignature(file)
        if (key && seenPhotoKeys.current.has(key)) { skipped += 1; continue }
        const prepared = await prepareExtraImage(file, KOL_IMAGE_MAX_SIDE)
        if (seenSrc.has(normalizePhotoSrc(prepared.dataUrl))) { skipped += 1; continue }
        nextExtras.push(await saveGalleryImage({ blob: prepared.blob, name: prepared.name, mimeType: prepared.blob.type }))
        seenSrc.add(normalizePhotoSrc(prepared.dataUrl))
        if (key) seenPhotoKeys.current.add(key)
      }
      setDraft((item) => (item ? { ...item, noteExtraImageIds: nextExtras } : item))
      setImageError(files.length > room ? 'You can add up to 6 images.' : '')
      if (skipped) toast?.(skipped === 1 ? 'Photo already added.' : 'Those photos are already added.')
    } catch (error) { setImageError(error.message || 'This image could not be used.') }
    finally { imageLock.current = false; setImageBusy(false) }
  }

  const removePhotoAt = async (index) => {
    const extras = normalizeExtraImageIds(draft?.noteExtraImageIds)
    const removed = extras[index]
    if (removed) await deleteGalleryImage(removed.id)
    setDraft((item) => (item ? { ...item, noteExtraImageIds: extras.filter((_, i) => i !== index) } : item))
  }

  const reorderPhotos = (from, to) => {
    if (from === to) return
    setDraft((item) => (item ? { ...item, noteExtraImageIds: moveItem(normalizeExtraImageIds(item.noteExtraImageIds), from, to) } : item))
  }

  const save = async (event) => {
    event.preventDefault()
    if (!draft || busy) return
    setBusy(true)
    try {
      const extras = normalizeExtraImageIds(draft.noteExtraImageIds)
      const record = normalizeKol({
        ...draft,
        image: originalImage.current,
        businessContact: displayPhone(draft.businessContact),
        notes: String(draft.notes || '').trim(),
      })
      const local = saveLocalKol(record, kols)
      markKolSavedLocally(record.name)
      setKols(mergeKols(kols, local).filter((kol) => kol.name && !isHiddenKol(kol)))
      const nextKey = notesPhotoKey(record)
      if (originalName.current && notesPhotoKey({ name: originalName.current }) !== nextKey) {
        writeKolExtraImages(notesPhotoKey({ name: originalName.current }), [])
      }
      writeKolExtraImages(nextKey, extras)
      closeDraft()
      if (USE_GITHUB_AUTOSAVE && isGithubAutosaveActive()) {
        toast?.('Saved on this device, waiting for GitHub')
        const saved = await saveKolDirectoryToGithub(record)
        if (saved?.ok) markKolSynced(record.name)
        notifyGithubSaveResult(toast, saved)
      } else {
        toast?.('KOL saved on this device.')
      }
    } catch (error) {
      toast?.(error.message || 'Could not save KOL.')
    } finally {
      setBusy(false)
    }
  }
  const visible = filterKols(kols, query, 'All').slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))
  const links = selected ? profileLinks(selected) : []
  const phone = selected ? displayPhone(selected.businessContact) : ''
  return (
    <section className="panel kol-directory">
      <div className="panel-heading"><div><span className="eyebrow">KOL SABAH DIRECTORY</span><h3>{visible.length} of {kols.length}</h3></div></div>
      <div className="kol-controls">
        <SearchField placeholder="Search" value={query} onChange={setQuery} aria-label="Search KOLs"/>
      </div>
      {visible.length === 0 ? <div className="mt-empty"><strong>No KOLs match.</strong></div> : (
        <div className="kol-grid">
          {visible.map((kol, index) => {
            return (
              <article key={`${kol.name}-${index}`} className="kol-card">
                <header><strong>{kol.name}</strong></header>
                <div className="kol-photo">{kol.image ? <PreferWebpImg src={kol.image} alt={kol.name} loading="lazy"/> : <span>{(kol.name.match(/[A-Za-z0-9]+/g) || ['?']).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>}</div>
                <footer className="card-actions-row"><button type="button" className="button secondary small" onClick={() => setSelected(kol)}>Details</button><button type="button" className="button secondary card-edit-btn kol-template-btn" aria-label="Template mesej" title="Template mesej" onClick={() => setTemplateKol(kol)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H8l-5 3 1.4-4.2A8 8 0 1 1 21 12Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg></button><CardEditButton label={`Edit ${kol.name}`} onClick={() => openDraft(kol, true)} /></footer>
              </article>
            )
          })}
        </div>
      )}
      {selected ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}>
          <div className="modal plan-modal kol-modal" role="dialog" aria-modal="true" aria-label={`${selected.name} details`}>
            <div className="modal-head"><div><span className="eyebrow">KOL SABAH</span><h2>{selected.name}</h2></div><button type="button" className="icon-button" aria-label="Close" onClick={() => setSelected(null)}>✕</button></div>
            <dl className="kol-details">
                  <div><dt>Platform</dt><dd className="kol-links">{links.length ? links.map((item) => <a key={item.label} href={item.href} target="_blank" rel="noreferrer">{item.label}</a>) : '-'}</dd></div>
                  <div><dt>No. Tel</dt><dd>{phone || '-'}</dd></div>
                  <div><dt>Rate</dt><dd>{selected.rate || '-'}</dd></div>
                </dl>
          </div>
        </div>
      ) : null}
      {templateKol ? <KolApproachTemplateModal kol={templateKol} toast={toast} onClose={() => setTemplateKol(null)} /> : null}
      {draft ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closeDraft()}>
          <form className="modal plan-modal kol-modal kol-add-modal" onSubmit={save} aria-label={editing ? "Edit KOL" : "Add KOL"}>
            <div className="modal-head"><div><h2>{editing ? "Edit KOL" : "Add KOL"}</h2></div><button type="button" className="icon-button" aria-label="Close" onClick={closeDraft}>✕</button></div>
            <div className="kol-add-body">
              <KolField label="KOL name"><input required value={draft.name} onChange={update('name')} placeholder="e.g. Name or @handle"/></KolField>
              <KolField label="Handle"><input value={draft.handle} onChange={update('handle')} placeholder="e.g. @name"/></KolField>
              <div className="two-fields"><KolField label="Rate"><input value={draft.rate} onChange={update('rate')} placeholder="e.g. RM1,500 / Barter: 1 Sukod Desk"/></KolField><KolField label="Phone no."><input type="tel" value={draft.businessContact} onChange={update('businessContact')} inputMode="tel" autoComplete="tel"/></KolField></div>
              <div className="kol-platform-fields">{PLATFORM_FIELDS.map(([field, label]) => <KolProfileField key={field} field={field} label={label} value={draft[field]} onChange={update(field)} />)}</div>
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
                        primarySrc=""
                        primaryName=""
                        extraImageIds={draft.noteExtraImageIds}
                        onAddFiles={pickImage}
                        onRemoveAt={removePhotoAt}
                        onReorder={reorderPhotos}
                        busy={imageBusy}
                        error={imageError}
                        helper="Pictures for notes only. Not the KOL profile photo."
                      />
                    </div>
                  ),
                }}
              />
            </div>
            <div className="modal-actions"><div /><div><button type="button" className="button secondary" onClick={closeDraft}>Cancel</button><button className="button primary" type="submit" disabled={busy || imageBusy}>{busy ? 'Saving…' : 'Save'}</button></div></div>
          </form>
        </div>
      ) : null}
    </section>
  )
}
