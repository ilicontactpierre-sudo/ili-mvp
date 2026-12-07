// Soleil du laboratoire (étape 6, 07/12/2026), testé sans navigateur : fausse toile 2D
// (fakeCanvasEnv, chaque dessin enregistré), horloge et hasard à la main. Le calcul a été
// comparé au labo image par image, et les images peintes pixel par pixel dans un vrai
// Chrome (banc de Claude, hors dépôt).
import { describe, expect, test } from 'vitest'
import { createSun, lcg, raySeed, rayAt, raysRadius, GLOW_SCALE, RAYS_SCALE } from './sun'
import { makeFakeEnv } from './fakeCanvasEnv'
import { EASE, SUN_FADE_IN, SUN_FADE_OUT, sunConfig } from './configs'

function setup({ seed = 3, width = 412, height = 915, dpr = 2 } = {}) {
  const f = makeFakeEnv({ seed })
  // hasard remplaçable en cours de test (f.rnd)
  f.rnd = f.env.random
  f.env.random = () => f.rnd()
  const create = f.env.document.createElement
  f.canvases = []
  f.stops = []
  f.env.document = {
    createElement(tag) {
      const n = create(tag)
      n.dataset = {}
      if (tag === 'canvas') {
        const ctx = n.getContext('2d')
        // dégradés : on garde les couleurs pour vérifier le thème
        ctx.createRadialGradient = () => ({ addColorStop: (o, c) => f.stops.push(c) })
        f.canvases.push(n)
      }
      return n
    },
  }
  f.size = { width, height }
  Object.defineProperty(f.host, 'offsetWidth', { get: () => f.size.width })
  Object.defineProperty(f.host, 'offsetHeight', { get: () => f.size.height })
  f.dark = true
  f.lo = false
  f.rect = { x: 30, y: 200, width: 340, height: 60 }
  f.done = 0
  f.make = (mode = 'aube') => createSun({
    host: f.host, mode, size: { width: 999, height: 999, dpr }, isDark: () => f.dark, moins: () => f.lo,
    onDone: () => { f.done++ }, getSettledRect: () => f.rect, env: f.env,
  })
  f.draws = (tagOf) => f.ops.filter(o => o[0] === tagOf && o[1] === 'drawImage')
  f.tag = (canvas) => canvas.getContext('2d')._tag
  return f
}

describe('calques et taille du cadre', () => {
  test('lumière, rayons larges, rayons fins, poussières ; fondu de 5 s', () => {
    const f = setup()
    const s = f.make('aube')
    const w = s._wrap
    expect(f.host.children).toEqual([w])
    expect(w.children.map(c => c.tagName)).toEqual(['CANVAS', 'CANVAS', 'CANVAS', 'CANVAS'])
    expect(w.children[0].style.cssText).toBe('position:absolute;left:-6%;top:-6%;width:112%;height:112%;will-change:transform,opacity')
    expect(w.style.transition).toBe(`opacity ${SUN_FADE_IN}ms ${EASE}`)
    expect(w.style.opacity).toBe('1')
    expect(SUN_FADE_IN).toBe(5000)
  })

  test('taille du CADRE (hôte), jamais celle annoncée ni la fenêtre', () => {
    const f = setup({ width: 300, height: 640, dpr: 2 })
    const s = f.make('crépuscule')
    const [g, rB, rA, dust] = s._wrap.children
    expect(g.width).toBe(Math.round(300 * 1.12 * GLOW_SCALE))
    expect(g.height).toBe(Math.round(640 * 1.12 * GLOW_SCALE))
    const M = sunConfig('crépuscule', true), R = raysRadius(M, 300, 640)
    for (const c of [rA, rB]) {
      expect(c.width).toBe(Math.round(R * 2 * RAYS_SCALE))
      expect(c.style.width).toBe(`${R * 2}px`)
      expect(c.style.left).toBe(`${M.x * 300 - R}px`)
      expect(c.style.top).toBe(`${M.y * 640 - R}px`)
    }
    expect([dust.width, dust.height]).toEqual([600, 1280]) // netteté 2
  })

  test('hôte encore sans taille (largeur ou hauteur nulle) : taille annoncée du cadre', () => {
    for (const sz of [{ width: 300, height: 0 }, { width: 0, height: 600 }]) {
      const f = setup()
      f.size = sz
      expect(f.make('aube')._state()).toMatchObject({ W: 999, H: 999 })
    }
  })

  test('changement de taille : tout est repeint ; même taille : rien', () => {
    const f = setup()
    const s = f.make('aube')
    const g = s._wrap.children[0]
    const n0 = f.stops.length
    s.resize()
    expect(f.stops.length).toBe(n0)
    f.size = { width: 915, height: 412 }
    s.resize()
    expect(f.stops.length).toBeGreaterThan(n0)
    expect(g.width).toBe(Math.round(915 * 1.12 * GLOW_SCALE))
    expect(s._state().W).toBe(915)
  })
})

describe('rayons', () => {
  test('toujours les mêmes pour un mode (hasard du labo) ; couronne large = 60 % des fins', () => {
    for (const mode of ['aube', 'zénith', 'crépuscule']) {
      const a = setup({ seed: 1 }).make(mode)._state(), b = setup({ seed: 99 }).make(mode)._state()
      expect(a.listA).toEqual(b.listA)
      expect(a.listA).toHaveLength(sunConfig(mode).nRay)
      expect(a.listB).toHaveLength(Math.round(sunConfig(mode).nRay * 0.6))
      const r = lcg(raySeed(mode))
      expect(a.listA[0].ang).toBeCloseTo(r() * Math.PI * 2, 12)
    }
    expect(raySeed('aube')).toBe(4 * 977 + 13)
  })
  test('rayAt : fort dans l’axe d’un rayon, nul loin de lui, sans saut au passage de 2π', () => {
    const list = [{ ang: 0.1, wd: 0.05, al: 1 }]
    expect(rayAt(list, 0.1)).toBeCloseTo(1, 12)
    expect(rayAt(list, 1.5)).toBeLessThan(1e-6)
    expect(rayAt(list, 0.1 + 2 * Math.PI)).toBeCloseTo(1, 12)
  })
  test('ils tournent très lentement, en sens contraires', () => {
    const f = setup()
    const s = f.make('zénith')
    const [, rB, rA] = s._wrap.children
    f.advance(1000)
    const rot = (c) => Number(/rotate\(([-\d.e]+)rad\)/.exec(c.style.transform)[1])
    const a1 = rot(rA), b1 = rot(rB)
    f.advance(60000)
    expect(rot(rA) - a1).toBeGreaterThan(0.2)
    expect(rot(rA) - a1).toBeLessThan(0.5)
    expect(rot(rB) - b1).toBeLessThan(-0.1)
    void s
  })
})

describe('thème', () => {
  test('couleurs du thème au départ, puis repeintes tout de suite au changement', () => {
    const f = setup()
    const s = f.make('aube')
    expect(f.stops.some(c => c.startsWith('rgba(255,214,160,'))).toBe(true)   // cœur, sombre
    f.stops.length = 0
    f.advance(100)
    expect(f.stops).toHaveLength(0)            // aucune peinture sans changement
    f.dark = false
    f.advance(1000 / 60)
    expect(f.stops.some(c => c.startsWith('rgba(255,196,110,'))).toBe(true)   // cœur, clair (doré)
    expect(f.stops.some(c => c.startsWith('rgba(255,214,160,'))).toBe(false)
    expect(f.stops).toContain('rgba(170,120,60,1)')                         // poussière, clair
    expect(s._state().dark).toBe(false)
  })
  test('thème clair (choix C) : lumière à pleine force, couleurs dorées, poussières à 75 % de leur force en sombre', () => {
    const run = (dark) => {
      const f = setup()
      f.dark = dark
      const s = f.make('aube')
      const tag = f.tag(s._wrap.children[3])
      f.advance(3000)
      const ops = f.ops.filter(o => o[0] === tag)
      return { f, alphas: ops.filter((o, i) => o[1] === 'globalAlpha=' && ops[i + 1]?.[1] === 'drawImage').map(o => o[2][0]) }
    }
    const L = run(false), D = run(true)
    expect(L.f.stops).toContain('rgba(255,196,110,0.92)')
    expect(L.alphas.length).toBe(D.alphas.length)
    expect(L.alphas.length).toBeGreaterThan(0)
    L.alphas.forEach((a, i) => expect(a).toBeCloseTo(D.alphas[i] * 0.75, 12))
  })
  test('poussières : « lighter » en sombre, remis une seule fois en clair', () => {
    const f = setup()
    const s = f.make('aube')
    const tag = f.tag(s._wrap.children[3])
    const comp = () => f.ops.filter(o => o[0] === tag && o[1] === 'globalCompositeOperation=').map(o => o[2][0])
    f.advance(100)
    expect(new Set(comp())).toEqual(new Set(['lighter']))
    f.dark = false
    f.ops.length = 0
    f.advance(200)
    expect(comp()).toEqual(['source-over'])
  })
})

describe('nuage', () => {
  test('passe une fois l’heure venue, assombrit puis rend la lumière, et se replanifie', () => {
    const f = setup()
    const s = f.make('zénith')
    const g = s._wrap.children[0]
    const first = s._state().nextCloud
    expect(first).toBeGreaterThanOrEqual(9000)
    expect(first).toBeLessThan(23000)
    f.advance(first - 20)
    expect(s._state().cloudEv).toBe(null)
    expect(g.style.opacity).toBe('1')
    f.advance(40)
    const ev = s._state().cloudEv
    expect(ev).not.toBe(null)
    f.advance(ev.dur / 2 - 1000 / 60)
    // au plus fort, toute la lumière baisse : 1 − profondeur × 0,73 (de 18 à 40 %)
    expect(Number(g.style.opacity)).toBeCloseTo(1 - ev.depth * 0.73, 2)
    expect(Number(g.style.opacity)).toBeLessThan(0.82)
    f.advance(ev.dur / 2 + 40)
    expect(s._state().cloudEv).toBe(null)
    expect(s._state().cloud).toBe(1)
    expect(g.style.opacity).toBe('1')
    expect(s._state().nextCloud - f.now).toBeGreaterThan(13900)
  })
  test('replanification : 14 s au plus tôt, 36 s au plus tard (hasard forcé aux deux bouts)', () => {
    for (const [r, attendu] of [[0, 14000], [0.999999, 35999.98]]) {
      const f = setup()
      const s = f.make('zénith')
      f.advance(s._state().nextCloud + 20 - f.now)
      const ev = s._state().cloudEv
      f.rnd = () => r
      while (s._state().cloudEv) f.advance(1000 / 60)
      // la fin est vue à l'image où u >= 1 : à moins d'une image près
      expect(s._state().nextCloud - f.now).toBeCloseTo(attendu, -1)
      void ev
    }
  })
})

describe('« Moins d’effets » (règle du labo seule)', () => {
  test('rayons immobiles à 60 %, ni nuage, quart des poussières, temps à moitié', () => {
    const f = setup()
    f.lo = true
    const s = f.make('zénith')
    const [, rB, rA, dust] = s._wrap.children
    f.advance(40000)
    for (let k = 0; k < 80; k++) { f.advance(500); expect(s._state().cloudEv).toBe(null); expect(s._wrap.children[0].style.opacity).toBe('0.4') }
    expect(rA.style.transform).toMatch(/rotate\(0rad\)$/)
    expect(rB.style.transform).toMatch(/rotate\(0rad\)$/)
    expect(s._state().cloudEv).toBe(null)
    expect(s._state().t).toBeCloseTo(40, 6)
    const st = s._state()
    expect(st.nKeep).toBe(15)
    expect(setup().make('aube')._state().nKeep).toBe(12) // 46 × 0,25 = 11,5 : arrondi au plus proche
    // opacité des rayons : celle du mode normal × 0,6
    expect(Number(rA.style.opacity)).toBeLessThanOrEqual(0.6 * 0.4 + 1e-9)
    expect(Number(rB.style.opacity)).toBeLessThanOrEqual(0.6 * 0.4 + 1e-9)
    // jamais plus de nKeep poussières par image
    f.ops.length = 0
    f.advance(1000 / 60)
    expect(f.draws(f.tag(dust)).length).toBeLessThanOrEqual(st.nKeep)
    // tout le soleil à 40 % : aucune poussière plus forte que 0,4
    // (la dernière remise à 1, après le dessin, ne compte pas)
    const ops = f.ops.filter(o => o[0] === f.tag(dust))
    const alphas = ops.filter((o, i) => o[1] === 'globalAlpha=' && ops[i + 1]?.[1] === 'drawImage').map(o => o[2][0])
    expect(alphas.length).toBeGreaterThan(0)
    expect(Math.max(...alphas)).toBeLessThanOrEqual(0.4 + 1e-9)
  })
  test('« Moins d’effets » : poussières à 40 % de leur force (même départ, première image)', () => {
    const first = (lo) => {
      const f = setup({ seed: 9 })
      f.lo = lo
      const s = f.make('zénith')
      const tag = f.tag(s._wrap.children[3])
      f.ops.length = 0
      f.advance(1000 / 60)
      const ops = f.ops.filter(o => o[0] === tag)
      return ops.filter((o, i) => o[1] === 'globalAlpha=' && ops[i + 1]?.[1] === 'drawImage').map(o => o[2][0])
    }
    const N = first(false), L = first(true)
    expect(L.length).toBeGreaterThan(0)
    // mêmes premières poussières : à la première image, chacune ≈ 0,4 × sa force normale
    // (le scintillement, ralenti de moitié, décale un peu chaque valeur)
    L.forEach((a, i) => { expect(a / N[i]).toBeGreaterThan(0.3); expect(a / N[i]).toBeLessThan(0.6) })
  })
  test('« Moins d’effets » allumé puis éteint en cours de route : intensité suivie à l’image près', () => {
    const f = setup()
    const s = f.make('aube')
    const g = s._wrap.children[0]
    f.advance(1000)
    expect(g.style.opacity).toBe('1')
    f.lo = true
    f.advance(1000 / 60)
    expect(g.style.opacity).toBe('0.4')
    f.lo = false
    f.advance(1000 / 60)
    expect(g.style.opacity).toBe('1')
  })
  test('pile au basculement : seules les poussières gardées bougent ; aucun tourbillon', () => {
    const f = setup()
    const s = f.make('aube')
    f.advance(500)
    f.lo = true
    const P = s._state().P, nk = s._state().nKeep
    const before = P.map(p => [p.x, p.y])
    f.advance(500)
    expect(P.slice(nk).map(p => [p.x, p.y])).toEqual(before.slice(nk))
    expect(P.slice(0, nk).some((p, i) => p.x !== before[i][0])).toBe(true)
    s.react()
    expect(s._state().gust).toBe(null)
  })
})

describe('changement de segment', () => {
  test('tourbillon autour de la phrase (repère du cadre), qui s’éteint', () => {
    const f = setup()
    const s = f.make('aube')
    f.advance(100)
    s.react()
    const g = s._state().gust
    expect(g.x).toBeGreaterThanOrEqual(30)
    expect(g.x).toBeLessThanOrEqual(370)
    expect(g.y).toBe(230)
    expect(g.dur).toBeGreaterThanOrEqual(1600)
    f.advance(g.dur + 20)
    expect(s._state().gust).toBe(null)
  })
  test('les poussières soufflées s’allument un instant, puis s’éteignent', () => {
    const f = setup()
    const s = f.make('zénith')
    f.advance(2000)
    s.react()
    const g = s._state().gust
    expect(g.r).toBeGreaterThanOrEqual(110 * 1.5)
    expect(g.r).toBeLessThanOrEqual(190 * 1.5)
    // hasard forcé : zone la plus petite = 110 × 1,5
    const h = setup(); const t = h.make('zénith'); h.advance(100); h.rnd = () => 0; t.react()
    expect(t._state().gust.r).toBe(165)
    // dès 150 ms, des poussières brillent déjà (avant la retouche : rien avant ~0,5 s)
    f.advance(150)
    expect(s._state().P.filter(p => p.glint > 0.3).length).toBeGreaterThan(0)
    f.advance(g.dur / 2 - 150)
    const lit = s._state().P.filter(p => p.glint > 0.3)
    expect(lit.length).toBeGreaterThan(0)
    for (const p of lit) expect(Math.hypot(p.x - g.x, p.y - g.y)).toBeLessThan(g.r * 2.2)
    // loin de la phrase : rien
    for (const p of s._state().P) if (Math.hypot(p.x - g.x, p.y - g.y) > g.r * 4) expect(p.glint).toBeLessThan(0.01)
    // l'éclat est bien DESSINÉ : poussières plus fortes près de la phrase
    const tag = f.tag(s._wrap.children[3])
    const near = () => {
      f.ops.length = 0; f.advance(1000 / 60)
      const ops = f.ops.filter(o => o[0] === tag)
      let sum = 0
      ops.forEach((o, i) => { if (o[1] === 'globalAlpha=' && ops[i + 1]?.[1] === 'drawImage') { const [, x, y] = ops[i + 1][2]; if (Math.hypot(x - g.x, y - g.y) < g.r * 1.5) sum += o[2][0] } })
      return sum
    }
    const during = near()
    // chaque poussière qui brille est dessinée au moins à la force de son éclat
    const ops = f.ops.filter(o => o[0] === tag)
    let checked = 0
    for (const p of s._state().P) {
      if (p.glint < 0.3) continue
      const sz = 2 + p.z * 4.5
      const i = ops.findIndex(o => o[1] === 'drawImage' && Math.abs(o[2][1] - (p.x - sz / 2)) < 1e-9 && Math.abs(o[2][2] - (p.y - sz / 2)) < 1e-9)
      expect(i).toBeGreaterThan(0)
      expect(ops[i - 1][2][0]).toBeGreaterThanOrEqual(Math.min(1, p.glint * 0.9 * p.z) - 1e-9)
      checked++
    }
    expect(checked).toBeGreaterThan(0)
    f.advance(g.dur / 2 + 4000)
    expect(s._state().P.every(p => p.glint === 0)).toBe(true)
    expect(during).toBeGreaterThan(near() * 1.5)
  })
  test('tourbillon doux (retouche du 07/12) : les poussières tournoient, elles ne sont pas chassées', () => {
    const f = setup()
    const s = f.make('zénith')
    f.advance(2000)
    s.react()
    const g = s._state().gust
    let vmax = 0
    for (let k = 0; k < 150; k++) {
      f.advance(1000 / 60)
      for (const p of s._state().P) {
        const ex = p.x - g.x, ey = p.y - g.y, d = Math.hypot(ex, ey)
        if (d > g.r * 1.5 || d < 1) continue
        vmax = Math.max(vmax, Math.hypot(p.vx, p.vy))
      }
    }
    expect(vmax).toBeGreaterThan(8)    // ça bouge quand même (dérive normale ≈ 6 px/s)
    expect(vmax).toBeLessThan(25)      // mais en douceur (labo : 86 px/s)
  })
  test('tourbillon doux : rapport « poussée vers l’extérieur / tournoiement » = 0,25, sur les deux axes', () => {
    const one = (react) => {
      const f = setup({ seed: 2 })
      const s = f.make('zénith')
      f.advance(1000)
      if (react) s.react()
      const g = s._state().gust ?? null
      const [a, b] = s._state().P
      Object.assign(a, { x: 200 + 50, y: 400, vx: 0, vy: 0 })   // à droite du centre
      Object.assign(b, { x: 200, y: 400 + 50, vx: 0, vy: 0 })   // en dessous
      if (g) Object.assign(g, { x: 200, y: 400 })
      f.advance(200)
      f.advance(1000 / 60)
      return { g, a: [a.vx, a.vy], b: [b.vx, b.vy] }
    }
    // même départ, avec et sans tourbillon : la différence est due au tourbillon seul
    const R = one(true), N = one(false)
    const da = [R.a[0] - N.a[0], R.a[1] - N.a[1]], db = [R.b[0] - N.b[0], R.b[1] - N.b[1]]
    expect(da[0] / da[1]).toBeCloseTo(0.25 / R.g.sw, 1)
    expect(db[1] / db[0]).toBeCloseTo(-0.25 / R.g.sw, 1)
  })
  test('sans texte, ou à la fin : rien', () => {
    const f = setup()
    const s = f.make('aube')
    f.rect = null
    s.react()
    expect(s._state().gust).toBe(null)
    f.rect = { x: 10, y: 10, width: 100, height: 0 }
    s.react()
    expect(s._state().gust).toBe(null)
    f.rect = { x: 0, y: 0, width: 10, height: 10 }
    s.end()
    s.react()
    expect(s._state().gust).toBe(null)
  })
})

describe('fin et nettoyage', () => {
  test('fin du bloc : fondu de 6 s, puis tout est retiré (0 image, 0 minuteur)', () => {
    const f = setup()
    const s = f.make('crépuscule')
    f.advance(300)
    s.end()
    expect(s.stopping).toBe(true)
    expect(s._wrap.style.transition).toBe(`opacity ${SUN_FADE_OUT}ms ${EASE}`)
    expect(s._wrap.style.opacity).toBe('0')
    f.advance(SUN_FADE_OUT)
    expect(s.done).toBe(false)              // pile à 6 s : encore là
    f.advance(120)
    expect(s.done).toBe(true)
    expect(f.done).toBe(1)
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
    s.end(); s.kill()
    expect(f.done).toBe(1)
  })
  test('on quitte l’histoire : tout retiré tout de suite, même pendant le fondu', () => {
    const f = setup()
    const s = f.make('aube')
    s.end()
    s.kill()
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
  test('app cachée : plus aucune image, reprise sans bond', () => {
    const f = setup()
    const s = f.make('aube')
    f.advance(1000)
    const t1 = s._state().t
    f.setHidden(true)
    expect(f.pending().rafs).toBe(0)
    f.advance(30000)
    expect(s._state().t).toBe(t1)
    f.setHidden(false)
    f.advance(1000)
    expect(s._state().t).toBeCloseTo(t1 + 1, 1)
  })
})

describe('qualité automatique des poussières', () => {
  test('images trop lentes : rien pendant 3 s, puis netteté 2 → 1,5 → 1, puis une poussière sur deux', () => {
    const f = setup()
    const s = f.make('zénith')
    const dust = s._wrap.children[3]
    f.advance(2900, 30) // 33 ms par image, mais encore dans les 3 premières secondes
    expect(s._state().box.dpr).toBe(2)
    f.advance(3000 + 300, 30) // deux mesures lentes d'affilée
    expect(s._state().box.dpr).toBe(1.5)
    expect(dust.width).toBe(Math.round(412 * 1.5))
    f.advance(3000, 30)
    expect(s._state().box.dpr).toBe(1)
    expect(s._state().box.thin).toBe(false)
    f.advance(3000, 30)
    expect(s._state().box.thin).toBe(true)
    expect(s._wrap.dataset.vfxInfo).toContain('poussières allégées')
    // allégé : jamais plus d'une poussière sur deux dessinée
    const tag = f.tag(dust)
    for (let k = 0; k < 30; k++) {
      f.ops.length = 0
      f.advance(1000 / 60)
      expect(f.draws(tag).length).toBeLessThanOrEqual(30)
    }
  })
  test('une seule mesure lente (chargement, à-coup) : rien ne baisse', () => {
    const f = setup()
    const s = f.make('zénith')
    f.advance(3200, 120)
    f.advance(1500, 30)   // une fenêtre lente
    f.advance(1500, 120)  // puis rapide
    f.advance(1500, 30)   // puis une autre lente, isolée
    f.advance(1500, 120)
    expect(s._state().box).toMatchObject({ dpr: 2, thin: false })
  })
  test('retour dans l’app : 3 s sans mesure, puis on recommence à compter', () => {
    const f = setup()
    const s = f.make('zénith')
    f.advance(3200, 120)
    f.advance(1550, 30)   // une mesure lente
    f.setHidden(true); f.advance(5000); f.setHidden(false)
    f.advance(2900, 30)   // lent, mais pendant la reprise
    expect(s._state().box.dpr).toBe(2)
    f.advance(1600, 30)   // une seule mesure lente après la reprise : pas assez
    expect(s._state().box.dpr).toBe(2)
    f.advance(1600, 30)
    expect(s._state().box.dpr).toBe(1.5)
  })
  test('téléphone rapide : rien ne baisse', () => {
    const f = setup()
    const s = f.make('zénith')
    f.advance(10000, 120)
    expect(s._state().box).toMatchObject({ dpr: 2, thin: false })
  })
})
