// VfxOverlay — premiers tests (étape 0 du chantier des effets, 30/11/2026).
//
// 1. Rendu serveur calque par calque, comparé à des EMPREINTES calculées sur l'ancien
//    VfxOverlay.jsx (avant le découpage) : 13 cas × 3 états du thème enregistré.
//    Une empreinte par calque : quand une étape change volontairement un effet (ex. la
//    nouvelle pluie), seule l'empreinte de ce calque doit changer ; on la met à jour
//    dans le même lot, jamais les autres.
// 2. Gardes : ordre des calques, classe `vfx-ambiance` (« Moins d'effets » en dépend),
//    hauteur de superposition, branchements de VfxOverlay et de StoryReader.
// 3. Étape 1 (30/11/2026) : sonde de cadre invisible AVANT les calques, branchements
//    (texte lu, calque arrière, panneau de l'admin, cadre de contrôle).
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

// Sonde de cadre (étape 1) : invisible, ne capte aucun toucher, rien dedans.
const PROBE = '<div aria-hidden="true" data-vfx-probe="" style="position:fixed;inset:0;visibility:hidden;pointer-events:none"></div>'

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
        expect(before).toBe(PROBE)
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
    expect(src).toContain('<RainLayer {...props} pausedRef={pausedRef} getSize={getSize} />')
    expect(src).toContain('<SnowLayer {...props} pausedRef={pausedRef} getSize={getSize} />')
    expect(src).toContain('<SunLayer {...props} getSize={getSize} />')
    expect(src).toContain("document.addEventListener('visibilitychange', handleVisibility)")
  })
  test('les effets se relancent sur les mêmes changements qu’avant', () => {
    const deps = (f) => [...lire(`./vfx/${f}`).matchAll(/\n {2}\}, \[([^\]]*)\]\)/g)].map((m) => m[1])
    expect(deps('FogLayer.jsx')).toEqual(['activeType, activeMode'])
    expect(deps('FireLayer.jsx')).toEqual(['activeType, activeMode'])
    // getSize ne change pas (sauf entrée / sortie du panneau de l'admin) : il ne relance rien.
    expect(deps('RainLayer.jsx')).toEqual(['activeType, activeMode, isDark, pausedRef, getSize'])
    expect(deps('SnowLayer.jsx')).toEqual(['activeType, activeMode, isDark, pausedRef, getSize'])
    expect(deps('UnderwaterLayer.jsx')).toEqual(['activeType, activeMode'])
    expect(deps('SunLayer.jsx')).toEqual(['activeType, activeMode, isDark, getSize'])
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

describe('branchements de l’étape 1 (lecture du code)', () => {
  const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

  test('hors panneau de l’admin, les ambiances d’origine gardent la taille de la fenêtre', () => {
    const src = lire('./VfxOverlay.jsx')
    expect(src).toContain('framed && probeRef.current')
    expect(src).toContain(': { w: window.innerWidth, h: window.innerHeight }')
    expect(src).toContain("framed = false }) {")
  })

  test('pluie, neige, soleil : taille du cadre par getSize, plus jamais la fenêtre en direct', () => {
    for (const f of ['RainLayer.jsx', 'SnowLayer.jsx', 'SunLayer.jsx']) {
      const src = lire(`./vfx/${f}`)
      expect(src).toContain('const { w: W, h: H } = getSize()')
      expect(src).not.toContain('window.innerWidth')
      expect(src).not.toContain('window.innerHeight')
    }
  })

  test('cadre de contrôle : seulement avec ?vfx-debug', () => {
    const src = lire('./VfxOverlay.jsx')
    expect(src).toContain('isVfxDebug(window.location?.search)')
    expect(src).toContain('{debug && <VfxDebug />}')
  })

  test('StoryReader : liste des ambiances, texte lu, calque arrière, panneau', () => {
    const src = lire('./StoryReader.jsx')
    expect(src).toContain('const activeAmbiances = getActiveAmbiances(storyData, currentIndex)')
    expect(src).toContain('const activeAmbianceTrack = activeAmbiances[0] ?? null')
    for (const p of ['focus={vfxFocus}', 'backdropHost={vfxBackdropHost}', 'ambiances={activeAmbiances}', 'framed={vfxFramed}']) {
      expect(src).toContain(p)
    }
    expect(src).toContain("vfxFramed = false }) {")
    // Le calque arrière est le PREMIER enfant de <main> : il passe sous le texte.
    const main = src.slice(src.indexOf('<main'))
    const first = main.indexOf('<div ref={setVfxBackdropHost} className="vfx-backdrop" aria-hidden="true" style={VFX_BACKDROP_STYLE} />')
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThan(main.indexOf('{chapterSegment && ('))
    expect(first).toBeLessThan(main.indexOf('ref={trackRef}'))
    expect(src).toContain("const VFX_BACKDROP_STYLE = { position: 'absolute', inset: 0, pointerEvents: 'none' }")
  })

  test('admin : seul le panneau partagé cantonne les effets ; l’aperçu téléphone ne change pas', () => {
    const admin = lire('../pages/AdminPage.jsx')
    const pane = admin.slice(admin.indexOf('{/* Contenu du lecteur */}'), admin.indexOf('_debugLabel="split"') + 60)
    expect(pane).toContain("contain: 'paint',")
    expect(pane).toContain('_debugLabel="split"\n            vfxFramed\n')
    expect(admin.split('vfxFramed').length - 1).toBe(1)
    expect(lire('./admin/StoryPreviewModal.jsx')).not.toContain('vfxFramed')
    expect(lire('../pages/StoryPage.jsx')).not.toContain('vfxFramed')
  })
})

