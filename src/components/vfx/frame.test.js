// Calculs de cadre (étape 1 des effets, 30/11/2026).
import { describe, expect, test } from 'vitest'
import {
  parseTranslateY, settledRect, toFrameRect, displayScale, capDpr, canvasPixels,
  blendModeFor, isVfxDebug, rectIn,
} from './frame'

describe('parseTranslateY', () => {
  test('matrix, matrix3d, none, valeur illisible', () => {
    expect(parseTranslateY('matrix(1, 0, 0, 1, 0, -240.5)')).toBe(-240.5)
    expect(parseTranslateY('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -120, 0, 1)')).toBe(-120)
    expect(parseTranslateY('none')).toBe(0)
    expect(parseTranslateY('')).toBe(0)
    expect(parseTranslateY(undefined)).toBe(0)
    expect(parseTranslateY('translateY(10px)')).toBe(0)
    expect(parseTranslateY('matrix(1, 0, 0, 1, 0, abc)')).toBe(0)
  })
})

describe('settledRect : place finale du texte après le défilement', () => {
  const r = { left: 20, top: 500, width: 300, height: 80 }
  test('défilement en cours vers le haut', () => {
    // fil à -100 px, visé -300 px : le texte montera encore de 200 px
    expect(settledRect(r, -100, -300)).toEqual({ left: 20, top: 300, width: 300, height: 80 })
  })
  test('défilement fini : rien ne bouge', () => {
    expect(settledRect(r, -300, -300)).toEqual(r)
  })
  test('aperçu réduit (0,792) : l’écart est réduit lui aussi', () => {
    expect(settledRect(r, 0, -100, 0.5).top).toBe(450)
  })
  test('pas de rectangle : rien', () => {
    expect(settledRect(null, 0, 0)).toBeNull()
  })
})

describe('toFrameRect / displayScale / rectIn', () => {
  test('repère du cadre, sans réduction', () => {
    expect(toFrameRect({ left: 50, top: 70, width: 100, height: 20 }, { left: 10, top: 20 }))
      .toEqual({ x: 40, y: 50, width: 100, height: 20 })
  })
  test('repère du cadre, aperçu réduit à 0,792', () => {
    const r = toFrameRect({ left: 10 + 79.2, top: 0, width: 158.4, height: 39.6 }, { left: 10, top: 0 }, 0.792)
    expect(r.x).toBeCloseTo(100, 9)
    expect(r.width).toBeCloseTo(200, 9)
    expect(r.height).toBeCloseTo(50, 9)
  })
  test('réduction nulle ou négative : ignorée ; manque un rectangle : rien', () => {
    expect(toFrameRect({ left: 5, top: 5, width: 1, height: 1 }, { left: 0, top: 0 }, 0).x).toBe(5)
    expect(toFrameRect(null, { left: 0, top: 0 })).toBeNull()
    expect(toFrameRect({ left: 0, top: 0, width: 1, height: 1 }, null)).toBeNull()
  })
  test('displayScale', () => {
    expect(displayScale(308.88, 390)).toBeCloseTo(0.792, 9)
    expect(displayScale(390, 390)).toBe(1)
    expect(displayScale(0, 390)).toBe(1)
    expect(displayScale(100, 0)).toBe(1)
  })
  test('rectIn : élément réduit (faux élément)', () => {
    const el = { offsetWidth: 390, getBoundingClientRect: () => ({ left: 100, top: 50, width: 308.88 }) }
    const r = rectIn(el, { left: 100 + 79.2, top: 50 + 158.4, width: 79.2, height: 39.6 })
    expect(r.x).toBeCloseTo(100, 6)
    expect(r.y).toBeCloseTo(200, 6)
    expect(r.width).toBeCloseTo(100, 6)
    expect(rectIn(null, { left: 0, top: 0, width: 1, height: 1 })).toBeNull()
    expect(rectIn(el, null)).toBeNull()
  })
})

describe('netteté des toiles', () => {
  test('densité plafonnée à 2, valeurs absurdes = 1', () => {
    expect(capDpr(2.625)).toBe(2)   // Pixel 8 Pro
    expect(capDpr(3)).toBe(2)
    expect(capDpr(1.5)).toBe(1.5)
    expect(capDpr(1)).toBe(1)
    expect(capDpr(3, 1.5)).toBe(1.5)
    expect(capDpr(undefined)).toBe(1)
    expect(capDpr(0)).toBe(1)
    expect(capDpr(NaN)).toBe(1)
  })
  test('pixels de la toile', () => {
    expect(canvasPixels(412, 915, 2)).toEqual({ width: 824, height: 1830 })
    expect(canvasPixels(412.4, 915.6, 1)).toEqual({ width: 412, height: 916 })
    expect(canvasPixels(0, 0, 2)).toEqual({ width: 1, height: 1 })
  })
})

describe('mélange et cadre de contrôle', () => {
  test('écran en sombre, produit en clair', () => {
    expect(blendModeFor(true)).toBe('screen')
    expect(blendModeFor(false)).toBe('multiply')
  })
  test('?vfx-debug seulement', () => {
    expect(isVfxDebug('?vfx-debug')).toBe(true)
    expect(isVfxDebug('?a=1&vfx-debug=1')).toBe(true)
    expect(isVfxDebug('?vfx-debugx')).toBe(false)
    expect(isVfxDebug('')).toBe(false)
    expect(isVfxDebug(undefined)).toBe(false)
  })
})
