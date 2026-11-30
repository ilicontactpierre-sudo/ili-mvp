// VfxOverlay — premiers tests (étape 0 du chantier des effets, 30/11/2026).
//
// 1. Rendu serveur calque par calque, comparé à des EMPREINTES calculées sur l'ancien
//    VfxOverlay.jsx (avant le découpage) : 13 cas × 3 états du thème enregistré.
//    Une empreinte par calque : quand une étape change volontairement un effet (ex. la
//    nouvelle pluie), seule l'empreinte de ce calque doit changer ; on la met à jour
//    dans le même lot, jamais les autres.
// 2. Gardes : ordre des calques, classe `vfx-ambiance` (« Moins d'effets » en dépend),
//    hauteur de superposition, branchements de VfxOverlay et de StoryReader.
//
// Les animations elles-mêmes (minuteurs, images, toiles) ont été comparées ancien /
// nouveau sur le banc de Claude (faux navigateur, hors dépôt), image par image.
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import VfxOverlay from './VfxOverlay'

const CASES = [
  [null, null], ['fog', 'dense'], ['fire', 'bougie'], ['fire', 'brasier'], ['fire', 'inferno'], ['fire', null],
  ['underwater', 'surface'], ['underwater', 'profond'], ['underwater', 'abyssal'], ['underwater', 'inconnu'],
  ['rain', 'tempête'], ['snow', 'blizzard'], ['sun', 'aube'],
]
const THEMES = [null, '{"isDark":true}', '{"isDark":false}']
const LAYERS = ['brouillard', 'feu', 'pluie', 'neige', 'sous l’eau', 'soleil']

// Empreintes de l'ancien VfxOverlay.jsx (commit 689f019), calque par calque.
const EXPECTED = {
  brouillard:   'f90eddbd0e8f93e1',
  feu:          'ec4d4b4ec18613f2',
  pluie:        '944b6290fc50b5d7',
  neige:        '6a37fa06336edbda',
  'sous l’eau': '1131405014eb9b3d',
  soleil:       '87b177ee548d4000',
}

const render = (type, mode) =>
  renderToString(createElement(VfxOverlay, { activeType: type, activeMode: mode, isDark: true }))

function splitLayers(html) {
  const parts = html.split('<div class="vfx-ambiance"')
  return { before: parts[0], layers: parts.slice(1).map((p) => '<div class="vfx-ambiance"' + p) }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('rendu identique à l’ancien VfxOverlay', () => {
  test('empreinte de chaque calque', () => {
    const acc = LAYERS.map(() => createHash('sha256'))
    for (const theme of THEMES) {
      vi.stubGlobal('localStorage', { getItem: () => theme })
      for (const [t, m] of CASES) {
        const { before, layers } = splitLayers(render(t, m))
        expect(before).toBe('')
        expect(layers).toHaveLength(6)
        layers.forEach((l, i) => acc[i].update(l + '\n'))
      }
    }
    const got = Object.fromEntries(LAYERS.map((n, i) => [n, acc[i].digest('hex').slice(0, 16)]))
    expect(got).toEqual(EXPECTED)
  })
})

describe('structure', () => {
  test('six calques dans l’ordre, plein écran, sans capter les touchers, cachés au départ', () => {
    const { layers } = splitLayers(render(null, null))
    const z = layers.map((l) => Number(/z-index:(\d+)/.exec(l)[1]))
    expect(z).toEqual([9500, 9400, 9300, 9200, 9100, 9000])
    for (const l of layers) {
      expect(l).toMatch(/^<div class="vfx-ambiance" style="display:none;position:fixed;inset:0;z-index:\d+;pointer-events:none;opacity:0/)
    }
    expect(layers[2]).toContain('<canvas')
    expect(layers[3]).toContain('<canvas')
    expect(layers[4]).toContain('id="uw-water-filter"')
    expect(layers[5]).toContain('id="sun-disk"')
  })
  test('thème clair : le brouillard prend la couleur foncée', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{"isDark":false}' })
    const fog = splitLayers(render('fog', 'léger')).layers[0]
    expect(fog).toContain('rgba(40,35,30,0.62)')
    expect(fog).not.toContain('rgba(255,255,255,0.62)')
  })
  test('le feu change avec le mode (durées d’animation)', () => {
    const fire = (m) => splitLayers(render('fire', m)).layers[1]
    expect(fire('bougie')).toContain('fire-base-a 7.7s')
    expect(fire('brasier')).toContain('fire-base-a 4.3s')
    expect(fire('inferno')).toContain('fire-base-a 2.5s')
  })
})

describe('gardes (lecture du code)', () => {
  const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  test('VfxOverlay branche les six calques, pluie et neige reçoivent la pause', () => {
    const src = lire('./VfxOverlay.jsx')
    for (const n of ['FogLayer', 'FireLayer', 'RainLayer', 'SnowLayer', 'UnderwaterLayer', 'SunLayer']) {
      expect(src).toContain(`import ${n} from './vfx/${n}'`)
    }
    expect(src).toMatch(/<FogLayer[^>]*\/>\s*<FireLayer[^>]*\/>\s*<RainLayer[^>]*\/>\s*<SnowLayer[^>]*\/>\s*<UnderwaterLayer[^>]*\/>\s*<SunLayer[^>]*\/>/)
    expect(src).toContain('<RainLayer {...props} pausedRef={pausedRef} />')
    expect(src).toContain('<SnowLayer {...props} pausedRef={pausedRef} />')
    expect(src).toContain("document.addEventListener('visibilitychange', handleVisibility)")
  })
  test('les effets se relancent sur les mêmes changements qu’avant', () => {
    const deps = (f) => [...lire(`./vfx/${f}`).matchAll(/\n {2}\}, \[([^\]]*)\]\)/g)].map((m) => m[1])
    expect(deps('FogLayer.jsx')).toEqual(['activeType, activeMode'])
    expect(deps('FireLayer.jsx')).toEqual(['activeType, activeMode'])
    expect(deps('RainLayer.jsx')).toEqual(['activeType, activeMode, isDark, pausedRef'])
    expect(deps('SnowLayer.jsx')).toEqual(['activeType, activeMode, isDark, pausedRef'])
    expect(deps('UnderwaterLayer.jsx')).toEqual(['activeType, activeMode'])
    expect(deps('SunLayer.jsx')).toEqual(['activeType, activeMode, isDark'])
  })
  test('pluie et neige : rien n’est dessiné pendant la pause', () => {
    for (const f of ['RainLayer.jsx', 'SnowLayer.jsx']) {
      expect(lire(`./vfx/${f}`)).toMatch(/if \(pausedRef\.current\) \{ \w+RafRef\.current = requestAnimationFrame\(tick\); return \}/)
    }
  })
  test('« Moins d’effets » atténue toujours les calques vfx-ambiance', () => {
    expect(lire('../styles/vfx.css')).toContain('html.ili-moins-effets .vfx-ambiance > *')
  })
  test('StoryReader passe toujours l’ambiance active à VfxOverlay', () => {
    const src = lire('./StoryReader.jsx')
    expect(src).toContain("import VfxOverlay from './VfxOverlay'")
    expect(src).toContain('activeType={activeAmbianceTrack?.type ?? null}')
    expect(src).toContain('activeMode={activeAmbianceTrack?.mode ?? null}')
  })
})
