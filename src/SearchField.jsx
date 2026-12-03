import { useRef } from 'react'

export function SearchField({
  value,
  onChange,
  placeholder,
  'aria-label': ariaLabel,
  className = '',
  icon = null,
  type = 'search',
  id,
  autoComplete = 'off',
}) {
  const inputRef = useRef(null)
  const hasValue = String(value || '') !== ''
  const boxClass = ['search-field', icon ? 'search-box' : '', hasValue ? 'has-clear' : '', className].filter(Boolean).join(' ')

  const clear = () => {
    onChange('')
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  return (
    <div className={boxClass}>
      {icon}
      <input
        ref={inputRef}
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete={autoComplete}
      />
      {hasValue ? <button type="button" className="search-clear" aria-label="Clear search" onClick={clear}>×</button> : null}
    </div>
  )
}
