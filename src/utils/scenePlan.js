// Plan des scènes (étape 3a, 24/12/2026) : écrit par Claude pendant la mise en forme, transmis à
// l'orchestration pour que le son réponde à l'image. Rangé sur le premier segment (donc dans les
// brouillons, l'historique et chaque partie d'une série) et retiré à la publication.
// Les marques de l'auteur (_mark, _note : utils/direction.js) sont retirées au même endroit.
// Il désigne les segments par leur identifiant : ajouter une pause ne le décale pas.
const KEY = '_scenePlan'
const PRIVATE = [KEY, '_mark', '_note']
const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : '')
const idOf = (seg, i) => (seg && typeof seg === 'object' && seg.id) || `seg_${i}`

// Entrées de Claude ({ segment, endSegment, lieu, intention } ou { segments, fil }) → plan rangé.
export function readScenePlan(raw, segments) {
  const total = (segments || []).length
  const id = (n) => (Number.isInteger(Number(n)) && n >= 1 && n <= total ? idOf(segments[n - 1], n - 1) : null)
  const out = []
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!e || typeof e !== 'object') continue
    if (text(e.fil)) {
      const at = (Array.isArray(e.segments) ? e.segments : [e.segment]).map(id).filter(Boolean)
      if (at.length) out.push({ at, fil: text(e.fil) })
      continue
    }
    const from = id(e.segment)
    if (from && (text(e.intention) || text(e.lieu))) out.push({ from, to: id(e.endSegment) || from, lieu: text(e.lieu), intention: text(e.intention) })
  }
  return out.slice(0, 40)
}

function without(seg, keys = [KEY]) {
  if (!seg || typeof seg !== 'object' || !keys.some((k) => k in seg)) return seg
  const copy = { ...seg }
  for (const k of keys) delete copy[k]
  return copy
}

export function withScenePlan(segments, plan) {
  if (!plan?.length || !segments?.length) return segments
  return segments.map((seg, i) => {
    if (i === 0) return { ...(typeof seg === 'string' ? { text: seg } : seg), [KEY]: plan }
    return without(seg)
  })
}

export const stripScenePlan = (segments) => (segments || []).map((seg) => without(seg, PRIVATE))

// Lignes du prompt, avec les numéros d'aujourd'hui. Un segment disparu est ignoré.
export function scenePlanLines(segments) {
  const plan = (segments || []).find((s) => s && typeof s === 'object' && Array.isArray(s[KEY]))?.[KEY]
  if (!plan) return []
  const num = new Map(segments.map((s, i) => [idOf(s, i), i + 1]))
  const lines = []
  for (const e of plan) {
    if (e.fil) {
      const at = (e.at || []).map((x) => num.get(x)).filter(Boolean)
      if (at.length) lines.push(`- fil (${at.join(', ')}) : ${e.fil}`)
    } else {
      const a = num.get(e.from)
      const b = num.get(e.to) || a
      if (a) lines.push(`- ${a === b ? a : `${a}→${b}`} : ${[e.lieu, e.intention].filter(Boolean).join(' — ')}`)
    }
  }
  return lines
}
