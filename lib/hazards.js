'use strict';

// Met services name hazards in their own language and house style ("NEIGE ET VERGLAS",
// "Aviso de vientos de nivel amarillo", "Yellow Fog warning"). This maps them onto a short
// English label plus a `kind` other code can reason about. Unknown wording is kept as issued
// (tidied up), never guessed.

const RULES = [
  ['wildfire', 'Wildfire danger', /forest fire|wildfire|incendio|feu/i],
  ['avalanche', 'Avalanches', /avalanch/i],
  ['landslide', 'Landslides', /landslide|deslizamiento|glissement/i],
  ['cyclone', 'Tropical cyclone', /cyclone|hurricane|typhoon|hurac[aá]n/i],
  ['flood', 'Flooding', /flood|inundaci|inondation|crue/i],
  ['thunderstorm', 'Thunderstorms', /thunder|lightning|tormenta|orage|el[eé]ctrica/i],
  ['ice', 'Snow and ice', /neige et verglas/i],
  ['ice', 'Ice', /freezing rain|icing|icy|verglas|\bice\b|glaze/i],
  ['snow', 'Snow', /snow|blizzard|nieve|nevada|neige/i],
  ['coastal', 'Coastal hazard', /coastal|coastalevent|costeros|high tide|marea|wave|storm surge|oleaje/i],
  ['wind', 'Strong wind', /wind|gale|gust|squall|viento|\bvents?\b/i],
  ['rain', 'Heavy rain', /rain|lluvia|precipitaci|pluie|أمطار/i],
  [
    'heat',
    'High temperatures',
    /high.temperature|heat|altas temperaturas|temperaturas m[aá]xim|ola de calor|t[eé]rmica elevada|canicule/i,
  ],
  [
    'cold',
    'Low temperatures',
    /low.temperature|cold|frost|bajas temperaturas|temperaturas m[ií]nim|ola de fr[ií]o|helada/i,
  ],
  ['fog', 'Fog', /fog|niebla|brouillard|visibility/i],
  ['dust', 'Dust and haze', /dust|sand|polvo|haze/i],
];

const tidy = (text) => {
  const s = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const lower = s === s.toUpperCase() ? s.toLowerCase() : s;
  return lower ? lower.charAt(0).toUpperCase() + lower.slice(1) : 'Weather warning';
};

/** { kind, label } for a hazard name in any of the feeds' languages. */
function classifyHazard(text) {
  const raw = String(text ?? '');
  const hit = RULES.find(([, , re]) => re.test(raw));
  return hit ? { kind: hit[0], label: hit[1] } : { kind: 'other', label: tidy(raw) };
}

module.exports = { classifyHazard };
