// Direction artistique (étape 3b, 24/12/2026) : ce que l'auteur indique avant de copier un prompt.
//   - réglages, vision, jamais, fil rouge, voix : un objet rangé avec l'histoire (`direction`) ;
//   - moments forts, passages nus, indications : portés par chaque segment (`_mark`, `_note`), donc
//     ils suivent un découpage, un déplacement, une pause ajoutée, et Cmd+Z.
// Rien n'est publié (utils/scenePlan.js retire les marques). Auto ne met rien dans le prompt.
import { rawText } from './promptParts.js'

// [clé, titre, [[valeur, nom, résumé, consigne]]] ; consigne : texte commun, ou { image, son }.
export const SETTINGS = [
  ['intensite', 'Intensité', [
    ['sobre', 'Sobre', 'peu d\'effets, très choisis', 'Intensité sobre : le texte porte presque tout. N\'interviens qu\'aux quelques moments qui changent l\'histoire, avec des moyens discrets ; au moindre doute, laisse nu.'],
    ['equilibree', 'Équilibrée', 'les grands moments, sans plus', 'Intensité équilibrée : accompagne les moments importants, laisse respirer le reste.'],
    ['intense', 'Intense', 'contrastes francs, effets forts', 'Intensité forte : contrastes francs, moments marqués sans timidité, passages calmes gardés pour préparer les suivants.'],
  ]],
  ['regard', 'Point de vue', [
    ['scene', 'Dans la scène', 'ce qu\'un témoin verrait', {
      image: 'Point de vue dans la scène : montre ce qu\'un témoin verrait (lieu, lumière, météo, objets). Pas d\'effet qui traduise une émotion intérieure.',
      son: 'Point de vue dans la scène : on entend ce qu\'un témoin entendrait. Pas de sons intérieurs (souffle grossi, acouphène, voix déformées).' }],
    ['mixte', 'Mixte', 'la scène, puis dans sa tête', 'Point de vue mixte : la scène comme un témoin la perçoit, puis dans la tête du personnage aux moments où il bascule.'],
    ['tete', 'Dans sa tête', 'ce que ressent le personnage', {
      image: 'Point de vue dans la tête du personnage : l\'écran suit sa perception, son attention et ses émotions plus que le décor.',
      son: 'Point de vue dans la tête du personnage : on entend comme lui. Ce qu\'il remarque grossit, ce qu\'il ignore s\'efface, ses émotions déforment le lieu.' }],
  ]],
  ['musique', 'Musique', [
    ['rare', 'Rare', 'deux ou trois entrées', { son: 'Musique rare : deux ou trois entrées au plus dans toute l\'histoire, chacune inoubliable. Le reste du temps, les lieux et le silence suffisent.' }],
    ['moments', 'Par moments', 'elle porte une scène, puis se tait', { son: 'Musique par moments : elle entre pour porter une scène, puis se tait vraiment.' }],
    ['presente', 'Très présente', 'dans la plupart des scènes', { son: 'Musique très présente : elle accompagne la plupart des scènes et change avec elles, sans jamais couvrir les paroles ni les sons importants.' }],
  ]],
  ['jeux', 'Jeux', [
    ['aucun', 'Aucun', 'on lit, rien d\'autre', { image: 'Aucun jeu : laisse ### JEUX vide, sauf si une indication de l\'auteur en demande un. Réponds aux notes entre astérisques par un effet ou une pause.' }],
    ['quelques', 'Quelques-uns', 'pour les gestes clés', { image: 'Quelques jeux : seulement ceux qui font vivre un geste clé de l\'histoire.' }],
    ['frequents', 'Fréquents', 'le lecteur agit souvent', { image: 'Jeux fréquents : dès qu\'un personnage regarde, lit, écrit, tape ou choisit, envisage que le lecteur le fasse, en variant les types.' }],
  ]],
]

export const PRESETS = [
  ['Auto', 'Claude décide, d\'après ton texte', {}],
  ['Épuré', 'le texte d\'abord', { intensite: 'sobre', regard: 'scene', musique: 'rare', jeux: 'aucun' }],
  ['Intime', 'tout près de quelqu\'un', { intensite: 'sobre', regard: 'tete', musique: 'moments', jeux: 'aucun' }],
  ['Cinéma', 'grands contrastes', { intensite: 'intense', regard: 'scene', musique: 'presente', jeux: 'quelques' }],
  ['Tension', 'retenue, puis rupture', { intensite: 'equilibree', regard: 'mixte', musique: 'rare', jeux: 'quelques' }],
  ['Onirique', 'le réel se déforme', { intensite: 'equilibree', regard: 'tete', musique: 'presente', jeux: 'aucun' }],
  ['Joueur', 'le lecteur agit', { intensite: 'intense', regard: 'mixte', musique: 'moments', jeux: 'frequents' }],
]

export const LIMITS = { vision: 250, never: 120, thread: 100, note: 140, name: 30 }
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const optionOf = (key, value) => SETTINGS.find(([k]) => k === key)?.[2].find(([v]) => v === value)

export const presetOf = (settings) => PRESETS.find(([, , p]) => SETTINGS.every(([k]) => (settings?.[k] || '') === (p[k] || ''))) || null

// Forme rangée : null si rien n'est indiqué (un ancien brouillon ne paraît donc pas modifié).
// Les textes sont gardés tels que tapés ; ils ne sont nettoyés que dans le prompt.
export function normalizeDirection(d) {
  const settings = {}
  for (const [k] of SETTINGS) if (optionOf(k, d?.settings?.[k])) settings[k] = d.settings[k]
  const out = {}
  if (Object.keys(settings).length) out.settings = settings
  for (const k of ['vision', 'never', 'thread']) if (typeof d?.[k] === 'string' && d[k]) out[k] = d[k].slice(0, LIMITS[k])
  if (Array.isArray(d?.voices) && d.voices.length) {
    out.voices = d.voices.slice(0, 12).map((v) => ({
      name: String(v?.name || '').slice(0, LIMITS.name), color: /^#[0-9a-f]{6}$/i.test(v?.color || '') ? v.color.toLowerCase() : '#fff0c7',
    }))
  }
  return Object.keys(out).length ? out : null
}

const namedVoices = (direction) => (direction?.voices || []).filter((v) => clean(v.name))

// ── Marques sur les segments ────────────────────────────────────────────────
export const isMarkable = (seg) => Boolean(rawText(seg).trim()) && seg?.isChapter !== true && !seg?.gameMode?.type && seg?.pause == null

// Pose des marques : `changes` = Map(index → { mark?, note? }), '' pour retirer.
export function withMarks(segments, changes) {
  return segments.map((seg, i) => {
    const c = changes.get(i)
    if (!c) return seg
    const next = { ...(typeof seg === 'string' ? { text: seg } : seg) }
    for (const [k, key] of [['mark', '_mark'], ['note', '_note']]) {
      if (c[k] === undefined) continue
      if (c[k]) next[key] = c[k]
      else delete next[key]
    }
    return next
  })
}

// 1, 2, 3, 7 → [[1, 3], [7, 7]]
export function spansOf(numbers) {
  const out = []
  for (const n of numbers) {
    const last = out[out.length - 1]
    if (last && last[1] === n - 1) last[1] = n
    else out.push([n, n])
  }
  return out
}
const segmentsText = (list) => `segment${list.length > 1 ? 's' : ''} ${spanText(spansOf(list))}`
export const spanText = (spans) => spans.map(([a, b]) => (a === b ? `${a}` : `${a}→${b}`)).join(', ')

// Marques d'une histoire, avec les numéros d'aujourd'hui (à partir de 1). Une indication présente
// sur deux segments voisins (segment coupé après coup) n'est dite qu'une fois.
export function readMarks(segments, range = null) {
  const strong = []
  const bare = []
  const notes = []
  ;(segments || []).forEach((seg, i) => {
    const n = i + 1
    if (!seg || typeof seg !== 'object' || (range && (n < range.from || n > range.to))) return
    if (seg._mark === 'strong') strong.push(n)
    if (seg._mark === 'bare') bare.push(n)
    const text = clean(seg._note, LIMITS.note)
    if (!text) return
    const last = notes[notes.length - 1]
    if (last && last.text === text && last.to === n - 1) last.to = n
    else notes.push({ from: n, to: n, text })
  })
  return { strong, bare, notes }
}

// ── Lignes du prompt ────────────────────────────────────────────────────────
// kind : 'image' (mise en forme) ou 'son' (orchestration).
export function directionLines(direction, segments, kind, range = null) {
  const lines = []
  for (const [k] of SETTINGS) {
    const text = optionOf(k, direction?.settings?.[k])?.[3]
    const line = typeof text === 'string' ? text : text?.[kind]
    if (line) lines.push(line)
  }
  const vision = clean(direction?.vision, LIMITS.vision)
  const never = clean(direction?.never, LIMITS.never)
  const thread = clean(direction?.thread, LIMITS.thread)
  if (vision) lines.push(`Vision : ${vision}`)
  if (thread) lines.push(`Fil rouge, à faire revenir quand le texte s'y prête : ${thread}`)
  if (never) lines.push(`Jamais : ${never}`)
  const voices = namedVoices(direction)
  if (kind === 'image' && voices.length) {
    lines.push(`Voix en couleur : ${voices.map((v) => `${clean(v.name)} ${v.color}`).join(', ')}. Mets en couleur leurs paroles entières, et elles seules, avec exactement ces couleurs ; ne colore pas la voix des autres. Garde les guillemets.`)
  }
  const { strong, bare, notes } = readMarks(segments, range)
  if (strong.length) lines.push(`Moments forts choisis par l'auteur : ${segmentsText(strong)}. Ce sont les sommets : garde-leur tes moyens les plus marquants, et prépare-les par ce qui précède.`)
  if (bare.length) {
    lines.push(kind === 'image'
      ? `À laisser nus : ${segmentsText(bare)}. Ni balise, ni style, ni effet, ni jeu.`
      : `À laisser nus : ${segmentsText(bare)}. Aucun son n'y démarre ; un fond déjà présent peut continuer, discret, ou se taire.`)
  }
  if (notes.length) {
    lines.push(kind === 'image'
      ? 'Indications placées par l\'auteur, à suivre à cet endroit précis. Si l\'une ne concerne que le son, laisse-la : elle sera transmise à la personne qui fait le son.'
      : 'Indications placées par l\'auteur, à suivre à cet endroit précis. Si l\'une ne concerne que l\'image ou un jeu, laisse-la : la mise en scène visuelle s\'en charge.')
    for (const n of notes) lines.push(`${n.from === n.to ? `Segment ${n.from}` : `Segments ${n.from}→${n.to}`} : ${n.text}`)
  }
  return lines
}

// Résumé court, pour la carte de l'admin et la fenêtre « Vérifier avant ».
export function directionSummary(direction, segments) {
  const rows = []
  for (const [k, label] of SETTINGS) {
    const o = optionOf(k, direction?.settings?.[k])
    if (o) rows.push([label, `${o[1]} : ${o[2]}`])
  }
  for (const [k, label] of [['vision', 'Ta vision'], ['never', 'Jamais'], ['thread', 'Fil rouge']]) if (clean(direction?.[k])) rows.push([label, clean(direction[k])])
  const voices = namedVoices(direction)
  if (voices.length) rows.push(['Voix en couleur', voices.map((v) => clean(v.name)).join(', ')])
  const { strong, bare, notes } = readMarks(segments)
  if (strong.length) rows.push(['★ Moments forts', `Segment${strong.length > 1 ? 's' : ''} ${spanText(spansOf(strong))}`])
  if (bare.length) rows.push(['○ À laisser nus', `Segment${bare.length > 1 ? 's' : ''} ${spanText(spansOf(bare))}`])
  for (const n of notes) rows.push([`✎ Segment ${spanText([[n.from, n.to]])}`, n.text])
  return rows
}

// ── Anciennes notes *…* ─────────────────────────────────────────────────────
const isOldNote = (seg) => /^\*[^*]+\*$/.test(rawText(seg).trim()) && !seg?.gameMode?.type
export const countOldNotes = (segments) => (segments || []).filter(isOldNote).length

// Chaque segment *…* devient une indication sur la phrase d'avant (d'après s'il n'y en a pas), et
// disparaît du texte. Les sons et effets qui commençaient ou finissaient dessus s'accrochent à cette phrase.
export function convertOldNotes(segments, soundTracks = [], vfxTracks = []) {
  const idOf = (i) => segments[i]?.id || `seg_${i}`
  const extra = new Map()
  const moved = new Map()
  const kept = (i) => i >= 0 && i < segments.length && !isOldNote(segments[i])
  segments.forEach((seg, i) => {
    if (!isOldNote(seg)) return
    let at = i - 1
    while (at >= 0 && !(kept(at) && isMarkable(segments[at]))) at--
    if (at < 0) { at = i + 1; while (at < segments.length && !(kept(at) && isMarkable(segments[at]))) at++ }
    if (at >= segments.length) return
    moved.set(idOf(i), idOf(at))
    extra.set(at, [...(extra.get(at) || []), rawText(seg).trim().slice(1, -1).trim()])
  })
  const move = (t) => {
    const a = moved.get(t.startSegmentId)
    const b = moved.get(t.endSegmentId)
    if (!a && !b && !t.automationPoints?.some((p) => moved.has(p.segmentId))) return t
    return {
      ...t, startSegmentId: a || t.startSegmentId, endSegmentId: b || t.endSegmentId,
      ...(t.automationPoints ? { automationPoints: t.automationPoints.map((p) => (moved.has(p.segmentId) ? { ...p, segmentId: moved.get(p.segmentId) } : p)) } : {}),
    }
  }
  const next = segments
    // Un segment sans identifiant est désigné par sa position : on la fixe avant d'en retirer.
    .map((seg, i) => (typeof seg === 'string' ? { text: seg, id: idOf(i) } : seg.id ? seg : { ...seg, id: idOf(i) }))
    .map((seg, i) => (extra.has(i) ? { ...seg, _note: [seg._note, ...extra.get(i)].filter(Boolean).join(' ; ').slice(0, LIMITS.note) } : seg))
    .filter((seg) => !moved.has(seg.id))
  return { segments: next, soundTracks: soundTracks.map(move), vfxTracks: vfxTracks.map(move), count: moved.size }
}

// ── Voix en couleur : une autre couleur ne doit pas leur ressembler ─────────
export const hasVoices = (direction) => namedVoices(direction).length > 0

// Écart perçu entre deux couleurs (CIE76) : sous 25, on les confond dans une phrase.
function lab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92))
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047)
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
export const colorGap = (a, b) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(...p.map((v, i) => v - q[i])) }

// Avertissements à l'import : couleurs trop proches de celle d'un personnage.
export function voiceLookalikes(text, direction) {
  const voices = namedVoices(direction)
  const used = new Set([...String(text || '').matchAll(/<\/couleur:(#[0-9a-f]{6})\|/gi)].map((m) => m[1].toLowerCase()))
  const out = []
  for (const hex of used) {
    if (voices.some((v) => v.color.toLowerCase() === hex)) continue
    const near = voices.find((v) => colorGap(v.color, hex) < 25)
    if (near) out.push(`la couleur ${hex} ressemble à la voix de ${clean(near.name)}`)
  }
  return out
}

// ── Voix en couleur : la couleur remplace les guillemets ────────────────────
// À l'import, retire les guillemets qui entourent une parole colorée avec la couleur d'une voix choisie.
export function unquoteVoices(text, direction) {
  const colors = new Set(namedVoices(direction).map((v) => v.color.toLowerCase()))
  if (!colors.size || typeof text !== 'string') return text
  const S = '[\\s\\u00a0\\u202f]*'
  return text
    .replace(new RegExp(`(["«“])${S}(</couleur:(#[0-9a-f]{6})\\|[^<>"«»“”]*/>)${S}(["»”])`, 'gi'), (all, _q, tag, hex) => (colors.has(hex.toLowerCase()) ? tag : all))
    .replace(new RegExp(`(</couleur:(#[0-9a-f]{6})\\|)${S}«${S}([^<>«»]*?)${S}»${S}(/>)`, 'gi'), (all, open, hex, body, end) => (colors.has(hex.toLowerCase()) ? open + body + end : all))
    .replace(new RegExp(`(</couleur:(#[0-9a-f]{6})\\|)${S}["«“]${S}([^<>"«»“”]*?)${S}["»”]${S}(/>)`, 'gi'), (all, open, hex, body, end) => (colors.has(hex.toLowerCase()) ? open + body + end : all))
}
