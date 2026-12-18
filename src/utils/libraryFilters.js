// Filtres de la bibliothèque des sons (étape 2e, 18/12/2026), sans React.
import { soundFamily } from './soundFamilies.js'
import { LANGUAGE, VOICE_WANTED } from './soundRanking.js'

export const DURATIONS = [
  { id: '', label: 'Toutes', test: () => true },
  { id: 'court', label: 'Court', hint: '8 s ou moins', test: (d) => d > 0 && d <= 8 },
  { id: 'moyen', label: 'Moyen', hint: '8 à 30 s', test: (d) => d > 8 && d <= 30 },
  { id: 'long', label: 'Long', hint: 'plus de 30 s : ambiances, boucles', test: (d) => d > 30 },
]
export const fmtDuration = (d) => (!d || d <= 0 ? '—' : d < 60 ? `${d.toFixed(1).replace('.', ',')} s` : `${Math.floor(d / 60)} min ${String(Math.round(d % 60)).padStart(2, '0')}`)
// Les filtres de la liste, sans React (testés à part).
export function filterSounds(sounds, opts = {}) {
  return refineSounds(baseSounds(sounds, opts), opts)
}

// 1re étape (la plus lourde, refaite seulement quand la recherche change) : doublons, voix
// parlée, « inutilisés ».
// Gardée en mémoire par liste de sons : revenir à « toute la bibliothèque » est immédiat.
const baseCache = new WeakMap()
const defaultUrlOf = (s) => s.url
export function baseSounds(sounds, { query = '', noVoice = true, unusedOnly = false, usage = null, urlOf = defaultUrlOf } = {}) {
  const ignoreVoice = !noVoice || VOICE_WANTED.test(query.toLowerCase())
  let byUrl = baseCache.get(sounds)
  if (!byUrl) { byUrl = new WeakMap(); baseCache.set(sounds, byUrl) }
  let memo = byUrl.get(urlOf)
  if (!memo) { memo = new Map(); byUrl.set(urlOf, memo) }
  const key = unusedOnly ? null : `${ignoreVoice}`
  if (key && memo.has(key)) return memo.get(key)
  const result = computeBase(sounds, { ignoreVoice, unusedOnly, usage, urlOf })
  if (key) memo.set(key, result)
  return result
}

function computeBase(sounds, { ignoreVoice, unusedOnly, usage, urlOf }) {
  // Un même fichier présent deux fois (même nom, même durée) : une seule ligne, la version en ligne d'abord.
  const seen = new Map()
  const unique = []
  for (const s of sounds) {
    const k = `${String(s.label || s.id).toLowerCase()}|${Math.round((s.duration || 0) * 10)}`
    const at = seen.get(k)
    if (at === undefined) { seen.set(k, unique.length); unique.push(s) } else if (!urlOf(unique[at]) && urlOf(s)) unique[at] = s
  }
  const base = unique.filter((s) => {
    if (!ignoreVoice && LANGUAGE.test(`${s.label || ''} ${s.description || ''}`.toLowerCase())) return false
    if (unusedOnly && (!urlOf(s) || !usage || (usage[s.id] || []).length)) return false
    return true
  })
  return base
}

// 2e étape : durée, en ligne / disque, mots choisis, puis famille (avec les nombres par famille).
export function refineSounds(base, { family = '', duration = '', where = '', tags = [], urlOf = (s) => s.url } = {}) {
  const durTest = (DURATIONS.find((d) => d.id === duration) || DURATIONS[0]).test
  const pre = base.filter((s) => {
    if (duration && !durTest(s.duration || 0)) return false
    if (where === 'on' && !urlOf(s)) return false
    if (where === 'off' && urlOf(s)) return false
    if (tags.length && !tags.every((t) => (s.tags || []).includes(t))) return false
    return true
  })
  const counts = { '': pre.length }
  pre.forEach((s) => { const f = soundFamily(s); counts[f] = (counts[f] || 0) + 1 })
  const list = family ? pre.filter((s) => soundFamily(s) === family) : pre
  return { list, counts }
}

// Mots fréquents des résultats (hors mots déjà cherchés), pour affiner d'un clic.
export function frequentTags(list, query = '', chosen = [], max = 10) {
  const words = query.toLowerCase().split(/[\s,;]+/).filter(Boolean)
  const freq = new Map()
  for (const s of list.slice(0, 4000)) {
    for (const t of s.tags || []) {
      if (typeof t !== 'string' || t.length < 3 || t.length > 18) continue
      const lt = t.toLowerCase()
      if (words.some((w) => lt.includes(w) || w.includes(lt))) continue
      freq.set(t, (freq.get(t) || 0) + 1)
    }
  }
  const top = [...freq.entries()].filter(([, n]) => n >= 2 && n < list.length).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, max)
  return [...chosen.filter((t) => !top.includes(t)), ...top]
}
