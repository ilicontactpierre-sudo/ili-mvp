// Étape 8 (08/12/2026, décisions de Pierre) : liste des effets de l'admin rangée en
// « Texte » / « Ambiance », les trois fumées ensemble (Brouillard, Feu, Machine à fumée),
// et validateur qui connaît tous les effets et signale une intensité inconnue.
import { afterAll, describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VFX_TYPES, VFX_COLORS, VFX_CATEGORIES } from './constants'
import VfxBlockPanel from './VfxBlockPanel'
import { AMBIANCE_TYPES } from '../../utils/ambianceTracks'
import { fogConfig, fireConfig, machineConfig, rainConfig, snowConfig, sunConfig, underwaterConfig } from '../vfx/configs'
import { glitchConfig } from '../vfx/glitch'

const ambiances = Object.keys(VFX_TYPES).filter((k) => VFX_TYPES[k].category === 'ambiance')

describe('admin : liste des effets', () => {
  it('rangée en deux groupes, Texte puis Ambiance ; chaque effet a son groupe et sa couleur', () => {
    expect(VFX_CATEGORIES).toEqual([{ key: 'texte', label: 'Texte' }, { key: 'ambiance', label: 'Ambiance' }])
    for (const [k, d] of Object.entries(VFX_TYPES)) {
      expect(VFX_CATEGORIES.map((c) => c.key), k).toContain(d.category)
      expect(VFX_COLORS[k], k).toMatch(/^#[0-9A-F]{6}$/)
    }
  })
  it('les trois fumées ensemble, en tête des ambiances ; la machine à fumée existe enfin', () => {
    expect(ambiances).toEqual(['fog', 'fire', 'machine', 'rain', 'snow', 'underwater', 'sun'])
    expect([VFX_TYPES.fog.label, VFX_TYPES.fire.label, VFX_TYPES.machine.label])
      .toEqual(['Fumée · Brouillard', 'Fumée · Feu', 'Fumée · Machine à fumée'])
    expect(VFX_TYPES.machine.modes).toEqual(['léger', 'dense', 'épais'])
  })
  it('les ambiances de l’admin sont exactement celles que le lecteur joue', () => {
    expect([...ambiances].sort()).toEqual([...AMBIANCE_TYPES].sort())
  })
  it('le panneau affiche les deux groupes, avec la machine dans Ambiance', () => {
    const html = renderToString(<VfxBlockPanel vfxTrack={{ id: 'v', type: 'machine', mode: 'dense', startSegmentId: 's1', endSegmentId: 's1' }} segments={[{ id: 's1', text: 'a' }]} />)
    const texte = html.indexOf('<optgroup label="Texte">')
    const amb = html.indexOf('<optgroup label="Ambiance">')
    expect(texte).toBeGreaterThan(0)
    expect(amb).toBeGreaterThan(texte)
    const ordre = ['Fumée · Brouillard', 'Fumée · Feu', 'Fumée · Machine à fumée', 'Pluie'].map((l) => html.indexOf(`>${l}</option>`))
    expect(ordre[0]).toBeGreaterThan(amb)
    expect([...ordre].sort((a, b) => a - b)).toEqual(ordre)
    expect(html.indexOf('>Tremblement</option>')).toBeGreaterThan(texte)
    expect(html.indexOf('>Tremblement</option>')).toBeLessThan(amb)
    for (const m of ['léger', 'dense', 'épais']) expect(html).toContain(`>${m}</button>`)
  })
})

describe('les intensités de l’admin sont celles du lecteur', () => {
  // chaque intensité proposée donne un réglage différent ; une intensité inconnue retombe sur l'une d'elles
  const lecteur = {
    fog: fogConfig, fire: fireConfig, machine: machineConfig, rain: rainConfig, snow: snowConfig,
    sun: (m) => sunConfig(m, true), underwater: (m) => underwaterConfig(m, true), glitch: glitchConfig,
  }
  for (const [k, conf] of Object.entries(lecteur)) {
    it(k, () => {
      const vus = VFX_TYPES[k].modes.map((m) => JSON.stringify(conf(m)))
      expect(new Set(vus).size, k).toBe(VFX_TYPES[k].modes.length)
      expect(vus, k).toContain(JSON.stringify(conf('xyz')))
    })
  }
})

describe('validateur', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ili-valid-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const script = fileURLToPath(new URL('../../../scripts/validate-story.mjs', import.meta.url))
  const histoire = (vfxTracks) => ({
    id: 'h', title: 'Essai', author: 'Moi',
    segments: [{ id: 's1', text: 'Un.' }, { id: 's2', text: 'Deux.' }],
    sounds: [], soundTracks: [], vfxTracks,
  })
  const lancer = (nom, vfx) => {
    const f = join(dir, nom)
    writeFileSync(f, JSON.stringify(histoire(vfx)))
    try { return execFileSync('node', [script, f], { encoding: 'utf8' }) } catch (e) { return e.stdout }
  }
  const piste = (type, mode) => ({ id: `v_${type}_${mode}`, type, mode, startSegmentId: 's1', endSegmentId: 's2' })

  it('feu, machine et tremblement sont connus ; aucune alerte pour des intensités justes', () => {
    const out = lancer('ok.json', [piste('fire', 'brasier'), piste('machine', 'épais'), piste('shake', 'intense'), piste('flicker', '')])
    expect(out).not.toContain('[avertissement]')
    expect(out).not.toContain('[ERREUR]')
  })
  it('intensité inconnue, vide ou absente : une alerte (pas une erreur) qui donne les bonnes', () => {
    const out = lancer('ko.json', [piste('fire', 'brazier'), piste('machine', ''), { ...piste('fog', 'x'), mode: undefined }])
    expect(out).toContain('intensité inconnue pour "fire" : "brazier" (connues : bougie, brasier, inferno)')
    expect(out).toContain('intensité inconnue pour "machine" : "" (connues : léger, dense, épais)')
    expect(out).toContain('intensité inconnue pour "fog" : null')
    expect(out).toContain('0 erreur(s), 3 avertissement(s)')
  })
  it('type inconnu : toujours signalé, sans alerte d’intensité en plus', () => {
    const out = lancer('type.json', [piste('fumee', 'léger')])
    expect(out).toContain('type inhabituel non reconnu : "fumee"')
    expect(out).toContain('machine')
    expect(out).toContain('1 avertissement(s)')
  })
})
