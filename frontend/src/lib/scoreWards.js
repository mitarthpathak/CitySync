// Ward colouring for the Local map: how serious the real signals inside a ward are, weighted by
// how many people live there. Pure, so it can be tested.

const LIVE_TAGS = ['REAL_LIVE', 'ESTIMATED', 'MEDIA_REPORTED']

/** GeoJSON wards + local events -> the same wards with population, facilities and 0-100 scores. */
export function scoreWards(wards, events) {
  if (!wards) return null
  const byWard = new Map()
  for (const e of events) {
    if (!e.ward_id || e.isSimulated) continue
    const w = byWard.get(e.ward_id) ?? { hazard: 0, population: 0, facilities: 0 }
    if (LIVE_TAGS.includes(e.tag) && e.severity >= 2) w.hazard = Math.max(w.hazard, e.severity * 20)
    w.population += e.raw?.population ?? 0
    if (e.layer === 'exposure') w.facilities += e.raw?.total ?? 0
    byWard.set(e.ward_id, w)
  }
  const mostPeople = Math.max(1, ...[...byWard.values()].map((w) => w.population))
  return {
    ...wards,
    features: wards.features.map((f) => {
      const { hazard = 0, population = 0, facilities = 0 } = byWard.get(f.properties.ward_id) ?? {}
      const exposure = Math.round((population / mostPeople) * 100)
      return {
        ...f,
        properties: {
          ...f.properties,
          hazard,
          exposure,
          impact: Math.round((hazard * exposure) / 100),
          population,
          facilities,
        },
      }
    }),
  }
}
