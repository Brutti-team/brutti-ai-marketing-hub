import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { dateFromKey, formatMonthTitle, localDateKey, monthGridKeys, startOfMonth } from './lib/dateUtils'
import { formatDisplayDateFromKey, formatDisplayTimeFromHm, formatDisplayWeekdayDate } from './lib/formatDate'
import { DEFAULT_PLAN_ITEM_TYPE, buildPlanObjective, checklistProgress, parsePlanObjective, planItemType, planTypeSelectOptions, withPlanItemType } from './lib/plannerNote'
import PlannerChecklist from './PlannerChecklist'
import HubDatePicker from './HubDatePicker.jsx'
import { holidaysOn, holidayName, holidayShortName, CUTI_KIND } from './lib/holidaysMy'
import './planner-holidays.css'
import PlannerSyncStatus from './PlannerSyncStatus.jsx'

// Modern month calendar for the Calendar Planner (Michelle, 26 Nov). The Previous / Today / Next
// buttons stay in App.jsx. Notes are normal planner plans: they are saved through the same savePlan()
// flow as "Add content plan" (Daily Planner sheet when the workspace is connected, local storage otherwise).
// The optional time is stored as a leading "@HH:MM " in the plan's Objective field because the sheet has no time column.

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const VISIBLE_CHIP_MAX = 2
// Hidden (Michelle, 26 Nov): the Type dropdown in the add-note form. Set to true to show it again. Existing type is kept on edit.
const SHOW_NOTE_TYPE = false
// Hidden (Michelle, 26 Nov 2026): "More options" on the add/edit note form. Set true to show it again. It opened the full campaign plan editor.
const SHOW_PLANNER_MORE_OPTIONS = false
const NOTE_TYPES = ['Brand Awareness', 'Product Highlight', 'Educational', 'Behind the Scenes', 'Customer Story']
// Note kind in the add/edit form (Michelle, 7 Dec 2026): Task, Content, Event or Reminder. Colour follows the kind.
const SHOW_NOTE_KIND = true
const TONE_BY_KIND = { Task: 'orange', Content: 'purple', Event: 'green', Reminder: 'blue', Posting: 'purple', Cuti: 'cuti' }
// Fallback colours for notes that do not yet have a kind. The colour stays stable by note id.
const TONES = ['blue', 'green', 'purple', 'orange', 'pink']
const hashedTone = (plan) => {
  const key = String(plan?.id ?? plan?.title ?? '')
  let hash = 0
  for (let index = 0; index < key.length; index += 1) hash = (hash * 31 + key.charCodeAt(index)) >>> 0
  return TONES[hash % TONES.length]
}
const kindOf = (plan) => planItemType(plan)
const toneFor = (plan) => TONE_BY_KIND[kindOf(plan)] || hashedTone(plan)
const clock = (time) => formatDisplayTimeFromHm(time)
const splitPlanNote = (plan) => parsePlanObjective(plan?.objective)
const isPhone = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 600px)').matches

function useOverflowChipCap(gridRef) {
  const [cap, setCap] = useState(1)
  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid) return undefined
    const measure = () => {
      const cell = grid.querySelector('.pcal-cell:not(.is-outside)') || grid.querySelector('.pcal-cell')
      const tray = cell?.querySelector('.pcal-chips')
      if (!tray) return
      const styles = getComputedStyle(tray)
      const gap = Number.parseFloat(styles.rowGap || styles.gap) || 2
      const chip = tray.querySelector('.pcal-chip')
      const more = tray.querySelector('.pcal-more')
      const chipH = chip?.getBoundingClientRect().height || 22
      const moreH = more?.getBoundingClientRect().height || 16
      const per = chipH + gap
      const fitWithMore = per > 0 ? Math.floor((tray.clientHeight - moreH) / per) : 1
      const next = Math.min(VISIBLE_CHIP_MAX, Math.max(1, fitWithMore))
      setCap((current) => (current === next ? current : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(grid)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [gridRef])
  return cap
}

const visiblePlans = (items, overflowCap) => {
  if (items.length <= VISIBLE_CHIP_MAX) return items
  return items.slice(0, Math.min(VISIBLE_CHIP_MAX, Math.max(1, overflowCap)))
}

const dayLabel = (key) => formatDisplayWeekdayDate(key)

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const YEAR_FLOOR = 2024
const YEAR_CEILING = 2030
const YEAR_WINDOW = 7

export function PlannerMonthYearPicker({ monthAnchor, onChange, planYears = [] }) {
  const selected = startOfMonth(monthAnchor)
  const selectedYear = selected.getFullYear()
  const selectedMonth = selected.getMonth()
  const [open, setOpen] = useState(false)
  const [viewYear, setViewYear] = useState(selectedYear)
  const buttonRef = useRef(null)
  const popRef = useRef(null)

  const years = useMemo(() => {
    const set = new Set()
    for (let year = YEAR_FLOOR; year <= YEAR_CEILING; year += 1) set.add(year)
    for (const year of planYears) {
      const value = Number(year)
      if (Number.isInteger(value) && value >= 1990 && value <= 2100) set.add(value)
    }
    set.add(selectedYear)
    set.add(viewYear)
    return [...set].sort((a, b) => a - b)
  }, [planYears, selectedYear, viewYear])

  const visibleYears = useMemo(() => {
    if (!years.length) return []
    const min = years[0]
    const max = years[years.length - 1]
    const span = Math.min(YEAR_WINDOW, max - min + 1)
    let start = viewYear - Math.floor((span - 1) / 2)
    if (start < min) start = min
    if (start + span - 1 > max) start = max - span + 1
    return years.filter((year) => year >= start && year <= start + span - 1)
  }, [years, viewYear])

  useEffect(() => {
    if (open) setViewYear(selectedYear)
  }, [open, selectedYear])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
    const onPointer = (event) => {
      if (popRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !popRef.current) return undefined
    const place = () => {
      const button = buttonRef.current.getBoundingClientRect()
      const pop = popRef.current
      const width = pop.offsetWidth
      const height = pop.offsetHeight
      let left = button.left + (button.width - width) / 2
      let top = button.bottom + 8
      left = Math.max(16, Math.min(left, window.innerWidth - 16 - width))
      if (top + height > window.innerHeight - 16) top = Math.max(16, button.top - 8 - height)
      pop.style.left = `${Math.max(16, left)}px`
      pop.style.top = `${top}px`
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, viewYear, years])

  const pickMonth = (monthIndex) => {
    onChange(startOfMonth(new Date(viewYear, monthIndex, 1)))
    setOpen(false)
  }

  return (
    <div className="pcal-my">
      <button
        type="button"
        ref={buttonRef}
        className={`month-title-big pcal-my-button${open ? ' is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Choose month and year, currently ${formatMonthTitle(selected)}`}
        onClick={() => setOpen((current) => !current)}
      >
        <strong className="pcal-my-label">{formatMonthTitle(selected)}</strong>
        <svg className="pcal-my-chevron" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4.2 6.2 8 10l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
      {open ? (
        <div className="pcal-my-popover" ref={popRef} role="dialog" aria-label="Choose month and year">
          <div className="pcal-my-years">
            <button type="button" className="pcal-my-shift" aria-label="Previous year" onClick={() => setViewYear((year) => Math.max(years[0] ?? year - 1, year - 1))}>‹</button>
            <div className="pcal-my-year-list">
              {visibleYears.map((year) => (
                <button
                  type="button"
                  key={year}
                  className={`pcal-my-year${year === viewYear ? ' is-view' : ''}${year === selectedYear ? ' is-current' : ''}`}
                  aria-pressed={year === viewYear}
                  onClick={() => setViewYear(year)}
                >{year}</button>
              ))}
            </div>
            <button type="button" className="pcal-my-shift" aria-label="Next year" onClick={() => setViewYear((year) => Math.min(years[years.length - 1] ?? year + 1, year + 1))}>›</button>
          </div>
          <div className="pcal-my-months">
            {MONTH_SHORT.map((name, index) => {
              const selectedHere = viewYear === selectedYear && index === selectedMonth
              return (
                <button
                  type="button"
                  key={name}
                  className={`pcal-my-month${selectedHere ? ' is-selected' : ''}`}
                  aria-current={selectedHere ? 'date' : undefined}
                  onClick={() => pickMonth(index)}
                >{name}</button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}


// App language (Bahasa Melayu by default) for holiday names, which are data and not translated by the language lock.
const LANGUAGE_KEY = 'brutti-ui-language-v1'
const LANGUAGE_EVENT = 'brutti:languagechange'
const readUiLanguage = () => {
  try { return window.localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'bm' } catch { return 'bm' }
}
function useUiLanguage() {
  const [language, setLanguage] = useState(readUiLanguage)
  useEffect(() => {
    const onChange = (event) => setLanguage(event.detail?.language === 'en' ? 'en' : 'bm')
    window.addEventListener(LANGUAGE_EVENT, onChange)
    return () => window.removeEventListener(LANGUAGE_EVENT, onChange)
  }, [])
  return language
}
const isCutiPlan = (plan) => kindOf(plan) === CUTI_KIND

// Holiday labels in a day cell: official holidays first, then user-added Cuti notes.
function HolidayLabels({ holidays, cutiPlans, language, onOpen }) {
  if (!holidays.length && !cutiPlans.length) return null
  return (
    <div className="pcal-holidays">
      {holidays.map((holiday) => (
        <span key={`${holiday.date}-${holiday.bm}`} className="pcal-holiday" data-lock-keep title={holidayName(holiday, language)}>
          <span className="pcal-holiday-name is-full">{holidayName(holiday, language)}</span><span className="pcal-holiday-name is-short" aria-hidden="true">{holidayShortName(holiday, language)}</span>
        </span>
      ))}
      {cutiPlans.map((plan) => (
        <button type="button" key={plan.id} className="pcal-holiday is-cuti" onClick={(event) => { event.stopPropagation(); onOpen(plan) }} title={plan.title}>
          <span className="pcal-holiday-name" data-user-content>{plan.title}</span>
        </button>
      ))}
    </div>
  )
}


function Chip({ plan, onOpen }) {
  const { time, items } = splitPlanNote(plan)
  const progress = checklistProgress(items)
  return (
    <button type="button" className={`pcal-chip tone-${toneFor(plan)}`} onClick={(event) => { event.stopPropagation(); onOpen(plan) }} title={`${time ? `${clock(time)} · ` : ''}${plan.title}`}>
      <strong data-user-content>{plan.title}</strong>
      {time || progress.total ? <small className={progress.total ? 'has-progress' : ''}>{progress.total ? <span className={`pcal-progress ${progress.done === progress.total ? 'is-complete' : ''}`}>✓ {progress.done}/{progress.total}</span> : null}{time ? <span data-user-content>{clock(time)}</span> : null}</small> : null}
    </button>
  )
}

function NoteForm({ initial, onClose, onSave, onDelete, onMore }) {
  const start = splitPlanNote(initial)
  const startingKind = kindOf(initial) || (initial.id ? '' : DEFAULT_PLAN_ITEM_TYPE)
  const [form, setForm] = useState({ title: initial.title || '', date: initial.date, time: start.time, type: initial.type || 'Brand Awareness', kind: startingKind, note: start.note, items: start.items })
  const [saving, setSaving] = useState(false)
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  const submit = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    await onSave(withPlanItemType({ ...initial, title: form.title.trim(), date: form.date, type: initial.type || 'Brand Awareness', noteKind: form.kind, objective: buildPlanObjective(form) }, form.kind || DEFAULT_PLAN_ITEM_TYPE))
    setSaving(false)
  }
  return (
    <div className="modal-backdrop pcal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <form className="modal plan-modal pcal-form" onSubmit={submit}>
        <div className="modal-head"><div><h2>{initial.id ? 'Edit note' : 'Add note'}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close">×</button></div>
        <label>Title<input required autoFocus value={form.title} onChange={update('title')} data-user-content/></label>
        <div className="two-fields"><label>Date<HubDatePicker required value={form.date} onChange={(next) => setForm((current) => ({ ...current, date: next }))}/></label><label>Time<input type="time" value={form.time} onChange={update('time')}/></label></div>
        {SHOW_NOTE_KIND ? <label>Type<select aria-label="Type" value={form.kind} onChange={update('kind')}>{form.kind ? null : <option value="">Choose type</option>}{planTypeSelectOptions(form.kind).map((kind) => <option key={kind} value={kind}>{kind}</option>)}</select></label> : null}
        {SHOW_NOTE_TYPE ? <label>Content type<select value={form.type} onChange={update('type')}>{[...new Set([...NOTE_TYPES, form.type])].map((type) => <option key={type} value={type}>{type}</option>)}</select></label> : null}
        <label>Notes<textarea rows="3" value={form.note} onChange={update('note')}/></label>
        <PlannerChecklist items={form.items} onChange={(items) => setForm((current) => ({ ...current, items }))}/>
        <div className="modal-actions"><div>{initial.id ? <button type="button" className="button danger-subtle" onClick={() => onDelete(initial.id)}>Delete</button> : null}{SHOW_PLANNER_MORE_OPTIONS ? <button type="button" className="button secondary" onClick={() => onMore(withPlanItemType({ ...initial, title: form.title.trim(), date: form.date, type: initial.type || 'Brand Awareness', noteKind: form.kind, objective: buildPlanObjective(form) }, form.kind || DEFAULT_PLAN_ITEM_TYPE))}>More options</button> : null}</div><div><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" type="submit" disabled={saving}>Save note</button></div></div>
      </form>
    </div>
  )
}

function DayPopover({ date, items, holidays = [], language = 'bm', onClose, onOpen, onAdd }) {
  const popRef = useRef(null)
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    const onPointer = (event) => {
      if (popRef.current?.contains(event.target)) return
      onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [onClose])
  useLayoutEffect(() => {
    const place = () => {
      const pop = popRef.current
      if (!pop) return
      const cell = document.querySelector(`.pcal-cell[data-date="${date}"]`)
      const button = cell?.querySelector('.pcal-more')
      const anchor = (button || cell)?.getBoundingClientRect()
      const width = pop.offsetWidth
      const height = pop.offsetHeight
      const vw = window.innerWidth
      const vh = window.innerHeight
      let left = anchor ? anchor.left : 16
      let top = anchor ? anchor.bottom + 8 : 16
      if (left + width > vw - 12) left = Math.max(12, vw - 12 - width)
      if (left < 12) left = 12
      if (top + height > vh - 12) top = Math.max(12, (anchor ? anchor.top - 8 - height : 12))
      if (top < 12) top = 12
      pop.style.left = `${left}px`
      pop.style.top = `${top}px`
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [date, items])
  return createPortal(
    <div className="pcal-daypop" ref={popRef} role="dialog" aria-label={dayLabel(date)}>
      <div className="pcal-daypop-head">
        <strong data-user-content>{dayLabel(date)}</strong>
        <button type="button" className="pcal-daypop-close" onClick={onClose} aria-label="Close">×</button>
      </div>
      {holidays.length ? (
        <ul className="pcal-daypop-holidays" aria-label="Cuti umum">
          {holidays.map((holiday) => (
            <li key={`${holiday.date}-${holiday.bm}`} className="pcal-holiday is-detail" data-lock-keep>
              <span className="pcal-holiday-name">{holidayName(holiday, language)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="pcal-daypop-list">
        {items.length ? items.map((plan) => {
          const { time, items: checks } = splitPlanNote(plan)
          const progress = checklistProgress(checks)
          return (
            <button type="button" key={plan.id} className={`pcal-daypop-item tone-${toneFor(plan)}`} onClick={() => onOpen(plan)}>
              <i className="pcal-daypop-badge" aria-hidden="true"/>
              <span className="pcal-daypop-copy">
                <strong data-user-content>{plan.title}</strong>
                {time || progress.total ? <small className={progress.total ? 'has-progress' : ''}>{time ? <span data-user-content>{clock(time)}</span> : null}{progress.total ? <span className={`pcal-progress ${progress.done === progress.total ? 'is-complete' : ''}`}>✓ {progress.done}/{progress.total}</span> : null}</small> : null}
              </span>
            </button>
          )
        }) : <p className="pcal-empty">No notes yet.</p>}
      </div>
      <div className="pcal-daypop-actions">
        <button type="button" className="button secondary" onClick={onClose}>Close</button>
        <button type="button" className="button primary" onClick={() => onAdd(date)}>Add note</button>
      </div>
    </div>,
    document.body,
  )
}

export default function PlannerMonthCalendar({ plans, monthAnchor, onSavePlan, onDeletePlan, onMoreOptions, requestedPlanId, onRequestHandled }) {
  const [form, setForm] = useState(null)
  const [daySheet, setDaySheet] = useState('')
  const gridRef = useRef(null)
  const overflowCap = useOverflowChipCap(gridRef)
  const today = localDateKey()
  useEffect(() => {
    if (requestedPlanId == null || requestedPlanId === '') return
    const plan = plans.find((item) => String(item.id) === String(requestedPlanId))
    if (plan) {
      setDaySheet('')
      setForm(plan)
    }
    onRequestHandled?.()
  }, [requestedPlanId, plans, onRequestHandled])
  const language = useUiLanguage()
  const monthPrefix = localDateKey(monthAnchor).slice(0, 7)
  const byDate = plans.reduce((map, plan) => { (map[plan.date] = map[plan.date] || []).push(plan); return map }, {})
  const sorted = (date) => [...(byDate[date] || [])].sort((a, b) => (splitPlanNote(a).time || '99:99').localeCompare(splitPlanNote(b).time || '99:99'))
  const addNote = (date) => { setDaySheet(''); setForm({ id: null, title: '', date, channel: 'Facebook', type: 'Brand Awareness', noteKind: DEFAULT_PLAN_ITEM_TYPE, status: DEFAULT_PLAN_ITEM_TYPE, product: 'General / No Product', objective: '' }) }
  const openNote = (plan) => { setDaySheet(''); setForm(plan) }
  const save = async (plan) => { if ((await onSavePlan(plan)) !== false) setForm(null) }
  const remove = async (id) => { await onDeletePlan(id); setForm(null) }
  const more = (plan) => { setForm(null); onMoreOptions(plan) }
  const cellClick = (date) => (isPhone() ? setDaySheet(date) : addNote(date))
  return (
    <>
      <PlannerSyncStatus />
      <section className="week-calendar pcal" aria-label="Content calendar">
        <div className="pcal-weekdays">{WEEKDAYS.map((name) => <div key={name}>{name}</div>)}</div>
        <div className="pcal-grid" ref={gridRef}>
          {monthGridKeys(monthAnchor).map((date) => {
            const dayItems = sorted(date)
            const cutiPlans = dayItems.filter(isCutiPlan)
            const items = dayItems.filter((plan) => !isCutiPlan(plan))
            const holidays = holidaysOn(date)
            const shown = visiblePlans(items, overflowCap)
            const extra = items.length - shown.length
            const outside = !date.startsWith(monthPrefix)
            return (
              <div key={date} data-date={date} className={`pcal-cell ${outside ? 'is-outside' : ''} ${date === today ? 'is-today' : ''} ${holidays.length || cutiPlans.length ? 'has-holiday' : ''}`} onClick={() => cellClick(date)}>
                <div className="pcal-cell-head"><span className="pcal-num">{dateFromKey(date).getDate()}</span><button type="button" className="pcal-plus" title="Add note" aria-label={`Add note ${formatDisplayDateFromKey(date)}`} onClick={(event) => { event.stopPropagation(); addNote(date) }}>+</button></div>
                <HolidayLabels holidays={holidays} cutiPlans={cutiPlans} language={language} onOpen={openNote} />
                <div className="pcal-chips">{shown.map((plan) => <Chip key={plan.id} plan={plan} onOpen={openNote}/>)}
                  {extra > 0 ? <button type="button" className="pcal-more" aria-label={`Show ${extra} more notes`} onClick={(event) => { event.stopPropagation(); setDaySheet(date) }}>+{extra} more</button> : null}
                </div>
                {items.length ? <div className="pcal-dots" aria-hidden="true">{items.slice(0, 4).map((plan) => <i key={plan.id} className={`tone-${toneFor(plan)}`}/>)}</div> : null}
              </div>
            )
          })}
        </div>
      </section>
      {daySheet ? <DayPopover date={daySheet} items={sorted(daySheet)} holidays={holidaysOn(daySheet)} language={language} onClose={() => setDaySheet('')} onOpen={openNote} onAdd={addNote}/> : null}
      {form ? <NoteForm key={form.id || 'new'} initial={form} onClose={() => setForm(null)} onSave={save} onDelete={remove} onMore={more}/> : null}
    </>
  )
}
