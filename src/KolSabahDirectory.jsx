import { useEffect, useState } from 'react'
import { listGoogleKolSabah } from './lib/googleWorkspace'
import { USE_GITHUB_AUTOSAVE, USE_GITHUB_DATA, loadGitHubKols } from './lib/dataSource.js'
import { isGithubAutosaveActive, notifyGithubSaveResult, saveKolDirectoryToGithub } from './lib/githubAutosave.js'
import { blankKol, loadLocalKols, mergeKols, saveLocalKol } from './lib/kolDirectoryStore.js'
import { filterKols, isHiddenKol, normalizeKol, sampleKolSabah } from './lib/kolSabah'
import { PreferWebpImg } from './lib/PreferWebpImg.jsx'
import { SearchField } from './SearchField.jsx'
import { CardEditButton } from './CardEditButton.jsx'
import { KolApproachTemplateModal } from './KolApproachTemplateModal.jsx'
import NotesChecklistField from './NotesChecklistField.jsx'

const PLATFORM_FIELDS = [['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube']]

function KolField({ label, children }) {
  return (
    <label>
      <span className="kol-add-label">{label}</span>
      {children}
    </label>
  )
}

export default function KolSabahDirectory({ workspaceActive, adding = false, onCloseAdd, toast }) {
  const [kols, setKols] = useState(() => mergeKols(sampleKolSabah(), loadLocalKols()).filter((kol) => kol.name && !isHiddenKol(kol)))
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [draft, setDraft] = useState(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [templateKol, setTemplateKol] = useState(null)
  useEffect(() => {
    if (adding) {
      setEditing(false)
      setDraft(blankKol())
    }
  }, [adding])
  useEffect(() => {
    if (!workspaceActive && !USE_GITHUB_DATA) return undefined
    let cancelled = false
    ;(workspaceActive ? listGoogleKolSabah() : loadGitHubKols())
      .then((rows) => {
        if (cancelled || !Array.isArray(rows) || !rows.length) return
        const remote = rows.map(normalizeKol).filter((kol) => kol.name && !isHiddenKol(kol))
        setKols(mergeKols(remote, loadLocalKols()).filter((kol) => kol.name && !isHiddenKol(kol)))
      })
      .catch(() => { /* Apps Script action not deployed yet: keep bundled sample data. */ })
    return () => { cancelled = true }
  }, [workspaceActive])
  const closeDraft = () => { setDraft(null); setEditing(false); onCloseAdd?.() }
  const update = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }))
  const save = async (event) => {
    event.preventDefault()
    if (!draft || busy) return
    setBusy(true)
    try {
      const local = saveLocalKol(draft, kols)
      setKols(mergeKols(kols, local).filter((kol) => kol.name && !isHiddenKol(kol)))
      const saved = normalizeKol(draft)
      closeDraft()
      if (USE_GITHUB_AUTOSAVE && isGithubAutosaveActive()) {
        toast?.('Saved on this device, waiting for GitHub')
        notifyGithubSaveResult(toast, await saveKolDirectoryToGithub(saved))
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
                <footer className="card-actions-row"><button type="button" className="button secondary small" onClick={() => setSelected(kol)}>Details</button><button type="button" className="button secondary card-edit-btn kol-template-btn" aria-label="Template mesej" title="Template mesej" onClick={() => setTemplateKol(kol)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H8l-5 3 1.4-4.2A8 8 0 1 1 21 12Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg></button><CardEditButton label={`Edit ${kol.name}`} onClick={() => { setEditing(true); setDraft({ ...blankKol(), ...kol }) }} /></footer>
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
                  <div><dt>Platform</dt><dd className="kol-links">{[['TikTok', selected.tiktok], ['Instagram', selected.instagram], ['Facebook', selected.facebook], ['YouTube', selected.youtube]].filter(([, url]) => url).map(([label, url]) => <a key={label} href={url} target="_blank" rel="noreferrer">{label}</a>)}{!selected.tiktok && !selected.instagram && !selected.facebook && !selected.youtube && '-'}</dd></div>
                  <div><dt>No. Tel</dt><dd>{(selected.businessContact.match(/(?:\+?6?0)1[\d\s-]{7,11}\d/) || ['-'])[0]}</dd></div>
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
              <div className="two-fields"><KolField label="Handle"><input value={draft.handle} onChange={update('handle')} placeholder="e.g. @name"/></KolField><KolField label="Niche"><input value={draft.niche} onChange={update('niche')}/></KolField></div>
              <div className="two-fields"><KolField label="Location"><input value={draft.location} onChange={update('location')} placeholder="e.g. Kota Kinabalu"/></KolField><KolField label="Followers"><input value={draft.followers} onChange={update('followers')} placeholder="e.g. 80K TikTok"/></KolField></div>
              <div className="two-fields"><KolField label="Rate"><input value={draft.rate} onChange={update('rate')} placeholder="e.g. RM1,500 / Barter: 1 Sukod Desk"/></KolField><KolField label={PLATFORM_FIELDS[0][1]}><input value={draft.tiktok || ''} onChange={update('tiktok')} placeholder="https://"/></KolField></div>
              <details className="kol-add-more">
                <summary>Lagi details</summary>
                <div className="two-fields">{PLATFORM_FIELDS.slice(1, 3).map(([field, label]) => <KolField key={field} label={label}><input value={draft[field] || ''} onChange={update(field)} placeholder="https://"/></KolField>)}</div>
                <div className="two-fields"><KolField label={PLATFORM_FIELDS[3][1]}><input value={draft.youtube || ''} onChange={update('youtube')} placeholder="https://"/></KolField><KolField label="Business contact"><input value={draft.businessContact} onChange={update('businessContact')} placeholder="e.g. 012-345 6789"/></KolField></div>
                <KolField label="Source"><input value={draft.source} onChange={update('source')}/></KolField>
                <NotesChecklistField value={draft.notes} onChange={(notes) => setDraft((current) => ({ ...current, notes }))} rows={2} className="kol-notes-field"/>
              </details>
            </div>
            <div className="modal-actions"><div /><div><button type="button" className="button secondary" onClick={closeDraft}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div></div>
          </form>
        </div>
      ) : null}
    </section>
  )
}
