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

export const STATUS_COLORS = {
  error:   { dot: '#dc3545', text: '#b02a37' },
  pending: { dot: '#e69500', text: '#8a5300' },
  saved:   { dot: '#28a745', text: '#1e6b34' },
  idle:    { dot: '#9a9aa6', text: '#555555' },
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
