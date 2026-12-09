// Chantier Musique et Bruitages, étape 2 (08/12/2026) : test de non-régression « relevé complet ».
// Rejoue les scénarios de testing/audioTrace.js et compare, ligne par ligne, tout ce que le
// moteur demande à Howler au relevé de référence (testing/audioEngine.trace.json), produit
// par le moteur AVANT le chantier. Le relevé de référence ne se modifie pas pour faire passer
// un changement : on adapte le code, ou on en parle avec Pierre.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import AudioEngine from './AudioEngine.js'
import { SCENARIOS, runScenario } from './testing/audioTrace.js'

const REFERENCE = JSON.parse(readFileSync(new URL('./testing/audioEngine.trace.json', import.meta.url), 'utf8'))

describe('AudioEngine : relevé complet identique à la référence', () => {
  it('la référence couvre exactement les scénarios', () => {
    expect(Object.keys(REFERENCE).sort()).toEqual(Object.keys(SCENARIOS).sort())
  })
  for (const name of Object.keys(SCENARIOS)) {
    it(`scénario « ${name} »`, () => {
      const got = runScenario(AudioEngine, name)
      // Première ligne différente d'abord (message lisible), puis le relevé entier.
      const i = got.findIndex((line, k) => line !== REFERENCE[name][k])
      if (i !== -1 || got.length !== REFERENCE[name].length) {
        const k = i === -1 ? Math.min(got.length, REFERENCE[name].length) : i
        expect(`ligne ${k + 1} : ${got[k]}`).toBe(`ligne ${k + 1} : ${REFERENCE[name][k]}`)
      }
      expect(got).toEqual(REFERENCE[name])
    })
  }
  it('le même scénario rejoué deux fois donne le même relevé (horloge virtuelle)', () => {
    expect(runScenario(AudioEngine, 'lectureComplete')).toEqual(runScenario(AudioEngine, 'lectureComplete'))
  })
})

// Garde sur la référence elle-même : elle contient bien les comportements délicats connus
// (zone sensible #1 du fichier maître), pour qu'une référence vide ou tronquée ne passe pas.
describe('la référence contient les comportements délicats connus', () => {
  const L = REFERENCE.lectureComplete
  const has = (list, line) => expect(list).toContain(line)
  it('démarrage normal toujours différé, délai du bloc respecté, son coupé (trim)', () => {
    has(L, '0 m.play()')
    has(L, '1400 b.play("trim_tB_500_2500")') // segment à 1200 + délai 200, avec fondu d'entrée
    has(L, '7500 x.play()')                   // segment à 7250 + délai 250, sans fondu d'entrée
  })
  it('crossfade de boucle : relance 600 ms avant la fin, ancienne copie arrêtée 600 ms après', () => {
    has(L, '2400 m.play()')
    has(L, '3000 m.stop(1)')
  })
  it('boucle trop courte pour son crossfade : boucle native', () => {
    has(L, '2950 d.loop(true,1)')
  })
  it('fondu d’automation court (≤ 80 ms) confié à Howler', () => {
    expect(L.some(l => /^8150 m\.fade\([^)]*,60,4\)$/.test(l))).toBe(true)
  })
  it('sortie de boucle avec fondu de 1000 ms : arrêt à +1032 ms', () => {
    has(L, '12082 m.stop(5)')
  })
  it('démarrage à froid : immédiat, sans fondu', () => {
    const R = REFERENCE.repriseAFroid
    has(R, '0 m.play()')
    expect(R.filter(l => /^0 m\.fade/.test(l))).toEqual([])
  })
  it('son en retard : bloc long démarré, effet ponctuel jamais joué', () => {
    const S = REFERENCE.sonsEnRetard
    has(S, '500 m.play()')
    expect(S.some(l => / b\.play/.test(l))).toBe(false)
  })
  it('saut par-dessus un point d’automation : changement net (pas de fondu)', () => {
    const R = REFERENCE.repriseAFroid
    const k = R.findIndex(l => l.includes('saut au segment 3'))
    const t = Number(R[k].split(' ')[0])
    expect(R.slice(k + 1).some(l => l.startsWith(`${t} m.volume(`))).toBe(true)
    expect(R.slice(k + 1).some(l => l.startsWith(`${t} m.fade(`))).toBe(false)
  })
  it('pan fixe et pan animé présents', () => {
    expect(L.filter(l => / m\.stereo\(-0\.5\)$/.test(l)).length).toBeGreaterThan(0)
    expect(L.filter(l => / c\.stereo\(/.test(l)).length).toBeGreaterThan(50)
  })
})
