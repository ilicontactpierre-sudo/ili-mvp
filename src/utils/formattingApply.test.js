import { describe, it, expect } from 'vitest'
import { applyFormatting, gameFromProposal } from './formattingApply.js'

const segs = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, text: `Phrase ${i + 1}.` }))
const QG = { type: 'message_smart', contenu: 'Expéditeur : QG. Texte : « Rdv au QG. Prévoir plusieurs nuits. »' }

describe('jeux proposés par Claude', () => {
  it('message : réglages, ou ancienne forme en toutes lettres', () => {
    expect(gameFromProposal(QG)).toMatchObject({ type: 'message_smart', sender: 'QG', text: 'Rdv au QG. Prévoir plusieurs nuits.', notificationSound: true })
    expect(gameFromProposal({ type: 'message_smart', reglages: { sender: 'Maman', text: 'Tu rentres ?' } })).toMatchObject({ sender: 'Maman', text: 'Tu rentres ?' })
  })
  it('digicode en nombre, minuteur borné', () => {
    expect(gameFromProposal({ type: 'code', reglages: { answer: 1963, hint: 'une année' } })).toMatchObject({ answer: '1963', hint: 'une année' })
    expect(gameFromProposal({ type: 'timer', reglages: { prompt: 'Vite', seconds: 900 } }).seconds).toBe(60)
  })
  it('incomplet, image ou type inconnu : à créer à la main', () => {
    for (const g of [{ type: 'code', contenu: 'un code' }, { type: 'image', contenu: 'la photo' }, { type: 'xyz' }, null]) expect(gameFromProposal(g)).toBe(null)
  })
})

describe('tout poser d’un coup', () => {
  it('pauses, jeu à la place du texte, jeu ajouté : les effets restent sur leurs phrases', () => {
    const gameMode = gameFromProposal(QG)
    const src = segs(8)
    const { segments, vfxTracks, added } = applyFormatting({
      segments: src,
      texts: new Map([[2, (s) => ({ ...s, text: 'Modifiée.' })]]),
      pauses: [{ afterSegment: 2, durationMs: 1000 }, { afterSegment: 5, durationMs: 800 }],
      games: [{ segment: 3, replaces: true, gameMode }, { segment: 5, replaces: false, gameMode }],
      effects: [
        { segment: 4, endSegment: 7, type: 'fog', mode: 'dense' }, { segment: 6, endSegment: 6, type: 'erased', mode: 'faible' },
        { segment: 8, endSegment: 8, type: 'sun', mode: 'bizarre', modeWarning: true },
      ],
    })
    expect(segments.map((s) => (s.pause ? 'pause' : s.gameMode ? 'jeu' : s.text))).toEqual(['Phrase 1.', 'Modifiée.', 'pause', 'jeu', 'Phrase 4.', 'Phrase 5.', 'jeu', 'pause', 'Phrase 6.', 'Phrase 7.', 'Phrase 8.'])
    expect(segments[3]).toMatchObject({ id: 's3', text: '' })
    expect(new Set(segments.map((s) => s.id)).size).toBe(segments.length)
    expect(added).toBe(3)
    expect(vfxTracks.map((t) => [t.type, t.mode, t.startSegmentId, t.endSegmentId, t.column])).toEqual([['fog', 'dense', 's4', 's7', 0], ['erased', 'faible', 's6', 's6', 1], ['sun', 'aube', 's8', 's8', 0]])
    expect(src).toEqual(segs(8))
  })
  it('importer deux fois ne double pas un effet ; les effets déjà posés restent', () => {
    const effects = [{ segment: 1, endSegment: 2, type: 'rain', mode: 'bruine' }]
    const one = applyFormatting({ segments: segs(3), effects, vfxTracks: [{ id: 'x', type: 'shake', column: 0, startSegmentId: 's3', endSegmentId: 's3' }] })
    const two = applyFormatting({ segments: one.segments, effects, vfxTracks: one.vfxTracks })
    expect([one.added, two.added, two.vfxTracks.length]).toEqual([1, 0, 2])
    const three = applyFormatting({ segments: one.segments, effects: [{ ...effects[0], mode: 'averse' }], vfxTracks: one.vfxTracks })
    expect([three.added, three.vfxTracks.length, three.vfxTracks[1].mode]).toEqual([1, 2, 'averse'])
  })
  it('segments sans identifiant : leur position est fixée avant d’insérer les pauses', () => {
    const { segments, vfxTracks } = applyFormatting({ segments: ['A', { text: 'B' }], pauses: [{ afterSegment: 1, durationMs: 700 }], effects: [{ segment: 2, endSegment: 2, type: 'shake', mode: 'normal' }] })
    expect(segments[2]).toEqual({ text: 'B', id: 'seg_1' })
    expect(vfxTracks[0].startSegmentId).toBe('seg_1')
  })
})
