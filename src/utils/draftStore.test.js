// Lot sérénité, étape 2 (08/12/2026) : le brouillon de secours n'est jamais écrasé avant
// « Restaurer » ou « Ignorer », et « Ignorer » le range dans les versions.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  draftKeys, hasContent, contentSignature, sameContent, asideVersionName,
  archiveAsVersion, settlePendingDraft, dropAside,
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
    expect(eff).toContain('}, 30000)')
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
