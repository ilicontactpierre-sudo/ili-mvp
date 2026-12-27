// « Changer le son » (étape 2b, 18/12/2026) : candidats classés, mots-clés, prompt de création.
// Le classement reprend la recherche améliorée de l'essai à l'aveugle (manche 1, 10/12/2026) :
// 11 moments servis sur 22, contre 5 pour la recherche par mot-clé seul.
import { filterAndScoreIndexed, filterAndScoreSounds } from './soundSearch.js'
import { getRareIndex, rareScores, rareTokens, folderOf, isFragment, coverage } from './rareWords.js'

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

// Candidats classés (étape 3a, 24/12/2026) : les mots rares d'abord (rareWords.js), puis la
// recherche habituelle (synonymes, catégories) sur les meilleurs. Durée adaptée au rôle, pas de
// langue parlée si on n'en cherche pas, une seule variante par famille de fichiers.
// Mesuré sur les 93 fiches de l'essai 1 : un titre plausible dans les 3 premiers pour 81 fiches,
// contre 70 avant ; les bons sons de l'essai à l'aveugle restent trouvés (19 sur 24), et les sons
// notés 0 remontent moitié moins (7 contre 13).
const RARE_WEIGHT = [1, 0.9, 0.7, 0.4, 0.3]
const USUAL_WEIGHT = [1, 0.8, 0.6, 0.5, 0.4]
const KEEP = 400
const at = (list, i) => list[Math.min(i, list.length - 1)]

function durationFit(d, long) {
  if (long) return d >= 30 ? 1 : d >= 15 ? 0.85 : d >= 6 ? 0.6 : 0.3
  return d === 0 ? 0.8 : d <= 15 ? 1 : d <= 60 ? 0.8 : 0.4
}

// Intrus (étape 3k, 27/12/2026) : des mots qui changent la nature d'un son. « Rip Bed Sheet » n'est
// pas un drap qu'on froisse, « Dwarf Laugh Evil » n'est pas un rire de couple.
const INTRUDERS = new Set(rareTokens('rip tear crash explosion explode smash shatter break punch stab gunshot fire shot scream monster dwarf demon evil alien zombie undead creature orc troll giant ghost horror toy cartoon cartoonish reverse distorted distortion glitch braam whoosh riser stinger trash clock ticking beep beeping stadium singing jelly rat defect whistling'))
// Grands dossiers qui ne servent que si on les demande : dossier → mots qui les appellent.
const DOMAINS = {
  CREATURES: 'creature monster zombie beast dragon alien demon ghost growl roar bone', ANIMALS: '', BIRDS: 'bird birds birdsong seagull crow owl',
  VEHICLES: 'car truck vehicle engine bus motorcycle drive driving tank jeep traffic seat', AIRCRAFT: 'plane aircraft helicopter jet flight airplane',
  TRAINS: 'train subway metro rail tram station', GUNS: 'gun rifle pistol shot gunshot weapon bullet magazine reload holster', BULLETS: 'bullet gun shot ricochet',
  WEAPONS: 'weapon sword blade knife armor shield arrow fight', CARTOON: 'cartoon toy funny', SPORTS: 'sport ball gym game', TOYS: 'toy',
  GORE: 'blood gore flesh wound', SWOOSHES: 'whoosh swoosh swish', EXPLOSIONS: 'explosion blast bomb', 'USER INTERFACE': 'interface ui beep button notification computer screen alert click digital',
  FIGHT: 'fight punch hit', SCIFI: 'scifi plasma spaceship laser robot airlock', ROBOTS: 'robot scifi servo', LASERS: 'laser scifi plasma', GAMES: 'game casino card',
}
const DOMAIN_WORDS = Object.fromEntries(Object.entries(DOMAINS).map(([k, v]) => [k, new Set(rareTokens(v))]))

// Sols et matières : des pas sur la terre ne vont pas dans un appartement, une porte en bois ne
// remplace pas un sas en métal. Ne joue que si la demande ne nomme pas ce sol ou cette matière.
const GROUNDS = new Set(rareTokens('dirt sand gravel snow mud grass leaves swamp ice'))
const MATERIALS = new Set(rareTokens('wood wooden metal steel glass plastic cardboard stone'))

const foreign = (s, asked, set) => [...new Set(rareTokens(s.label))].filter((w) => set.has(w) && !asked.has(w)).length
const intruders = (s, asked) => 0.35 ** foreign(s, asked, INTRUDERS)
// 1 = rien à redire ; plus bas, le son vient d'un autre monde que la demande.
function belongs(s, asked) {
  let k = intruders(s, asked)
  if (/\bstep|footstep/i.test(s.label || '') && foreign(s, asked, GROUNDS)) k *= 0.45
  if ([...MATERIALS].some((w) => asked.has(w)) && foreign(s, asked, MATERIALS)) k *= 0.6
  const [top] = folderOf(s)
  const words = DOMAIN_WORDS[String(top || '').toUpperCase()]
  // Les pas du kit « créatures » (CFCK STEP) sont de vrais pas humains.
  if (words && !/^CFCK STEP/i.test(s.label || '') && ![...words].some((w) => asked.has(w))) {
    const own = rareTokens(`${s.label} ${folderOf(s)[1] || ''}`)
    const named = top === 'ANIMALS' && own.some((w) => asked.has(w) && w.length > 2)
    if (!named) k *= 0.45
  }
  return k
}

// Confiance de 0 à 1 : la bibliothèque a-t-elle vraiment ce son ? Part des mots demandés que le
// titre, les mots-clés ou le dossier contiennent (meilleure des recherches), moins les intrus.
export const SURE = 0.5
export function confidence(index, queries, sound) {
  const qs = (queries || []).filter(hasText)
  if (!index || !sound || !qs.length) return 0
  const rare = getRareIndex(index.sounds)
  const asked = new Set(rareTokens(qs.join(' ')))
  // Un seul mot (le mot-clé) ne prouve rien : « skin » ne suffit pas pour une main sur un poignet.
  const full = qs.filter((q) => rareTokens(q).length > 1)
  return Math.max(...(full.length ? full : qs).map((q) => coverage(rare, sound, q))) * belongs(sound, asked)
}

// Le meilleur choix pour une fiche (import) : parmi les mieux classés, celui dont on est le plus
// sûr. sure = false : la banque n'a rien de juste, mieux vaut le créer que poser un à-peu-près.
export function pickSound(index, queries, { long = false } = {}) {
  const ranked = rankWithScores(index, queries, { long, limit: 8 })
    .map(({ s, v }) => ({ s, v, c: confidence(index, queries, s) }))
  const note = (r) => r.v * (0.5 + r.c)
  ranked.sort((a, b) => note(b) - note(a))
  return { ranked, sure: ranked.length > 0 && ranked[0].c >= SURE }
}

export const rankCandidates = (index, queries, options) => rankWithScores(index, queries, options).map(({ s }) => s)

// Même classement, avec les notes : [{ s, v }].
export function rankWithScores(index, queries, { long = false, limit = 8, exclude = null } = {}) {
  const qs = (queries || []).filter(hasText)
  if (!index || !qs.length) return []
  const { sounds } = index
  const rare = getRareIndex(sounds)
  const byRank = new Map()
  qs.forEach((q, qi) => rareScores(rare, q).forEach((v, i) => byRank.set(i, (byRank.get(i) || 0) + at(RARE_WEIGHT, qi) * v)))
  const acc = new Map([...byRank].sort((a, b) => b[1] - a[1]).slice(0, KEEP).map(([i, v]) => [sounds[i], v]))
  // Une recherche tapée (souvent un mot, parfois en français), ou des mots absents des titres :
  // la recherche habituelle parcourt toute la bibliothèque. Sinon, seulement les meilleurs.
  const whole = qs.length === 1 || acc.size < 50
  const shortlist = [...acc.keys()]
  qs.forEach((q, qi) => {
    const found = whole ? filterAndScoreIndexed(index, q) : filterAndScoreSounds(shortlist, q)
    found.slice(0, 200).forEach((s, rank) => acc.set(s, (acc.get(s) || 0) + (4 * at(USUAL_WEIGHT, qi)) / (10 + rank)))
  })
  const voice = VOICE_WANTED.test(qs.join(' ').toLowerCase())
  const cartoon = /cartoon|toy\b/i.test(qs.join(' '))
  const asked = new Set(rareTokens(qs.join(' ')))
  const fit = (s) => {
    let k = durationFit(s.duration || 0, long) * intruders(s, asked) * (long && /\b(hit|single|short)\b/i.test(s.label || '') ? 0.6 : 1)
    const text = `${s.label || ''} ${s.description || ''}`.toLowerCase()
    if (!voice && LANGUAGE.test(text)) k *= 0.4
    if (!cartoon && /cartoon|toy\b/.test(text)) k *= 0.5
    return k
  }
  const family = (s) => String(s.label || s.id).toLowerCase().replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim()
  const ranked = [...acc].filter(([s]) => !isFragment(s)).map(([s, v]) => ({ s, v: v * fit(s) })).sort((a, b) => b.v - a.v)
  const out = []
  const seen = new Set()
  for (const { s, v } of ranked) {
    if (exclude && s.id === exclude) continue
    const f = family(s)
    if (seen.has(f)) continue
    seen.add(f)
    out.push({ s, v })
    if (out.length >= limit) break
  }
  return out
}

// Prompt de création prêt à copier : Suno pour la musique, ElevenLabs pour un bruitage.
export function creationPrompt(track, sound, { music = false } = {}) {
  // Le brief est en français : la recherche en anglais devant dit la source sans ambiguïté.
  const search = Array.isArray(track?._orchestrationSearch) ? track._orchestrationSearch.find(hasText) : null
  const lead = search && hasText(track?._orchestrationBrief) ? `${search.trim()}. ` : ''
  if (music) {
    if (hasText(track?._orchestrationSunoPrompt)) return track._orchestrationSunoPrompt.trim()
    const what = track?._orchestrationBrief || sound?.label || 'cinematic underscore'
    return `Instrumental, no vocals. ${lead}${what.replace(/\.$/, '')}.`
  }
  if (hasText(track?._orchestrationCreatePrompt)) return track._orchestrationCreatePrompt.trim()
  const what = hasText(track?._orchestrationBrief) ? `${lead}${track._orchestrationBrief.trim()}`
    : (queriesForTrack(track, sound)[0] || sound?.label || '')
  const loop = wantsLongSound(track) ? 'Seamless background, steady, no sudden events.' : 'Single short event, no loop.'
  return `${what.replace(/\.$/, '')}. ${loop} No music, no intelligible voice.`
}

export const CREATION_LINKS = {
  music: { label: 'Suno', url: 'https://suno.com/create' },
  sfx: { label: 'ElevenLabs', url: 'https://elevenlabs.io/app/sound-effects' },
}
