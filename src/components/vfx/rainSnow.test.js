// Pluie et neige du laboratoire (étape 2, 30/11/2026), testées avec un faux navigateur
// (fakeCanvasEnv.js) : horloge, hasard et images contrôlés, chaque dessin enregistré.
// Ce qu'on vérifie : la vitesse ne dépend pas du nombre d'images par seconde, la pluie
// commence goutte à goutte et s'arrête naturellement, la neige fond en 9 s, rien ne reste
// après la fin, « Moins d'effets » allège vraiment, le thème change sans redémarrage,
// la qualité automatique, la taille du cadre, l'app cachée.
import { describe, expect, test } from 'vitest'
import { createRain } from './rain'
import { createSnow } from './snow'
import { makeFakeEnv } from './fakeCanvasEnv'
import { makeGesture, textBoxFromRect } from './gesture'

const SIZE = { width: 412, height: 915, dpr: 2 }
const opts = (f, over = {}) => ({ host: f.host, mode: 'averse', size: SIZE, isDark: () => true, moins: () => false, env: f.env, ...over })
const strokes = (f, from = 0) => f.ops.slice(from).filter(o => o[1] === 'stroke').length
const lineTos = (f, from = 0) => f.ops.slice(from).filter(o => o[1] === 'lineTo').length

describe('pluie', () => {
  test('toile nette : densité plafonnée à 2, taille du cadre', () => {
    const f = makeFakeEnv()
    createRain(opts(f, { size: { width: 390, height: 844, dpr: 2.625 } }))
    const canvas = f.host.children[0].children[0]
    expect([canvas.width, canvas.height]).toEqual([780, 1688])
    expect(f.ops).toContainEqual(['c0', 'setTransform', [2, 0, 0, 2, 0, 0]])
  })

  test('nombre de gouttes proportionnel à la surface (420 pour 412 × 915 en averse)', () => {
    const f = makeFakeEnv()
    expect(createRain(opts(f)).count).toBe(420)
    expect(createRain(opts(f, { size: { width: 824, height: 915, dpr: 1 } })).count).toBe(840)
    expect(createRain(opts(f, { mode: 'tempête' })).count).toBe(620)
  })

  test('commence goutte à goutte : presque rien à l’écran au début, puis la pluie', () => {
    const f = makeFakeEnv()
    const r = createRain(opts(f))
    f.advance(1000 / 60)
    const onScreen = () => r._state().drops.filter(d => d.y > 0 && d.y < 915).length
    const first = onScreen()
    f.advance(1500)
    expect(first).toBeLessThan(40)
    expect(onScreen()).toBeGreaterThan(150)
  })

  test('fondu d’entrée 1,2 s, sortie 4 s', () => {
    const f = makeFakeEnv()
    const r = createRain(opts(f))
    const wrap = f.host.children[0]
    expect(wrap.style.transition).toBe('opacity 1200ms cubic-bezier(0.37, 0, 0.63, 1)')
    expect(wrap.style.opacity).toBe('1')
    r.end()
    expect(wrap.style.transition).toBe('opacity 4000ms ease-in')
    expect(wrap.style.opacity).toBe('0')
  })

  test('même vitesse à 60 et à 120 images/s', () => {
    const a = makeFakeEnv({ seed: 5 }), b = makeFakeEnv({ seed: 5 })
    const ra = createRain(opts(a, { mode: 'bruine' })), rb = createRain(opts(b, { mode: 'bruine' }))
    // (la 1re image compte pour 16,7 ms faute d'image précédente : on mesure après)
    a.advance(100, 60); b.advance(100, 120)
    const ya0 = ra._state().drops.map(d => d.y), yb0 = rb._state().drops.map(d => d.y)
    a.advance(400, 60); b.advance(400, 120)
    const da = ra._state().drops.map((d, i) => d.y - ya0[i]), db = rb._state().drops.map((d, i) => d.y - yb0[i])
    let diff = 0
    for (let i = 0; i < da.length; i++) diff = Math.max(diff, Math.abs(da[i] - db[i]))
    expect(Math.min(...da)).toBeGreaterThan(60)   // elles ont bien bougé (≈ 3 à 6 px par image)
    expect(diff).toBeLessThan(0.5)
  })

  test('arrêt naturel : plus aucune goutte ne repart, puis tout est retiré', () => {
    const f = makeFakeEnv()
    let done = 0
    const r = createRain(opts(f, { onDone: () => { done++ } }))
    f.advance(2000)
    r.end()
    expect(r.stopping).toBe(true)
    f.advance(200)
    expect(f.host.children).toHaveLength(1)           // encore là : les gouttes finissent de tomber
    expect(strokes(f, f.ops.length - 50)).toBeGreaterThan(0)
    f.advance(6000)
    expect(r.done).toBe(true)
    expect(done).toBe(1)
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })

  test('arrêt pendant que l’app est cachée : retiré au plus tard au bout de 15 s', () => {
    const f = makeFakeEnv()
    const r = createRain(opts(f))
    f.advance(500)
    f.setHidden(true)
    r.end()
    f.advance(14900)
    expect(r.done).toBe(false)
    f.advance(200)
    expect(r.done).toBe(true)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })

  test('kill : tout retiré tout de suite ; end puis kill ne double rien', () => {
    const f = makeFakeEnv(); let done = 0
    const r = createRain(opts(f, { onDone: () => { done++ } }))
    f.advance(100); r.end(); r.kill(); r.kill(); r.end()
    expect(done).toBe(1)
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })

  test('app cachée : plus aucun dessin ; au retour, ça repart sans bond', () => {
    const f = makeFakeEnv()
    const r = createRain(opts(f))
    f.advance(500)
    f.setHidden(true)
    const n = f.ops.length, t = r._state().t
    f.advance(3000)
    expect(f.ops.length).toBe(n)
    f.setHidden(false)
    f.advance(1000 / 60)
    expect(r._state().t - t).toBeCloseTo(1 / 60, 6)
  })

  test('« Moins d’effets » : 40 % des gouttes environ, sans redémarrage', () => {
    let lo = false
    const f = makeFakeEnv()
    createRain(opts(f, { moins: () => lo }))
    f.advance(3000)
    let from = f.ops.length; f.advance(1000 / 60)
    const plein = lineTos(f, from)
    lo = true
    from = f.ops.length; f.advance(1000 / 60)
    const moins = lineTos(f, from)
    expect(moins / plein).toBeGreaterThan(0.3)
    expect(moins / plein).toBeLessThan(0.5)
  })

  test('thème : couleur changée en direct', () => {
    let dark = true
    const f = makeFakeEnv()
    createRain(opts(f, { isDark: () => dark }))
    f.advance(100)
    expect(f.ops.some(o => o[1] === 'strokeStyle=' && o[2][0] === 'rgba(205,218,240,0.13)')).toBe(true)
    dark = false
    const from = f.ops.length; f.advance(1000 / 60)
    expect(f.ops.slice(from).some(o => o[1] === 'strokeStyle=' && o[2][0] === 'rgba(70,90,125,0.13)')).toBe(true)
  })

  test('impacts au sol en averse, jamais en bruine ; 60 au plus', () => {
    const a = makeFakeEnv(), b = makeFakeEnv(), c = makeFakeEnv()
    const ra = createRain(opts(a, { mode: 'averse' })), rb = createRain(opts(b, { mode: 'bruine' }))
    const rc = createRain(opts(c, { mode: 'tempête', size: { width: 1400, height: 2000, dpr: 1 } }))
    let max = 0, maxC = 0
    for (let i = 0; i < 60; i++) {
      a.advance(50); b.advance(50); c.advance(50)
      max = Math.max(max, ra._state().splashes.length); maxC = Math.max(maxC, rc._state().splashes.length)
    }
    expect(max).toBeGreaterThan(0)
    expect(maxC).toBe(60) // grande tempête : on atteint la limite sans la dépasser
    expect(rb._state().splashes).toHaveLength(0)
  })

  test('« Moins d’effets » : rafales de moitié', () => {
    const a = makeFakeEnv({ seed: 4 }), b = makeFakeEnv({ seed: 4 })
    const ra = createRain(opts(a, { mode: 'tempête' })), rb = createRain(opts(b, { mode: 'tempête', moins: () => true }))
    a.advance(3000); b.advance(3000)
    const base = 0.34
    expect(ra._state().ang - base).not.toBeCloseTo(0, 3)
    expect(rb._state().ang - base).toBeCloseTo((ra._state().ang - base) / 2, 9)
  })

  test('éclairs : seulement en tempête, et jamais avec « Moins d’effets »', () => {
    const run = (mode, lo) => {
      const f = makeFakeEnv(); createRain(opts(f, { mode, moins: () => lo }))
      f.advance(40000, 30)
      return f.host.children[0].children[1].animations.length
    }
    expect(run('tempête', false)).toBeGreaterThan(0)
    expect(run('tempête', true)).toBe(0)
    expect(run('averse', false)).toBe(0)
  })

  test('geste : seules les gouttes proches du texte sont déviées ; rien avec « Moins d’effets »', () => {
    const f = makeFakeEnv()
    const r = createRain(opts(f))
    f.advance(3000)
    const box = textBoxFromRect({ x: 30, y: 300, width: 350, height: 60 })
    const g = makeGesture(box, 60, -1, f.now, () => 0.5)
    r.react(g)
    f.advance(1200)
    // Sans geste, aucune goutte ne prend d'élan de côté ; avec, quelques-unes, près du texte.
    const f0 = makeFakeEnv(); const r0 = createRain(opts(f0)); f0.advance(4200)
    expect(r0._state().drops.every(d => d.vx === 0)).toBe(true)
    const near = r._state().drops.filter(d => d.vx !== 0)
    expect(near.length).toBeGreaterThan(0)
    expect(near.length).toBeLessThan(r.count / 2)

    let lo = true
    const f2 = makeFakeEnv(); const r2 = createRain(opts(f2, { moins: () => lo }))
    f2.advance(3000); r2.react(makeGesture(box, 60, -1, f2.now, () => 0.5)); f2.advance(1200)
    expect(r2._state().drops.every(d => d.vx === 0)).toBe(true)
  })

  test('qualité automatique : netteté 2 → 1,5 → 1, puis allégé, si les images dépassent 20 ms', () => {
    const f = makeFakeEnv()
    const r = createRain(opts(f))
    f.advance(1600, 40)  // 25 ms par image
    expect(r._state().box.dpr).toBe(1.5)
    f.advance(1600, 40)
    expect(r._state().box.dpr).toBe(1)
    f.advance(1600, 40)
    expect(r._state().box.thin).toBe(true)
    const canvas = f.host.children[0].children[0]
    expect(canvas.width).toBe(412)
  })

  test('changement de taille du cadre (rotation) : toile recalculée', () => {
    const f = makeFakeEnv()
    const r = createRain(opts(f))
    r.resize({ width: 915, height: 412 })
    const canvas = f.host.children[0].children[0]
    expect([canvas.width, canvas.height]).toEqual([1830, 824])
    r.resize({ width: 0, height: 0 }) // taille absurde : ignorée
    expect(canvas.width).toBe(1830)
  })
})

describe('neige', () => {
  test('flocons et gros flocons flous ; tracé par images pré-dessinées', () => {
    const f = makeFakeEnv()
    const s = createSnow(opts(f, { mode: 'normale' }))
    expect(s.count).toBe(210 + 6)
    f.advance(100)
    expect(f.ops.some(o => o[1] === 'drawImage')).toBe(true)
    expect(f.ops.some(o => o[1] === 'arc')).toBe(false)
  })

  test('à l’arrêt, les flocons qui sortent en bas ne repartent plus', () => {
    const f = makeFakeEnv()
    const s = createSnow(opts(f, { mode: 'blizzard' }))
    f.advance(2000); s.end(); f.advance(4000)
    const flakes = s._state().flakes
    expect(flakes.filter(x => x.dead).length).toBeGreaterThan(flakes.length / 10)
    expect(flakes.filter(x => x.dead).every(x => x.y > 900)).toBe(true)
  })

  test('fondu d’entrée 7 s ; fin : fondu 9 s puis tout est retiré', () => {
    const f = makeFakeEnv(); let done = 0
    const s = createSnow(opts(f, { mode: 'légère', onDone: () => { done++ } }))
    const wrap = f.host.children[0]
    expect(wrap.style.transition).toBe('opacity 7000ms cubic-bezier(0.37, 0, 0.63, 1)')
    f.advance(2000); s.end()
    expect(wrap.style.transition).toBe('opacity 9000ms ease-in')
    f.advance(9000)
    expect(s.done).toBe(false)
    f.advance(200)
    expect(s.done).toBe(true)
    expect(done).toBe(1)
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })

  test('même chute à 60 et à 120 images/s', () => {
    const a = makeFakeEnv({ seed: 9 }), b = makeFakeEnv({ seed: 9 })
    const sa = createSnow(opts(a, { mode: 'normale' })), sb = createSnow(opts(b, { mode: 'normale' }))
    a.advance(100, 60); b.advance(100, 120)
    const ya0 = sa._state().flakes.map(x => x.y), yb0 = sb._state().flakes.map(x => x.y)
    a.advance(500, 60); b.advance(500, 120)
    const da = sa._state().flakes.map((x, i) => x.y - ya0[i]), db = sb._state().flakes.map((x, i) => x.y - yb0[i])
    let diff = 0
    for (let i = 0; i < da.length; i++) if (Math.abs(da[i]) < 500) diff = Math.max(diff, Math.abs(da[i] - db[i])) // hors flocons repartis en haut
    expect(Math.max(...da)).toBeGreaterThan(10)
    expect(diff).toBeLessThan(0.2)
  })

  test('thème : flocons reteintés sans redémarrage (une teinte par couleur)', () => {
    let dark = true
    const f = makeFakeEnv()
    const s = createSnow(opts(f, { isDark: () => dark }))
    f.advance(100)
    expect(s._state().tints).toBe(1)
    dark = false; f.advance(100)
    expect(s._state().tints).toBe(2)
    expect(f.ops.some(o => o[1] === 'fillStyle=' && o[2][0] === 'rgb(115,130,158)')).toBe(true)
  })

  test('« Moins d’effets » : environ 40 % des flocons dessinés, vent de moitié', () => {
    let lo = false
    const f = makeFakeEnv()
    createSnow(opts(f, { mode: 'blizzard', moins: () => lo }))
    f.advance(500)
    const count = () => { const from = f.ops.length; f.advance(1000 / 60); return f.ops.slice(from).filter(o => o[1] === 'drawImage').length }
    const plein = count(); lo = true; const moins = count()
    expect(moins / plein).toBeGreaterThan(0.3)
    expect(moins / plein).toBeLessThan(0.5)
  })

  test('geste : les flocons proches prennent de l’élan, qui s’éteint', () => {
    const f = makeFakeEnv()
    const s = createSnow(opts(f))
    f.advance(1000)
    s.react(makeGesture(textBoxFromRect({ x: 30, y: 300, width: 350, height: 60 }), 60, -1, f.now, () => 0.5))
    f.advance(500)
    const moving = () => s._state().flakes.filter(x => x.vx !== 0 || x.vy !== 0).length
    expect(moving()).toBeGreaterThan(0)
    f.advance(6000)
    expect(moving()).toBe(0)
  })
})
