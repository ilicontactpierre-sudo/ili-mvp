import { describe, it, expect } from 'vitest'
import { filterSounds, frequentTags, fmtDuration } from './libraryFilters'
import { soundFamily } from './soundFamilies'

const S = [
  { id: 'rain', label: 'Rain Courtyard Ambience 01', duration: 95, url: 'https://x/rain.mp3', tags: ['rain', 'courtyard', 'night'], boomCategory: 'AMBIENCE' },
  { id: 'door', label: 'Door Wood Close 01', duration: 2.4, tags: ['door', 'wood', 'close'], boomCategory: 'DOORS' },
  { id: 'bar', label: 'Restaurant German Crowd Bar 01', description: 'German talking', duration: 60, tags: ['crowd', 'night'], boomCategory: 'HUMAN' },
  { id: 'door2', label: 'Door Metal Slam 02', duration: 3, url: 'https://x/door2.mp3', tags: ['door', 'metal', 'slam'], localPath: '/SOUND DESIGN/BOOM LIBRARY/DOORS/METAL/Door Metal Slam 02.wav' },
]

describe('bibliothèque : filtres (étape 2e)', () => {
  it('écarte la voix parlée, sauf si on la cherche ou si on coupe le filtre', () => {
    expect(filterSounds(S).list.map((s) => s.id)).not.toContain('bar')
    expect(filterSounds(S, { query: 'crowd' }).list.map((s) => s.id)).toContain('bar')
    expect(filterSounds(S, { noVoice: false }).list.map((s) => s.id)).toContain('bar')
  })
  it('durée, en ligne / disque, mots choisis', () => {
    expect(filterSounds(S, { duration: 'court' }).list.map((s) => s.id)).toEqual(['door', 'door2'])
    expect(filterSounds(S, { duration: 'long' }).list.map((s) => s.id)).toEqual(['rain'])
    expect(filterSounds(S, { where: 'on' }).list.map((s) => s.id)).toEqual(['rain', 'door2'])
    expect(filterSounds(S, { where: 'off' }).list.map((s) => s.id)).toEqual(['door'])
    expect(filterSounds(S, { tags: ['door', 'metal'] }).list.map((s) => s.id)).toEqual(['door2'])
  })
  it('compte par famille avant de filtrer la famille', () => {
    const r = filterSounds(S, { family: 'objets' })
    expect(r.list.map((s) => s.id)).toEqual(['door', 'door2'])
    expect(r.counts).toMatchObject({ '': 3, objets: 2, ambiances: 1 })
  })
  it('« inutilisés » : en ligne et dans aucune histoire', () => {
    const usage = { rain: ['Brooklyn'] }
    expect(filterSounds(S, { unusedOnly: true, usage }).list.map((s) => s.id)).toEqual(['door2'])
    expect(filterSounds(S, { unusedOnly: true, usage: null }).list).toEqual([])
  })
  it('un son retiré du site (url remplacée) compte comme disque', () => {
    const urlOf = (s) => (s.id === 'door2' ? null : s.url)
    expect(filterSounds(S, { where: 'on', urlOf }).list.map((s) => s.id)).toEqual(['rain'])
  })
  it('mots fréquents : sans les mots déjà cherchés, les choisis restent', () => {
    expect(frequentTags(S, 'door')).toEqual(['night'])
    expect(frequentTags(S, 'door', ['slam'])[0]).toBe('slam')
  })
  it('un doublon (même nom, même durée) ne s\'affiche qu\'une fois, la version en ligne d\'abord', () => {
    const dup = [{ id: 'a', label: 'Cargo Train 01', duration: 34.2 }, { id: 'b', label: 'Cargo Train 01', duration: 34.2, url: 'https://x/b.mp3' }, { id: 'c', label: 'Cargo Train 01', duration: 12 }]
    expect(filterSounds(dup).list.map((s) => s.id)).toEqual(['b', 'c'])
  })
  it('familles et durées lisibles', () => {
    expect(soundFamily(S[0])).toBe('ambiances')
    expect(soundFamily(S[3])).toBe('objets')
    expect(soundFamily({ label: 'Whoosh Fast 03' })).toBe('design')
    expect(fmtDuration(2.4)).toBe('2,4 s')
    expect(fmtDuration(95)).toBe('1 min 35')
    expect(fmtDuration(0)).toBe('—')
  })
})
