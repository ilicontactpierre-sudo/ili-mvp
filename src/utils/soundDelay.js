// Moment où un son tombe dans son segment (étape 3l, 27/12/2026) : `delayTarget` est le mot visé.
// 190 ms par mot, une lecture silencieuse rapide (avant : 300 ms). Un son un peu en avance s'entend
// toujours ; trop en retard, le lecteur a déjà changé de segment et il ne part plus.
import { toPlainText } from './plainText.js'

export const MS_PER_WORD = 190

export function delayFor(block, segment) {
  const asked = Math.round((block?.delay ?? 0) * 1000)
  const target = String(block?.delayTarget || '').trim().toLowerCase()
  const text = toPlainText(typeof segment === 'string' ? segment : segment?.text)
  if (!target || !text) return asked
  // La ponctuation isolée (•, «, :) ne se lit pas.
  const words = text.toLowerCase().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w))
  // « le réveil » : c'est le mot le plus long qui compte.
  const first = target.split(/\s+/).sort((a, b) => b.length - a.length)[0]
  // Le mot entier d'abord : « pas » ne doit pas tomber sur « passé ».
  const bare = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  let at = words.findIndex((w) => bare(w) === bare(first))
  if (at === -1) at = words.findIndex((w) => w.includes(first))
  return at === -1 ? asked : at * MS_PER_WORD
}
