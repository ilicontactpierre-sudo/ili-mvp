// Geste au changement de segment, qualité automatique, bande « texte protégé » (étape 2).
import { describe, expect, test } from 'vitest'
import { gestureForce, gestureOver, makeGesture, textBoxFromRect } from './gesture'
import { createQualityGovernor } from './quality'
import { BAND_INSET, applyTextBand, textBand } from './textBand'

const seq = (...v) => { let i = 0; return () => v[i++ % v.length] }

describe('geste', () => {
  const box = textBoxFromRect({ x: 30, y: 300, width: 340, height: 60 })
  test('boîte du texte', () => {
    expect(box).toEqual({ cx: 200, hw: 170, cy: 330, hh: 30 })
    expect(textBoxFromRect(null)).toBeNull()
  })
  test('1 à 2 bouffées pour une phrase courte, jusqu’à 3 pour une longue', () => {
    expect(makeGesture(box, 30, -1, 0, seq(0.99)).length).toBe(2)
    expect(makeGesture(box, 30, -1, 0, seq(0)).length).toBe(1)
    expect(makeGesture(box, 200, -1, 0, seq(0.99)).length).toBe(3)
  })
  test('valeurs tirées (hasard fixé à 0,5) : au centre du texte, un peu au-dessus quand on avance', () => {
    const [p] = makeGesture(box, 55, -1, 1000, seq(0.5))
    expect(p.x).toBeCloseTo(200, 9)
    expect(p.y).toBeCloseTo(320, 9)
    expect(p.r).toBeCloseTo(85, 9)
    expect(p.sw).toBeCloseTo(0.6, 9)
    expect(p.a).toBeCloseTo(0.33, 9)
    expect(p.t0).toBeCloseTo(1110, 9)
    expect(p.dur).toBeCloseTo(570, 9)
    expect(makeGesture(box, 55, 1, 0, seq(0.5))[0].y).toBeCloseTo(340, 9)
  })
  test('phrase longue : geste plus ample et plus lent', () => {
    const court = makeGesture(box, 20, -1, 0, seq(0.5))[0], long = makeGesture(box, 200, -1, 0, seq(0.5))[0]
    expect(long.r).toBeGreaterThan(court.r)
    expect(long.dur).toBeGreaterThan(court.dur)
    expect(makeGesture(null, 20, -1, 0)).toBeNull()
  })
  test('force : nulle avant, après, et loin ; non nulle au milieu, près du centre', () => {
    const g = [{ x: 100, y: 100, r: 50, sw: 0.5, a: 0.3, t0: 0, dur: 1000 }]
    expect(gestureForce(g, -1, 110, 100)).toEqual([0, 0])
    expect(gestureForce(g, 1000, 110, 100)).toEqual([0, 0])
    expect(gestureForce(g, 500, 100 + 101, 100)).toEqual([0, 0])
    const [fx, fy] = gestureForce(g, 500, 120, 100)
    expect(Math.hypot(fx, fy)).toBeGreaterThan(0.05)
    expect(gestureForce(null, 0, 0, 0)).toEqual([0, 0])
  })
  test('force : vers l’extérieur sans tourbillon, tournante avec', () => {
    const out = [{ x: 0, y: 0, r: 50, sw: 0, a: 1, t0: 0, dur: 1000 }]
    const [fx, fy] = gestureForce(out, 500, 20, 0)
    expect(fx).toBeGreaterThan(0)
    expect(Math.abs(fy)).toBeLessThan(1e-12)
    const turn = [{ x: 0, y: 0, r: 50, sw: 1, a: 1, t0: 0, dur: 1000 }]
    const [tx, ty] = gestureForce(turn, 500, 20, 0)
    expect(Math.abs(tx)).toBeLessThan(1e-12)
    expect(ty).toBeGreaterThan(0)
  })
  test('geste fini', () => {
    const g = [{ t0: 0, dur: 100 }, { t0: 50, dur: 100 }]
    expect(gestureOver(g, 120)).toBe(false)
    expect(gestureOver(g, 150)).toBe(true)
    expect(gestureOver(null, 0)).toBe(true)
  })
})

describe('qualité automatique', () => {
  test('rien avant 1,5 s ; images rapides : rien ne change', () => {
    const box = { dpr: 2, cap: 2, thin: false }; let refits = 0
    const gov = createQualityGovernor(box, () => { refits++; box.dpr = box.cap })
    for (let t = 16; t <= 3000; t += 16) gov(t, 16)
    expect([box.dpr, box.thin, refits]).toEqual([2, false, 0])
  })
  test('images lentes : 2 → 1,5 → 1 → allégé, un pas toutes les 1,5 s', () => {
    const box = { dpr: 2, cap: 2, thin: false }; const steps = []
    const gov = createQualityGovernor(box, () => { box.dpr = box.cap })
    for (let t = 25; t <= 7000; t += 25) { const r = gov(t, 25); if (r) steps.push([t, r, box.dpr]) }
    expect(steps.map(s => s[1])).toEqual(['netteté', 'netteté', 'allégé'])
    expect(steps.map(s => s[2])).toEqual([1.5, 1, 1])
    expect(steps[0][0]).toBeGreaterThanOrEqual(1500)
    expect(box.thin).toBe(true)
  })
  test('pile 20 ms : pas lent', () => {
    const box = { dpr: 2, cap: 2, thin: false }
    const gov = createQualityGovernor(box, () => { box.dpr = box.cap })
    for (let t = 20; t <= 4000; t += 20) gov(t, 20)
    expect(box.dpr).toBe(2)
  })
})

describe('bande « texte protégé »', () => {
  test('une ligne : centrée sur le milieu (comme le labo)', () => {
    expect(textBand({ x: 0, y: 300, width: 300, height: 36 })).toEqual({ a: 318, b: 318 })
  })
  test('plusieurs lignes : toute la hauteur, moins 20 px de chaque côté', () => {
    expect(BAND_INSET).toBe(20)
    expect(textBand({ x: 0, y: 300, width: 300, height: 200 })).toEqual({ a: 320, b: 480 })
  })
  test('pas de texte (pause) : rien', () => {
    expect(textBand(null)).toBeNull()
    expect(textBand({ x: 0, y: 0, width: 0, height: 0 })).toBeNull()
  })
  test('pose des variables CSS', () => {
    const set = {}
    const el = { style: { setProperty: (k, v) => { set[k] = v } } }
    applyTextBand(el, { a: 318.04, b: 480 })
    expect(set).toEqual({ '--vfx-band-a': '318.0px', '--vfx-band-b': '480.0px' })
    applyTextBand(null, { a: 1, b: 2 }); applyTextBand(el, null)
  })
})
