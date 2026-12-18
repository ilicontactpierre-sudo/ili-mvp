// « Changer le son » (étape 2b, 18/12/2026) : candidats classés, mots-clés, prompt de création.
// Le classement reprend la recherche améliorée de l'essai à l'aveugle (manche 1, 10/12/2026) :
// 11 moments servis sur 22, contre 5 pour la recherche par mot-clé seul.
import { filterAndScoreIndexed } from './soundSearch.js'

const hasText = (v) => typeof v === 'string' && v.trim() !== ''

// Les recherches proposées pour un bloc : celles de la fiche de Claude, puis son mot-clé ;
// à défaut (bloc posé à la main), les mots du nom du son actuel.
export function queriesForTrack(track, sound) {
  const out = []
  const push = (q) => {
    const t = String(q || '').trim()
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t)
  }
  if (Array.isArray(track?._orchestrationSearch)) track._orchestrationSearch.filter(hasText).forEach(push)
  if (hasText(track?._orchestrationKeyword)) push(track._orchestrationKeyword)
  if (!out.length && sound?.label) {
    const words = sound.label
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[_-]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !/^\d+$/.test(w) && !/^s\d+$/i.test(w) && !/^\d+[a-z]?$/i.test(w))
    if (words.length) push(words.join(' '))
  }
  return out
}

// Un son long (ambiance, boucle, séquence) ou ponctuel ? Décide de la durée préférée.
export const wantsLongSound = (track) => Boolean(track?.loop)
  || ['bed', 'atmosphere'].includes(track?._orchestrationLayer)
  || track?._orchestrationDiegeticMode === 'sequence'

export const LANGUAGE = /\b(german|english|french|spanish|spoken|speech|talk(ing)?|voice|announcer)\b/
export const VOICE_WANTED = /voice|speech|talk|laugh|babble|crowd|cough|breath|sigh|yawn/

// Candidats classés : fusion des recherches (la 1re pèse le plus), durée adaptée au rôle,
// pas de langue parlée si on n'en cherche pas, une seule variante par famille de fichiers.
export function rankCandidates(index, queries, { long = false, limit = 8, exclude = null } = {}) {
  const qs = (queries || []).filter(hasText)
  if (!index || !qs.length) return []
  const weights = [1, 0.8, 0.6, 0.5, 0.4]
  const acc = new Map()
  qs.forEach((q, qi) => {
    const w = weights[Math.min(qi, weights.length - 1)]
    filterAndScoreIndexed(index, q).slice(0, 200).forEach((s, rank) => {
      const e = acc.get(s.id) || { s, v: 0 }
      e.v += w / (10 + rank)
      acc.set(s.id, e)
    })
  })
  const voice = VOICE_WANTED.test(qs.join(' ').toLowerCase())
  const fit = (s) => {
    const d = s.duration || 0
    let k = long ? (d >= 30 ? 1 : d >= 15 ? 0.8 : d >= 6 ? 0.5 : 0.25) : (d === 0 ? 0.8 : d <= 8 ? 1 : d <= 60 ? 0.75 : 0.4)
    const text = `${s.label || ''} ${s.description || ''}`.toLowerCase()
    if (!voice && LANGUAGE.test(text)) k *= 0.4
    return k
  }
  const family = (s) => String(s.label || s.id).toLowerCase().replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim()
  const ranked = [...acc.values()].map((e) => ({ s: e.s, v: e.v * fit(e.s) })).sort((a, b) => b.v - a.v)
  const out = []
  const seen = new Set()
  for (const { s } of ranked) {
    if (exclude && s.id === exclude) continue
    const f = family(s)
    if (seen.has(f)) continue
    seen.add(f)
    out.push(s)
    if (out.length >= limit) break
  }
  return out
}

// Prompt de création prêt à copier : Suno pour la musique, ElevenLabs pour un bruitage.
export function creationPrompt(track, sound, { music = false } = {}) {
  if (music) {
    if (hasText(track?._orchestrationSunoPrompt)) return track._orchestrationSunoPrompt.trim()
    const what = track?._orchestrationBrief || sound?.label || 'cinematic underscore'
    return `Instrumental, no vocals. ${what}.`
  }
  const what = hasText(track?._orchestrationBrief) ? track._orchestrationBrief.trim()
    : (queriesForTrack(track, sound)[0] || sound?.label || '')
  const loop = wantsLongSound(track) ? 'Seamless background, steady, no sudden events.' : 'Single short event, no loop.'
  return `${what.replace(/\.$/, '')}. ${loop} No music, no intelligible voice.`
}

export const CREATION_LINKS = {
  music: { label: 'Suno', url: 'https://suno.com/create' },
  sfx: { label: 'ElevenLabs', url: 'https://elevenlabs.io/app/sound-effects' },
}
