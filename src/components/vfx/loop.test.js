// Boucle d'animation des nouveaux effets (étape 1, 30/11/2026), avec de fausses images.
import { describe, expect, test } from 'vitest'
import { createLoop } from './loop'

function fakeEnv() {
  let next = 1
  const pending = new Map()
  const listeners = new Set()
  const doc = {
    hidden: false,
    addEventListener: (n, f) => { if (n === 'visibilitychange') listeners.add(f) },
    removeEventListener: (n, f) => { if (n === 'visibilitychange') listeners.delete(f) },
  }
  return {
    doc, pending, listeners,
    raf: (f) => { const id = next++; pending.set(id, f); return id },
    caf: (id) => { pending.delete(id) },
    frame(t) { const l = [...pending.values()]; pending.clear(); l.forEach(f => f(t)) },
    setHidden(h) { doc.hidden = h; listeners.forEach(f => f()) },
  }
}

describe('createLoop', () => {
  test('temps réel : k = 1 à 60 images/s, 0,5 à 120 images/s', () => {
    const env = fakeEnv(); const got = []
    const loop = createLoop(f => got.push(f), env)
    loop.start()
    env.frame(1000); env.frame(1000 + 1000 / 60); env.frame(1000 + 1000 / 60 + 1000 / 120)
    expect(got[0].k).toBeCloseTo(1, 9)            // 1re image : un pas normal
    expect(got[1].k).toBeCloseTo(1, 9)
    expect(got[2].k).toBeCloseTo(0.5, 9)
    expect(got[2].dtMs).toBeCloseTo(1000 / 120, 9)
  })

  test('une image très en retard est plafonnée à 100 ms', () => {
    const env = fakeEnv(); const got = []
    createLoop(f => got.push(f), env).start()
    env.frame(0); env.frame(2000)
    expect(got[1].dtMs).toBe(100)
    expect(got[1].k).toBeCloseTo(6, 9)
  })

  test('app cachée : plus aucune image demandée ; au retour, pas de bond', () => {
    const env = fakeEnv(); const got = []
    const loop = createLoop(f => got.push(f), env)
    loop.start()
    env.frame(0); env.frame(16)
    env.setHidden(true)
    expect(env.pending.size).toBe(0)
    expect(loop.pauses).toBe(1)
    env.frame(5000) // aucune image ne doit tourner
    expect(got).toHaveLength(2)
    env.setHidden(false)
    expect(env.pending.size).toBe(1)
    env.frame(60000)
    expect(got).toHaveLength(3)
    expect(got[2].k).toBeCloseTo(1, 9) // repart d'un pas normal, pas de 59 s
    expect(got[2].pauses).toBe(1)
  })

  test('démarrée cachée : attend le retour', () => {
    const env = fakeEnv(); env.doc.hidden = true
    const loop = createLoop(() => {}, env)
    loop.start()
    expect(env.pending.size).toBe(0)
    env.setHidden(false)
    expect(env.pending.size).toBe(1)
  })

  test('stop : annule l’image prévue et oublie l’écoute de la visibilité', () => {
    const env = fakeEnv(); let n = 0
    const loop = createLoop(() => { n++ }, env)
    loop.start(); loop.start() // un 2e départ ne double pas la boucle
    expect(env.pending.size).toBe(1)
    loop.stop()
    expect(env.pending.size).toBe(0)
    expect(env.listeners.size).toBe(0)
    expect(loop.running).toBe(false)
    env.setHidden(false)
    expect(env.pending.size).toBe(0)
    expect(n).toBe(0)
  })

  test('un 2e départ pendant la marche ne remet pas le temps à zéro', () => {
    const env = fakeEnv(); const got = []
    const loop = createLoop(f => got.push(f), env)
    loop.start(); env.frame(0); env.frame(1000 / 60)
    loop.start()
    env.frame(1000 / 60 + 1000 / 120)
    expect(got[2].k).toBeCloseTo(0.5, 9)
  })

  test('stop appelé pendant une image : pas d’image suivante', () => {
    const env = fakeEnv()
    const loop = createLoop(() => loop.stop(), env)
    loop.start(); env.frame(0)
    expect(env.pending.size).toBe(0)
  })
})
