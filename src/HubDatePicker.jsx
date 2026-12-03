import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { addMonths, dateFromKey, localDateKey, monthGridKeys, startOfMonth } from './lib/dateUtils'

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/
const YEAR_FLOOR = 1990
const YEAR_CEILING = 2100

function isDateKey(value) {
  const match = String(value || '').trim().match(DATE_KEY)
  if (!match) return false
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3])
}

function formatFieldDate(value) {
  const match = String(value || '').trim().match(DATE_KEY)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : ''
}

function clampYear(year) {
  return Math.min(YEAR_CEILING, Math.max(YEAR_FLOOR, year))
}

function yearWindow(center) {
  const view = clampYear(center)
  const start = clampYear(view - 2)
  const end = Math.min(YEAR_CEILING, start + 4)
  const years = []
  for (let year = end - 4; year <= end; year += 1) years.push(clampYear(year))
  return [...new Set(years)]
}

function isDisabled(key, min, max) {
  if (!isDateKey(key)) return true
  if (min && key < min) return true
  if (max && key > max) return true
  return false
}

function CalendarIcon() {
  return (
    <svg className="hub-date-picker-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.75" y="2.75" width="12.5" height="11.5" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.4"/>
      <path d="M1.75 6.4h12.5" fill="none" stroke="currentColor" strokeWidth="1.4"/>
      <path d="M5.1 1.5v2.6M10.9 1.5v2.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    </svg>
  )
}

export default function HubDatePicker({
  id,
  name,
  value = '',
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  className = '',
  'aria-label': ariaLabel,
}) {
  const selectedKey = isDateKey(value) ? value : ''
  const todayKey = localDateKey()
  const minKey = isDateKey(min) ? min : ''
  const maxKey = isDateKey(max) ? max : ''
  const [open, setOpen] = useState(false)
  const [monthGridOpen, setMonthGridOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(selectedKey ? dateFromKey(selectedKey) : new Date()))
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const popRef = useRef(null)
  const hiddenRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    setViewMonth(startOfMonth(selectedKey ? dateFromKey(selectedKey) : new Date()))
    setMonthGridOpen(false)
  }, [open, selectedKey])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const onPointer = (event) => {
      if (popRef.current?.contains(event.target) || rootRef.current?.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !popRef.current) return undefined
    const place = () => {
      const trigger = triggerRef.current
      const pop = popRef.current
      if (!trigger || !pop) return
      const rect = trigger.getBoundingClientRect()
      const width = pop.offsetWidth
      const height = pop.offsetHeight
      const pad = 12
      const gap = 6
      let left = rect.left
      let top = rect.bottom + gap
      if (left + width > window.innerWidth - pad) left = window.innerWidth - pad - width
      if (left < pad) left = pad
      if (top + height > window.innerHeight - pad) {
        const above = rect.top - gap - height
        top = above >= pad ? above : Math.max(pad, window.innerHeight - pad - height)
      }
      pop.style.left = `${Math.round(left)}px`
      pop.style.top = `${Math.round(top)}px`
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    window.visualViewport?.addEventListener('resize', place)
    window.visualViewport?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      window.visualViewport?.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('scroll', place)
    }
  }, [open, monthGridOpen, viewMonth])

  const dayKeys = useMemo(() => monthGridKeys(viewMonth), [viewMonth])
  const years = useMemo(() => yearWindow(viewMonth.getFullYear()), [viewMonth])
  const viewYear = viewMonth.getFullYear()
  const viewMonthIndex = viewMonth.getMonth()
  const display = formatFieldDate(selectedKey)
  const monthTitle = `${MONTH_LONG[viewMonthIndex]} ${viewYear}`
  const label = ariaLabel || (selectedKey ? `Choose date, currently ${display}` : 'Choose date')

  const commit = (next) => {
    onChange?.(next)
    if (hiddenRef.current) {
      hiddenRef.current.value = next
      hiddenRef.current.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }

  const pickDate = (key) => {
    if (isDisabled(key, minKey, maxKey)) return
    commit(key)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const clearDate = () => {
    commit('')
    setOpen(false)
    triggerRef.current?.focus()
  }

  const pickToday = () => {
    if (isDisabled(todayKey, minKey, maxKey)) return
    pickDate(todayKey)
  }

  const shiftMonth = (amount) => {
    setViewMonth((current) => addMonths(current, amount))
  }

  const pickMonth = (monthIndex) => {
    setViewMonth(new Date(viewYear, monthIndex, 1))
    setMonthGridOpen(false)
  }

  const todayDisabled = isDisabled(todayKey, minKey, maxKey)

  return (
    <div className={['hub-date-picker', className].filter(Boolean).join(' ')} ref={rootRef} data-hub-date-picker="" data-hub-date-value={selectedKey}>
      <input
        ref={hiddenRef}
        className="hub-date-picker-value"
        type="text"
        name={name}
        value={selectedKey}
        required={required}
        tabIndex={-1}
        aria-hidden="true"
        readOnly
        onChange={() => {}}
      />
      <button
        type="button"
        ref={triggerRef}
        id={id}
        className={`hub-date-picker-trigger${open ? ' is-open' : ''}${selectedKey ? '' : ' is-empty'}`}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-required={required || undefined}
        aria-label={label}
        onClick={() => { if (!disabled) setOpen((current) => !current) }}
      >
        <span className="hub-date-picker-text">{selectedKey ? display : 'dd/mm/yyyy'}</span>
        <CalendarIcon />
      </button>
      {open ? createPortal(
        <div className="hub-date-picker-popover" ref={popRef} role="dialog" aria-label="Choose a date">
          <div className="hub-date-picker-head">
            <button type="button" className="hub-date-picker-shift" aria-label="Previous month" onClick={() => shiftMonth(-1)}>‹</button>
            <button
              type="button"
              className={`hub-date-picker-month${monthGridOpen ? ' is-open' : ''}`}
              aria-expanded={monthGridOpen}
              aria-label={`Choose month and year, currently ${monthTitle}`}
              onClick={() => setMonthGridOpen((current) => !current)}
            >
              <span>{monthTitle}</span>
              <span className="hub-date-picker-caret" aria-hidden="true">▾</span>
            </button>
            <button type="button" className="hub-date-picker-shift" aria-label="Next month" onClick={() => shiftMonth(1)}>›</button>
          </div>
          {monthGridOpen ? (
            <div className="hub-date-picker-my">
              <div className="hub-date-picker-years">
                <button type="button" className="hub-date-picker-shift" aria-label="Previous years" onClick={() => setViewMonth(new Date(clampYear(viewYear - 5), viewMonthIndex, 1))}>‹</button>
                <div className="hub-date-picker-year-list">
                  {years.map((year) => (
                    <button
                      type="button"
                      key={year}
                      className={`hub-date-picker-year${year === viewYear ? ' is-view' : ''}`}
                      aria-pressed={year === viewYear}
                      onClick={() => setViewMonth(new Date(year, viewMonthIndex, 1))}
                    >{year}</button>
                  ))}
                </div>
                <button type="button" className="hub-date-picker-shift" aria-label="Next years" onClick={() => setViewMonth(new Date(clampYear(viewYear + 5), viewMonthIndex, 1))}>›</button>
              </div>
              <div className="hub-date-picker-months">
                {MONTH_SHORT.map((labelText, index) => {
                  const selectedHere = Boolean(selectedKey) && dateFromKey(selectedKey).getFullYear() === viewYear && dateFromKey(selectedKey).getMonth() === index
                  return (
                    <button
                      type="button"
                      key={labelText}
                      className={`hub-date-picker-grid-month${index === viewMonthIndex ? ' is-view' : ''}${selectedHere ? ' is-selected' : ''}`}
                      onClick={() => pickMonth(index)}
                    >{labelText}</button>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="hub-date-picker-grid" role="grid" aria-label={monthTitle}>
              {WEEKDAYS.map((day) => <div className="hub-date-picker-dow" key={day}>{day}</div>)}
              {dayKeys.map((key) => {
                const outside = startOfMonth(dateFromKey(key)).getTime() !== viewMonth.getTime()
                const selected = key === selectedKey
                const today = key === todayKey
                const blocked = isDisabled(key, minKey, maxKey)
                return (
                  <button
                    type="button"
                    key={key}
                    role="gridcell"
                    className={`hub-date-picker-day${outside ? ' is-outside' : ''}${selected ? ' is-selected' : ''}${today && !selected ? ' is-today' : ''}`}
                    aria-current={today ? 'date' : undefined}
                    aria-selected={selected || undefined}
                    disabled={blocked}
                    onClick={() => pickDate(key)}
                  >{dateFromKey(key).getDate()}</button>
                )
              })}
            </div>
          )}
          <div className="hub-date-picker-foot">
            <button type="button" className="hub-date-picker-action" onClick={clearDate} disabled={!selectedKey}>Clear</button>
            <button type="button" className="hub-date-picker-action is-today-action" onClick={pickToday} disabled={todayDisabled}>Today</button>
          </div>
        </div>,
        document.body,
      ) : null}
    </div>
  )
}
