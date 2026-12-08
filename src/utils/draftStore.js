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
