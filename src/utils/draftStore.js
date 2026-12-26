// Brouillon de secours de l'admin (lot sérénité, étape 2, 08/12/2026).
//
// Règles :
// - Un brouillon trouvé en ouvrant une histoire n'est JAMAIS écrasé tant que Pierre n'a
//   pas choisi « Restaurer » ou « Ignorer » : il est d'abord recopié « de côté »
//   (clé `ili_aside_…`), puis la sauvegarde automatique reprend normalement.
// - « Ignorer » ne supprime rien : le brouillon mis de côté devient une version nommée
//   « Brouillon mis de côté le … ».
// - Un brouillon identique à ce qui est affiché n'est pas proposé (rien à restaurer).
// - Si la mise de côté échoue (stockage plein), l'appelant doit bloquer toute écriture
//   du brouillon (`hold`) : on préfère ne plus sauvegarder que perdre l'ancien travail.
//
// Fonctions pures : `storage` est localStorage ou un faux stockage de test.

export function draftKeys(slug) {
  return {
    draft:   slug ? `ili_draft_${slug}`   : 'ili_draft_unsaved',
    history: slug ? `ili_history_${slug}` : 'ili_history_unsaved',
    aside:   slug ? `ili_aside_${slug}`   : 'ili_aside_unsaved',
  }
}

export const isQuotaError = (err) =>
  Boolean(err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014))

export function hasContent(d) {
  if (!d || !d.savedAt) return false
  return d.isSerial
    ? Array.isArray(d.parts) && d.parts.some(p => (p.segments?.length ?? 0) > 0)
    : (d.segments?.length ?? 0) > 0
}

// JSON aux clés triées : deux objets égaux donnent le même texte, quel que soit l'ordre.
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort()
      .filter(k => value[k] !== undefined)
      .map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

// Ce qui compte pour dire « même travail » (sans la date ; champs récents normalisés,
// pour qu'un ancien brouillon sans volume ni texte collé ne paraisse pas différent).
export function contentSignature(s) {
  if (!s) return ''
  return stable({
    title: s.title || '', author: s.author || '', slug: s.slug || '',
    bookUrl: s.bookUrl || '', mood: s.mood || '', genre: s.genre || '', description: s.description || '',
    segments: s.segments || [], soundTracks: s.soundTracks || [], vfxTracks: s.vfxTracks || [],
    seuil: s.seuil || [], isSerial: Boolean(s.isSerial), parts: s.parts || [],
    masterVolume: s.masterVolume ?? 1, pastedText: s.pastedText || '',
    direction: s.direction || undefined, // absent des anciens brouillons
  })
}

export const sameContent = (a, b) => contentSignature(a) === contentSignature(b)

function readJson(storage, key) {
  try {
    const raw = storage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function two(n) { return String(n).padStart(2, '0') }
export function asideVersionName(savedAt) {
  const d = new Date(savedAt)
  if (Number.isNaN(d.getTime())) return 'Brouillon mis de côté'
  return `Brouillon mis de côté le ${two(d.getDate())}/${two(d.getMonth() + 1)} à ${two(d.getHours())}:${two(d.getMinutes())}`
}

// Range un brouillon parmi les versions (en tête), en relisant la liste du stockage.
// Renvoie { ok: true, versions } ou { ok: false, quota }.
export function archiveAsVersion(storage, keys, snapshot, now = Date.now()) {
  try {
    const existing = readJson(storage, keys.history)
    const list = Array.isArray(existing) ? existing : []
    const rest = { ...snapshot }
    delete rest.pastedText   // les versions ne gardent pas le texte collé
    const entry = {
      ...rest,
      id: `v_${now}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'aside',
      name: asideVersionName(snapshot.savedAt),
    }
    const next = [entry, ...list]
    storage.setItem(keys.history, JSON.stringify(next))
    return { ok: true, versions: next }
  } catch (err) {
    return { ok: false, quota: isQuotaError(err) }
  }
}

// À appeler une fois le contenu affiché stabilisé (histoire chargée).
// `current` : instantané de ce qui est affiché.
// Renvoie { pending, hold, archived, error } :
//   pending  : brouillon à proposer (ou null) ;
//   hold     : true si l'ancien brouillon n'a pas pu être mis à l'abri → ne pas écrire le brouillon ;
//   archived : brouillon plus ancien rangé dans les versions (ou null) ;
//   versions : nouvelle liste des versions si elle a changé.
export function settlePendingDraft(storage, keys, current) {
  const aside = readJson(storage, keys.aside)
  const draft = readJson(storage, keys.draft)
  const candidates = []
  if (hasContent(aside)) candidates.push(aside)
  if (hasContent(draft) && !candidates.some(c => sameContent(c, draft))) candidates.push(draft)
  const useful = candidates.filter(c => !sameContent(c, current))

  if (useful.length === 0) {
    try { storage.removeItem(keys.aside) } catch { /* rien */ }
    return { pending: null, hold: false, archived: null }
  }

  let archived = null
  let versions = null
  if (useful.length === 2) {
    // Deux travaux différents en attente (rare) : le plus ancien part dans les versions.
    const [older] = useful
    const res = archiveAsVersion(storage, keys, older)
    if (!res.ok) return { pending: older, hold: true, archived: null, error: res.quota ? 'quota' : 'write' }
    archived = older
    versions = res.versions
  }
  const pending = useful[useful.length - 1]
  if (!aside || !sameContent(aside, pending)) {
    try {
      storage.setItem(keys.aside, JSON.stringify(pending))
    } catch (err) {
      return { pending, hold: true, archived, versions, error: isQuotaError(err) ? 'quota' : 'write' }
    }
  }
  return { pending, hold: false, archived, versions }
}

export function dropAside(storage, keys) {
  try { storage.removeItem(keys.aside) } catch { /* rien */ }
}

// ── Voyant de sauvegarde (lot sérénité, étape 3) ─────────────────────────────
// Quatre états, du plus grave au plus calme :
//   error   (rouge)  : la dernière écriture a échoué, ou la sauvegarde est suspendue ;
//   pending (orange) : modifié depuis la dernière sauvegarde, qui viendra au plus 30 s après ;
//   saved   (vert)   : sauvegardé, « il y a … » avance chaque seconde ;
//   idle    (gris)   : rien de modifié depuis l'ouverture.

export function formatClock(date) {
  const d = new Date(date)
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`
}

export function formatAgo(date, now) {
  const diff = Math.max(0, Math.floor((now - new Date(date).getTime()) / 1000))
  if (diff < 60) return `il y a ${diff} s`
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`
  return `il y a ${Math.floor(diff / 3600)} h ${String(Math.floor((diff % 3600) / 60)).padStart(2, '0')}`
}

// error : null | { kind: 'quota' | 'write' | 'hold', since }
export function computeSaveStatus({ error = null, dirtySince = null, dueAt = null, lastSavedAt = null, now, openedFromPublished = false }) {
  if (error) {
    const since = error.since ?? now
    if (error.kind === 'hold') {
      return {
        tone: 'error',
        text: 'Sauvegarde suspendue : stockage plein',
        detail: "Un ancien brouillon n'a pas pu être mis à l'abri : rien n'est sauvegardé pour ne pas l'écraser.",
        hint: 'Télécharge une copie maintenant, puis libère de la place. Ne ferme pas cet onglet avant.',
      }
    }
    return {
      tone: 'error',
      text: error.kind === 'quota' ? 'Sauvegarde impossible : stockage plein' : 'Sauvegarde impossible',
      detail: `Tes modifications depuis ${formatClock(since)} ne sont enregistrées nulle part.`,
      hint: 'Télécharge une copie maintenant, puis libère de la place. Ne ferme pas cet onglet avant.',
    }
  }
  if (dirtySince) {
    const left = dueAt == null ? null : Math.ceil((dueAt - now) / 1000)
    return {
      tone: 'pending',
      text: left != null && left > 0
        ? `Modifié · sauvegarde automatique dans ${left} s`
        : 'Modifié · sauvegarde automatique en cours',
    }
  }
  if (lastSavedAt) return { tone: 'saved', text: `Sauvegardé ${formatAgo(lastSavedAt, now)}` }
  return { tone: 'idle', text: openedFromPublished ? 'Identique à la version publiée' : "Rien de modifié depuis l'ouverture" }
}

// Pour la barre sombre de l'admin (#1a1a1e) : textes clairs, contraste ≥ 6:1.
export const STATUS_COLORS = {
  error:   { dot: '#ff5c6a', text: '#ff8a94' },
  pending: { dot: '#f5a524', text: '#f5b754' },
  saved:   { dot: '#34c759', text: '#6fdc8f' },
  idle:    { dot: '#8a8a96', text: 'rgba(255, 255, 255, 0.66)' },
}

export function copyFileName(slug, now) {
  const d = new Date(now)
  const p = (n) => String(n).padStart(2, '0')
  return `ili-${slug || 'sans-titre'}-copie-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}h${p(d.getMinutes())}.json`
}

// Le contenu a-t-il vraiment changé entre deux affichages ? L'admin redessine la page à
// chaque défilement et passe alors des listes vides toutes neuves (`[]`) : deux listes
// vides comptent comme identiques. `prev` null = premier affichage = changé.
export function depsChanged(prev, next) {
  if (!prev || prev.length !== next.length) return true
  return next.some((v, i) => {
    const p = prev[i]
    if (Object.is(p, v)) return false
    return !(Array.isArray(p) && Array.isArray(v) && p.length === 0 && v.length === 0)
  })
}

// ── Travaux : une base de rangement fixe par histoire en cours (étape 4) ──────
// Le brouillon, les versions et la mise de côté d'un travail sont rangés sous
// draftKeys(base), et la base ne change plus jamais, même si le titre ou le slug
// changent. Travaux existants : base = leur ancien slug (aucune donnée déplacée).
// Nouveaux travaux : base « @… », qu'un slug ne peut pas produire.
// Le répertoire `ili_works` dit, pour chaque base, son titre et les slugs par lesquels
// le travail est passé. Il se reconstruit à partir des clés si besoin.

export const WORKS_KEY = 'ili_works'
const DATA_KEY = /^ili_(draft|history|aside)_(.+)$/

export function newWorkBase(now = Date.now()) {
  return `@${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}
export const isLegacySlugBase = (base) => Boolean(base) && !base.startsWith('@') && base !== 'unsaved'

export function readWorks(storage) {
  const w = readJson(storage, WORKS_KEY)
  return w && typeof w === 'object' && !Array.isArray(w) ? w : {}
}

function writeWorks(storage, works) {
  try { storage.setItem(WORKS_KEY, JSON.stringify(works)); return true } catch { return false }
}

// Ce qu'un travail contient vraiment (lu dans le stockage).
export function workSummary(storage, base) {
  const keys = draftKeys(base)
  const draft = readJson(storage, keys.draft)
  const aside = readJson(storage, keys.aside)
  const hist = readJson(storage, keys.history)
  const versions = Array.isArray(hist) ? hist : []
  const dates = [draft?.savedAt, aside?.savedAt, ...versions.map(v => v.savedAt)]
    .map(d => Date.parse(d)).filter(Number.isFinite)
  const best = (hasContent(draft) && draft) || (hasContent(aside) && aside) || versions[0] || null
  return {
    base,
    draft: hasContent(draft) ? draft : null,
    aside: hasContent(aside) ? aside : null,
    versionsCount: versions.length,
    latestVersion: versions[0] || null,
    title: best?.title || '',
    author: best?.author || '',
    slug: best?.slug || '',
    lastAt: dates.length ? Math.max(...dates) : 0,
    empty: !hasContent(draft) && !hasContent(aside) && versions.length === 0,
  }
}

// Ajoute au répertoire chaque base présente dans le stockage et pas encore connue.
// Idempotent ; si l'écriture échoue, renvoie quand même le répertoire complété.
export function ensureWorksIndex(storage) {
  const works = readWorks(storage)
  const bases = new Set()
  try {
    for (let i = 0; i < storage.length; i++) {
      const m = DATA_KEY.exec(storage.key(i) || '')
      if (m) bases.add(m[2])
    }
  } catch { /* stockage illisible : on garde ce qu'on a */ }
  let changed = false
  for (const base of bases) {
    if (works[base]) continue
    const s = workSummary(storage, base)
    works[base] = {
      title: s.title, author: s.author,
      slugs: [...new Set([isLegacySlugBase(base) ? base : null, s.slug || null].filter(Boolean))],
      updatedAt: s.lastAt || 0,
    }
    changed = true
  }
  if (changed) writeWorks(storage, works)
  return works
}

// Le travail passé par ce slug (le plus récent s'il y en a plusieurs), ou null.
export function findWorkForSlug(works, slug) {
  if (!slug) return null
  let found = null
  for (const [base, w] of Object.entries(works)) {
    if (!Array.isArray(w.slugs) || !w.slugs.includes(slug)) continue
    if (!found || (w.updatedAt || 0) > (works[found].updatedAt || 0)) found = base
  }
  return found
}

// Après une sauvegarde réussie : titre, auteur, slug du moment, date.
export function touchWork(storage, base, { title = '', author = '', slug = '' } = {}, now = Date.now()) {
  const works = readWorks(storage)
  const w = works[base] || { slugs: [] }
  const slugs = Array.isArray(w.slugs) ? w.slugs.filter(s => s !== slug) : []
  if (slug) slugs.push(slug)
  works[base] = { ...w, title, author, slugs: slugs.slice(-30), updatedAt: now }
  return writeWorks(storage, works)
}

// Les autres travaux de ce navigateur, du plus récent au plus ancien (sans les vides).
export function listOtherWorks(storage, currentBase) {
  const works = ensureWorksIndex(storage)
  return Object.keys(works)
    .filter(base => base !== currentBase)
    .map(base => workSummary(storage, base))
    .filter(s => !s.empty)
    .sort((a, b) => b.lastAt - a.lastAt)
}

// Le dernier travail touché dans ce navigateur, pour « Reprendre » (ou null).
export function lastWork(storage, currentBase) {
  return listOtherWorks(storage, currentBase)[0] || null
}

// ── Dupliquer une histoire (26/12/2026) ─────────────────────────────────────
// La copie est un travail à part : sa propre base, son titre et son slug. Sauvegarder,
// modifier ou publier la copie ne touche donc jamais l'original.
export const slugify = (...parts) => parts.filter(Boolean)
  .map(t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ /g, '-').replace(/[^a-z0-9-]/g, ''))
  .join('-')

const numbered = (name, taken, join) => {
  if (!taken.has(name)) return name
  let n = 2
  while (taken.has(`${name}${join}${n}`)) n++
  return `${name}${join}${n}`
}

// « Brooklyn » → « Brooklyn TEST », puis « Brooklyn TEST 2 »… (une copie de copie garde un seul TEST)
export function copyTitle(title, takenTitles = [], suffix = 'TEST') {
  const root = (title || 'Sans titre').trim().replace(/ (TEST|VIERGE)( \d+)?$/, '')
  return numbered(`${root} ${suffix}`, new Set(takenTitles), ' ')
}

// Écrit la copie dans le stockage. Tout ou rien : stockage plein → { ok: false }, rien n'a bougé.
export function duplicateWork(storage, snapshot, title, publishedSlugs = [], now = Date.now()) {
  const taken = new Set([...publishedSlugs, snapshot.slug].filter(Boolean))
  for (const w of Object.values(ensureWorksIndex(storage))) for (const s of (Array.isArray(w.slugs) ? w.slugs : [])) taken.add(s)
  const base = newWorkBase(now)
  const copy = { ...snapshot, title, slug: numbered(slugify(snapshot.author, title) || 'copie', taken, '-'), savedAt: new Date(now).toISOString() }
  try {
    storage.setItem(draftKeys(base).draft, JSON.stringify(copy))
  } catch (err) {
    return { ok: false, error: isQuotaError(err) ? 'quota' : 'write' }
  }
  touchWork(storage, base, copy, now)
  return { ok: true, base, snapshot: copy }
}

// Supprime tout un travail de ce navigateur (jamais une histoire publiée).
export function deleteWork(storage, base) {
  const keys = draftKeys(base)
  for (const k of [keys.draft, keys.history, keys.aside]) storage.removeItem(k)
  const works = readWorks(storage)
  delete works[base]
  writeWorks(storage, works)
}

// « 🧹 » : les anciennes versions des AUTRES histoires. Chacune garde son brouillon et sa dernière
// version : plus aucune histoire ne peut disparaître en faisant de la place.
export function oldVersionsPlan(storage, currentBase) {
  const plan = { entries: [], count: 0, bytes: 0 }
  for (const base of Object.keys(ensureWorksIndex(storage))) {
    if (base === currentBase) continue
    const key = draftKeys(base).history
    const list = readJson(storage, key)
    if (!Array.isArray(list) || list.length < 2) continue
    const keep = JSON.stringify([list.find(v => !isDraftEntry(v)) || list[0]])
    plan.entries.push([key, keep])
    plan.count += list.length - 1
    plan.bytes += (storage.getItem(key) || '').length - keep.length
  }
  return plan
}

// Ce qu'on rouvre d'un travail : son brouillon, sinon la mise de côté, sinon sa dernière version.
export function workSnapshotToOpen(summary) {
  return summary?.draft || summary?.aside || summary?.latestVersion || null
}

export function formatDay(ts) {
  const d = new Date(ts)
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} à ${formatClock(d)}`
}

// Anciennes versions sans identifiant ni nom : on leur en donne un, toujours le même.
export function normalizeVersions(list) {
  return (Array.isArray(list) ? list : []).map((v, i) => ({
    ...v,
    id: v.id || `v_legacy_${i}_${Date.parse(v.savedAt) || 0}`,
    name: v.name || v.label || `Version ${i + 1}`,
  }))
}

// Versions : supprimer / renommer en relisant d'abord le stockage (deux onglets).
export function updateVersions(storage, keys, change) {
  const next = change(normalizeVersions(readJson(storage, keys.history)))
  storage.setItem(keys.history, JSON.stringify(next))
  return next
}

// Ouverture d'une histoire publiée : noter tout de suite son slug pour ce travail,
// pour la retrouver même si le titre (donc le slug) change avant la 1re sauvegarde.
export function rememberSlug(storage, base, slug) {
  if (!slug) return false
  const works = readWorks(storage)
  const w = works[base] || { title: '', author: '', slugs: [], updatedAt: 0 }
  const slugs = Array.isArray(w.slugs) ? w.slugs : []
  if (slugs.includes(slug) && works[base]) return true
  works[base] = { ...w, slugs: [...slugs, slug].slice(-30) }
  return writeWorks(storage, works)
}

// ── Menu des versions : numérotation et filtre (étape 4 bis) ──────────────────
// Un « brouillon » est un brouillon de secours rangé par « Ignorer » ; le reste,
// ce sont les versions enregistrées par « 💾 Sauvegarder ».
export const isDraftEntry = (v) => Boolean(v) && (v.kind === 'aside' || /^Brouillon mis de côté/.test(v.name || ''))

// Numéro suivant = le plus grand « Version N » + 1 (et non plus le nombre d'entrées,
// qui baisse quand on supprime et compte aussi les brouillons rangés).
export function nextVersionName(list) {
  let max = 0
  for (const v of normalizeVersions(list)) {
    const m = /^Version (\d+)$/.exec((v.name || '').trim())
    if (m && !isDraftEntry(v)) max = Math.max(max, Number(m[1]))
  }
  return `Version ${max + 1}`
}

export function filterVersions(list, filter) {
  if (filter === 'versions') return list.filter(v => !isDraftEntry(v))
  if (filter === 'drafts') return list.filter(isDraftEntry)
  return list
}

// Ce qui compte pour dire « Modifié » au voyant : le contenu, sans les drapeaux
// « muted » / « broken » des blocs son, que l'admin recalcule tout seul quand la
// bibliothèque de sons arrive (ce n'est pas une modification de Pierre).
function withoutSoundFlags(tracks) {
  return (Array.isArray(tracks) ? tracks : []).map((t) => {
    if (!t || typeof t !== 'object') return t
    const rest = { ...t }
    delete rest.muted
    delete rest.broken
    return rest
  })
}
export function userContentSignature(s) {
  if (!s) return ''
  return contentSignature({
    ...s,
    soundTracks: withoutSoundFlags(s.soundTracks),
    parts: (Array.isArray(s.parts) ? s.parts : []).map(p => (p && typeof p === 'object' ? { ...p, soundTracks: withoutSoundFlags(p.soundTracks) } : p)),
  })
}
