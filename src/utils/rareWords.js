// Pertinence par mots rares (étape 3a, 24/12/2026).
// Dans « baby cooing soft close », « baby » dit ce qu'on cherche ; « soft » et « close » se
// retrouvent dans des milliers de sons. Chaque mot pèse donc selon sa rareté dans la bibliothèque,
// et un son qui réunit plusieurs mots rares passe devant.
const SAME = {
  refrigerator: 'fridge', refrigerators: 'fridge', television: 'tv', telly: 'tv', cellphone: 'phone', smartphone: 'phone', mobile: 'phone',
  ambience: 'atmo', ambiance: 'atmo', ambient: 'atmo', atmosphere: 'atmo', atmospheres: 'atmo', espresso: 'coffee',
  mug: 'cup', cups: 'cup', respirator: 'mask', scrape: 'slide', scraping: 'slide', sheets: 'sheet', walla: 'crowd', patrons: 'crowd',
  rustling: 'rustle', clothes: 'cloth', clothing: 'cloth', clothe: 'cloth', footstep: 'step', footsteps: 'step', laughter: 'laugh', wooden: 'wood',
  breathing: 'breath', breathe: 'breath', breathes: 'breath', scifi: 'scifi', futuristic: 'scifi', pub: 'bar', zip: 'zipper',
}
const STOP = new Set(['the', 'and', 'with', 'for', 'into', 'from', 'off', 'its', 'out', 'sound', 'effect', 'sfx', 'b00m', 'one'])
const cut = (w) => {
  let r = w
  if (r.length > 4) r = r.replace(/(ings|ing|ed|es|s)$/, '')
  return r.replace(/([^aeiouls])\1$/, '$1').replace(/e$/, '')
}
export function rareTokens(text) {
  const words = String(text || '').toLowerCase().replace(/sci[ -]?fi/g, 'scifi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]+/g) || []
  return words.filter((w) => w.length > 1 && !STOP.has(w)).map((w) => cut(SAME[w] || w))
}

export function buildRareIndex(sounds) {
  const post = new Map() // mot → [rang du son, poids, rang, poids…]
  const size = new Float32Array(sounds.length)
  sounds.forEach((s, i) => {
    const words = new Map()
    const label = rareTokens(s.label)
    label.forEach((w) => words.set(w, 1))
    rareTokens((s.tags || []).join(' ')).forEach((w) => { if (!words.has(w)) words.set(w, 0.55) })
    rareTokens(s.description).forEach((w) => { if (!words.has(w)) words.set(w, 0.4) })
    size[i] = new Set(label).size
    words.forEach((v, w) => {
      const list = post.get(w)
      if (list) list.push(i, v)
      else post.set(w, [i, v])
    })
  })
  return { sounds, post, size }
}
const cache = new WeakMap()
export function getRareIndex(sounds) {
  let ix = cache.get(sounds)
  if (!ix) { ix = buildRareIndex(sounds); cache.set(sounds, ix) }
  return ix
}

// Note de 0 à 1 de chaque son pour une recherche : part des mots demandés qu'il contient,
// pondérée par leur rareté.
export function rareScores(ix, query) {
  const words = [...new Set(rareTokens(query))].filter((w) => ix.post.has(w))
  const out = new Map()
  if (!words.length) return out
  const n = ix.sounds.length
  const weight = words.map((w) => Math.log(1 + n / (ix.post.get(w).length / 2)) ** 1.5)
  const total = weight.reduce((a, b) => a + b, 0)
  words.forEach((w, k) => {
    const list = ix.post.get(w)
    for (let j = 0; j < list.length; j += 2) out.set(list[j], (out.get(list[j]) || 0) + (weight[k] * list[j + 1]) / total)
  })
  out.forEach((v, i) => out.set(i, v / (1 + 0.03 * ix.size[i])))
  return out
}
