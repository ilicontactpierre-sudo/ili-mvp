// Lot sérénité, étape 2 (08/12/2026) : le brouillon de secours n'est jamais écrasé avant
// « Restaurer » ou « Ignorer », et « Ignorer » le range dans les versions.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  draftKeys, hasContent, contentSignature, sameContent, asideVersionName,
  archiveAsVersion, settlePendingDraft, dropAside,
  formatClock, formatAgo, computeSaveStatus, STATUS_COLORS, copyFileName, depsChanged,
} from './draftStore.js'

// Faux stockage : peut refuser les écritures (stockage plein) sur certaines clés.
function fakeStorage(initial = {}, { full = () => false } = {}) {
  const m = new Map(Object.entries(initial))
  return {
    map: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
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
    expect(dm).toContain('settlePendingDraft(localStorage, draftKeys(current.slug), current)')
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
    expect(eff).toContain('if (settledRef.current && !dirtySinceRef.current) dirtySinceRef.current = new Date()')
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
    for (const h of ['const handleLoadStory = (storyData) => {\n    setOpenedFromPublished(true)',
                     'const handleNewStory = () => {\n    setOpenedFromPublished(false)',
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
