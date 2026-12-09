import { useEffect, useRef, useState } from 'react'
import PlannerChecklist from './PlannerChecklist'
import { checklistToNotes, isChecklistNotes, notesToChecklist, parseChecklist, serializeChecklist } from './lib/notesChecklist'

// A Notes field with a small Notes | Checklist switch. value / onChange are the same plain
// string the field always had, so the page's existing save path is untouched.
// Checklist mode reuses the planner's PlannerChecklist (rows, × to delete, New item, Add item).
let fieldSeq = 0

export default function NotesChecklistField({ value = '', onChange, label = 'Notes', rows = 3, placeholder, className = '', textareaClassName = '', id, extra = null, textareaProps = {} }) {
  const [mode, setMode] = useState(() => (isChecklistNotes(value) ? 'checklist' : 'notes'))
  const lastSent = useRef(value)
  const pending = useRef('')
  const seq = useRef(null)
  if (seq.current === null) seq.current = ++fieldSeq
  const fieldId = id || `nc-notes-${seq.current}`

  // A different record loaded into the form: pick its mode again. Our own edits do not trigger this.
  useEffect(() => {
    if (value === lastSent.current) return
    lastSent.current = value
    setMode(isChecklistNotes(value) ? 'checklist' : 'notes')
  }, [value])

  const send = (next) => { lastSent.current = next; onChange(next) }
  // An item typed in "New item" but not added yet is added before the view changes, so it is never lost.
  const withPending = () => {
    const typed = mode === 'checklist' ? pending.current.trim() : ''
    pending.current = ''
    return typed ? serializeChecklist([...parseChecklist(value), { text: typed, done: false }]) : value
  }
  const choose = (next) => {
    if (extra?.active) extra.onLeave()
    if (next === mode) return
    const base = withPending()
    send(next === 'checklist' ? notesToChecklist(base) : checklistToNotes(base))
    setMode(next)
  }
  const chooseExtra = () => {
    const base = withPending()
    if (base !== value) send(base)
    extra.onSelect()
  }

  const extraOn = Boolean(extra?.active)
  return (
    <div className={`nc-field ${className}`.trim()}>
      <div className="nc-head">
        <label htmlFor={fieldId} className="nc-label">{label}</label>
        <div className="nc-toggle" role="group" aria-label={`${label} type`}>
          <button type="button" className={!extraOn && mode === 'notes' ? 'active' : ''} aria-pressed={!extraOn && mode === 'notes'} onClick={() => choose('notes')}>Notes</button>
          <button type="button" className={!extraOn && mode === 'checklist' ? 'active' : ''} aria-pressed={!extraOn && mode === 'checklist'} onClick={() => choose('checklist')}>Checklist</button>
          {extra ? <button type="button" className={extraOn ? 'active' : ''} aria-pressed={extraOn} onClick={chooseExtra}>{extra.label}</button> : null}
        </div>
      </div>
      {extraOn ? extra.content : mode === 'checklist'
        ? <div id={fieldId} className="nc-checklist"><PlannerChecklist items={parseChecklist(value)} onChange={(items) => send(serializeChecklist(items))} onDraftChange={(text) => { pending.current = text }} hideTitle /></div>
        : <textarea id={fieldId} className={textareaClassName} rows={rows} value={value} placeholder={placeholder} onChange={(event) => send(event.target.value)} data-user-content {...textareaProps} />}
    </div>
  )
}
