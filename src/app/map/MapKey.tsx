/** Explains the marks on the map. */
export function MapKey() {
  return (
    <details className="map-key" open={matchMedia('(min-width: 861px)').matches}>
      <summary>Map key</summary>
      <dl>
        <dt>
          <i className="dot few" />
          <i className="dot some" />
          <i className="dot many" />
        </dt>
        <dd>1, 15 or 50 people waiting</dd>
        <dt>
          <i className="person" />
        </dt>
        <dd>Zoom in to see each rider waiting</dd>
        <dt>
          <b className="sample">
            22
            <i />
          </b>
        </dt>
        <dd>How full a bus is</dd>
        <dt>
          <b className="sample added">
            22
            <i />
          </b>
        </dt>
        <dd>A bus you added</dd>
      </dl>
    </details>
  )
}
