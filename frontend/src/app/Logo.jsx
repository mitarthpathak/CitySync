/** The CitySync mark: a disc (text colour) cut into a green rounded ring. */
export default function Logo() {
  return (
    <svg className="cp-logo-mark" viewBox="0 0 44 30" aria-hidden="true">
      <mask id="cp-logo-ring-hole">
        <rect x="0" y="0" width="44" height="30" fill="#fff" />
        <rect x="24" y="9" width="10" height="10" rx="4" fill="#000" />
      </mask>
      <rect x="18" y="3" width="22" height="22" rx="8" fill="#1cb98a" mask="url(#cp-logo-ring-hole)" />
      <circle cx="14" cy="15" r="14" fill="currentColor" />
    </svg>
  )
}
