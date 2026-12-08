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
import { VFX_LEVELS } from './vfx/levels'

const CASES = [
  [null, null], ['fog', 'dense'], ['fire', 'bougie'], ['fire', 'brasier'], ['fire', 'inferno'], ['fire', null],
  ['underwater', 'surface'], ['underwater', 'profond'], ['underwater', 'abyssal'], ['underwater', 'inconnu'],
  ['rain', 'tempête'], ['snow', 'blizzard'], ['sun', 'aube'],
]
const THEMES = [null, '{"isDark":true}', '{"isDark":false}']
const LAYERS = ['brouillard', 'feu', 'machine', 'pluie', 'neige', 'sous l’eau', 'soleil']

// Empreintes de l'ancien VfxOverlay.jsx (commit 689f019), calque par calque.
// Étape 2 (30/11/2026) : pluie et neige du labo, nouvelles empreintes (les 4 autres
// sont inchangées). Étape 3 : brouillard du labo, nouvelle empreinte (les 5 autres
// sont inchangées). Étape 4 : sous-marin du labo, nouvelle empreinte (les 5 autres
// sont inchangées). Étape 5 : feu fluide du labo, nouvelle empreinte (les 5 autres sont
// inchangées). Étape 5 bis : calque de la machine ajouté (nouvelle empreinte), les 6
// autres sont inchangées. Étape 6 : soleil du labo, nouvelle empreinte (les 6 autres
// sont inchangées). Étape 7 : les 7 empreintes changent, seulement par le niveau
// d'affichage (sous le menu des réglages ; HTML exact vérifié par le test d'ordre).
const EXPECTED = {
  brouillard:   '6ff099e40f1d28e3',
  feu:          'ccc40a045a802be5',
  machine:      '6ff099e40f1d28e3',   // même calque vide que le brouillard
  pluie:        'fe672fe9ed402909',
  neige:        'd3ef9a2e90917563',
  'sous l’eau': '241574f02d32b84b',
  soleil:       '22bf1530eb843077',   // étape 6 : soleil du labo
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
        expect(layers).toHaveLength(7)
        layers.forEach((l, i) => acc[i].update(l + '\n'))
      }
    }
    const got = Object.fromEntries(LAYERS.map((n, i) => [n, acc[i].digest('hex').slice(0, 16)]))
    expect(got).toEqual(EXPECTED)
  })
})

describe('structure', () => {
  test('sept calques dans l’ordre, plein écran, sans capter les touchers, cachés au départ', () => {
    const { layers } = splitLayers(render(null, null))
    const z = layers.map((l) => Number(/z-index:(\d+)/.exec(l)[1]))
    // Étape 7 : toutes sous le menu des réglages (7999), même ordre qu'avant (vfx/levels.js)
    expect(z).toEqual([7500, 7400, 7500, 7300, 7200, 7100, 7000])
    // Feu (étape 5) : calque vide, suivi du calque du feu (même hauteur), mélangé à la page.
    expect(layers[1]).toBe('<div class="vfx-ambiance" style="position:fixed;inset:0;z-index:7400;pointer-events:none;overflow:hidden"></div><div class="vfx-fire-host" aria-hidden="true" style="position:fixed;inset:0;z-index:7400;pointer-events:none;overflow:hidden;mix-blend-mode:screen"></div>')
    // Pluie et neige (étape 2) : calque toujours là, vide tant qu'aucun effet ne tourne ;
    // la zone intérieure porte la bande « texte protégé ».
    for (const i of [3, 4]) {
      expect(layers[i]).toBe(`<div class="vfx-ambiance" style="position:fixed;inset:0;z-index:${z[i]};pointer-events:none;overflow:hidden"><div class="vfx-text-band" style="position:absolute;inset:0"></div></div>`)
    }
    // Brouillard (étape 3) : calque toujours là, vide tant qu'aucun effet ne tourne ; pas
    // de bande CSS (la simulation protège le texte elle-même).
    expect(layers[0]).toBe('<div class="vfx-ambiance" style="position:fixed;inset:0;z-index:7500;pointer-events:none;overflow:hidden"><div style="position:absolute;inset:0"></div></div>')
    // Machine (étape 5 bis) : comme le brouillard, au-dessus du feu.
    expect(layers[2]).toBe(layers[0])
    // Sous-marin (étape 4 bis) : calque vide, suivi du calque de l'eau (fixe, sans z-index).
    expect(layers[5]).toBe('<div class="vfx-ambiance" style="position:fixed;inset:0;z-index:7100;pointer-events:none;overflow:hidden"></div><div class="vfx-water-host" aria-hidden="true" style="position:fixed;inset:0;pointer-events:none;overflow:hidden"></div>')
    // Soleil (étape 6) : calque vide, suivi du calque du soleil (même hauteur), mélangé à la page.
    expect(layers[6]).toBe('<div class="vfx-ambiance" style="position:fixed;inset:0;z-index:7000;pointer-events:none;overflow:hidden"></div><div class="vfx-sun-host" aria-hidden="true" style="position:fixed;inset:0;z-index:7000;pointer-events:none;overflow:hidden;mix-blend-mode:screen"></div>')
  })
  test('brouillard (étape 3) : rien n’est dessiné côté serveur, quel que soit le thème', () => {
    for (const theme of THEMES) {
      vi.stubGlobal('localStorage', { getItem: () => theme })
      expect(splitLayers(render('fog', 'léger')).layers[0]).toBe(splitLayers(render(null, null)).layers[0])
    }
  })
  test('machine (étape 5 bis) : rien n’est dessiné côté serveur, quel que soit le thème', () => {
    for (const theme of THEMES) {
      vi.stubGlobal('localStorage', { getItem: () => theme })
      for (const m of ['léger', 'dense', 'épais', null]) expect(splitLayers(render('machine', m)).layers[2]).toBe(splitLayers(render(null, null)).layers[2])
    }
  })
  test('soleil (étape 6) : rien n’est dessiné côté serveur ; mélange « écran » en sombre, « produit » en clair', () => {
    for (const theme of THEMES) {
      vi.stubGlobal('localStorage', { getItem: () => theme })
      for (const m of ['aube', 'zénith', 'crépuscule', null]) {
        const l = splitLayers(render('sun', m)).layers[6]
        expect(l).toBe(splitLayers(render(null, null)).layers[6])
        expect(l).toContain(`mix-blend-mode:${theme === '{"isDark":false}' ? 'multiply' : 'screen'}`)
      }
    }
  })
  test('feu (étape 5) : rien n’est dessiné côté serveur ; mélange « écran » en sombre, « produit » en clair', () => {
    for (const theme of THEMES) {
      vi.stubGlobal('localStorage', { getItem: () => theme })
      const l = splitLayers(render('fire', 'inferno')).layers[1]
      expect(l).toBe(splitLayers(render(null, null)).layers[1])
      expect(l).toContain(`mix-blend-mode:${theme === '{"isDark":false}' ? 'multiply' : 'screen'}`)
    }
  })
})

describe('gardes (lecture du code)', () => {
  const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  test('VfxOverlay branche les sept calques, pluie et neige reçoivent la pause', () => {
    const src = lire('./VfxOverlay.jsx')
    for (const n of ['FogLayer', 'FireLayer', 'MachineLayer', 'RainLayer', 'SnowLayer', 'UnderwaterLayer', 'SunLayer']) {
      expect(src).toContain(`import ${n} from './vfx/${n}'`)
    }
    expect(src).toMatch(/<FogLayer[^>]*\/>\s*<FireLayer[^>]*\/>\s*<MachineLayer[^>]*\/>\s*<RainLayer[^>]*\/>\s*<SnowLayer[^>]*\/>\s*<UnderwaterLayer[^>]*\/>\s*<SunLayer[^>]*\/>/)
    expect(src).toContain('<RainLayer {...props} />')
    expect(src).toContain('<SnowLayer {...props} />')
    expect(src).toContain('<SunLayer {...props} />')
    expect(src).not.toContain('getSize')   // étape 6 : plus aucune ambiance ne lit la fenêtre
  })
  test('soleil (étape 6) : moteur du labo branché par useParticleEffect, dans son propre calque mélangé', () => {
    const sun = lire('./vfx/SunLayer.jsx')
    expect(sun).toContain("useParticleEffect({ type: 'sun', create: createSun, activeType, activeMode, hostRef, textBand: false })")
    expect(sun).toContain('const hostRef = useMemo(() => ({ get current() { return lightRef.current } }), [])')
    expect(sun).toContain('mixBlendMode: vfx?.blend ?? \'screen\',')
    expect(sun).not.toContain('vfx-text-band')
    expect(sun).not.toMatch(/innerWidth|innerHeight/)
    expect(lire('./vfx/sun.js')).not.toMatch(/innerWidth|innerHeight/)   // le cadre, jamais la fenêtre
    // sous le menu des réglages (décision de Pierre, 07/12/2026)
    const rs = lire('./ReaderSettings.jsx'), menu = rs.slice(rs.indexOf('.rs-menu {'))
    const menuZ = Number(/z-index: (\d+);/.exec(menu.slice(0, menu.indexOf('\n        }')))[1])
    expect(menuZ).toBe(7999)
    // étape 7 : toutes les ambiances sous le menu, même ordre qu'avant, au-dessus de 0
    const L = VFX_LEVELS
    for (const v of Object.values(L)) { expect(v).toBeLessThan(menuZ); expect(v).toBeGreaterThan(1000) }
    expect([L.sun, L.underwater, L.snow, L.rain, L.fire, L.fog]).toEqual([...[L.sun, L.underwater, L.snow, L.rain, L.fire, L.fog]].sort((a, b) => a - b))
    expect(L.machine).toBe(L.fog)
    for (const [f, k] of [['Sun', 'sun'], ['Underwater', 'underwater'], ['Snow', 'snow'], ['Rain', 'rain'], ['Fire', 'fire'], ['Fog', 'fog'], ['Machine', 'machine']]) {
      const src = lire(`./vfx/${f}Layer.jsx`)
      expect(src).toContain(`zIndex: VFX_LEVELS.${k},`)
      expect(src).not.toMatch(/zIndex: \d/)
    }
  })
  test('pluie et neige (étape 2) : moteurs du labo branchés par useParticleEffect', () => {
    for (const [f, type, create] of [['RainLayer.jsx', 'rain', 'createRain'], ['SnowLayer.jsx', 'snow', 'createSnow']]) {
      const src = lire(`./vfx/${f}`)
      expect(src).toContain(`useParticleEffect({ type: '${type}', create: ${create}, activeType, activeMode, hostRef })`)
      expect(src).toContain('<div ref={hostRef} className="vfx-text-band" style={{ position: \'absolute\', inset: 0 }} />')
    }
    // Brouillard (étape 3) : même branchement, sans bande CSS.
    const fog = lire('./vfx/FogLayer.jsx')
    expect(fog).toContain("useParticleEffect({ type: 'fog', create: createFog, activeType, activeMode, hostRef, textBand: false })")
    expect(fog).toContain("<div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />")
    expect(fog).not.toContain('vfx-text-band')
    // Feu (étape 5) : même branchement, sans bande CSS, dans son propre calque mélangé.
    const fire = lire('./vfx/FireLayer.jsx')
    expect(fire).toContain("useParticleEffect({ type: 'fire', create: createFire, activeType, activeMode, hostRef, textBand: false })")
    expect(fire).toContain('const hostRef = useMemo(() => ({ get current() { return flameRef.current } }), [])')
    expect(fire).toContain('mixBlendMode: vfx?.blend ?? \'screen\',')
    expect(fire).not.toContain('vfx-text-band')
    // Sous-marin (étape 4) : même branchement, sans bande CSS, hôte = calque arrière.
    const uw = lire('./vfx/UnderwaterLayer.jsx')
    expect(uw).toContain("useParticleEffect({ type: 'underwater', create: createUnderwater, activeType, activeMode, hostRef, textBand: false })")
    // l'eau : calque fixe SANS z-index, rendu avant le texte (StoryReader rend VfxOverlay avant <main>)
    expect(uw).toContain("const WATER_HOST_STYLE = { position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden' }")
    expect(uw).toContain('<div ref={waterRef} className="vfx-water-host" aria-hidden="true" style={WATER_HOST_STYLE} />')
    expect(uw).toContain('const hostRef = useMemo(() => ({ get current() { return waterRef.current } }), [])') // l'eau va dans ce calque, jamais au-dessus du texte
    const reader = lire('./StoryReader.jsx')
    expect(reader.indexOf('\n    <VfxOverlay')).toBeLessThan(reader.indexOf('\n    <main'))
    expect(reader.indexOf('\n    <VfxOverlay')).toBeGreaterThan(0)
    // Sous-marin (étape 4 bis) : titre de chapitre sans fond pendant le sous-marin.
    expect(lire('../styles/vfx.css')).toContain('.vfx-water-host:has([data-vfx-underwater]) ~ .story-reader .story-reader__chapter-float[data-mode="sticky"] {\n  background: transparent;\n}')
    const hook = lire('./vfx/useParticleEffect.js')
    expect(hook).toContain('if (withBand) applyTextBand(hostRef.current, textBand(r))')
    expect(hook).toContain('getElement: () => vfxRef.current.focus?.getElement?.() ?? null,')
    expect(hook).toContain('inst.end()')                            // fin de bloc : arrêt naturel
    expect(hook).toContain('for (const inst of [...live]) inst.kill()') // on quitte : tout retiré
    expect(hook).toContain('&& !v.moinsEffets)')                    // pas de geste avec Moins d'effets
    expect(hook).toContain('for (const old of ending.slice(0, -1)) old.kill()') // deux effets au plus
  })
  test('bande « texte protégé » (étape 2 bis) : effet à 55 % sur le texte, transition douce, suit le texte en 0,7 s', () => {
    const css = lire('../styles/vfx.css')
    const band = css.slice(css.indexOf('.vfx-text-band {'))
    expect(band).toContain('--vfx-band-min: 0.55;')
    expect(band).toContain('--vfx-band-mid: 0.78;')
    const g = 'linear-gradient(to bottom, #000 calc(var(--vfx-band-a) - 290px), rgba(0, 0, 0, var(--vfx-band-mid)) calc(var(--vfx-band-a) - 150px), rgba(0, 0, 0, var(--vfx-band-min)) calc(var(--vfx-band-a) - 30px), rgba(0, 0, 0, var(--vfx-band-min)) calc(var(--vfx-band-b) + 40px), rgba(0, 0, 0, var(--vfx-band-mid)) calc(var(--vfx-band-b) + 160px), #000 calc(var(--vfx-band-b) + 300px));'
    expect(band).toContain('-webkit-mask-image: ' + g)
    expect(band).toContain('  mask-image: ' + g)
    expect(band).toContain('transition: --vfx-band-a 0.7s cubic-bezier(0.1, 0, 0.1, 1), --vfx-band-b 0.7s cubic-bezier(0.1, 0, 0.1, 1);')
    expect(css).toContain("@property --vfx-band-a { syntax: '<length>'; inherits: false; initial-value: -2000px; }")
    expect(css).toContain("@property --vfx-band-b { syntax: '<length>'; inherits: false; initial-value: -2000px; }")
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

describe('branchements de l’étape 3 : position actuelle du texte (brouillard)', () => {
  const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  test('StoryReader donne le texte lu à sa position actuelle, VfxOverlay le passe aux effets', () => {
    const reader = lire('./StoryReader.jsx')
    expect(reader).toContain('getLiveRect: getVfxFocusLiveRect,')
    expect(reader).toContain('}), [currentIndex, vfxFocusSegment, getVfxFocusRect, getVfxFocusLiveRect, getVfxFocusElement])')
    expect(reader).toContain('getElement: getVfxFocusElement,')
    const ov = lire('./VfxOverlay.jsx')
    expect(ov).toContain('const getFocusLiveFrameRect = useCallback(() => rectIn(probeRef.current, getLiveRect?.()), [getLiveRect])')
    expect(ov).toContain('focus, getFocusFrameRect, getFocusBackdropRect, getFocusLiveFrameRect,')
    const hook = lire('./vfx/useParticleEffect.js')
    for (const l of ['getLiveRect: () => vfxRef.current.getFocusLiveFrameRect?.() ?? null,',
      'getSettledRect: () => vfxRef.current.getFocusFrameRect?.() ?? null,',
      'getIndex: () => vfxRef.current.focus?.index ?? null,',
      'textLength: () => vfxRef.current.focus?.textLength ?? 0,']) expect(hook).toContain(l)
  })
})

describe('branchements de l’étape 1 (lecture du code)', () => {
  const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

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

