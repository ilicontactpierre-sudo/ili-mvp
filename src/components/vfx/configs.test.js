// Réglages des ambiances (étape 0, 30/11/2026) : valeurs recopiées de l'ancien
// VfxOverlay.jsx ; pluie et neige reprises du laboratoire à l'étape 2. Ces tests figent les valeurs : un changement voulu (nouvelle pluie,
// nouvelle neige…) doit modifier le test correspondant, pas le supprimer.
import { describe, expect, test } from 'vitest'
import {
  FADE_IN, FADE_OUT, FIRE_FADE_IN, FIRE_FADE_OUT, RAIN_FADE_IN, RAIN_FADE_OUT,
  SNOW_FADE_IN, SNOW_FADE_OUT, UW_FADE_IN, UW_FADE_OUT, SUN_FADE_IN, SUN_FADE_OUT,
  EASE, UW_EASE_IN, fogConfig, fogColor, fogOpacity, FOG_LIGHT_RGB, FOG_LIGHT_THICKNESS, fogFallbackConfig, fogFallbackRgb, FOG_PARAMS, FOG_GRID,
  FOG_JACOBI, FOG_JACOBI_MOINS, FOG_MOINS, rainConfig, snowConfig, sunConfig,
  RAIN_LAYERS, SNOW_LAYERS, rainRgb, snowRgb, MOINS_PART,
  underwaterConfig, fireConfig,
} from './configs'

describe('durées et courbes des fondus', () => {
  test('valeurs d’origine', () => {
    expect([FADE_IN, FADE_OUT, FIRE_FADE_IN, FIRE_FADE_OUT, RAIN_FADE_IN, RAIN_FADE_OUT,
      SNOW_FADE_IN, SNOW_FADE_OUT, UW_FADE_IN, UW_FADE_OUT, SUN_FADE_IN, SUN_FADE_OUT])
      .toEqual([6000, 7000, 2500, 3500, 1200, 4000, 7000, 9000, 5000, 6000, 14000, 10000])
    expect(EASE).toBe('cubic-bezier(0.37, 0, 0.63, 1)')
    expect(UW_EASE_IN).toBe('cubic-bezier(0.25, 0, 0.35, 1)')
  })
})

describe('brouillard (laboratoire, étape 3)', () => {
  test('densité et opacité par mode, léger par défaut', () => {
    expect(fogConfig('léger')).toEqual({ dens: 0.55, op: 0.62 })
    expect(fogConfig('dense')).toEqual({ dens: 0.8, op: 0.8 })
    expect(fogConfig('épais')).toEqual({ dens: 1.05, op: 0.92 })
    expect(fogConfig(null)).toEqual(fogConfig('léger'))
    expect(fogConfig('inconnu')).toEqual(fogConfig('léger'))
    const a = fogConfig('dense'); a.op = 0
    expect(fogConfig('dense').op).toBe(0.8) // objet neuf à chaque appel
  })
  test('réglages de la simulation (curseurs du labo)', () => {
    expect(FOG_PARAMS).toEqual({ damp: 0.8, curl: 18, force: 1, cut: 0.3, relax: 0.22, amb: 1, slow: 0.18, chase: 1.6 })
    expect(FOG_GRID).toEqual({ air: 64, mist: 168 })
    expect([FOG_JACOBI, FOG_JACOBI_MOINS]).toEqual([18, 10])
    expect(FOG_MOINS).toEqual({ amb: 0.4, curl: 0.4, chase: 0.3, gesture: 0.3 })
  })
  test('couleur selon le thème', () => {
    expect(fogColor(true)).toEqual([0.8, 0.83, 0.86])
    expect(fogColor(false)).toEqual([0.42, 0.45, 0.49]) // étape 3 bis (choix D)
    expect(FOG_LIGHT_RGB).toEqual([0.42, 0.45, 0.49])
    fogColor(false)[0] = 1
    expect(FOG_LIGHT_RGB[0]).toBe(0.42) // copie à chaque appel
  })
  test('épaisseur : inchangée en sombre, × 1,5 en clair, jamais au-delà de 1', () => {
    expect(FOG_LIGHT_THICKNESS).toBe(1.5)
    expect(fogOpacity(0.62, true)).toBe(0.62)
    expect(fogOpacity(0.62, false)).toBeCloseTo(0.93, 9)
    expect(fogOpacity(0.8, false)).toBe(1)
    expect(fogOpacity(0.92, false)).toBe(1)
  })
  test('secours : nappes du labo', () => {
    expect(fogFallbackConfig('léger')).toEqual({ L: 2, op: 0.55, veil: 0 })
    expect(fogFallbackConfig('dense')).toEqual({ L: 3, op: 0.8, veil: 0.1 })
    expect(fogFallbackConfig('épais')).toEqual({ L: 3, op: 0.95, veil: 0.28 })
    expect(fogFallbackConfig('x')).toEqual(fogFallbackConfig('léger'))
    expect(fogFallbackRgb(true)).toEqual([214, 220, 226])
    expect(fogFallbackRgb(false)).toEqual([107, 115, 125]) // étape 3 ter : choix D (avant : 150 / 158 / 166)
  })
})

describe('pluie (laboratoire, étape 2)', () => {
  test('modes', () => {
    expect(rainConfig('bruine')).toEqual({ n: 240, sp: [6, 10], len: [9, 17], ang: 0.07, gust: 0.05, splash: false, light: false })
    expect(rainConfig('averse')).toEqual({ n: 420, sp: [12, 20], len: [16, 32], ang: 0.15, gust: 0.09, splash: true, light: false })
    expect(rainConfig('tempête')).toEqual({ n: 620, sp: [21, 36], len: [26, 58], ang: 0.34, gust: 0.2, splash: true, light: true })
    expect(rainConfig(null)).toEqual(rainConfig('averse'))
    expect(rainConfig('inconnu')).toEqual(rainConfig('averse'))
  })
  test('plans, couleurs, Moins d’effets', () => {
    expect(RAIN_LAYERS).toEqual([{ a: 0.13, w: 0.6, k: 0.55 }, { a: 0.22, w: 0.9, k: 0.8 }, { a: 0.34, w: 1.35, k: 1.1 }])
    expect(rainRgb(true)).toBe('205,218,240')
    expect(rainRgb(false)).toBe('70,90,125')
    expect(MOINS_PART).toBe(0.4)
  })
  test('chaque appel renvoie un objet neuf', () => {
    const a = rainConfig('averse'); a.n = 1; a.sp[0] = 0
    expect(rainConfig('averse').n).toBe(420)
    expect(rainConfig('averse').sp[0]).toBe(12)
  })
})

describe('neige (laboratoire, étape 2)', () => {
  test('modes', () => {
    expect(snowConfig('légère')).toEqual({ n: 110, sp: [0.35, 0.8], sz: [1.6, 4.4], wind: 0.12, gust: 0.25, bokeh: 3 })
    expect(snowConfig('normale')).toEqual({ n: 210, sp: [0.5, 1.25], sz: [1.6, 5], wind: 0.25, gust: 0.45, bokeh: 6 })
    expect(snowConfig('blizzard')).toEqual({ n: 460, sp: [1.3, 3.2], sz: [1.4, 4.6], wind: 2.4, gust: 1.7, bokeh: 5 })
    expect(snowConfig(undefined)).toEqual(snowConfig('normale'))
  })
  test('plans et couleurs', () => {
    expect(SNOW_LAYERS).toEqual([{ a: 0.35, k: 0.55 }, { a: 0.6, k: 0.8 }, { a: 0.85, k: 1.15 }])
    expect(snowRgb(true)).toBe('238,243,252')
    expect(snowRgb(false)).toBe('115,130,158')
  })
  test('chaque appel renvoie un objet neuf', () => {
    const a = snowConfig('blizzard'); a.n = 1; a.sz[1] = 0
    expect(snowConfig('blizzard').n).toBe(460)
    expect(snowConfig('blizzard').sz[1]).toBe(4.6)
  })
})

describe('soleil', () => {
  test('modes', () => {
    expect(sunConfig('aube')).toEqual({ xCenter: 0.14, yBase: 0.72, arcH: 0.12, cycleDur: 160000, diskRGB: [255, 175, 80], coronaRGB: [255, 140, 40], diskAlpha: 0.95, diskRadius: 32 })
    expect(sunConfig('zénith')).toEqual({ xCenter: 0.50, yBase: 0.18, arcH: 0.10, cycleDur: 200000, diskRGB: [255, 248, 200], coronaRGB: [255, 230, 140], diskAlpha: 0.98, diskRadius: 28 })
    expect(sunConfig('crépuscule')).toEqual({ xCenter: 0.86, yBase: 0.68, arcH: 0.10, cycleDur: 160000, diskRGB: [255, 110, 50], coronaRGB: [255, 80, 20], diskAlpha: 0.95, diskRadius: 36 })
    expect(sunConfig(null)).toEqual({ xCenter: 0.50, yBase: 0.30, arcH: 0.15, cycleDur: 180000, diskRGB: [255, 220, 120], coronaRGB: [255, 200, 80], diskAlpha: 0.95, diskRadius: 30 })
  })
  test('les couleurs sont des copies', () => {
    sunConfig('aube').diskRGB[0] = 0
    expect(sunConfig('aube').diskRGB[0]).toBe(255)
  })
})

describe('sous l’eau', () => {
  test('thème sombre', () => {
    expect(underwaterConfig('surface', true)).toEqual({ filterStr: 'hue-rotate(160deg) saturate(1.4) brightness(0.88) sepia(0.18)', overlayOp: 0.04, causticOp: 0.13, causticColor: '80,180,200', dispScale: 12 })
    expect(underwaterConfig('profond', true)).toEqual({ filterStr: 'hue-rotate(185deg) saturate(1.8) brightness(0.72) sepia(0.35)', overlayOp: 0.10, causticColor: '50,140,170', causticOp: 0.22, dispScale: 18 })
    expect(underwaterConfig('abyssal', true)).toEqual({ filterStr: 'hue-rotate(210deg) saturate(2.2) brightness(0.48) sepia(0.60)', overlayOp: 0.20, causticColor: '20,80,120', causticOp: 0.10, dispScale: 26 })
  })
  test('thème clair', () => {
    expect(underwaterConfig('surface', false)).toEqual({ filterStr: 'hue-rotate(155deg) saturate(1.6) brightness(0.92) sepia(0.12)', overlayOp: 0.04, causticOp: 0.13, causticColor: '40,140,180', dispScale: 12 })
    expect(underwaterConfig('profond', false)).toEqual({ filterStr: 'hue-rotate(180deg) saturate(2.0) brightness(0.78) sepia(0.28)', overlayOp: 0.10, causticColor: '20,100,150', causticOp: 0.22, dispScale: 18 })
    expect(underwaterConfig('abyssal', false)).toEqual({ filterStr: 'hue-rotate(205deg) saturate(2.4) brightness(0.55) sepia(0.55)', overlayOp: 0.20, causticColor: '10,50,90', causticOp: 0.10, dispScale: 26 })
  })
  test('mode inconnu : même réglage dans les deux thèmes', () => {
    const d = { filterStr: 'hue-rotate(160deg) saturate(1.4) brightness(0.88)', overlayOp: 0.06, causticColor: '60,160,190', causticOp: 0.14, dispScale: 14 }
    expect(underwaterConfig(null, true)).toEqual(d)
    expect(underwaterConfig('inconnu', false)).toEqual(d)
  })
})

describe('feu', () => {
  test('intensités par mode, bougie par défaut', () => {
    const pick = (c) => [c.mode, c.baseIntensity, c.topIntensity]
    expect(pick(fireConfig('bougie', true))).toEqual(['bougie', 0.32, 0])
    expect(pick(fireConfig('brasier', true))).toEqual(['brasier', 0.80, 0.45])
    expect(pick(fireConfig('inferno', true))).toEqual(['inferno', 1.0, 0.75])
    expect(pick(fireConfig(null, true))).toEqual(['bougie', 0.32, 0])
    expect(pick(fireConfig('', true))).toEqual(['bougie', 0.32, 0])
  })
  test('couleurs selon le thème', () => {
    const pick = (c) => [c.fa, c.fb2, c.fc2]
    expect(pick(fireConfig('brasier', true))).toEqual(['210,100,5', '230,140,10', '255,80,0'])
    expect(pick(fireConfig('brasier', false))).toEqual(['160,70,0', '180,100,0', '200,40,0'])
  })
})
