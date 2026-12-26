// Lot sérénité, étape 2 (08/12/2026) : le brouillon de secours n'est jamais écrasé avant
// « Restaurer » ou « Ignorer », et « Ignorer » le range dans les versions.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  draftKeys, hasContent, contentSignature, sameContent, asideVersionName,
  archiveAsVersion, settlePendingDraft, dropAside,
  formatClock, formatAgo, computeSaveStatus, STATUS_COLORS, copyFileName, depsChanged,
  WORKS_KEY, newWorkBase, isLegacySlugBase, readWorks, workSummary, ensureWorksIndex, findWorkForSlug,
  touchWork, listOtherWorks, lastWork, workSnapshotToOpen, formatDay, normalizeVersions, updateVersions, rememberSlug,
  isDraftEntry, nextVersionName, filterVersions, userContentSignature,
  copyTitle, duplicateWork, deleteWork, oldVersionsPlan,
} from './draftStore.js'

// Faux stockage : peut refuser les écritures (stockage plein) sur certaines clés.
function fakeStorage(initial = {}, { full = () => false } = {}) {
  const m = new Map(Object.entries(initial))
  return {
    map: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    get length() { return m.size },
    key: (i) => [...m.keys()][i] ?? null,
    setItem: (k, v) => {
      if (full(k)) { const e = new Error('plein'); e.name = 'QuotaExceededError'; throw e }
      m.set(k, String(v))
    },
    removeItem: (k) => { m.delete(k) },
  }
}
const seg = (i, p = 'P') => ({ id: `seg_${i}`, text: `${p} ${i}.`, audioEvents: [] })
const snap = (n, p = 'P', over = {}) => ({
  savedAt: '2026-12-01T10:00:00.000Z', title: 'Brooklyn', author: 'Test', slug: 'test-b',
  segments: Array.from({ length: n }, (_, i) => seg(i, p)), soundTracks: [], vfxTracks: [], seuil: [],
  isSerial: false, parts: [], ...over,
})
const K = draftKeys('test-b')
const json = (x) => JSON.stringify(x)
const read = (st, k) => JSON.parse(st.getItem(k))

describe('clés', () => {
  it('par histoire, et « unsaved » sans slug', () => {
    expect(K).toEqual({ draft: 'ili_draft_test-b', history: 'ili_history_test-b', aside: 'ili_aside_test-b' })
    expect(draftKeys('')).toEqual({ draft: 'ili_draft_unsaved', history: 'ili_history_unsaved', aside: 'ili_aside_unsaved' })
  })
  it('la mise de côté n’a pas le préfixe que le bouton 🧹 efface', () => {
    expect(K.aside.startsWith('ili_draft_')).toBe(false)
    expect(K.aside.startsWith('ili_history_')).toBe(false)
  })
})

describe('contenu', () => {
  it('hasContent : simple, série, vide, sans date', () => {
    expect(hasContent(snap(1))).toBe(true)
    expect(hasContent(snap(0))).toBe(false)
    expect(hasContent({ ...snap(1), savedAt: undefined })).toBe(false)
    expect(hasContent(snap(0, 'P', { isSerial: true, parts: [{ segments: [seg(0)] }] }))).toBe(true)
    expect(hasContent(snap(0, 'P', { isSerial: true, parts: [{ segments: [] }] }))).toBe(false)
    expect(hasContent(null)).toBe(false)
  })
  it('même travail : la date et l’ordre des clés ne comptent pas', () => {
    const a = snap(3)
    const b = { ...snap(3), savedAt: '2026-12-08T10:00:00Z' }
    const c = JSON.parse(json(a)); c.segments = c.segments.map(({ text, id, audioEvents }) => ({ text, audioEvents, id }))
    expect(sameContent(a, b)).toBe(true)
    expect(sameContent(a, c)).toBe(true)
  })
  it('ancien brouillon sans volume ni texte collé = volume 1 et texte vide', () => {
    expect(sameContent(snap(3), { ...snap(3), masterVolume: 1, pastedText: '' })).toBe(true)
    expect(sameContent(snap(3), { ...snap(3), masterVolume: 0.6 })).toBe(false)
    expect(sameContent(snap(3), { ...snap(3), pastedText: 'Un texte à découper' })).toBe(false)
  })
  it('chaque champ du travail compte', () => {
    for (const k of ['title', 'author', 'slug', 'bookUrl', 'mood', 'genre', 'description']) {
      expect(sameContent(snap(2), { ...snap(2), [k]: 'autre' }), k).toBe(false)
    }
    for (const k of ['soundTracks', 'vfxTracks', 'seuil', 'parts']) {
      expect(sameContent(snap(2), { ...snap(2), [k]: [{ id: 'x' }] }), k).toBe(false)
    }
    expect(sameContent(snap(2), { ...snap(2), isSerial: true })).toBe(false)
    expect(sameContent(snap(2), snap(2, 'Q'))).toBe(false)
    expect(contentSignature(null)).toBe('')
  })
})

describe('nom de version', () => {
  it('date et heure locales', () => {
    const d = new Date(2026, 8, 3, 9, 5)
    expect(asideVersionName(d.toISOString())).toBe('Brouillon mis de côté le 03/09 à 09:05')
    expect(asideVersionName('n’importe quoi')).toBe('Brouillon mis de côté')
  })
})

describe('archiveAsVersion', () => {
  it('ajoute en tête, relit la liste du stockage, sans le texte collé', () => {
    const st = fakeStorage({ [K.history]: json([{ id: 'v1', name: 'Version 1' }]) })
    const res = archiveAsVersion(st, K, { ...snap(5), pastedText: 'long texte' }, 1000)
    expect(res.ok).toBe(true)
    const v = read(st, K.history)
    expect(v.map(x => x.id)).toEqual([v[0].id, 'v1'])
    expect(v[0].id).toMatch(/^v_1000_/)
    expect(v[0].name).toMatch(/^Brouillon mis de côté le /)
    expect(v[0].segments.length).toBe(5)
    expect('pastedText' in v[0]).toBe(false)
    expect(res.versions).toEqual(v)
  })
  it('stockage plein : échec signalé, rien d’écrit', () => {
    const st = fakeStorage({}, { full: () => true })
    expect(archiveAsVersion(st, K, snap(2))).toEqual({ ok: false, quota: true })
    expect(st.getItem(K.history)).toBeNull()
  })
  it('liste abîmée : repart d’une liste vide sans planter', () => {
    const st = fakeStorage({ [K.history]: '{pas du json' })
    expect(archiveAsVersion(st, K, snap(2)).ok).toBe(true)
    expect(read(st, K.history).length).toBe(1)
  })
})

describe('settlePendingDraft', () => {
  it('rien en attente : rien à proposer, on peut écrire', () => {
    const st = fakeStorage()
    expect(settlePendingDraft(st, K, snap(3))).toEqual({ pending: null, hold: false, archived: null })
  })
  it('brouillon différent de l’affichage : recopié de côté et proposé', () => {
    const st = fakeStorage({ [K.draft]: json(snap(90, 'travail')) })
    const r = settlePendingDraft(st, K, snap(69))
    expect(r.hold).toBe(false)
    expect(r.pending.segments.length).toBe(90)
    expect(read(st, K.aside).segments.length).toBe(90)
    expect(read(st, K.draft).segments.length).toBe(90)   // le brouillon lui-même n'est pas touché ici
  })
  it('brouillon identique à l’affichage : pas proposé, mise de côté retirée', () => {
    const st = fakeStorage({ [K.draft]: json(snap(69)), [K.aside]: json(snap(69)) })
    expect(settlePendingDraft(st, K, snap(69)).pending).toBeNull()
    expect(st.getItem(K.aside)).toBeNull()
  })
  it('brouillon sans contenu : ignoré', () => {
    const st = fakeStorage({ [K.draft]: json(snap(0)) })
    expect(settlePendingDraft(st, K, snap(3)).pending).toBeNull()
  })
  it('déjà mis de côté (rechargement) : reproposé, même si le brouillon a été réécrit avec l’affichage', () => {
    const st = fakeStorage({ [K.aside]: json(snap(90, 'travail')), [K.draft]: json(snap(69)) })
    const r = settlePendingDraft(st, K, snap(69))
    expect(r.pending.segments.length).toBe(90)
    expect(r.archived).toBeNull()
  })
  it('mis de côté = brouillon : un seul proposé, rien rangé', () => {
    const st = fakeStorage({ [K.aside]: json(snap(90, 'travail')), [K.draft]: json(snap(90, 'travail')) })
    const r = settlePendingDraft(st, K, snap(69))
    expect(r.pending.segments.length).toBe(90)
    expect(r.archived).toBeNull()
    expect(st.getItem(K.history)).toBeNull()
  })
  it('deux travaux différents en attente : le plus ancien part dans les versions, le récent est proposé', () => {
    const st = fakeStorage({ [K.aside]: json(snap(90, 'ancien')), [K.draft]: json(snap(95, 'récent')) })
    const r = settlePendingDraft(st, K, snap(69))
    expect(r.pending.segments.length).toBe(95)
    expect(r.archived.segments.length).toBe(90)
    expect(read(st, K.aside).segments.length).toBe(95)
    const v = read(st, K.history)
    expect(v.length).toBe(1)
    expect(v[0].segments.length).toBe(90)
    expect(r.versions).toEqual(v)
  })
  it('stockage plein en mettant de côté : proposé quand même, et écriture du brouillon bloquée', () => {
    const st = fakeStorage({ [K.draft]: json(snap(90, 'travail')) }, { full: (k) => k === K.aside })
    const r = settlePendingDraft(st, K, snap(69))
    expect(r).toMatchObject({ hold: true, error: 'quota' })
    expect(r.pending.segments.length).toBe(90)
    expect(read(st, K.draft).segments.length).toBe(90)
  })
  it('stockage plein en rangeant l’ancien : l’ancien reste proposé, écriture bloquée, rien perdu', () => {
    const st = fakeStorage({ [K.aside]: json(snap(90, 'ancien')), [K.draft]: json(snap(95, 'récent')) }, { full: () => true })
    const r = settlePendingDraft(st, K, snap(69))
    expect(r).toMatchObject({ hold: true, error: 'quota' })
    expect(r.pending.segments.length).toBe(90)
    expect(read(st, K.aside).segments.length).toBe(90)
    expect(read(st, K.draft).segments.length).toBe(95)
  })
  it('dropAside retire la mise de côté et rien d’autre', () => {
    const st = fakeStorage({ [K.aside]: '1', [K.draft]: '2', [K.history]: '3' })
    dropAside(st, K)
    expect([...st.map.keys()].sort()).toEqual([K.draft, K.history])
  })
})

describe('branchements (gardes)', () => {
  const dm = readFileSync(new URL('../components/admin/DraftManager.jsx', import.meta.url), 'utf8')
  const admin = readFileSync(new URL('../pages/AdminPage.jsx', import.meta.url), 'utf8')
  it('DraftManager passe par draftStore et ne relit plus le brouillon lui-même', () => {
    expect(dm).toContain("from '../../utils/draftStore.js'")
    expect(dm).toContain('settlePendingDraft(localStorage, draftKeys(snapshotDataRef.current.base), current)')
    expect(dm).not.toContain('localStorage.getItem(draftKey)')
  })
  it('sauvegarde auto : rien n’est écrit tant que le brouillon trouvé n’est pas à l’abri', () => {
    const save = dm.slice(dm.indexOf('const saveAutoDraft = useCallback'), dm.indexOf('// Créer une nouvelle version NOMMÉE'))
    expect(save).toContain('if (!settledRef.current) settleDraft()')
    expect(save).toContain('if (holdRef.current) return')
    const ver = dm.slice(dm.indexOf('const saveNewVersion = useCallback'), dm.indexOf('// Le brouillon trouvé est examiné'))
    expect(ver).toContain('if (!holdRef.current) localStorage.setItem(dKey')
  })
  it('sauvegarde auto au plus 30 s après la 1re modification (le minuteur n’est pas relancé)', () => {
    const eff = dm.slice(dm.indexOf('// Sauvegarde auto au plus 30 s'), dm.indexOf('useEffect(() => {\n    function handleBeforeUnload'))
    expect(eff).toContain('if (autoSaveTimerRef.current) return')
    expect(eff).toContain('autoSaveTimerRef.current = null')
    expect(eff).toContain('autoSaveTimerRef.current = setTimeout(tick, 30000)')
    expect(eff).not.toContain('clearTimeout')
    for (const dep of ['masterVolume', 'pastedText', 'description', 'mood', 'genre', 'bookUrl']) expect(eff).toContain(dep)
  })
  it('« Ignorer » range dans les versions, « Restaurer » retire la mise de côté', () => {
    const ign = dm.slice(dm.indexOf('const handleIgnoreDraft'), dm.indexOf('const getSegmentCount'))
    expect(ign).toContain('archiveAsVersion(localStorage, keys, draftInfo)')
    expect(ign.indexOf('if (!res.ok)')).toBeLessThan(ign.indexOf('dropAside'))
    const res = dm.slice(dm.indexOf('const handleRestoreDraft'), dm.indexOf('const handleIgnoreDraft'))
    expect(res).toContain('dropAside(localStorage')
  })
  it('l’admin donne le volume général et le texte collé, et sait les restaurer', () => {
    expect(admin).toContain('masterVolume={storyMasterVolume}')
    expect(admin).toContain('pastedText={storyText}')
    expect(admin).toContain("if (typeof snapshot.pastedText === 'string') setStoryText(snapshot.pastedText)")
  })
})

// ── Étape 3 : voyant de sauvegarde ───────────────────────────────────────────
describe('voyant : formats', () => {
  it('heure et « il y a »', () => {
    expect(formatClock(new Date(2026, 11, 8, 14, 5))).toBe('14 h 05')
    const t0 = new Date(2026, 11, 8, 10, 0, 0).getTime()
    expect(formatAgo(t0, t0)).toBe('il y a 0 s')
    expect(formatAgo(t0, t0 + 12_000)).toBe('il y a 12 s')
    expect(formatAgo(t0, t0 + 59_999)).toBe('il y a 59 s')
    expect(formatAgo(t0, t0 + 60_000)).toBe('il y a 1 min')
    expect(formatAgo(t0, t0 + 3_599_000)).toBe('il y a 59 min')
    expect(formatAgo(t0, t0 + 3_600_000 + 5 * 60_000)).toBe('il y a 1 h 05')
    expect(formatAgo(t0 + 5000, t0)).toBe('il y a 0 s')
  })
  it('nom du fichier de copie', () => {
    expect(copyFileName('test-brooklyn', new Date(2026, 11, 8, 9, 7))).toBe('ili-test-brooklyn-copie-2026-12-08-09h07.json')
    expect(copyFileName('', new Date(2026, 0, 2, 23, 59))).toBe('ili-sans-titre-copie-2026-01-02-23h59.json')
  })
})

describe('voyant : quatre états', () => {
  const now = new Date(2026, 11, 8, 14, 40, 0).getTime()
  it('gris : rien de modifié (libellé selon l’origine)', () => {
    expect(computeSaveStatus({ now })).toEqual({ tone: 'idle', text: "Rien de modifié depuis l'ouverture" })
    expect(computeSaveStatus({ now, openedFromPublished: true })).toEqual({ tone: 'idle', text: 'Identique à la version publiée' })
  })
  it('vert : « il y a » calculé à l’instant donné', () => {
    expect(computeSaveStatus({ now, lastSavedAt: new Date(now - 12_000) })).toEqual({ tone: 'saved', text: 'Sauvegardé il y a 12 s' })
  })
  it('orange : compte à rebours, puis « en cours » ; prime sur le vert', () => {
    const base = { now, lastSavedAt: new Date(now - 60_000), dirtySince: new Date(now - 12_000) }
    expect(computeSaveStatus({ ...base, dueAt: now + 18_000 })).toEqual({ tone: 'pending', text: 'Modifié · sauvegarde automatique dans 18 s' })
    expect(computeSaveStatus({ ...base, dueAt: now + 17_200 }).text).toBe('Modifié · sauvegarde automatique dans 18 s')
    expect(computeSaveStatus({ ...base, dueAt: now }).text).toBe('Modifié · sauvegarde automatique en cours')
    expect(computeSaveStatus({ ...base, dueAt: null }).text).toBe('Modifié · sauvegarde automatique en cours')
  })
  it('rouge : prime sur tout, dit depuis quand', () => {
    const st = computeSaveStatus({
      now, lastSavedAt: new Date(now - 600_000), dirtySince: new Date(now - 5000), dueAt: now + 9000,
      error: { kind: 'quota', since: new Date(2026, 11, 8, 14, 32) },
    })
    expect(st.tone).toBe('error')
    expect(st.text).toBe('Sauvegarde impossible : stockage plein')
    expect(st.detail).toBe('Tes modifications depuis 14 h 32 ne sont enregistrées nulle part.')
    expect(st.hint).toMatch(/Télécharge une copie/)
    expect(computeSaveStatus({ now, error: { kind: 'write', since: now } }).text).toBe('Sauvegarde impossible')
    expect(computeSaveStatus({ now, error: { kind: 'write' } }).detail).toBe('Tes modifications depuis 14 h 40 ne sont enregistrées nulle part.')
    const hold = computeSaveStatus({ now, error: { kind: 'hold', since: now } })
    expect(hold.text).toBe('Sauvegarde suspendue : stockage plein')
    expect(hold.detail).toMatch(/ancien brouillon/)
  })
  it('chaque état a ses couleurs', () => {
    for (const t of ['error', 'pending', 'saved', 'idle']) expect(STATUS_COLORS[t]).toEqual({ dot: expect.any(String), text: expect.any(String) })
  })
})

describe('branchements du voyant (gardes)', () => {
  const dm = readFileSync(new URL('../components/admin/DraftManager.jsx', import.meta.url), 'utf8')
  const admin = readFileSync(new URL('../pages/AdminPage.jsx', import.meta.url), 'utf8')
  it('le voyant vient de computeSaveStatus, recalculé chaque seconde', () => {
    expect(dm).toContain('setInterval(refreshStatus, 1000)')
    expect(dm).toContain('{saveFeedback || saveStatus.text}')
    expect(dm).not.toContain("'Non sauvegardé'")
    expect(dm).not.toContain('lastSavedAt ?')
  })
  it('écriture du brouillon : réussite → markSaved, échec → markFailed', () => {
    const save = dm.slice(dm.indexOf('const saveAutoDraft = useCallback'), dm.indexOf('// Créer une nouvelle version NOMMÉE'))
    expect(save.indexOf('localStorage.setItem(dKey')).toBeLessThan(save.indexOf('markSaved()'))
    expect(save).toContain("markFailed(isQuotaError(err) ? 'quota' : 'write')")
    expect(save).toContain('return false')
    const ver = dm.slice(dm.indexOf('const saveNewVersion = useCallback'), dm.indexOf('// Le brouillon trouvé est examiné'))
    expect(ver).toContain('if (!holdRef.current) markSaved()')
    expect(ver).toContain("markFailed(isQuotaError(err) ? 'quota' : 'write')")
  })
  it('une sauvegarde ratée est retentée 30 s plus tard', () => {
    const eff = dm.slice(dm.indexOf('// Une écriture ratée est retentée'), dm.indexOf('useEffect(() => {\n    function handleBeforeUnload'))
    expect(eff).toContain('if (!saveAutoDraft()) {')
    expect(eff).toContain('autoSaveTimerRef.current = setTimeout(tick, 30000)')
    expect(eff).toContain('if (settledRef.current && !dirtySinceRef.current &&')
    expect(eff).toContain('dirtySinceRef.current = new Date()')
  })
  it('bandeau rouge : copie à télécharger et place à libérer, puis nouvel essai', () => {
    const ban = dm.slice(dm.indexOf("{saveStatus.tone === 'error' && ("))
    expect(ban).toContain('onClick={handleDownloadCopy}')
    expect(ban).toContain('onClick={handleFreeSpace}')
    const free = dm.slice(dm.indexOf('const handleFreeSpace'), dm.indexOf('const handleLoadVersion'))
    expect(free).toContain('if (!handleCleanupOtherStories()) return')
    expect(free).toContain('saveAutoDraft()')
    const clean = dm.slice(dm.indexOf('const handleCleanupOtherStories'), dm.indexOf('const handleRestoreDraft'))
    expect(clean).toContain('return true')
  })
  it('l’admin dit si l’histoire vient de la liste publiée', () => {
    expect(admin).toContain('openedFromPublished={openedFromPublished}')
    for (const h of ['const handleLoadStory = (storyData) => {\n    if (!leaveCurrentWork()) return\n    setOpenedFromPublished(true)',
                     'const handleNewStory = () => {\n    if (!leaveCurrentWork()) return\n    setOpenedFromPublished(false)',
                     'const handleRestoreSnapshot = (snapshot) => {\n    setOpenedFromPublished(false)']) expect(admin).toContain(h)
  })
})

// ── Défilement ≠ modification (correctif du 08/12, signalé par Pierre) ─────────
describe('depsChanged', () => {
  const segsA = [{ id: 's1' }]
  it('premier affichage : changé', () => {
    expect(depsChanged(null, [segsA])).toBe(true)
  })
  it('mêmes objets, ou listes vides neuves : pas changé', () => {
    expect(depsChanged([segsA, [], 'Titre', 1], [segsA, [], 'Titre', 1])).toBe(false)
  })
  it('un vrai changement : changé', () => {
    expect(depsChanged([segsA, []], [[{ id: 's1' }], []])).toBe(true)        // nouvelle liste (même non vide)
    expect(depsChanged([segsA, []], [segsA, [{ id: 'p1' }]])).toBe(true)     // liste vide → remplie
    expect(depsChanged([segsA, [{ id: 'p1' }]], [segsA, []])).toBe(true)     // liste remplie → vide
    expect(depsChanged(['Titre'], ['Titre 2'])).toBe(true)
    expect(depsChanged([1], [0.6])).toBe(true)
    expect(depsChanged([false], [true])).toBe(true)
    expect(depsChanged([[]], [{}])).toBe(true)
    expect(depsChanged([1, 2], [1])).toBe(true)
  })
  it('DraftManager filtre les faux changements dans ses deux effets', () => {
    const dm = readFileSync(new URL('../components/admin/DraftManager.jsx', import.meta.url), 'utf8')
    expect(dm.match(/const changed = depsChanged\((settleDepsRef|saveDepsRef)\.current, deps\)/g)).toHaveLength(2)
    expect(dm.match(/if \(!changed\) return/g)).toHaveLength(2)
    const save = dm.slice(dm.indexOf('// Une écriture ratée est retentée'))
    expect(save.indexOf('if (!changed) return')).toBeLessThan(save.indexOf('dirtySinceRef.current = new Date()'))
  })
})

// ── Étape 4 : base fixe et répertoire des travaux ─────────────────────────────
describe('bases', () => {
  it('nouvelle base : « @ », jamais un slug, jamais deux fois la même', () => {
    const a = newWorkBase(1000), b = newWorkBase(1000)
    expect(a).toMatch(/^@[a-z0-9]+$/)
    expect(a).not.toBe(b)
    expect(isLegacySlugBase(a)).toBe(false)
    expect(isLegacySlugBase('unsaved')).toBe(false)
    expect(isLegacySlugBase('pierre-delaup-brooklyn')).toBe(true)
    expect(isLegacySlugBase('')).toBe(false)
  })
})

describe('répertoire des travaux', () => {
  const v = (name, savedAt, extra = {}) => ({ id: name, name, savedAt, title: 'T', segments: [seg(0)], ...extra })
  const legacy = () => fakeStorage({
    'ili_history_pierre-delaup-brooklyn': json([v('Version 2', '2026-11-20T10:00:00Z', { title: 'Brooklyn', author: 'Pierre', slug: 'pierre-delaup-brooklyn' })]),
    'ili_draft_pierre-delaup-brooklyn-2': json(snap(4, 'P', { title: 'Brooklyn 2', slug: 'pierre-delaup-brooklyn-2', savedAt: '2026-10-01T10:00:00Z' })),
    'ili_draft_unsaved': json(snap(2, 'P', { title: 'Sans titre', slug: '', savedAt: '2026-09-01T10:00:00Z' })),
    'ili_theme': 'dark',
  })
  it('se construit à partir des clés existantes, sans rien déplacer', () => {
    const st = legacy()
    const avant = new Map(st.map)
    const works = ensureWorksIndex(st)
    expect(Object.keys(works).sort()).toEqual(['pierre-delaup-brooklyn', 'pierre-delaup-brooklyn-2', 'unsaved'])
    expect(works['pierre-delaup-brooklyn']).toMatchObject({ title: 'Brooklyn', author: 'Pierre', slugs: ['pierre-delaup-brooklyn'] })
    expect(works.unsaved.slugs).toEqual([])
    for (const [k, val] of avant) expect(st.getItem(k)).toBe(val)            // rien n'a bougé
    expect(readWorks(st)).toEqual(works)                                     // et c'est écrit
    expect(ensureWorksIndex(st)).toEqual(works)                              // idempotent
  })
  it('stockage plein : le répertoire est quand même rendu (reconstruit à la volée)', () => {
    const st = legacy(); const plein = fakeStorage(Object.fromEntries(st.map), { full: () => true })
    expect(Object.keys(ensureWorksIndex(plein))).toHaveLength(3)
    expect(plein.getItem(WORKS_KEY)).toBeNull()
  })
  it('répertoire abîmé : ignoré et reconstruit', () => {
    const st = legacy(); st.setItem(WORKS_KEY, '[1,2]')
    expect(readWorks(st)).toEqual({})
    expect(Object.keys(ensureWorksIndex(st))).toHaveLength(3)
  })
  it('retrouver un travail par slug : le plus récent, même renommé', () => {
    const works = {
      '@a': { slugs: ['x', 'x-suite'], updatedAt: 10 },
      '@b': { slugs: ['x'], updatedAt: 20 },
      'y': { slugs: ['y'], updatedAt: 5 },
      '@c': { updatedAt: 99 },
    }
    expect(findWorkForSlug(works, 'x')).toBe('@b')
    expect(findWorkForSlug(works, 'x-suite')).toBe('@a')
    expect(findWorkForSlug(works, 'y')).toBe('y')
    expect(findWorkForSlug(works, 'z')).toBeNull()
    expect(findWorkForSlug(works, '')).toBeNull()
  })
  it('touchWork : titre, auteur, slug du moment (sans doublon, le plus récent en dernier), date', () => {
    const st = fakeStorage()
    touchWork(st, '@a', { title: 'B', author: 'P', slug: 's1' }, 100)
    touchWork(st, '@a', { title: 'B2', author: 'P', slug: 's2' }, 200)
    touchWork(st, '@a', { title: 'B3', author: 'P', slug: 's1' }, 300)
    expect(readWorks(st)['@a']).toEqual({ title: 'B3', author: 'P', slugs: ['s2', 's1'], updatedAt: 300 })
    for (let i = 0; i < 40; i++) touchWork(st, '@a', { slug: `t${i}` }, 400 + i)
    expect(readWorks(st)['@a'].slugs).toHaveLength(30)
    expect(touchWork(fakeStorage({}, { full: () => true }), '@a', { slug: 's' })).toBe(false)
  })
  it('rememberSlug : ajoute le slug publié sans toucher au titre ni à la date', () => {
    const st = fakeStorage({ [WORKS_KEY]: json({ '@a': { title: 'B', author: 'P', slugs: ['s1'], updatedAt: 5 } }) })
    expect(rememberSlug(st, '@a', 'pub')).toBe(true)
    expect(readWorks(st)['@a']).toEqual({ title: 'B', author: 'P', slugs: ['s1', 'pub'], updatedAt: 5 })
    rememberSlug(st, '@a', 'pub')
    expect(readWorks(st)['@a'].slugs).toEqual(['s1', 'pub'])
    rememberSlug(st, '@new', 'pub2')
    expect(readWorks(st)['@new']).toEqual({ title: '', author: '', slugs: ['pub2'], updatedAt: 0 })
    expect(rememberSlug(st, '@a', '')).toBe(false)
  })
  it('workSummary : contenu réel, date la plus récente, vide ou pas', () => {
    const st = legacy()
    st.setItem('ili_aside_pierre-delaup-brooklyn', json(snap(3, 'P', { title: 'Brooklyn (côté)', savedAt: '2026-12-01T10:00:00Z' })))
    const s = workSummary(st, 'pierre-delaup-brooklyn')
    expect(s).toMatchObject({ versionsCount: 1, empty: false, title: 'Brooklyn (côté)', lastAt: Date.parse('2026-12-01T10:00:00Z') })
    expect(s.draft).toBeNull(); expect(s.aside.segments).toHaveLength(3)
    expect(workSummary(st, '@rien')).toMatchObject({ empty: true, lastAt: 0, title: '' })
  })
  it('autres travaux : sans le travail en cours ni les vides, du plus récent au plus ancien', () => {
    const st = legacy()
    rememberSlug(st, '@vide', 'quelque-chose')
    const list = listOtherWorks(st, 'pierre-delaup-brooklyn-2')
    expect(list.map(w => w.base)).toEqual(['pierre-delaup-brooklyn', 'unsaved'])
    expect(lastWork(st, '@courant').base).toBe('pierre-delaup-brooklyn')
    expect(lastWork(fakeStorage(), '@x')).toBeNull()
  })
  it('ce qu’on rouvre : brouillon, sinon mise de côté, sinon dernière version', () => {
    expect(workSnapshotToOpen({ draft: 'D', aside: 'A', latestVersion: 'V' })).toBe('D')
    expect(workSnapshotToOpen({ draft: null, aside: 'A', latestVersion: 'V' })).toBe('A')
    expect(workSnapshotToOpen({ draft: null, aside: null, latestVersion: 'V' })).toBe('V')
    expect(workSnapshotToOpen(null)).toBeNull()
  })
  it('formatDay', () => {
    expect(formatDay(new Date(2026, 8, 3, 9, 32).getTime())).toBe('03/09 à 9 h 32')
  })
})

describe('versions relues avant de changer (deux onglets)', () => {
  it('normalizeVersions : identifiant et nom stables pour les vieilles versions', () => {
    const l = [{ savedAt: '2026-01-01T00:00:00Z' }, { label: 'Ancienne' }, { id: 'v', name: 'N' }]
    const a = normalizeVersions(l), b = normalizeVersions(l)
    expect(a).toEqual(b)
    expect(a.map(x => x.name)).toEqual(['Version 1', 'Ancienne', 'N'])
    expect(a[1].id).toBe('v_legacy_1_0')
    expect(normalizeVersions(null)).toEqual([])
  })
  it('supprimer dans un onglet garde la version ajoutée par l’autre', () => {
    const st = fakeStorage({ [K.history]: json([{ id: 'v2', name: 'Version 2' }, { id: 'v1', name: 'Version 1' }]) })
    const next = updateVersions(st, K, list => list.filter(x => x.id !== 'v1'))
    expect(next.map(x => x.id)).toEqual(['v2'])
    expect(read(st, K.history).map(x => x.id)).toEqual(['v2'])
  })
  it('une vieille version sans identifiant se supprime aussi', () => {
    const st = fakeStorage({ [K.history]: json([{ name: 'Version 1', savedAt: '2026-01-01T00:00:00Z' }]) })
    const id = normalizeVersions(read(st, K.history))[0].id
    expect(updateVersions(st, K, list => list.filter(x => x.id !== id))).toEqual([])
  })
})

describe('branchements de l’étape 4 (gardes)', () => {
  const dm = readFileSync(new URL('../components/admin/DraftManager.jsx', import.meta.url), 'utf8')
  const admin = readFileSync(new URL('../pages/AdminPage.jsx', import.meta.url), 'utf8')
  it('DraftManager range tout sous la base fixe, plus jamais sous le slug', () => {
    expect(dm).toContain('const base = workBase || slug')
    expect(dm).toContain('const { draft: draftKey, history: versionsKey } = draftKeys(base)')
    expect(dm).not.toMatch(/draftKeys\((snapshot|current|snapshotDataRef\.current)\.slug\)/)
    expect(dm).toContain('touchWork(localStorage, snapshotDataRef.current.base, snapshot)')
  })
  it('supprimer et renommer relisent le stockage', () => {
    const del = dm.slice(dm.indexOf('const handleDeleteVersion'), dm.indexOf('const handleCleanupOtherStories'))
    expect(del).toContain('updateVersions(localStorage, draftKeys(base)')
    expect(del).not.toContain('versions.filter')
    const ren = dm.slice(dm.indexOf('const confirmRename'), dm.indexOf('const handleDeleteVersion'))
    expect(ren).toContain('updateVersions(localStorage, draftKeys(base)')
    expect(ren).not.toContain('versions.map')
  })
  it('chaque ouverture fait réexaminer le brouillon (openNonce)', () => {
    expect(dm).toContain('}, [draftKey, versionsKey, openNonce])')
    expect(dm).toContain('const deps = [draftKey, openNonce,')
    for (const h of ['const handleLoadStory', 'const handleNewStory', 'const handleOpenWork']) {
      const body = admin.slice(admin.indexOf(h), admin.indexOf(h) + 900)
      expect(body, h).toContain('setOpenNonce(n => n + 1)')
    }
  })
  it('l’admin : nouvelle base pour une nouvelle histoire, base retrouvée (id ou slug) au chargement', () => {
    expect(admin).toContain('const [workBase, setWorkBase] = useState(() => newWorkBase())')
    const load = admin.slice(admin.indexOf('const handleLoadStory'), admin.indexOf('const handleLoadStory') + 900)
    expect(load).toContain("const loadedSlug = storyData.id || storyData.slug || ''")
    expect(load).toContain('findWorkForSlug(ensureWorksIndex(localStorage), loadedSlug)')
    expect(load).toContain('rememberSlug(localStorage, base, loadedSlug)')
    const nw = admin.slice(admin.indexOf('const handleNewStory'), admin.indexOf('const handleNewStory') + 300)
    expect(nw).toContain('setWorkBase(newWorkBase())')
    expect(admin).toContain('workBase={workBase}')
    expect(admin).toContain('onOpenWork={handleOpenWork}')
  })
  it('ouvrir un autre travail sauvegarde d’abord le travail en cours', () => {
    const ow = dm.slice(dm.indexOf('const openWork = '), dm.indexOf('const toggleVersions'))
    expect(ow.indexOf('saveAutoDraft()')).toBeLessThan(ow.indexOf('onOpenWork(summary.base, snap)'))
  })
  it('un admin vide n’écrit pas de brouillon vide', () => {
    expect(dm).toContain('if (!hasContent(snapshot) && !snapshot.pastedText && localStorage.getItem(dKey) == null) {')
  })
  it('deux onglets : un canal, une présence qui expire, un bandeau', () => {
    expect(dm).toContain("new BroadcastChannel('ili-admin')")
    expect(dm).toContain('if (now - o.at > 15000)')
    expect(dm).toContain("{otherTabs !== 'none' && (")
  })
})

// ── Étape 4 bis : numérotation et filtre du menu des versions ─────────────────
describe('numérotation des versions', () => {
  const V = (name, extra = {}) => ({ id: name, name, ...extra })
  it('le plus grand « Version N » + 1, même après une suppression (signalé par Pierre)', () => {
    expect(nextVersionName([V('Version 11'), V('Version 9')])).toBe('Version 12')   // V10 supprimée
    expect(nextVersionName([V('Version 11'), V('Version 10'), V('Version 9')])).toBe('Version 12')
  })
  it('les brouillons rangés et les noms personnalisés ne comptent pas', () => {
    expect(nextVersionName([V('Brouillon mis de côté le 01/12 à 10:00', { kind: 'aside' }), V('Version 2'), V('Avant la fin')])).toBe('Version 3')
    expect(nextVersionName([V('Version 7', { kind: 'aside' }), V('Version 2')])).toBe('Version 3')
  })
  it('liste vide, ou seulement des noms personnalisés : Version 1', () => {
    expect(nextVersionName([])).toBe('Version 1')
    expect(nextVersionName(null)).toBe('Version 1')
    expect(nextVersionName([V('Ma version')])).toBe('Version 1')
  })
  it('vieilles versions sans nom : comptées avec le nom qu’affiche l’admin', () => {
    expect(nextVersionName([{ savedAt: 'x' }, { savedAt: 'y' }])).toBe('Version 3')
  })
})

describe('filtre du menu des versions', () => {
  const list = [
    { id: 'a', name: 'Version 3' },
    { id: 'b', name: 'Brouillon mis de côté le 01/12 à 10:00', kind: 'aside' },
    { id: 'c', name: 'Brouillon mis de côté le 03/09 à 09:32' },          // rangé avant l'étape 4 bis
    { id: 'd', name: 'Renommé', kind: 'aside' },
  ]
  it('reconnaît les brouillons rangés (marqués ou à leur nom)', () => {
    expect(list.map(isDraftEntry)).toEqual([false, true, true, true])
    expect(isDraftEntry(null)).toBe(false)
  })
  it('Tout / Versions / Brouillons', () => {
    expect(filterVersions(list, 'all').map(v => v.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(filterVersions(list, 'versions').map(v => v.id)).toEqual(['a'])
    expect(filterVersions(list, 'drafts').map(v => v.id)).toEqual(['b', 'c', 'd'])
  })
  it('« Ignorer » marque le brouillon rangé', () => {
    const st = fakeStorage()
    archiveAsVersion(st, K, snap(2))
    expect(read(st, K.history)[0].kind).toBe('aside')
  })
  it('branchements', () => {
    const dm = readFileSync(new URL('../components/admin/DraftManager.jsx', import.meta.url), 'utf8')
    expect(dm).toContain('name: nextVersionName(existing),')
    expect(dm).not.toContain('`Version ${existing.length + 1}`')
    expect(dm).toContain('{shownVersions.map((v) => (')
    expect(dm).toContain('const shownVersions = draftCount > 0 ? filterVersions(versions, versionFilter) : versions')
  })
})

// ── Étape 5 : sauvegarder puis nouvelle histoire, mise à l'abri, panneau rangé ──
describe('branchements de l’étape 5 (gardes)', () => {
  const dm = readFileSync(new URL('../components/admin/DraftManager.jsx', import.meta.url), 'utf8')
  const admin = readFileSync(new URL('../pages/AdminPage.jsx', import.meta.url), 'utf8')
  const panel = readFileSync(new URL('../components/admin/PublishPanel.jsx', import.meta.url), 'utf8')
  it('le signal « ili-save-draft » crée une version nommée', () => {
    expect(dm).toContain("window.addEventListener('ili-save-draft', onSaveSignal)")
    expect(dm).toContain('const onSaveSignal = () => { saveNewVersion() }')
    expect(admin).toContain("window.dispatchEvent(new CustomEvent('ili-save-draft'))")
  })
  it('Charger et Nouvelle histoire sauvegardent d’abord le travail en cours ; confirmation seulement si ça échoue', () => {
    expect(dm).toContain('apiRef.current = { flush: saveAutoDraft }')
    expect(admin).toContain('apiRef={draftApiRef}')
    const leave = admin.slice(admin.indexOf('const leaveCurrentWork'), admin.indexOf('const leaveCurrentWork') + 500)
    expect(leave).toContain('draftApiRef.current.flush()')
    expect(leave).toMatch(/return ok \|\| window\.confirm\(/)
    for (const h of ['const handleLoadStory = (storyData) => {', 'const handleNewStory = () => {']) {
      expect(admin).toContain(h + '\n    if (!leaveCurrentWork()) return')
    }
  })
  it('un seul « Nouvelle histoire » (celui du panneau) et un seul « Publier »', () => {
    expect(admin).not.toContain('＋ Nouvelle histoire')
    expect(panel.match(/onClick=\{handleAutoPublish\}/g)).toHaveLength(1)
    expect(panel).not.toContain("Publier (visible sur l'accueil)")
    expect(panel).toContain("Elle sera visible sur l'accueil.")
  })
  it('export JSON et instructions repliés sous « Avancé », fermé par défaut', () => {
    expect(panel).toContain('const [showAdvanced, setShowAdvanced] = useState(false)')
    const adv = panel.slice(panel.indexOf('{showAdvanced && ('))
    expect(adv.indexOf('onClick={handleGenerateJson}')).toBeGreaterThan(-1)
    expect(adv.indexOf('{/* Instructions */}')).toBeGreaterThan(-1)
    expect(panel.indexOf('onClick={handleGenerateJson}')).toBeGreaterThan(panel.indexOf('{showAdvanced && ('))
  })
  it('la fenêtre « Nouvelle histoire » ne prétend plus que le travail sera perdu', () => {
    expect(panel).not.toContain('Les modifications non sauvegardées seront perdues.')
    expect(panel).toContain('Versions › Autres travaux')
  })
})

describe('voyant : la correction automatique des sons n’est pas une modification', () => {
  const t = (over = {}) => ({ id: 't1', soundId: 'porte', startSegmentId: 's0', volume: 0.35, ...over })
  it('muted / broken ignorés, partout (histoire simple et parties)', () => {
    const a = snap(2, 'P', { soundTracks: [t({ muted: true })], parts: [{ id: 'p', soundTracks: [t({ broken: true, muted: true })] }] })
    const b = snap(2, 'P', { soundTracks: [t({ muted: false })], parts: [{ id: 'p', soundTracks: [t()] }] })
    expect(userContentSignature(a)).toBe(userContentSignature(b))
    expect(sameContent(a, b)).toBe(false)             // le brouillon, lui, garde ces drapeaux
  })
  it('tout autre changement de bloc son compte', () => {
    expect(userContentSignature(snap(2, 'P', { soundTracks: [t()] }))).not.toBe(userContentSignature(snap(2, 'P', { soundTracks: [t({ volume: 0.5 })] })))
    expect(userContentSignature(snap(2, 'P', { soundTracks: [t()] }))).not.toBe(userContentSignature(snap(2, 'P', { soundTracks: [] })))
  })
  it('valeurs inattendues : pas de plantage', () => {
    expect(userContentSignature(null)).toBe('')
    expect(() => userContentSignature({ soundTracks: [null, 3], parts: [null] })).not.toThrow()
  })
  it('branchements', () => {
    const dm = readFileSync(new URL('../components/admin/DraftManager.jsx', import.meta.url), 'utf8')
    expect(dm).toContain('userContentSignature(createSnapshot({ withPasted: true })) !== baselineSigRef.current')
    expect(dm).toContain('baselineSigRef.current = userContentSignature(current)')
    const ms = dm.slice(dm.indexOf('const markSaved = useCallback'), dm.indexOf('const markFailed'))
    expect(ms).toContain('baselineSigRef.current = userContentSignature(')
  })
})

describe('dupliquer une histoire (26/12/2026)', () => {
  const work = () => fakeStorage({
    'ili_draft_@orig': JSON.stringify(snap(3, 'Original', { title: 'Brooklyn', author: 'Pierre T', slug: 'pierre-t-brooklyn' })),
    'ili_history_@orig': JSON.stringify([{ id: 'v1', name: 'Version 1', ...snap(3) }]),
  })
  it('la copie est à part : base, titre et slug nouveaux ; l’original ne bouge pas', () => {
    const st = work()
    const before = [st.getItem('ili_draft_@orig'), st.getItem('ili_history_@orig')]
    const res = duplicateWork(st, JSON.parse(before[0]), 'Brooklyn TEST')
    expect(res.ok).toBe(true)
    expect(res.snapshot).toMatchObject({ title: 'Brooklyn TEST', slug: 'pierre-t-brooklyn-test' })
    expect(res.snapshot.segments).toEqual(JSON.parse(before[0]).segments)
    expect(JSON.parse(st.getItem(draftKeys(res.base).draft)).title).toBe('Brooklyn TEST')
    expect([st.getItem('ili_draft_@orig'), st.getItem('ili_history_@orig')]).toEqual(before)
    expect(listOtherWorks(st, null)).toHaveLength(2)
  })
  it('jamais le slug d’une histoire publiée ou d’un autre travail', () => {
    const st = work()
    const s = snap(1, 'P', { author: 'Pierre T', slug: 'pierre-t-brooklyn' })
    expect(duplicateWork(st, s, 'Brooklyn', []).snapshot.slug).toBe('pierre-t-brooklyn-2')
    expect(duplicateWork(st, s, 'Brooklyn', ['pierre-t-brooklyn-3']).snapshot.slug).toBe('pierre-t-brooklyn-4')
    expect(duplicateWork(st, { ...s, author: '' }, '!!').snapshot.slug).toBe('copie')
  })
  it('stockage plein : rien n’est créé', () => {
    const st = fakeStorage({ a: '1' }, { full: (k) => k.startsWith('ili_draft_') })
    expect(duplicateWork(st, snap(2), 'X')).toEqual({ ok: false, error: 'quota' })
    expect([...st.map.keys()].filter(k => k.startsWith('ili_draft_'))).toEqual([])
  })
  it('noms proposés', () => {
    expect(copyTitle('Brooklyn')).toBe('Brooklyn TEST')
    expect(copyTitle('Brooklyn TEST', ['Brooklyn', 'Brooklyn TEST'])).toBe('Brooklyn TEST 2')
  })
  it('supprimer une copie ne touche qu’à elle', () => {
    const st = work()
    const res = duplicateWork(st, snap(1), 'Copie')
    deleteWork(st, res.base)
    expect(listOtherWorks(st, null).map(w => w.base)).toEqual(['@orig'])
  })
  it('🧹 : chaque histoire garde son brouillon et sa dernière vraie version', () => {
    const st = work()
    st.setItem('ili_history_@orig', JSON.stringify([
      { id: 'b', kind: 'aside', name: 'Brouillon mis de côté', ...snap(1) }, { id: 'v2', name: 'Version 2', ...snap(2) }, { id: 'v1', name: 'Version 1', ...snap(3) }]))
    const plan = oldVersionsPlan(st, '@autre')
    expect(plan.count).toBe(2)
    expect(JSON.parse(plan.entries[0][1]).map(v => v.id)).toEqual(['v2'])
    expect(oldVersionsPlan(st, '@orig').count).toBe(0)
  })
})
