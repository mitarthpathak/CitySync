'use strict';

// Open-Meteo Flood (GloFAS) is a 5 km river-grid model: a cell that is not ON the river's modelled
// channel reports a ditch (0.7 m3/s for the Rhine at Cologne; the river carries ~2000). So where
// the city's own cell misses the channel, `cell` names the neighbouring one that hits it. All
// cells were checked against live 30-day mean discharge. The marker stays at lat/lng.
module.exports = Object.freeze({
  jaipur: [
    // Dravyavati River rejuvenation stretch, Jhotwara, Jaipur.
    { name: 'Dravyavati River (Jhotwara)', river: 'Dravyavati', lat: 26.933, lng: 75.774 },
    // Banas River, Tonk district, ~50 km south of Jaipur - the nearest real river with
    // meaningful GloFAS discharge; inside Jaipur the model only sees streams (adapters/flood.js minPeakM3s).
    { name: 'Banas River (Tonk)', river: 'Banas', lat: 26.15, lng: 75.85 },
  ],
  world: [
    { name: 'Ganges (Varanasi)', river: 'Ganges', lat: 25.3176, lng: 83.0064 },
    { name: 'Amazon (Óbidos)', river: 'Amazon', lat: -1.9167, lng: -55.5167, cell: { lat: -1.9167, lng: -55.5667 } },
    { name: 'Nile (Cairo)', river: 'Nile', lat: 30.0444, lng: 31.2357, cell: { lat: 30.0444, lng: 31.1857 } },
    {
      name: 'Mississippi (Memphis)',
      river: 'Mississippi',
      lat: 35.1495,
      lng: -90.049,
      cell: { lat: 35.1495, lng: -90.149 },
    },
    { name: 'Danube (Budapest)', river: 'Danube', lat: 47.4979, lng: 19.0402 },
    {
      name: 'Mekong (Phnom Penh)',
      river: 'Mekong',
      lat: 11.5564,
      lng: 104.9282,
      cell: { lat: 11.5564, lng: 104.8782 },
    },
    { name: 'Yangtze (Wuhan)', river: 'Yangtze', lat: 30.5928, lng: 114.3055, cell: { lat: 30.5928, lng: 114.2555 } },
    { name: 'Rhine (Cologne)', river: 'Rhine', lat: 50.9375, lng: 6.9603, cell: { lat: 50.8875, lng: 6.9603 } },
    { name: 'Niger (Niamey)', river: 'Niger', lat: 13.5127, lng: 2.1128, cell: { lat: 13.4627, lng: 2.0628 } },
    {
      name: 'Brahmaputra (Guwahati)',
      river: 'Brahmaputra',
      lat: 26.1445,
      lng: 91.7362,
      cell: { lat: 26.1945, lng: 91.6862 },
    },
  ],
});
