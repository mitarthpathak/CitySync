/** The deck excludes simulated events even when the offline demo is showing them on the globe. */
export function deckEmptyMessage(mode) {
  return mode === 'mock'
    ? 'No live signals in this demo. Explore simulated signals on the globe.'
    : 'Nothing matches these filters right now.'
}
