import { describe, it, expect } from 'vitest'
import { buildSearchIndex } from './soundSearch.js'
import { queriesForTrack, rankCandidates, creationPrompt, wantsLongSound, pickSound, confidence, SURE } from './soundRanking.js'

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
  it('la recherche en anglais devant le brief ; le prompt écrit par Claude gagne toujours (étape 3k)', () => {
    expect(creationPrompt({ _orchestrationSearch: ['silk robe rustle'], _orchestrationBrief: 'Une robe de chambre.' }, null)).toMatch(/^silk robe rustle\. Une robe de chambre\. Single/)
    expect(creationPrompt({ _orchestrationSearch: ['jazz trio'], _orchestrationBrief: 'Un trio.' }, null, { music: true })).toBe('Instrumental, no vocals. jazz trio. Un trio.')
    expect(creationPrompt({ _orchestrationCreatePrompt: 'Silk robe, close.', _orchestrationBrief: 'x' }, null)).toBe('Silk robe, close.')
  })
})

describe('la banque a-t-elle vraiment ce son ? (étape 3k)', () => {
  const at = (folder, id, label, duration = 8) => ({ ...S(id, label, duration), localPath: `D/BOOM LIBRARY/${folder}/${id}.wav` })
  const bank = buildSearchIndex([
    at('HOUSEHOLD', 'rip', 'Rip Bed Sheet Fast 01'), at('HOUSEHOLD', 'bed', 'Bed Sheet Rustle 01'),
    at('CREATURES', 'dwarf', 'Dwarf Laugh Evil 01'), at('VEHICLES/CARS', 'gear', 'Car Gear Shift 01'),
    at('FOOTSTEPS/HUMAN/WOOD', 'frag', 'Slipper Wood Heel 01', 0.4), at('CREATURES', 'dirt', 'CFCK STEP DIRT Slipper', 40),
    at('DOORS', 'wood', 'Wooden Door With Metal Lock Open 01'), at('DOORS', 'steel', 'Metal Door Open 01'),
    ...Array.from({ length: 60 }, (_, i) => at('MISC', `m${i}`, `Object ${'abcdefghij'[i % 10]}${'klmnop'[i % 6]}q Move`)),
  ])
  const pick = (...q) => pickSound(bank, q)
  it('un drap froissé, pas un drap déchiré', () => {
    expect(pick('bed sheet rustle', 'bed sheet').ranked[0].s.id).toBe('bed')
    expect(pick('bed sheet rustle', 'bed sheet').sure).toBe(true)
  })
  it('un rire de couple ou du matériel militaire : rien de juste, à créer', () => {
    expect(pick('couple laugh warm', 'laugh').sure).toBe(false)
    expect(pick('military gear rustle', 'gear').sure).toBe(false)
  })
  it('les fragments de pas ne sont jamais proposés ; la terre ne vaut pas le parquet', () => {
    const r = pick('slipper footsteps wood floor', 'slipper')
    expect(r.ranked.map(({ s }) => s.id)).not.toContain('frag')
    expect(r.sure).toBe(false)
  })
  it('porte en métal : pas la porte en bois', () => {
    expect(pick('metal door open', 'door').ranked[0].s.id).toBe('steel')
  })
  it('rien demandé, rien trouvé : jamais sûr', () => {
    expect(pick('').sure).toBe(false)
    expect(confidence(bank, ['zither'], bank.sounds[0])).toBeLessThan(SURE)
  })
})
