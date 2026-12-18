import { describe, it, expect } from 'vitest'
import { queriesFor, rankSounds } from './soundRankClient'

const lib = [
  { id: 'b1', label: 'Balloon Air Long Squeak 01', duration: 20 },
  { id: 'b2', label: 'Balloon Air Long Squeak 02', duration: 28 },
  { id: 'r1', label: 'Ambience Rain Courtyard 01', duration: 90 },
  { id: 'r2', label: 'Atmosphere Forest Night 01', duration: 120 },
]

describe('recherche rapide (étape 2d)', () => {
  it('ce que tu tapes passe seul, sans les mots de la fiche', () => {
    expect(queriesFor('ambiance', ['Balloon Air Long Squeak'])).toEqual(['ambiance'])
  })
  it('une recherche proposée garde le mélange des recherches de la fiche', () => {
    expect(queriesFor('balloon squeak', ['Balloon Squeak', 'air release'])).toEqual(['balloon squeak', 'air release'])
  })
  it('« ambiance » ne ramène plus les ballons de la fiche', async () => {
    const list = await rankSounds(lib, queriesFor('ambiance', ['Balloon Air Long Squeak']), { long: true, limit: 6 })
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((s) => !/balloon/i.test(s.label))).toBe(true)
  })
  it('rend les objets de la bibliothèque et met la réponse en cache', async () => {
    const a = await rankSounds(lib, ['balloon'], { limit: 6 })
    const b = await rankSounds(lib, ['balloon'], { limit: 6 })
    expect(a[0]).toBe(lib.find((s) => s.id === a[0].id))
    expect(b.map((s) => s.id)).toEqual(a.map((s) => s.id))
  })
})
