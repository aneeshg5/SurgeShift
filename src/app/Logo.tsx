/** A circle cut in two, with the halves shifted apart. The same drawing is in public/icon.svg. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 4 32 24" aria-hidden>
      <path d="M10 15a11 11 0 0 1 22 0z" fill="var(--after)" />
      <path d="M0 17a11 11 0 0 0 22 0z" fill="var(--before)" />
    </svg>
  )
}
