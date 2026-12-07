// Ambiances actives (étape 1 des effets, 30/11/2026).
// La première ambiance de la liste doit être EXACTEMENT celle que choisissait l'ancien
// code de StoryReader (recopié ci-dessous), pour chaque segment de chaque histoire.
import { describe, expect, test } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { AMBIANCE_TYPES, getActiveAmbiances, trackCovers } from './ambianceTracks'

// Ancien code de StoryReader (avant le 30/11/2026), à l'identique.
function ancienneAmbiance(storyData, currentIndex) {
  const AMBIANCE_TYPES = ['fog', 'fire', 'rain', 'snow', 'underwater', 'sun']
  if (!storyData?.vfxTracks) return null
  return storyData.vfxTracks.find(t => {
    if (!AMBIANCE_TYPES.includes(t.type)) return false
    const segs = storyData.segments || []
    const si = segs.findIndex(s => s.id === t.startSegmentId || s._id === t.startSegmentId)
    const ei = segs.findIndex(s => s.id === t.endSegmentId   || s._id === t.endSegmentId)
    const te = ei !== -1 ? ei : si
    return si <= currentIndex && currentIndex <= te
  }) ?? null
}

const dossier = new URL('../../public/stories/', import.meta.url)
const parties = readdirSync(dossier)
  .filter(f => f.endsWith('.json') && f !== 'index.json')
  .flatMap(f => {
    const s = JSON.parse(readFileSync(new URL(f, dossier), 'utf8'))
    return s.parts ? s.parts.map((p, i) => [`${f}#${i + 1}`, p]) : [[f, s]]
  })

describe('getActiveAmbiances', () => {
  test('types d’ambiance', () => {
    // machine : étape 5 bis (07/12/2026), le seul type ajouté
    expect(AMBIANCE_TYPES).toEqual(['fog', 'fire', 'rain', 'snow', 'underwater', 'sun', 'machine'])
  })

  test('machine (étape 5 bis) : un bloc machine est une ambiance comme les autres', () => {
    const story = { segments: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], vfxTracks: [{ id: 'm', type: 'machine', mode: 'dense', startSegmentId: 'b', endSegmentId: 'c' }] }
    expect(getActiveAmbiances(story, 0)).toEqual([])
    expect(getActiveAmbiances(story, 1).map(t => t.id)).toEqual(['m'])
    expect(getActiveAmbiances(story, 2).map(t => t.id)).toEqual(['m'])
  })

  test('la 1re ambiance = l’ancien choix, pour chaque segment de chaque histoire', () => {
    let segments = 0, avecAmbiance = 0
    for (const [, story] of parties) {
      const n = (story.segments || []).length
      for (let i = -1; i <= n; i++) {
        const avant = ancienneAmbiance(story, i)
        // Hors machine (type nouveau, inconnu de l'ancien code) : exactement l'ancien choix.
        expect(getActiveAmbiances(story, i).filter(t => t.type !== 'machine')[0] ?? null).toBe(avant)
        segments++
        if (avant) avecAmbiance++
      }
    }
    expect(segments).toBeGreaterThan(500)
    // Brooklyn (brouillard) et test-vfx-2 (toutes les ambiances) en contiennent.
    expect(avecAmbiance).toBeGreaterThanOrEqual(20)
  })

  test('Brooklyn : brouillard aux segments 57-60, 63-65 (léger) et 66-67 (dense)', () => {
    const [, b] = parties.find(([n]) => n.startsWith('pierre-delaup-brooklyn'))
    const mode = (i) => getActiveAmbiances(b, i).map(t => `${t.type} ${t.mode}`).join(' + ')
    expect([56, 57, 60, 61, 62, 63, 65, 66, 67, 68].map(mode))
      .toEqual(['', 'fog léger', 'fog léger', '', '', 'fog léger', 'fog léger', 'fog dense', 'fog dense', ''])
  })

  test('deux ambiances qui se chevauchent : les deux, dans l’ordre du fichier', () => {
    const story = {
      segments: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      vfxTracks: [
        { type: 'rain', mode: 'averse', startSegmentId: 'a', endSegmentId: 'c' },
        { type: 'glitch', mode: 'normal', startSegmentId: 'a', endSegmentId: 'c' },
        { type: 'fog', mode: 'dense', startSegmentId: 'b', endSegmentId: 'b' },
      ],
    }
    expect(getActiveAmbiances(story, 0).map(t => t.type)).toEqual(['rain'])
    expect(getActiveAmbiances(story, 1).map(t => t.type)).toEqual(['rain', 'fog'])
    expect(getActiveAmbiances(story, 2).map(t => t.type)).toEqual(['rain'])
  })

  test('bornes : _id reconnu, fin introuvable = un seul segment, histoire vide', () => {
    const segs = [{ _id: 'x' }, { id: 'y' }, { id: 'z' }]
    expect(trackCovers(segs, { startSegmentId: 'x', endSegmentId: 'y' }, 1)).toBe(true)
    // Début repéré par `_id` au 2e segment : le 1er n'est PAS couvert.
    const segs2 = [{ id: 'y' }, { _id: 'x' }, { id: 'z' }]
    expect(trackCovers(segs2, { startSegmentId: 'x', endSegmentId: 'z' }, 0)).toBe(false)
    expect(trackCovers(segs2, { startSegmentId: 'x', endSegmentId: 'z' }, 1)).toBe(true)
    expect(trackCovers(segs, { startSegmentId: 'y', endSegmentId: '??' }, 1)).toBe(true)
    expect(trackCovers(segs, { startSegmentId: 'y', endSegmentId: '??' }, 2)).toBe(false)
    expect(trackCovers(segs, { startSegmentId: '??', endSegmentId: '??' }, 0)).toBe(false)
    // Comportement d'origine : début introuvable mais fin trouvée → depuis le début.
    expect(trackCovers(segs, { startSegmentId: '??', endSegmentId: 'y' }, 0)).toBe(true)
    expect(getActiveAmbiances(null, 0)).toEqual([])
    expect(getActiveAmbiances({ segments: [] }, 0)).toEqual([])
  })
})
