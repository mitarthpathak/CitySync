import { layerLabel } from '../lib/layers.js'

/** Chips for the layers that have something to show here. */
export default function LayerChips({ layers, counts, onToggle }) {
  return (
    <div className="cp-layerchips" role="group" aria-label="Map layers">
      {counts.map(([id, count]) => (
        <button
          key={id}
          type="button"
          className="cp-chip"
          aria-pressed={layers[id] !== false}
          onClick={() => onToggle(id)}
        >
          <i className={`cp-source-dot ${id === 'simulated' ? 'is-mock' : ''}`} />
          {id === 'wards' ? 'Wards' : layerLabel(id)} <small>{count}</small>
        </button>
      ))}
    </div>
  )
}
