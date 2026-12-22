export function CardEditButton({ label, onClick }) {
  return (
    <button type="button" className="button secondary card-edit-btn" aria-label={label} onClick={onClick}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m14 4 6 6L8 22H2v-6L14 4Z"/>
        <path d="m12 6 6 6"/>
      </svg>
    </button>
  )
}
