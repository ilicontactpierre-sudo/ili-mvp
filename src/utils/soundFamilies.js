// Familles de la bibliothèque (étape 2e, 18/12/2026) : déduites de la catégorie BOOM, sinon des
// dossiers du chemin, sinon du nom. Une seule famille par son, calculée une fois.
export const FAMILIES = [
  { id: 'ambiances', icon: '🏙', label: 'Ambiances', keys: ['AMBIENCE', 'AMBIENCES', 'AMBIANCE', 'ATMOSPHERE', 'ATMOS', 'ATMO', 'ROOM TONE', 'ROOMTONE', 'BACKGROUND'] },
  { id: 'nature', icon: '🌿', label: 'Nature', keys: ['NATURE', 'WATER', 'BIRDS', 'BIRD', 'ANIMALS', 'ANIMAL', 'CREATURE', 'CREATURES', 'VEGETATION', 'WEATHER', 'WIND', 'RAIN', 'ROCKS', 'FIRE', 'INSECTS', 'THUNDER'] },
  { id: 'humain', icon: '🧍', label: 'Humain', keys: ['HUMAN', 'VOICES', 'VOICE', 'PEOPLE', 'CROWDS', 'CROWD', 'MOVEMENT', 'SPORTS', 'GORE', 'CLOTH', 'FOOTSTEPS', 'FOOTSTEP', 'BODY', 'FOLEY'] },
  { id: 'objets', icon: '📦', label: 'Objets', keys: ['OBJECTS', 'DOORS', 'DOOR', 'METAL', 'WOOD', 'GLASS', 'PLASTIC', 'PAPER', 'CHAINS', 'TOOLS', 'DRAWERS', 'FOOD', 'DRINK', 'FOOD &AMP; DRINK', 'FOOD & DRINK', 'TOYS', 'GAMES', 'LEATHER', 'HOUSEHOLD', 'KITCHEN'] },
  { id: 'machines', icon: '⚙️', label: 'Machines', keys: ['MACHINES', 'MECHANICAL', 'VEHICLES', 'VEHICLE', 'CARS', 'AIRCRAFT', 'TRAINS', 'TRAIN', 'ENGINEERING', 'COMPUTERS', 'COMMUNICATIONS', 'ELECTRICITY', 'GUNS', 'WEAPONS', 'HISTORICAL', 'TRANSPORTATION'] },
  { id: 'design', icon: '✨', label: 'Design', keys: ['DESIGNED', 'SWOOSHES', 'WHOOSHES', 'MAGIC', 'SCIFI', 'SCI-FI', 'CARTOON', 'CINEMATIC', 'CINEMATIC ELEMENTS', 'EXPLOSION', 'EXPLOSIONS', 'USER INTERFACE', 'INTERFACE', 'UI', 'IMPACTS', 'TRANSITIONS'] },
  { id: 'musique', icon: '🎵', label: 'Musique', keys: ['MUSICAL', 'MUSIC', 'INSTRUMENTS', 'CINEMATIC TRAILERS', 'LOOPS'] },
]
export const OTHER = { id: 'autre', icon: '◌', label: 'Autre' }

const BY_KEY = new Map()
FAMILIES.forEach((f) => f.keys.forEach((k) => BY_KEY.set(k, f.id)))
const WORDS = [
  ['ambiances', /\b(ambience|ambiance|atmo|atmosphere|room ?tone|background|street|city|traffic|crowd walla)\b/],
  ['nature', /\b(rain|wind|forest|bird|birds|creek|river|storm|thunder|waves?|ocean|insect|frog|dog|cat|horse|fire)\b/],
  ['humain', /\b(footsteps?|voice|breath|breathing|laugh|cough|cloth|clothing|body|clap|kiss|scream)\b/],
  ['machines', /\b(car|engine|motor|train|subway|plane|machine|vehicle|truck|elevator|gun|computer|phone)\b/],
  ['design', /\b(whoosh|swoosh|impact|riser|hit|glitch|magic|sci-?fi|ui|interface|transition|drone)\b/],
  ['musique', /\b(piano|guitar|violin|drum|bass|music|chord|melody|instrumental)\b/],
  ['objets', /\b(door|cup|glass|mug|plate|paper|book|key|keys|drawer|bottle|chair|table|metal|wood|plastic|balloon|coin)\b/],
]

const cache = new WeakMap()
export function soundFamily(sound) {
  if (!sound || typeof sound !== 'object') return OTHER.id
  let f = cache.get(sound)
  if (f) return f
  f = BY_KEY.get(String(sound.boomCategory || '').toUpperCase().trim())
  if (!f && sound.localPath) {
    const parts = sound.localPath.toUpperCase().split(/[\\/]/).slice(0, -1).reverse()
    for (const p of parts) { f = BY_KEY.get(p.trim()); if (f) break }
  }
  if (!f) {
    const text = `${sound.label || ''} ${sound.description || ''} ${(sound.tags || []).join(' ')}`.toLowerCase()
    const hit = WORDS.find(([, re]) => re.test(text))
    f = hit ? hit[0] : OTHER.id
  }
  cache.set(sound, f)
  return f
}
