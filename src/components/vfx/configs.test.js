// Réglages des ambiances (étape 0, 30/11/2026) : valeurs recopiées de l'ancien
// VfxOverlay.jsx ; pluie et neige reprises du laboratoire à l'étape 2. Ces tests figent les valeurs : un changement voulu (nouvelle pluie,
// nouvelle neige…) doit modifier le test correspondant, pas le supprimer.
import { describe, expect, test } from 'vitest'
import {
  FADE_IN, FADE_OUT, FIRE_FADE_IN, FIRE_FADE_OUT, RAIN_FADE_IN, RAIN_FADE_OUT,
  SNOW_FADE_IN, SNOW_FADE_OUT, UW_FADE_IN, UW_FADE_OUT, SUN_FADE_IN, SUN_FADE_OUT,
  EASE, UW_EASE_IN, fogConfig, fogColor, fogOpacity, FOG_LIGHT_RGB, FOG_LIGHT_THICKNESS, fogFallbackConfig, fogFallbackRgb, FOG_PARAMS, FOG_GRID,
  FOG_JACOBI, FOG_JACOBI_MOINS, FOG_MOINS, rainConfig, snowConfig, sunConfig, SUN_LIGHT_K, SUN_LIGHT_DUST, SUN_MOINS, SUN_CLOUD_GLOW, SUN_GUST, SUN_QUALITY, sunGustEnvelope,
  RAIN_LAYERS, SNOW_LAYERS, rainRgb, snowRgb, MOINS_PART,
  underwaterConfig, UW_MOINS, fireConfig, FIRE_MODES, FIRE_PARAMS, FIRE_MOINS, EMBERS_MODES, EMBERS_FADE, embersColors,
} from './configs'

describe('durées et courbes des fondus', () => {
  test('valeurs d’origine', () => {
    expect([FADE_IN, FADE_OUT, FIRE_FADE_IN, FIRE_FADE_OUT, RAIN_FADE_IN, RAIN_FADE_OUT,
      SNOW_FADE_IN, SNOW_FADE_OUT, UW_FADE_IN, UW_FADE_OUT, SUN_FADE_IN, SUN_FADE_OUT])
      .toEqual([6000, 7000, 3000, 4000, 1200, 4000, 7000, 9000, 4000, 5000, 5000, 6000]) // soleil : labo (étape 6)
    expect(EMBERS_FADE).toBe(3000) // feu (étape 5, labo) : les braises s'éteignent en 3 s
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

describe('soleil (laboratoire, étape 6)', () => {
  test('modes du labo en sombre ; en clair, couleurs dorées (choix C de Pierre, 07/12)', () => {
    expect(sunConfig('aube', true)).toEqual({ x: 0.1, y: 0.84, r: 34, ray: 0.55, nRay: 8, dust: 46, wash: 0.3, core: '255,214,160', hal: '255,150,70', sky: '255,120,70', mode: 'aube' })
    expect(sunConfig('aube', false)).toEqual({ x: 0.1, y: 0.84, r: 34, ray: 0.55, nRay: 8, dust: 46, wash: 0.3, core: '255,196,110', hal: '255,176,78', sky: '255,192,118', mode: 'aube' })
    expect(sunConfig('zénith', true)).toEqual({ x: 0.6, y: -0.05, r: 30, ray: 0.42, nRay: 9, dust: 60, wash: 0.2, core: '255,250,228', hal: '255,226,150', sky: '255,232,180', mode: 'zénith' })
    expect(sunConfig('zénith', false)).toEqual({ x: 0.6, y: -0.05, r: 30, ray: 0.42, nRay: 9, dust: 60, wash: 0.2, core: '255,228,140', hal: '255,212,108', sky: '255,224,140', mode: 'zénith' })
    expect(sunConfig('crépuscule', true)).toEqual({ x: 0.9, y: 0.8, r: 40, ray: 0.6, nRay: 7, dust: 40, wash: 0.34, core: '255,170,110', hal: '255,112,60', sky: '170,70,100', mode: 'crépuscule' })
    expect(sunConfig('crépuscule', false)).toEqual({ x: 0.9, y: 0.8, r: 40, ray: 0.6, nRay: 7, dust: 40, wash: 0.34, core: '255,164,84', hal: '250,142,60', sky: '245,162,108', mode: 'crépuscule' })
  })
  test('mode inconnu : zénith ; sombre par défaut', () => {
    expect(sunConfig(null)).toEqual(sunConfig('zénith', true))
    expect(sunConfig('inconnu', false)).toEqual(sunConfig('zénith', false))
  })
  test('thème clair (choix C) ; « Moins d’effets » ; qualité automatique', () => {
    expect(SUN_LIGHT_K).toBe(1)
    expect(SUN_LIGHT_DUST).toBe(0.75)
    expect(SUN_QUALITY).toEqual({ warmupMs: 3000, windows: 2 })
    expect(SUN_MOINS).toEqual({ speed: 0.5, rays: 0.6, part: 0.25, intensity: 0.4 })
    // retouches après l'essai de Pierre sur le Pixel (07/12)
    expect(SUN_CLOUD_GLOW).toBe(0.73)
    expect(SUN_GUST).toEqual({ radius: 1.5, glint: 0.9, fade: 0.8, attack: 0.06, force: 0.2, push: 0.25 })
  })
  test('tourbillon : part tout de suite (retouche du 07/12, ~0,7 s de retard sur le Pixel), même force maximale', () => {
    expect(sunGustEnvelope(0)).toBe(0)
    expect(sunGustEnvelope(1)).toBe(0)
    let max = 0, at = 0
    for (let u = 0; u < 1; u += 1e-4) { const v = sunGustEnvelope(u); if (v > max) { max = v; at = u } }
    expect(max).toBeCloseTo(1, 4)
    expect(at).toBeLessThan(0.15)                    // maximum vers 13 % de la durée (avant : 50 %)
    expect(sunGustEnvelope(0.05 / 2.5)).toBeGreaterThan(0.25)   // 50 ms d'un tourbillon de 2,5 s
    expect(sunGustEnvelope(0.1 / 1.6)).toBeGreaterThan(0.6)     // 100 ms d'un tourbillon de 1,6 s
  })
  test('chaque appel renvoie un objet neuf', () => {
    sunConfig('aube').x = 9
    expect(sunConfig('aube').x).toBe(0.1)
  })
})

describe('sous l’eau (laboratoire, étape 4)', () => {
  test('couleurs et réglages du labo, par mode et par thème', () => {
    expect(underwaterConfig('surface', true)).toEqual({ top: [0.08, 0.16, 0.19], deep: [0.025, 0.06, 0.08], light: [0.42, 0.58, 0.6], caus: 0.32, rays: 0.22, snow: 34, glow: false, amp: 18, abyss: false })
    expect(underwaterConfig('profond', false)).toEqual({ top: [0.72, 0.74, 0.75], deep: [0.5, 0.54, 0.57], light: [0.9, 0.9, 0.88], caus: 0.3, rays: 0.2, snow: 40, glow: false, amp: 21, abyss: false })
    expect(underwaterConfig('abyssal', true)).toEqual({ top: [0.035, 0.075, 0.13], deep: [0.005, 0.015, 0.04], light: [0.2, 0.35, 0.42], caus: 0, rays: 0.06, snow: 70, glow: true, amp: 24, abyss: true })
    expect(underwaterConfig('abyssal', false)).toMatchObject({ top: [0.56, 0.59, 0.61], snow: 50, rays: 0.1 })
    expect(underwaterConfig('surface', false)).toMatchObject({ top: [0.85, 0.86, 0.85], caus: 0.45 })
    expect(underwaterConfig('profond', true)).toMatchObject({ deep: [0.01, 0.035, 0.065], snow: 54 })
  })
  test('mode inconnu : profond ; objet neuf à chaque appel', () => {
    expect(underwaterConfig(null, true)).toEqual(underwaterConfig('profond', true))
    expect(underwaterConfig('inconnu', false)).toEqual(underwaterConfig('profond', false))
    const a = underwaterConfig('surface', true); a.top[0] = 9
    expect(underwaterConfig('surface', true).top[0]).toBe(0.08)
  })
  test('« Moins d’effets » (labo)', () => {
    expect(UW_MOINS).toEqual({ speed: 0.5, part: 0.25, amp: 0.3 })
  })
})

describe('feu fluide (laboratoire, étape 5)', () => {
  test('réglages par mode (labo), bougie par défaut ; objet neuf à chaque appel', () => {
    expect(FIRE_MODES).toEqual({
      bougie:  { heat: 0.9,  buoy: 0.4,  fire: [0.025, 3, 0.07, 1.7], glow: 0.55, pool: 1, burst: [9000, 18000, 0.5] },
      brasier: { heat: 0.75, buoy: 0.46, fire: [0.03, 9, 0, 2.1],     glow: 0.3,  pool: 0, burst: [4000, 10000, 1.6] },
      inferno: { heat: 0.8,  buoy: 0.54, fire: [0.04, 7.5, 0, 1.75],  glow: 0.45, pool: 0, burst: [2500, 7000, 1.7] },
    })
    expect(fireConfig('inferno')).toEqual({ mode: 'inferno', ...FIRE_MODES.inferno })
    for (const m of [null, '', 'inconnu', undefined]) expect(fireConfig(m)).toEqual({ mode: 'bougie', ...FIRE_MODES.bougie })
    const a = fireConfig('brasier'); a.heat = 0
    expect(fireConfig('brasier').heat).toBe(0.75)
  })
  test('simulation et « Moins d’effets » (labo)', () => {
    expect(FIRE_PARAMS).toEqual({ damp: 0.8, curl: 18 * 0.7, amb: 0.35 })
    expect(FIRE_MOINS).toEqual({ amb: 0.4, curl: 0.4, flick: 0.25, part: 0.25, speed: 0.5 })
  })
  test('braises par mode et couleurs selon le thème (labo)', () => {
    expect(EMBERS_MODES).toEqual({
      bougie:  { emb: 8,   bok: 1,  h: 0.03, dust: 24,  fx: 0.5 },
      brasier: { emb: 100, bok: 8,  h: 0.12, dust: 110, fx: 0.3 },
      inferno: { emb: 180, bok: 14, h: 0.25, dust: 170, fx: 0.3 },
    })
    expect(embersColors(true)).toEqual({ lines: ['255,206,130', '255,140,60', '220,80,30'], maxA: 0.9, bok: '255,170,90', dustA: '255,190,110', dustB: '255,150,80', bokA: 0.16, dustK: 0.75 })
    expect(embersColors(false)).toEqual({ lines: ['190,70,15', '190,70,15', '170,60,15'], maxA: 0.6, bok: '220,110,40', dustA: '190,80,20', dustB: '170,60,15', bokA: 0.1, dustK: 0.5 })
  })
})
