import { describe, it, expect } from 'vitest'
import { buildSearchIndex } from './soundSearch.js'
import { queriesForTrack, rankCandidates, creationPrompt, wantsLongSound } from './soundRanking.js'

const S = (id, label, duration, description = '') => ({ id, label, duration, description, tags: [], categories: [] })
const lib = [
  S('a1', 'SF-DS Machine Airlock Open 01', 48.7),
  S('a2', 'SF-DS Machine Airlock Open 02', 40),
  S('d1', 'Intercity Train Hydraulic Slide Door Open 01', 11.3),
  S('r1', 'Radio Signal Sweep Sequence 01', 20, 'radio sweep with german announcer'),
  S('r2', 'Radio Turn Off Short 01', 6.4),
  S('c1', 'Curtains Tonal Scrape', 5),
]
const index = buildSearchIndex(lib)

describe('« Changer le son » : recherches proposées', () => {
  it('la fiche de Claude d\'abord, puis le mot-clé', () => {
    expect(queriesForTrack({ _orchestrationSearch: ['airlock door open', 'sci-fi door'], _orchestrationKeyword: 'door' })).toEqual(['airlock door open', 'sci-fi door', 'door'])
  })
  it('sans fiche : les mots du son actuel, sans numéros de scène', () => {
    expect(queriesForTrack({}, { label: '17_s05_drap' })).toEqual(['drap'])
    expect(queriesForTrack({}, { label: 'Pillow Rustle Sequence 02' })).toEqual(['Pillow Rustle Sequence'])
    expect(queriesForTrack({}, null)).toEqual([])
  })
})

describe('candidats classés', () => {
  it('fusionne les recherches et garde une variante par famille de fichiers', () => {
    const ids = rankCandidates(index, ['airlock door open', 'airlock open']).map((s) => s.id)
    expect(ids[0]).toBe('a1')
    expect(ids).not.toContain('a2')
    expect(ids).toContain('d1')
  })
  it('écarte une langue parlée quand on ne cherche pas de voix', () => {
    const ids = rankCandidates(index, ['radio']).map((s) => s.id)
    expect(ids.indexOf('r2')).toBeLessThan(ids.indexOf('r1'))
  })
  it('n\'inclut pas le son déjà en place ; rien sans recherche', () => {
    expect(rankCandidates(index, ['airlock door open'], { exclude: 'a1' }).map((s) => s.id)).not.toContain('a1')
    expect(rankCandidates(index, [])).toEqual([])
  })
})

describe('les mots rares comptent plus que les mots courants (étape 3a)', () => {
  const many = [
    S('baby', 'Baby Coo Happy 01', 6),
    ...Array.from({ length: 40 }, (_, i) => S(`c${i}`, `Trunk Soft Close ${'abcdefghijklmnopqrstuvwxyzabcdefghijklmnop'[i]}${i % 7}x`, 8)),
    S('fr', 'Rain On Roof 01', 60, 'steady rain'),
  ]
  const ix = buildSearchIndex(many)
  it('« baby cooing sleepy soft close » trouve le bébé, pas un coffre qui se ferme', () => {
    expect(rankCandidates(ix, ['baby cooing sleepy soft close', 'baby coo', 'baby'])[0].id).toBe('baby')
    expect(rankCandidates(ix, ['baby cooing sleepy soft close'])[0].id).toBe('baby')
  })
  it('une recherche en français passe toujours par les synonymes', () => {
    expect(rankCandidates(ix, ['pluie'])[0].id).toBe('fr')
  })
})

describe('prompt de création', () => {
  it('bruitage ponctuel (ElevenLabs) : la description de Claude, sans boucle ni voix', () => {
    expect(creationPrompt({ _orchestrationBrief: 'Lourde porte de sas qui coulisse.' }, null))
      .toBe('Lourde porte de sas qui coulisse. Single short event, no loop. No music, no intelligible voice.')
  })
  it('ambiance : fond continu', () => {
    expect(creationPrompt({ loop: true }, { label: 'industrial room tone' })).toContain('Seamless background')
    expect(wantsLongSound({ _orchestrationLayer: 'bed' })).toBe(true)
  })
  it('musique (Suno) : le prompt de Claude s\'il existe', () => {
    expect(creationPrompt({ _orchestrationSunoPrompt: 'Tense strings, 60 BPM' }, null, { music: true })).toBe('Tense strings, 60 BPM')
    expect(creationPrompt({}, { label: 'Bob Marley instru' }, { music: true })).toBe('Instrumental, no vocals. Bob Marley instru.')
  })
})
