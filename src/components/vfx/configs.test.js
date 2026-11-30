// Réglages des ambiances (étape 0, 30/11/2026) : valeurs recopiées de l'ancien
// VfxOverlay.jsx. Ces tests figent les valeurs : un changement voulu (nouvelle pluie,
// nouvelle neige…) doit modifier le test correspondant, pas le supprimer.
import { describe, expect, test } from 'vitest'
import {
  FOG_OPACITY, FADE_IN, FADE_OUT, FIRE_FADE_IN, FIRE_FADE_OUT, RAIN_FADE_IN, RAIN_FADE_OUT,
  SNOW_FADE_IN, SNOW_FADE_OUT, UW_FADE_IN, UW_FADE_OUT, SUN_FADE_IN, SUN_FADE_OUT,
  EASE, UW_EASE_IN, fogTargetOpacity, fogRgb, rainConfig, snowConfig, sunConfig,
  underwaterConfig, fireConfig,
} from './configs'

describe('durées et courbes des fondus', () => {
  test('valeurs d’origine', () => {
    expect([FADE_IN, FADE_OUT, FIRE_FADE_IN, FIRE_FADE_OUT, RAIN_FADE_IN, RAIN_FADE_OUT,
      SNOW_FADE_IN, SNOW_FADE_OUT, UW_FADE_IN, UW_FADE_OUT, SUN_FADE_IN, SUN_FADE_OUT])
      .toEqual([6000, 7000, 2500, 3500, 3000, 4000, 10000, 12000, 5000, 6000, 14000, 10000])
    expect(EASE).toBe('cubic-bezier(0.37, 0, 0.63, 1)')
    expect(UW_EASE_IN).toBe('cubic-bezier(0.25, 0, 0.35, 1)')
  })
})

describe('brouillard', () => {
  test('opacité par mode, léger par défaut', () => {
    expect(FOG_OPACITY).toEqual({ léger: 0.18, dense: 0.55, épais: 0.75 })
    expect(fogTargetOpacity('léger')).toBe(0.18)
    expect(fogTargetOpacity('dense')).toBe(0.55)
    expect(fogTargetOpacity('épais')).toBe(0.75)
    expect(fogTargetOpacity(null)).toBe(0.18)
    expect(fogTargetOpacity('inconnu')).toBe(0.18)
  })
  test('couleur selon le thème', () => {
    expect(fogRgb(true)).toBe('255,255,255')
    expect(fogRgb(false)).toBe('40,35,30')
  })
})

describe('pluie', () => {
  test('modes', () => {
    expect(rainConfig('bruine')).toEqual({ count: 280, lenMin: 8, lenMax: 18, speedMin: 5, speedMax: 11, angleRad: 0.06, widthMin: 0.4, widthMax: 0.8, opMin: 0.13, opMax: 0.28 })
    expect(rainConfig('averse')).toEqual({ count: 360, lenMin: 14, lenMax: 30, speedMin: 11, speedMax: 20, angleRad: 0.18, widthMin: 0.5, widthMax: 1.0, opMin: 0.13, opMax: 0.28 })
    expect(rainConfig('tempête')).toEqual({ count: 500, lenMin: 22, lenMax: 55, speedMin: 22, speedMax: 40, angleRad: 0.45, widthMin: 0.6, widthMax: 1.3, opMin: 0.13, opMax: 0.28 })
    expect(rainConfig(null)).toEqual({ count: 320, lenMin: 10, lenMax: 22, speedMin: 8, speedMax: 16, angleRad: 0.18, widthMin: 0.5, widthMax: 1.0, opMin: 0.13, opMax: 0.26 })
  })
  test('chaque appel renvoie un objet neuf', () => {
    const a = rainConfig('averse'); a.count = 1
    expect(rainConfig('averse').count).toBe(360)
  })
})

describe('neige', () => {
  test('modes', () => {
    expect(snowConfig('légère')).toEqual({ count: 90, radMin: 0.8, radMax: 2.2, speedMin: 0.4, speedMax: 1.1, driftAmp: 22, driftFreq: 0.0008, opMin: 0.10, opMax: 0.28 })
    expect(snowConfig('normale')).toEqual({ count: 180, radMin: 1.0, radMax: 3.0, speedMin: 0.6, speedMax: 1.8, driftAmp: 35, driftFreq: 0.0012, opMin: 0.12, opMax: 0.32 })
    expect(snowConfig('blizzard')).toEqual({ count: 340, radMin: 0.8, radMax: 3.5, speedMin: 1.2, speedMax: 3.5, driftAmp: 70, driftFreq: 0.0022, opMin: 0.14, opMax: 0.38 })
    expect(snowConfig(undefined)).toEqual({ count: 140, radMin: 1.0, radMax: 2.8, speedMin: 0.5, speedMax: 1.5, driftAmp: 30, driftFreq: 0.001, opMin: 0.12, opMax: 0.30 })
  })
  test('chaque appel renvoie un objet neuf', () => {
    const a = snowConfig('blizzard'); a.count = 1
    expect(snowConfig('blizzard').count).toBe(340)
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
