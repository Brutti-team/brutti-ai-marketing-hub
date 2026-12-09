import { useMemo, useState } from 'react'
import { KOL_APPROACH_FIELDS, buildKolApproachMessage, loadKolSenderName, saveKolSenderName } from './lib/kolApproachTemplate.js'

function fallbackCopy(text) {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.left = '-9999px'
  document.body.append(area)
  area.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { ok = false }
  area.remove()
  return ok
}

/** BD-82: approach message for one KOL. Copy only; nothing is sent. */
export function KolApproachTemplateModal({ kol, toast, onClose }) {
  const [fields, setFields] = useState(() => ({ sender: loadKolSenderName(), collab: '', date: '', time: '', place: '' }))
  const message = useMemo(() => buildKolApproachMessage(kol, fields), [kol, fields])
  const update = (key) => (event) => {
    const value = event.target.value
    setFields((current) => ({ ...current, [key]: value }))
    if (key === 'sender') saveKolSenderName(value)
  }
  const copy = () => {
    const done = () => toast?.('Copied')
    const failed = () => toast?.('Could not copy. Select the text and copy it manually.')
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(message).then(done).catch(() => (fallbackCopy(message) ? done() : failed()))
      return
    }
    if (fallbackCopy(message)) done()
    else failed()
  }
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal plan-modal kol-modal kol-template-modal" role="dialog" aria-modal="true" aria-label={`Template mesej untuk ${kol.name}`}>
        <div className="modal-head"><div><span className="eyebrow">TEMPLATE MESEJ KOL</span><h2>{kol.name}</h2></div><button type="button" className="icon-button" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="kol-template-fields">
          {KOL_APPROACH_FIELDS.map((field) => (
            <label key={field.key} className={`kol-template-field kol-template-field-${field.key}`}>
              <span className="kol-add-label">{field.label}</span>
              <input value={fields[field.key]} onChange={update(field.key)} placeholder={field.placeholder} autoComplete="off"/>
            </label>
          ))}
        </div>
        <pre className="kol-template-preview" aria-label="Preview mesej" tabIndex={0}>{message}</pre>
        <div className="modal-actions kol-template-actions"><div /><div><button type="button" className="button secondary" onClick={onClose}>Close</button><button type="button" className="button primary kol-template-copy" onClick={copy}>Copy</button></div></div>
      </div>
    </div>
  )
}
