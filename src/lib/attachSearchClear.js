export function attachSearchClear(input) {
  if (!input || input.dataset.searchClear === '1') return
  const host = input.parentElement
  if (!host) return
  input.dataset.searchClear = '1'
  host.classList.add('search-field')
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'search-clear'
  button.setAttribute('aria-label', 'Clear search')
  button.textContent = '×'
  const sync = () => {
    const filled = Boolean(input.value)
    button.hidden = !filled
    host.classList.toggle('has-clear', filled)
  }
  button.addEventListener('click', () => {
    input.value = ''
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    sync()
    input.focus()
  })
  input.addEventListener('input', sync)
  sync()
  host.append(button)
}
