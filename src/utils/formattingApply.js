// Pose la mise en forme acceptée (étape 3e, 27/12/2026) : textes, pauses, effets et jeux d'un seul coup.
// Fonctions pures. Les numéros reçus sont ceux que Claude a vus, avant toute insertion.
import { createVfxTrack } from '../components/admin/constants.js'

const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '')

// Jeux que l'application sait créer : champs indispensables, champs facultatifs, valeurs de départ
// (les mêmes que dans GameModePanel). Une image demande un fichier : elle reste à créer à la main.
const GAMES = {
  message_smart: [['sender', 'text'], [], { avatarEmoji: '💬', notificationSound: true, withReply: false, choices: [{ id: 'r1', text: '', targetPartId: '' }, { id: 'r2', text: '', targetPartId: '' }] }],
  message: [['text'], [], { interface: 'sms', speed: 'normal' }],
  code: [['answer'], ['prompt', 'hint'], { prompt: '', hint: '', errorMessage: '', sounds: false }],
  riddle: [['question', 'answer'], ['hint'], { hint: '', placeholder: '', caseSensitive: false, errorMessage: '', sounds: false }],
  document: [['body'], ['title', 'date', 'from', 'to'], { style: 'letter', title: '', date: '', stamp: '', from: '', to: '' }],
  journal: [['prompt'], ['placeholder'], { placeholder: '', memoryKey: '', continueLabel: '' }],
  timer: [['prompt'], ['hint'], { seconds: 6, hint: '', expireMessage: '' }],
}

// Réglages complets d'un jeu proposé, ou null s'il manque quelque chose pour le créer.
export function gameFromProposal(g) {
  const def = GAMES[g?.type]
  if (!def) return null
  const [needed, optional, base] = def
  let r = g.reglages && typeof g.reglages === 'object' ? g.reglages : {}
  // Réponses d'avant l'étape 3e : « Expéditeur : QG. Texte : « … » »
  if (g.type === 'message_smart' && !str(r.text)) {
    const m = /Exp[ée]diteur\s*:\s*(.+?)\s*[.;,—-]\s*(?:Texte|Message)\s*:\s*(.+)$/is.exec(str(g.contenu))
    if (m) r = { sender: m[1], text: m[2].trim().replace(/^[«"“]\s*|\s*[»"”]$/g, '') }
  }
  if (needed.some((k) => !str(r[k]))) return null
  const out = { type: g.type, ...structuredClone(base) }
  for (const k of [...needed, ...optional]) if (str(r[k])) out[k] = str(r[k])
  if (g.type === 'timer' && Number(r.seconds) > 0) out.seconds = Math.min(60, Math.round(Number(r.seconds)))
  return out
}

const idOf = (seg, i) => seg?.id || seg?._id || `seg_${i}`

// texts : Map(numéro → fonction qui rend le segment modifié) ; pauses, effects, games : acceptés.
export function applyFormatting({ segments, texts = new Map(), pauses = [], effects = [], games = [], vfxTracks = [], stamp = Date.now() }) {
  let n = 0
  const newId = (kind) => `seg_${kind}_${stamp}_${n++}`
  // Un segment sans identifiant est désigné par sa position : on la fixe avant d'insérer quoi que ce soit.
  const source = segments.map((s, i) => (typeof s === 'string' ? { text: s, id: idOf(s, i) } : s?.id || s?._id ? s : { ...s, id: idOf(s, i) }))
  const out = []
  source.forEach((s, i) => {
    const num = i + 1
    const swap = games.find((g) => g.segment === num && g.replaces)
    let seg = texts.has(num) ? texts.get(num)({ ...s }) : s
    if (swap) seg = { ...seg, text: '', gameMode: swap.gameMode }
    out.push(seg)
    for (const g of games) if (g.segment === num && !g.replaces) out.push({ id: newId('jeu'), text: '', audioEvents: [], gameMode: g.gameMode })
    for (const p of pauses) if (p.afterSegment === num) out.push({ id: newId('pause'), text: '', pause: p.durationMs, ...(p.transition ? { transition: p.transition } : {}) })
  })
  // Effets : même effet déjà posé au même endroit → pas de doublon, on prend le nouveau réglage ; deux effets ensemble → deux colonnes.
  const at = new Map(out.map((s, i) => [idOf(s, i), i]))
  const span = (t) => { const a = at.get(t.startSegmentId) ?? -1; return [a, Math.max(a, at.get(t.endSegmentId) ?? a)] }
  const tracks = [...vfxTracks]
  let added = 0
  for (const e of effects) {
    const startSegmentId = idOf(source[e.segment - 1], e.segment - 1)
    const endSegmentId = idOf(source[e.endSegment - 1], e.endSegment - 1)
    const same = tracks.findIndex((t) => t.type === e.type && t.startSegmentId === startSegmentId && t.endSegmentId === endSegmentId)
    if (same >= 0) {
      if (!e.modeWarning && (e.mode || '') !== tracks[same].mode) { tracks[same] = { ...tracks[same], mode: e.mode || '' }; added++ }
      continue
    }
    const [a, b] = span({ startSegmentId, endSegmentId })
    const busy = new Set(tracks.filter((t) => { const [x, y] = span(t); return x >= 0 && x <= b && y >= a }).map((t) => t.column || 0))
    tracks.push(createVfxTrack(e.type, startSegmentId, busy.has(0) && !busy.has(1) ? 1 : 0, { endSegmentId, ...(e.modeWarning ? {} : { mode: e.mode || '' }) }))
    added++
  }
  return { segments: out, vfxTracks: tracks, added }
}
