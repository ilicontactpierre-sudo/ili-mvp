import { describe, it, expect } from 'vitest'
import {
  SETTINGS, PRESETS, normalizeDirection, directionLines, directionSummary, presetOf, withMarks, readMarks,
  convertOldNotes, countOldNotes, unquoteVoices, voiceLookalikes,
} from './direction.js'
import { stripScenePlan } from './scenePlan.js'
import { buildFormattingExportPrompt } from './formattingPrompt.js'
import { buildOrchestrationPrompt } from './orchestrationPrompt.js'

const segs = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, text: `Phrase ${i + 1}.` }))

describe('réglages', () => {
  it('Auto : rien de rangé, rien dans le prompt', () => {
    expect(normalizeDirection({ settings: {}, vision: '', voices: [] })).toBe(null)
    expect(normalizeDirection(undefined)).toBe(null)
    expect(directionLines(null, segs(3), 'image')).toEqual([])
    expect(buildFormattingExportPrompt(segs(3))).not.toContain('Ce que veut l\'auteur')
  })
  it('les styles n\'utilisent que des positions qui existent, et se reconnaissent', () => {
    for (const p of PRESETS) {
      for (const [k, v] of Object.entries(p[2])) expect(SETTINGS.find(([s]) => s === k)[2].some(([o]) => o === v), `${p[0]} ${k}`).toBe(true)
      expect(presetOf(p[2])).toBe(p)
    }
    expect(presetOf({ intensite: 'sobre' })).toBe(null)
  })
  it('chaque prompt reçoit ses consignes : la musique va au son, les jeux à l\'image', () => {
    const d = { settings: { musique: 'rare', jeux: 'aucun' }, vision: 'Tomber  amoureux', never: 'flash', voices: [{ name: 'Rob', color: '#fff0c7' }, { name: ' ', color: '#ffffff' }] }
    const image = directionLines(d, [], 'image').join('\n')
    const son = directionLines(d, [], 'son').join('\n')
    expect(image).toContain('Aucun jeu'); expect(image).not.toContain('Musique rare'); expect(image).toContain('Rob #fff0c7.')
    expect(son).toContain('Musique rare'); expect(son).not.toContain('Aucun jeu'); expect(son).not.toContain('#fff0c7')
    for (const t of [image, son]) { expect(t).toContain('Vision : Tomber amoureux'); expect(t).toContain('Jamais : flash') }
  })
  it('valeurs inconnues ou couleur invalide ignorées', () => {
    expect(normalizeDirection({ settings: { intensite: 'x' }, autre: 1 })).toBe(null)
    expect(normalizeDirection({ voices: [{ name: 'Rob', color: 'red' }] })).toEqual({ voices: [{ name: 'Rob', color: '#fff0c7' }] })
  })
})

describe('marques', () => {
  const marked = withMarks(segs(8), new Map([[1, { mark: 'strong' }], [2, { mark: 'strong' }], [4, { mark: 'bare' }], [6, { note: 'Un téléphone vibre' }]]))
  it('numéros à jour après une pause ajoutée, dans les deux prompts', () => {
    const list = [marked[0], { id: 'p', text: '', pause: 900 }, ...marked.slice(1)]
    expect(readMarks(list)).toEqual({ strong: [3, 4], bare: [6], notes: [{ from: 8, to: 8, text: 'Un téléphone vibre' }] })
    const author = directionLines(null, list, 'image')
    expect(buildFormattingExportPrompt(list, { author })).toContain('- Segment 8 : Un téléphone vibre')
    expect(buildOrchestrationPrompt(list, { author: directionLines(null, list, 'son') })).toContain('segments 3→4')
  })
  it('une tranche ne reçoit que ses marques', () => {
    expect(readMarks(marked, { from: 5, to: 8 })).toEqual({ strong: [], bare: [5], notes: [{ from: 7, to: 7, text: 'Un téléphone vibre' }] })
  })
  it('segment coupé : l\'indication n\'est dite qu\'une fois', () => {
    const cut = [{ text: 'a', _note: 'Vibration' }, { text: 'b', _note: 'Vibration' }]
    expect(readMarks(cut).notes).toEqual([{ from: 1, to: 2, text: 'Vibration' }])
  })
  it('retirer efface la clé ; rien n\'est publié ; l\'original n\'est pas modifié', () => {
    const back = withMarks(marked, new Map([[1, { mark: '' }], [2, { mark: '' }], [4, { mark: '' }], [6, { note: '' }]]))
    expect(back).toEqual(segs(8))
    expect(JSON.stringify(stripScenePlan(marked))).toBe(JSON.stringify(segs(8)))
    expect(marked[1]._mark).toBe('strong')
  })
  it('résumé', () => {
    expect(directionSummary({ settings: { intensite: 'sobre' } }, marked).map((r) => r[0])).toEqual(['Intensité', '★ Moments forts', '○ À laisser nus', '✎ Segment 7'])
  })
})

describe('anciennes notes *…*', () => {
  it('deviennent des indications ; sons et effets gardés', () => {
    const list = [{ id: 'a', text: 'Il attend.' }, { id: 'n', text: '*TONNERRE*' }, { id: 'n2', text: '*PLUIE*' }, { id: 'b', text: 'Elle *rit* fort.' }]
    const out = convertOldNotes(list, [{ id: 't', startSegmentId: 'n', endSegmentId: 'b' }], [{ id: 'v', startSegmentId: 'a', endSegmentId: 'n2' }])
    expect(countOldNotes(list)).toBe(2)
    expect(out.segments).toEqual([{ id: 'a', text: 'Il attend.', _note: 'TONNERRE ; PLUIE' }, { id: 'b', text: 'Elle *rit* fort.' }])
    expect(out.soundTracks[0]).toMatchObject({ startSegmentId: 'a', endSegmentId: 'b' })
    expect(out.vfxTracks[0]).toMatchObject({ startSegmentId: 'a', endSegmentId: 'a' })
  })
  it('note en tête : portée par la phrase suivante ; seule : gardée', () => {
    expect(convertOldNotes([{ id: 'n', text: '*NUIT*' }, { id: 'a', text: 'Il dort.' }]).segments).toEqual([{ id: 'a', text: 'Il dort.', _note: 'NUIT' }])
    expect(convertOldNotes([{ id: 'n', text: '*NUIT*' }]).segments).toHaveLength(1)
  })
})

describe('guillemets des voix en couleur', () => {
  const d = { voices: [{ name: 'Rob', color: '#fff0c7' }] }
  it('retirés dedans ou autour, pour les voix choisies seulement', () => {
    expect(unquoteVoices('</couleur:#fff0c7|"Bonjour !"/> dit Rob.', d)).toBe('</couleur:#fff0c7|Bonjour !/> dit Rob.')
    expect(unquoteVoices('« </couleur:#FFF0C7|Bonjour/> »', d)).toBe('</couleur:#FFF0C7|Bonjour/>')
    expect(unquoteVoices('</couleur:#fff0c7|« Un discours ! »/>.', d)).toBe('</couleur:#fff0c7|Un discours !/>.')
  })
  it('sinon le texte ne bouge pas', () => {
    for (const t of ['</couleur:#ff0000|"Rouge"/>', '"Bonjour"', '</couleur:#fff0c7|un "mot" cité/>']) expect(unquoteVoices(t, d)).toBe(t)
    expect(unquoteVoices('</couleur:#fff0c7|"A"/>', null)).toBe('</couleur:#fff0c7|"A"/>')
  })
})

describe('couleurs trop proches d’une voix', () => {
  const d = { voices: [{ name: 'Rob', color: '#fff0c7' }, { name: 'Rim', color: '#daf6e5' }] }
  it('signale une nuance voisine, pas la voix elle-même ni une teinte franche', () => {
    expect(voiceLookalikes('</couleur:#fff0c7|Oui/>', d)).toEqual([])
    expect(voiceLookalikes('</couleur:#ffe9b0|la lampe/>', d)).toEqual(['la couleur #ffe9b0 ressemble à la voix de Rob'])
    for (const c of ['#e0483e', '#3b82f6', '#8a5cf6']) expect(voiceLookalikes(`</couleur:${c}|mot/>`, d)).toEqual([])
    expect(voiceLookalikes('</couleur:#ffe9b0|la lampe/>', null)).toEqual([])
  })
})
