// Thème vu par les ambiances (étape 0, 30/11/2026) : comportement d'origine figé.
import { afterEach, describe, expect, test, vi } from 'vitest'
import { getIsDark, isDarkFromSettings } from './useVfxIsDark'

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

