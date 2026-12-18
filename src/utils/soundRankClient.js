// Recherche rapide (étape 2d) : un seul worker pour tout l'admin, la bibliothèque envoyée
// une fois (à nouveau seulement si elle change), les réponses mises en cache par recherche.
// Sans Worker (tests), on classe directement.
import { getSearchIndex, filterAndScoreIndexed } from './soundSearch.js'
import { rankCandidates } from './soundRanking.js'

let worker = null
let sentLibrary = null
let nextId = 0
const pending = new Map()
const cache = new WeakMap() // bibliothèque → Map(clé → ids)
const byId = new WeakMap() // bibliothèque → Map(id → son)

function getWorker() {
  if (worker || typeof Worker === 'undefined') return worker
  try {
    worker = new Worker(new URL('../workers/soundRank.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id)
      if (p) { pending.delete(e.data.id); p(e.data.ids) }
    }
  } catch { worker = null }
  return worker
}

function lookup(library) {
  let m = byId.get(library)
  if (!m) { m = new Map(library.map((s) => [s.id, s])); byId.set(library, m) }
  return m
}

// Les recherches à classer : la recherche tapée seule ; si c'est une des recherches proposées,
// on y joint les autres (le mélange qui marchait le mieux à l'essai à l'aveugle).
export function queriesFor(query, suggestions = []) {
  const q = String(query || '').trim()
  if (!q) return []
  const isSuggestion = suggestions.some((s) => s.toLowerCase() === q.toLowerCase())
  return isSuggestion ? [q, ...suggestions.filter((s) => s.toLowerCase() !== q.toLowerCase())] : [q]
}

export async function rankSounds(library, queries, options = {}) {
  if (!library?.length || !queries.length) return []
  let c = cache.get(library)
  if (!c) { c = new Map(); cache.set(library, c) }
  const key = JSON.stringify([queries, options])
  let ids = c.get(key)
  if (!ids) {
    const w = getWorker()
    if (w) {
      if (sentLibrary !== library) { w.postMessage({ type: 'library', sounds: library }); sentLibrary = library }
      const id = ++nextId
      ids = await new Promise((resolve) => { pending.set(id, resolve); w.postMessage({ type: 'rank', id, queries, options }) })
    } else {
      ids = rankCandidates(getSearchIndex(library), queries, options).map((s) => s.id)
    }
    c.set(key, ids)
  }
  const m = lookup(library)
  return ids.map((id) => m.get(id)).filter(Boolean)
}

// Prépare l'index dès l'ouverture de l'inspecteur, pour que la 1re recherche soit immédiate.
export function warmUp(library) {
  const w = library?.length ? getWorker() : null
  if (w && sentLibrary !== library) { w.postMessage({ type: 'library', sounds: library }); sentLibrary = library }
}

// Bibliothèque complète (étape 2e) : tous les sons qui répondent à la recherche, du plus
// pertinent au moins pertinent (null : recherche vide, toute la bibliothèque).
const searchCache = new WeakMap()
export async function searchSounds(library, query) {
  const q = String(query || '').trim()
  if (!library?.length) return []
  if (q.split(/[\s,;]+/).filter((t) => t.length > 1).length === 0) return null
  let c = searchCache.get(library)
  if (!c) { c = new Map(); searchCache.set(library, c) }
  let ids = c.get(q)
  if (!ids) {
    const w = getWorker()
    if (w) {
      if (sentLibrary !== library) { w.postMessage({ type: 'library', sounds: library }); sentLibrary = library }
      const id = ++nextId
      ids = await new Promise((resolve) => { pending.set(id, resolve); w.postMessage({ type: 'search', id, queries: [q] }) })
    } else {
      ids = filterAndScoreIndexed(getSearchIndex(library), q).map((s) => s.id)
    }
    if (c.size > 40) c.clear()
    c.set(q, ids)
  }
  const m = lookup(library)
  return ids.map((id) => m.get(id)).filter(Boolean)
}
