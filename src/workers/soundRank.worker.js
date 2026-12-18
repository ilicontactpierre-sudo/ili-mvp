// Recherche rapide hors du fil de l'interface (étape 2d, 18/12/2026) : l'index des 109 000 sons
// est bâti une fois ici, et chaque recherche tourne sans figer l'admin.
import { getSearchIndex } from '../utils/soundSearch.js'
import { rankCandidates } from '../utils/soundRanking.js'

let index = null
self.onmessage = (e) => {
  const { type, id, sounds, queries, options } = e.data
  if (type === 'library') { index = getSearchIndex(sounds); return }
  if (type === 'rank') {
    const ids = index ? rankCandidates(index, queries, options).map((s) => s.id) : []
    self.postMessage({ id, ids })
  }
}
