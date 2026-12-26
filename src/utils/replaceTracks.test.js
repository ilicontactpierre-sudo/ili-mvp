import { describe, it, expect } from 'vitest'
import { introTracks, coversStory } from './replaceTracks.js'

describe('importer dans une histoire déjà sonorisée', () => {
  const segs = [{ id: 'v', gameMode: { type: 'sound_check' } }, { id: 'p', pause: 500 }, { id: 'a', text: 'A' }, { id: 'b', text: 'B' }]
  it('garde les sons du réglage du volume, et eux seuls', () => {
    const t = [{ id: 1, startSegmentId: 'v', endSegmentId: 'p' }, { id: 2, startSegmentId: 'p', endSegmentId: 'p' }, { id: 3, startSegmentId: 'p', endSegmentId: 'a' }, { id: 4, startSegmentId: 'b', endSegmentId: 'b' }]
    expect(introTracks(segs, t).map((x) => x.id)).toEqual([1, 2])
    expect(introTracks(segs.slice(1), t)).toEqual([])
  })
  it('une tranche ne passe pas pour l’histoire entière', () => {
    expect(coversStory([{ startSegment: 3, endSegment: 20 }, { startSegment: 60, endSegment: 69 }], 69)).toBe(true)
    expect(coversStory([{ startSegment: 1, endSegment: 50 }], 200)).toBe(false)
    expect(coversStory([], 69)).toBe(false)
  })
})
