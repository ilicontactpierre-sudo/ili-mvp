// Chantier Musique et Bruitages, étape 3 (08/12/2026) : les deux curseurs (categoryBus.js).
import { describe, it, expect } from 'vitest'
import { getCategoryBus, categoryOf, CATEGORIES } from './categoryBus.js'
import { createFakeHowler, createFakeSound, pathFrom } from './testing/fakeWebAudio.js'

function setup(options) {
  const howler = createFakeHowler(options)
  const bus = getCategoryBus(howler)
  bus.gains.music.tag = 'Musique'
  bus.gains.sfx.tag = 'Bruitages'
  return { howler, bus, ctx: howler.ctx }
}
// Un faux Howl : _soundById donne la copie de son, comme Howler 2.2.4.
const fakeHowl = (sounds) => ({ _soundById: (id) => sounds[id] ?? null })
const near = (a, b) => Math.abs(a - b) < 1e-9

describe('catégorie d’un bloc', () => {
  it('seule l’étiquette « music » fait de la musique', () => {
    expect(categoryOf({ category: 'music' })).toBe('music')
    for (const t of [{}, { category: 'sfx' }, { category: 'musique' }, { category: 'Music' }, { category: '' }, { category: null }, null, undefined]) {
      expect(categoryOf(t)).toBe('sfx')
    }
    expect(CATEGORIES).toEqual(['music', 'sfx'])
  })
})

describe('création des curseurs', () => {
  it('deux curseurs à fond, branchés sur la sortie générale', () => {
    const { bus } = setup()
    expect(pathFrom(bus.gains.music)).toBe('Musique → général → destination')
    expect(pathFrom(bus.gains.sfx)).toBe('Bruitages → général → destination')
    expect(bus.gains.music.gain.value).toBe(1)
    expect(bus.gains.sfx.gain.value).toBe(1)
    expect(bus.isEnabled('music')).toBe(true)
    expect(bus.isEnabled('sfx')).toBe(true)
  })
  it('un seul jeu de curseurs par contexte audio (jamais recréé)', () => {
    const howler = createFakeHowler()
    expect(getCategoryBus(howler)).toBe(getCategoryBus(howler))
    expect(getCategoryBus(createFakeHowler())).not.toBe(getCategoryBus(howler))
  })
  it('sans contexte audio : rien (pas d’erreur)', () => {
    expect(getCategoryBus(null)).toBeNull()
    expect(getCategoryBus({})).toBeNull()
    expect(getCategoryBus({ ctx: {}, masterGain: {} })).toBeNull()
  })
})

describe('rebranchement d’une copie de son', () => {
  it('musique et bruitage, panoramique intact (il est avant le volume du son)', () => {
    const { howler, bus } = setup()
    const a = createFakeSound(howler, { pan: -0.7 })
    const b = createFakeSound(howler, { pan: 0.4 })
    const howl = fakeHowl({ 1: a, 2: b })
    expect(pathFrom(a.source)).toBe('source → panner → son → général → destination')
    expect(bus.route(howl, 1, 'music')).toBe(true)
    expect(bus.route(howl, 2, 'sfx')).toBe(true)
    expect(pathFrom(a.source)).toBe('source → panner → son → Musique → général → destination')
    expect(pathFrom(b.source)).toBe('source → panner → son → Bruitages → général → destination')
    expect(a.panner.pan.value).toBe(-0.7)
    expect(b.panner.pan.value).toBe(0.4)
  })
  it('une copie réutilisée change de curseur (une seule sortie à la fois)', () => {
    const { howler, bus } = setup()
    const a = createFakeSound(howler)
    const howl = fakeHowl({ 1: a })
    bus.route(howl, 1, 'music')
    bus.route(howl, 1, 'sfx')
    expect(a._node.outs.size).toBe(1)
    expect(pathFrom(a._node)).toBe('son → Bruitages → général → destination')
  })
  it('catégorie inconnue = bruitage', () => {
    const { howler, bus } = setup()
    const a = createFakeSound(howler)
    bus.route(fakeHowl({ 1: a }), 1, 'musique')
    expect(pathFrom(a._node)).toBe('son → Bruitages → général → destination')
  })
  it('éléments internes de Howler absents ou cassés : rien n’est touché, pas d’erreur', () => {
    const { howler, bus } = setup()
    const a = createFakeSound(howler)
    expect(bus.route(null, 1, 'music')).toBe(false)
    expect(bus.route({}, 1, 'music')).toBe(false)
    expect(bus.route(fakeHowl({}), 1, 'music')).toBe(false)
    expect(bus.route(fakeHowl({ 1: {} }), 1, 'music')).toBe(false)
    expect(bus.route(fakeHowl({ 1: { _node: { connect() {} } } }), 1, 'music')).toBe(false)
    expect(bus.route({ _soundById() { throw new Error('x') } }, 1, 'music')).toBe(false)
    expect(pathFrom(a._node)).toBe('son → général → destination')
  })
  it('copie qui sait se débrancher mais pas se rebrancher : on n’y touche pas (sinon silence)', () => {
    const { bus } = setup()
    let cut = false
    expect(bus.route(fakeHowl({ 1: { _node: { disconnect() { cut = true } } } }), 1, 'music')).toBe(false)
    expect(cut).toBe(false)
  })
})

describe('couper et remettre, avec fondu', () => {
  for (const withHold of [true, false]) {
    describe(withHold ? 'navigateur avec cancelAndHoldAtTime' : 'navigateur sans cancelAndHoldAtTime', () => {
      it('coupure en 1 s : 0,5 à mi-chemin, 0 au bout ; l’autre curseur ne bouge pas', () => {
        const { bus, ctx } = setup({ withHold })
        ctx.setTime(10)
        bus.setEnabled('music', false, 1000)
        expect(bus.isEnabled('music')).toBe(false)
        expect(near(bus.gains.music.gain.valueAt(10), 1)).toBe(true)
        expect(near(bus.gains.music.gain.valueAt(10.5), 0.5)).toBe(true)
        expect(bus.gains.music.gain.valueAt(11)).toBe(0)
        expect(bus.gains.music.gain.valueAt(60)).toBe(0)
        expect(bus.gains.sfx.gain.valueAt(10.5)).toBe(1)
      })
      it('remise en 1,5 s depuis 0', () => {
        const { bus, ctx } = setup({ withHold })
        bus.setEnabled('sfx', false, 0)
        expect(bus.gains.sfx.gain.value).toBe(0)
        ctx.setTime(5)
        bus.setEnabled('sfx', true, 1500)
        expect(bus.isEnabled('sfx')).toBe(true)
        expect(near(bus.gains.sfx.gain.valueAt(5.75), 0.5)).toBe(true)
        expect(bus.gains.sfx.gain.valueAt(6.5)).toBe(1)
      })
      it('demi-tour au milieu d’un fondu : repart du niveau atteint, sans saut', () => {
        const { bus, ctx } = setup({ withHold })
        ctx.setTime(0)
        bus.setEnabled('music', false, 1000)
        ctx.setTime(0.4)                                   // niveau 0,6
        bus.setEnabled('music', true, 1500)
        expect(near(bus.gains.music.gain.valueAt(0.4), 0.6)).toBe(true)
        expect(near(bus.gains.music.gain.valueAt(0.4 + 0.75), 0.8)).toBe(true)
        expect(bus.gains.music.gain.valueAt(2)).toBe(1)
      })
      it('reset : les deux à fond tout de suite, même en plein fondu', () => {
        const { bus, ctx } = setup({ withHold })
        bus.setEnabled('sfx', false, 0)
        ctx.setTime(1)
        bus.setEnabled('music', false, 1000)
        ctx.setTime(1.3)
        bus.reset()
        for (const c of CATEGORIES) {
          expect(bus.isEnabled(c)).toBe(true)
          expect(bus.gains[c].gain.valueAt(1.3)).toBe(1)
          expect(bus.gains[c].gain.valueAt(5)).toBe(1)
        }
      })
    })
  }
  it('catégorie inconnue : ignorée', () => {
    const { bus } = setup()
    bus.setEnabled('voix', false, 0)
    expect(bus.gains.music.gain.value).toBe(1)
    expect(bus.gains.sfx.gain.value).toBe(1)
  })
  it('un son passé par un curseur coupé est coupé ; le volume du son, lui, est intact', () => {
    const { howler, bus, ctx } = setup()
    const a = createFakeSound(howler, { pan: 0.3 })
    a._node.gain.setValueAtTime(0.42, 0)
    bus.route(fakeHowl({ 1: a }), 1, 'music')
    ctx.setTime(2)
    bus.setEnabled('music', false, 0)
    const audible = a._node.gain.value * bus.gains.music.gain.value * howler.masterGain.gain.value
    expect(audible).toBe(0)
    expect(a._node.gain.value).toBe(0.42)
    expect(a.panner.pan.value).toBe(0.3)
  })
})
