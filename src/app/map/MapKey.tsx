/** Explains the marks on the map. */
export function MapKey() {
  return (
    <ul className="map-key" aria-label="Map key">
      <li>
        <i className="dot few" />
        <i className="dot some" />
        <i className="dot many" />
        1, 15, 50 waiting
      </li>
      <li>
        <b className="sample">
          22
          <i />
        </b>
        How full
      </li>
      <li>
        <b className="sample added">
          22
          <i />
        </b>
        Extra bus
      </li>
    </ul>
  )
}
