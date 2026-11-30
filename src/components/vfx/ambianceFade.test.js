// Fondu d'entrée / sortie des ambiances (étape 0, 30/11/2026).
import { afterEach, describe, expect, test, vi } from 'vitest'
import { fadeInLayer, fadeOutLayer } from './ambianceFade'

// Faux élément : note l'ordre des opérations (le calcul forcé de la page doit avoir
// lieu APRÈS l'affichage et AVANT la transition, sinon le fondu d'entrée ne joue pas).
function fakeEl() {
  const order = []
  const style = new Proxy({}, {
    set(t, k, v) { order.push(`${String(k)}=${v}`); t[k] = v; return true },
  })
  return { style, order, get offsetHeight() { order.push('layout'); return 0 } }
}

afterEach(() => { vi.useRealTimers() })

describe('fadeInLayer', () => {
  test('affiche, force le calcul, puis lance la transition', () => {
    const el = fakeEl()
    fadeInLayer(el, 3000, 'cubic-bezier(0.37, 0, 0.63, 1)')
    expect(el.order).toEqual([
      'display=block', 'layout',
      'transition=opacity 3000ms cubic-bezier(0.37, 0, 0.63, 1)', 'opacity=1',
    ])
  })
  test('opacité visée donnée en nombre, écrite en texte', () => {
    const el = fakeEl()
    fadeInLayer(el, 6000, 'e', 0.55)
    expect(el.style.opacity).toBe('0.55')
  })
})

describe('fadeOutLayer', () => {
  test('transition vers 0, masquage après la durée + 100 ms', () => {
    vi.useFakeTimers()
    const el = fakeEl()
    const onHidden = vi.fn()
    fadeOutLayer(el, 4000, 'x', onHidden)
    expect(el.order).toEqual(['transition=opacity 4000ms x', 'opacity=0'])
    vi.advanceTimersByTime(4099)
    expect(el.style.display).toBeUndefined()
    expect(onHidden).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(el.style.display).toBe('none')
    expect(onHidden).toHaveBeenCalledTimes(1)
  })
  test('ne masque pas un calque rallumé entre-temps', () => {
    vi.useFakeTimers()
    const el = fakeEl()
    const onHidden = vi.fn()
    fadeOutLayer(el, 1000, 'x', onHidden)
    el.style.opacity = '1'
    vi.advanceTimersByTime(2000)
    expect(el.style.display).toBeUndefined()
    expect(onHidden).not.toHaveBeenCalled()
  })
  test('le minuteur renvoyé peut être annulé', () => {
    vi.useFakeTimers()
    const el = fakeEl()
    const t = fadeOutLayer(el, 1000, 'x')
    clearTimeout(t)
    vi.advanceTimersByTime(2000)
    expect(el.style.display).toBeUndefined()
  })
  test('sans onHidden : masque quand même', () => {
    vi.useFakeTimers()
    const el = fakeEl()
    fadeOutLayer(el, 10, 'x')
    vi.advanceTimersByTime(110)
    expect(el.style.display).toBe('none')
  })
})
