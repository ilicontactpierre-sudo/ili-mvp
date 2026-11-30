// Thème vu par les ambiances (étape 0, 30/11/2026) : comportement d'origine figé.
import { afterEach, describe, expect, test, vi } from 'vitest'
import { getIsDark, isDarkFromSettings } from './useVfxIsDark'
import { lcg } from './lcg'

const store = (v) => vi.stubGlobal('localStorage', { getItem: () => v })
afterEach(() => { vi.unstubAllGlobals() })

describe('getIsDark (au chargement)', () => {
  test('sombre par défaut, clair seulement si isDark vaut false', () => {
    store(null); expect(getIsDark()).toBe(true)
    store('{"isDark":true}'); expect(getIsDark()).toBe(true)
    store('{"isDark":false}'); expect(getIsDark()).toBe(false)
    // Comportement d'origine, gardé : Toutdoux enregistré n'est pas lu au chargement.
    store('{"isToutdoux":true}'); expect(getIsDark()).toBe(true)
  })
  test('stockage illisible ou absent : sombre', () => {
    store('pas du json'); expect(getIsDark()).toBe(true)
    vi.stubGlobal('localStorage', undefined); expect(getIsDark()).toBe(true)
  })
})

describe('isDarkFromSettings (événement ili:settings)', () => {
  test('Synthwave sombre, Toutdoux clair, sinon isDark', () => {
    store('{}')
    expect(isDarkFromSettings({ isSynthwave: true, isDark: false })).toBe(true)
    expect(isDarkFromSettings({ isToutdoux: true, isDark: true })).toBe(false)
    expect(isDarkFromSettings({ isDark: false })).toBe(false)
    expect(isDarkFromSettings({ isDark: true })).toBe(true)
  })
  test('isDark absent : relu dans le stockage', () => {
    store('{"isDark":false}'); expect(isDarkFromSettings({})).toBe(false)
    store('{}'); expect(isDarkFromSettings(undefined)).toBe(true)
  })
})

describe('lcg (hasard reproductible)', () => {
  test('même graine, même suite ; valeurs entre 0 et 1', () => {
    const a = lcg(7919 + 1), b = lcg(7919 + 1)
    const sa = Array.from({ length: 50 }, a), sb = Array.from({ length: 50 }, b)
    expect(sa).toEqual(sb)
    for (const v of sa) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
  })
  test('premières valeurs d’origine (graine 1)', () => {
    const r = lcg(1)
    // s = 1664525 * 1 + 1013904223 = 1015568748 ; puis suite du même calcul.
    expect(r()).toBeCloseTo(1015568748 / 0xffffffff, 15)
    expect(r()).toBeCloseTo((((Math.imul(1664525, 1015568748) + 1013904223) | 0) >>> 0) / 0xffffffff, 15)
  })
})
