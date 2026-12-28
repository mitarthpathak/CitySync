'use strict';

// Jaipur's main roads and monuments, for the traffic and visitor estimates.
// Coordinates: OpenStreetMap, via Nominatim (the way / node id is kept so they can be checked).

// kind: who is on the road, which decides how it behaves at weekends (lib/heuristics.js).
const ROADS = [
  { name: 'Amer Road', lat: 26.95495, lng: 75.84272, kind: 'visitor', osm: 'way/863482439' },
  { name: 'MI Road', lat: 26.91579, lng: 75.82156, kind: 'market', osm: 'way/236960267' },
  { name: 'JLN Marg', lat: 26.87978, lng: 75.81129, kind: 'commuter', osm: 'way/374926090' },
  { name: 'Tonk Road', lat: 26.8692, lng: 75.79687, kind: 'commuter', osm: 'way/862954963' },
  { name: 'Ajmer Road', lat: 26.9091, lng: 75.78019, kind: 'commuter', osm: 'way/375507175' },
  { name: 'Sikar Road', lat: 26.96252, lng: 75.7716, kind: 'commuter', osm: 'way/1206544464' },
  { name: 'Agra Road', lat: 26.90907, lng: 75.83804, kind: 'commuter', osm: 'way/200664186' },
  { name: 'Gopalpura Bypass', lat: 26.87329, lng: 75.777, kind: 'commuter', osm: 'way/375044275' },
  { name: 'New Sanganer Road', lat: 26.89007, lng: 75.76866, kind: 'commuter', osm: 'way/570238665' },
];

// hours: opening sessions in decimal hours, as published by the Government of India's tourism
// portal (read December 2026). `page` is its page for the monument.
const PORTAL = 'https://www.incredibleindia.gov.in/en/rajasthan/jaipur';
const MONUMENTS = [
  {
    name: 'Amber Fort',
    lat: 26.98607,
    lng: 75.85008,
    hours: [[9, 18]],
    page: `${PORTAL}/amber-fort`,
    osm: 'relation/2591473',
    lightShow: [
      ['English', 19.5],
      ['Hindi', 20],
    ],
  },
  {
    name: 'Jaigarh Fort',
    lat: 26.98469,
    lng: 75.8454,
    hours: [[9.5, 17]],
    page: `${PORTAL}/jaigarh-fort`,
    osm: 'node/542960968',
  },
  {
    name: 'Nahargarh Fort',
    lat: 26.94003,
    lng: 75.81653,
    hours: [[10, 17.5]],
    page: `${PORTAL}/nahargarh-fort`,
    osm: 'node/4394275790',
  },
  {
    name: 'Hawa Mahal',
    lat: 26.92393,
    lng: 75.82687,
    hours: [[9, 16.5]],
    page: `${PORTAL}/hawa-mahal`,
    osm: 'node/542886858',
  },
  {
    name: 'City Palace',
    lat: 26.92621,
    lng: 75.82383,
    hours: [[9.5, 19.5]],
    page: `${PORTAL}/city-palace`,
    osm: 'way/455720627',
  },
  {
    name: 'Jantar Mantar',
    lat: 26.92477,
    lng: 75.8245,
    hours: [[9, 17]],
    page: `${PORTAL}/jantar-mantar`,
    osm: 'way/102879535',
  },
  {
    name: 'Albert Hall Museum',
    lat: 26.91169,
    lng: 75.8195,
    hours: [
      [9, 17],
      [19, 21.5],
    ],
    page: `${PORTAL}/albert-hall-museum`,
    osm: 'way/229590208',
  },
];

module.exports = Object.freeze({ ROADS, MONUMENTS });
