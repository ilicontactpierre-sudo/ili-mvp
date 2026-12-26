// Copie « Texte seul » (étape 3g, 27/12/2026) : le texte et son découpage, sans mise en scène.
// Point de départ connu pour essayer les prompts. Restent, parce que Claude ne peut pas les
// fabriquer : les images et vidéos (des fichiers), et le réglage du volume avant l'histoire.
import { parseInlineSegments } from './inlineFunctions.jsx'
import { rawText } from './promptParts.js'
import { introTracks } from './replaceTracks.js'

const words = (t) => t.trim().split(/\s+/).filter(Boolean).length
const colorOf = (p) => (p?.name === 'couleur' ? String(p.args[0] || '').toLowerCase() : null)

// Une couleur est une voix si elle porte des phrases dans au moins deux segments.
export function voiceColors(segments) {
  const uses = new Map()
  for (const s of segments) {
    const here = new Set(parseInlineSegments(rawText(s)).filter((p) => colorOf(p) && words(p.content || '') > 3).map(colorOf))
    for (const c of here) uses.set(c, (uses.get(c) || 0) + 1)
  }
  return new Set([...uses].filter(([, n]) => n >= 2).map(([c]) => c))
}

// Texte nu. Les paroles que seule la couleur signalait retrouvent des guillemets : sans eux,
// on ne saurait plus que quelqu'un parle.
export function bareText(text, voices = new Set()) {
  const parts = []
  for (const p of parseInlineSegments(text)) {
    if (p.type === 'text') { parts.push({ v: p.value }); continue }
    if (p.name === 'chiffres_up' || p.name === 'chiffres_down') { parts.push({ v: p.content || p.args[1] || '' }); continue }
    const c = colorOf(p)
    const voice = c && voices.has(c) ? c : null
    const prev = parts[parts.length - 1]
    const before = parts[parts.length - 2]
    // Deux morceaux de la même voix côte à côte : une seule réplique.
    if (voice && prev && !prev.voice && !prev.v.trim() && before?.voice === voice) { parts.pop(); before.v += prev.v + (p.content ?? '') } else parts.push({ v: p.content ?? '', voice })
  }
  return parts.map(({ v, voice }) => {
    const t = v.trim()
    if (!voice || !t || /^["«“].*["»”][.!?…]*$/s.test(t)) return v
    return `« ${t} »`
  }).join('')
}

function plainSegments(segments, voices) {
  const out = []
  let intro = false
  segments.forEach((seg, i) => {
    const s = typeof seg === 'string' ? { text: seg } : seg || {}
    const id = s.id || s._id || `seg_${i}`
    const type = s.gameMode?.type
    if (type === 'sound_check') { out.push({ ...s, id }); intro = true; return }
    if (s.pause != null) { if (intro) out.push({ ...s, id }); return }
    intro = false
    if (type === 'image' || type === 'filmstrip') { out.push({ id, text: '', audioEvents: [], gameMode: s.gameMode }); return }
    let text = bareText(rawText(s), voices)
    // Un message fait partie du récit : son texte reste, sans le téléphone.
    if (!text.trim() && (type === 'message' || type === 'message_smart') && s.gameMode.text) text = `${s.gameMode.sender ? `${s.gameMode.sender} : ` : ''}« ${s.gameMode.text.trim()} »`
    if (!text.trim()) return
    out.push({ id, text, audioEvents: [], ...(s.isChapter ? { isChapter: true } : {}), ...(s.isLeader ? { isLeader: true } : {}), ...(s._mark ? { _mark: s._mark } : {}), ...(s._note ? { _note: s._note } : {}) })
  })
  return out
}

export function plainCopy(snapshot) {
  const all = snapshot.isSerial ? (snapshot.parts || []).flatMap((p) => p.segments || []) : snapshot.segments || []
  const voices = voiceColors(all)
  const strip = (o) => ({ ...o, segments: plainSegments(o.segments || [], voices), soundTracks: introTracks(o.segments || [], o.soundTracks || []), vfxTracks: [] })
  return snapshot.isSerial ? { ...snapshot, parts: (snapshot.parts || []).map(strip) } : strip(snapshot)
}
