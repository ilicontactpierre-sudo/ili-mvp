import { describe, it, expect } from 'vitest'
import { buildSegmentIndex } from './timelineRows.js'
import { blockSpan, soundsOnSegment, vfxOnSegment, soundSummary, isGhostTrack } from './segmentInspector.js'

const segments = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, text: id }))
const idx = buildSegmentIndex(segments)
const t = (id, start, end, extra = {}) => ({ id, soundId: id, startSegmentId: start, endSegmentId: end, column: 0, volume: 0.5, ...extra })

describe('inspecteur de segment : ce qui couvre un segment', () => {
  it('étendue d\'un bloc ; fin introuvable → son début seul ; début introuvable → rien', () => {
    expect(blockSpan(idx, segments, t('x', 'b', 'd'))).toEqual({ from: 1, to: 3 })
    expect(blockSpan(idx, segments, t('x', 'c', 'zz'))).toEqual({ from: 2, to: 2 })
    expect(blockSpan(idx, segments, t('x', 'zz', 'c'))).toBeNull()
    expect(blockSpan(idx, segments, t('x', 'seg_1', 'seg_2'))).toEqual({ from: 1, to: 2 })
  })
  it('sons puis musique, triés par début puis colonne', () => {
    const tracks = [
      t('long', 'a', 'e', { column: 2 }), t('court', 'c', 'c', { column: 0 }), t('avant', 'a', 'b'),
      t('musique', 'b', 'd', { category: 'music' }), t('apres', 'd', 'e'),
    ]
    const { sounds, music } = soundsOnSegment(idx, segments, tracks, 2)
    expect(sounds.map((e) => e.track.id)).toEqual(['long', 'court'])
    expect(music.map((e) => e.track.id)).toEqual(['musique'])
  })
  it('effets visuels du segment', () => {
    const vfx = [{ id: 'v1', type: 'fog', startSegmentId: 'b', endSegmentId: 'c' }, { id: 'v2', type: 'rain', startSegmentId: 'e', endSegmentId: 'e' }]
    expect(vfxOnSegment(idx, segments, vfx, 2).map((e) => e.vfx.id)).toEqual(['v1'])
  })
  it('résumé replié : segments, volume, boucle, muet, délai', () => {
    expect(soundSummary({ volume: 0.8 }, 37, 37)).toBe('§38 · 80 %')
    expect(soundSummary({ volume: 0.15, loop: true, muted: true, delay: 300 }, 35, 44)).toBe('§36–45 · 15 % · ⟳ · muet · ⏱ 300 ms')
  })
  it('son à trouver = bloc fantôme (broken)', () => {
    expect(isGhostTrack({ broken: true })).toBe(true)
    expect(isGhostTrack({})).toBe(false)
  })
})
