// Sous-marin du laboratoire (étape 4, 01/12/2026), testé sans navigateur : faux WebGL2
// (chaque dessin et ses valeurs), fausse toile 2D (fakeCanvasEnv), faux SVG, horloge à
// la main. Le RENDU de l'eau a été comparé au labo dans un vrai Chrome (banc de Claude).
import { describe, expect, test } from 'vitest'
import { createUnderwater, swellEnvelope, uwNoiseMap, UW_TILE, UW_QUALITY, createUwGovernor } from './underwater'
import { makeFakeEnv } from './fakeCanvasEnv'

const HOST = { width: 412, height: 915 }

function makeFakeGl({ ok = true } = {}) {
  const st = { draws: [], lost: false, deleted: 0 }
  let cur = null
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ACTIVE_UNIFORMS: 5, TRIANGLES: 6,
    getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext: () => { st.lost = true } } : null),
    createShader: (type) => ({ type, src: '' }), shaderSource: (s, src) => { s.src = src }, compileShader: () => {},
    getShaderParameter: (s) => ok || s.type === 1, getShaderInfoLog: () => 'erreur', deleteShader: () => { st.deleted++ },
    createProgram: () => ({ sh: [], names: [] }), attachShader: (p, s) => p.sh.push(s),
    linkProgram: (p) => { const n = new Set(); for (const s of p.sh) for (const m of s.src.matchAll(/uniform\s+(?:vec[234]|float|sampler2D)\s+([^;]+);/g)) m[1].split(',').forEach(x => n.add(x.trim())); p.names = [...n] },
    getProgramParameter: (p, k) => (k === 4 ? true : p.names.length), getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: p.names[i] }), getUniformLocation: (p, n) => ({ n }),
    useProgram: () => { cur = {} }, createVertexArray: () => ({}), bindVertexArray: () => {}, deleteVertexArray: () => {}, deleteProgram: () => {},
    viewport: () => {}, uniform1f: (l, v) => { cur[l.n] = v },
    uniform2fv: (l, v) => { cur[l.n] = [...v] }, uniform3fv: (l, v) => { cur[l.n] = [...v] },
    drawArrays: () => { st.draws.push({ ...cur }) },
  }
  return { gl, st }
}

function setup({ webgl = true, glOk = true, seed = 4 } = {}) {
  const f = makeFakeEnv({ seed })
  const fake = webgl ? makeFakeGl({ ok: glOk }) : null
  const create = f.env.document.createElement
  f.canvases = []
  f.svg = []
  const decorate = (n) => {
    n.dataset = {}; n.listeners = {}; n.attrs = {}
    n.addEventListener = (k, fn) => { n.listeners[k] = fn }
    n.removeEventListener = (k) => { delete n.listeners[k] }
    n.setAttribute = (k, v) => { n.attrs[k] = String(v) }
    n.setAttributeNS = (ns, k, v) => { n.attrs[k] = String(v) }
    n.replaceChild = (a, b) => { const i = n.children.indexOf(b); if (i >= 0) { n.children[i] = a; a.parent = n; b.parent = null } }
    return n
  }
  f.env.document = {
    createElement(tag) {
      const n = decorate(create(tag))
      if (tag === 'canvas') {
        const c2 = n.getContext
        n.getContext = (type) => (type === 'webgl2' ? (fake ? fake.gl : null) : c2(type))
        f.canvases.push(n)
      }
      return n
    },
    createElementNS(ns, tag) { const n = decorate(create(tag)); f.svg.push([tag, n]); return n },
  }
  f.env.noiseUrl = () => 'data:bruit'
  f.size = { ...HOST }
  Object.defineProperty(f.host, 'offsetWidth', { get: () => f.size.width })
  Object.defineProperty(f.host, 'offsetHeight', { get: () => f.size.height })
  return { f, gl: fake?.st }
}
// Élément du texte : comme un vrai navigateur, il réécrit url(#x) en url("#x") et compte les écritures.
const el = () => {
  let v = ''
  const e = { writes: 0, style: {} }
  Object.defineProperty(e.style, 'filter', { get: () => v, set: (x) => { e.writes++; v = String(x).replace(/url\(#([^)]+)\)/, 'url("#$1")') } })
  return e
}
const url = (id) => `url("#${id}")`
function opts(f, over = {}) {
  let elem = el(), rect = { x: 28, y: 220, width: 356, height: 72 }
  const o = {
    host: f.host, mode: 'profond', size: { width: 999, height: 999, dpr: 2 }, isDark: () => true, moins: () => false, env: f.env,
    getElement: () => elem, getBackdropRect: () => rect, ...over,
  }
  o.setElement = (e) => { elem = e }
  o.setRect = (r) => { rect = r }
  return o
}
const lastDraw = (gl) => gl.draws.at(-1)
const filterOf = (f) => f.svg.find(([t]) => t === 'filter')[1]
const dispOf = (f) => f.svg.find(([t]) => t === 'feDisplacementMap')[1]
// dessins des particules (toile 2D des particules : la 1re toile 2D créée après l'eau)
const drawImages = (f, from = 0) => f.ops.slice(from).filter(o => o[1] === 'drawImage').length

describe('calculs du sous-marin', () => {
  test('carte de bruit du texte : raccord invisible aux bords (elle se répète), centrée, canal bleu neutre', () => {
    const T = 40, d = uwNoiseMap(T), N = T * 2, at = (i, j) => (j * N + i) * 4
    expect(d.length).toBe(N * N * 4)
    const step = (a, b) => Math.abs(d[a] - d[b])
    let inside = 0
    for (let j = 0; j < N; j++) for (let i = 0; i + 1 < N; i++) inside = Math.max(inside, step(at(i, j), at(i + 1, j)))
    for (let j = 0; j < N; j++) {
      expect(step(at(N - 1, j), at(0, j))).toBeLessThanOrEqual(inside)            // bord droit → bord gauche
      expect(step(at(j, N - 1) + 1, at(j, 0) + 1)).toBeLessThanOrEqual(inside + 1) // bas → haut (canal G)
    }
    for (const [i, j] of [[0, 0], [3, 17], [11, 29]]) {
      expect(d[at(i, j) + 2]).toBe(128)
      expect(d[at(i, j) + 3]).toBe(255)
    }
    let mn = 255, mx = 0
    for (let k = 0; k < d.length; k += 4) { mn = Math.min(mn, d[k]); mx = Math.max(mx, d[k]) }
    expect(mn).toBeGreaterThanOrEqual(18); expect(mx).toBeLessThanOrEqual(238)
    expect(UW_TILE).toBe(300)
  })
  test('poussée visqueuse : monte en ~1 s, s’éteint en 3 à 4 s', () => {
    expect(swellEnvelope(0)).toBe(0)
    const peakAt = [...Array(400)].map((_, i) => i / 100).reduce((b, u) => (swellEnvelope(u) > swellEnvelope(b) ? u : b), 0)
    expect(peakAt).toBeGreaterThan(0.6); expect(peakAt).toBeLessThan(1.2)
    expect(swellEnvelope(4)).toBeLessThan(swellEnvelope(peakAt) * 0.15)
    expect(swellEnvelope(6)).toBeLessThan(swellEnvelope(peakAt) * 0.04)
  })
  test('qualité automatique : eau en 1/3, puis particules allégées ; jamais de remontée', () => {
    const g = createUwGovernor(); let t = 1
    const run = (ms, dur) => { for (let e = 0; e < dur; e += ms) { t += ms; g.tick(t, ms) } }
    run(16, 3000); expect(g.level).toBe(0)
    run(25, 1600); expect(g.level).toBe(1)
    run(25, 5000); expect(g.level).toBe(2)
    run(10, 3000); expect(g.level).toBe(2)
    expect(UW_QUALITY).toEqual([{ res: 1 / 2, part: 1 }, { res: 1 / 3, part: 1 }, { res: 1 / 3, part: 0.5 }])
  })
})

describe('eau (faux WebGL2)', () => {
  test('dans le calque fourni (calque arrière), à sa taille ; eau à demi-résolution ; particules nettes', () => {
    const { f } = setup()
    const uw = createUnderwater(opts(f))
    expect(uw.kind).toBe('webgl')
    const wrap = f.host.children[0]
    expect(wrap.dataset.vfxUnderwater).toBe('')
    const [water, part] = f.canvases
    expect([water.width, water.height]).toEqual([206, 458]) // 412 × 915 / 2 (taille du calque, pas du cadre)
    expect([part.width, part.height]).toEqual([824, 1830])
    expect(wrap.dataset.vfxInfo).toBe('sous-marin WebGL (eau 206×458)')
  })

  test('une image = un dessin de l’eau avec les réglages du labo (sombre, profond)', () => {
    const { f, gl } = setup()
    createUnderwater(opts(f))
    f.advance(1000 / 60)
    const u = lastDraw(gl)
    expect(u).toMatchObject({ uTop: [0.05, 0.11, 0.17], uDeep: [0.01, 0.035, 0.065], uLight: [0.3, 0.45, 0.5], uCaus: 0.18, uRays: 0.16, uLT: 0, uAbyss: 0, uScale: 3.4, uDim: 0 })
    expect(u.uAspect).toBeCloseTo(412 / 915, 9)
    expect(u.uSwell).toEqual([0.5, 0])
  })

  test('abysse en clair ; thème lu en direct (sans redémarrer)', () => {
    const { f, gl } = setup()
    let dark = false
    createUnderwater(opts(f, { mode: 'abyssal', isDark: () => dark }))
    f.advance(1000 / 60)
    expect(lastDraw(gl)).toMatchObject({ uLT: 1, uAbyss: 1, uTop: [0.56, 0.59, 0.61], uCaus: 0 })
    const n = f.canvases.length
    dark = true
    f.advance(1000 / 60)
    expect(lastDraw(gl)).toMatchObject({ uLT: 0, uTop: [0.035, 0.075, 0.13] })
    expect(f.canvases.length).toBe(n + 3) // particules redessinées dans la couleur du thème
  })

  test('temps réel : même temps à 60 et à 120 images/s ; « Moins d’effets » : moitié moins vite', () => {
    const a = setup(), b = setup(), c = setup()
    createUnderwater(opts(a.f)); createUnderwater(opts(b.f)); createUnderwater(opts(c.f, { moins: () => true }))
    a.f.advance(2000, 60); b.f.advance(2000, 120); c.f.advance(2000, 60)
    expect(lastDraw(a.gl).uTime).toBeCloseTo(lastDraw(b.gl).uTime, 1)
    expect(lastDraw(a.gl).uTime).toBeCloseTo(2, 1)
    expect(lastDraw(c.gl).uTime).toBeCloseTo(1, 1)
  })

  test('app cachée : rien n’est calculé, et le temps reprend sans saut', () => {
    const { f, gl } = setup()
    createUnderwater(opts(f))
    f.advance(1000)
    const t0 = lastDraw(gl).uTime, n = gl.draws.length
    f.setHidden(true); f.advance(5000)
    expect(gl.draws.length).toBe(n)
    f.setHidden(false); f.advance(100)
    expect(lastDraw(gl).uTime - t0).toBeLessThan(0.2)
  })

  test('téléphone qui peine : eau en 1/3 de résolution, puis particules allégées', () => {
    const { f } = setup()
    const uw = createUnderwater(opts(f))
    f.advance(1700, 30)
    expect([f.canvases[0].width, f.canvases[0].height]).toEqual([137, 305])
    f.advance(1600, 30)
    expect(uw._state().level).toBe(2)
    expect(f.host.children[0].dataset.vfxInfo).toBe('sous-marin WebGL (eau 137×305, particules allégées)')
  })
})

describe('particules', () => {
  const countFrame = (o) => { const { f } = setup(); createUnderwater(opts(f, o)); f.advance(1000 / 60); const n = f.ops.length; f.advance(1000 / 60); return drawImages(f, n) }
  test('nombres du labo : surface 34, profond 54 ; abysse : 70 + 5 lueurs + 9 grosses ; pas de bulles', () => {
    const { f } = setup()
    expect(createUnderwater(opts(f, { mode: 'surface' }))._state().snow).toHaveLength(34)
    expect(createUnderwater(opts(f))._state().snow).toHaveLength(54)
    const ab = createUnderwater(opts(f, { mode: 'abyssal' }))._state()
    expect([ab.snow.length, ab.glow.length, ab.bok.length]).toEqual([70, 5, 9])
    expect(countFrame({ mode: 'surface' })).toBe(34)
    expect(countFrame({ mode: 'surface', isDark: () => false })).toBe(26)
  })
  test('« Moins d’effets » : un quart des particules', () => {
    expect(countFrame({ moins: () => true })).toBe(14) // 54 → 14
  })
  test('elles dérivent avec un courant lent et restent dans le calque', () => {
    const { f } = setup()
    const uw = createUnderwater(opts(f))
    const before = uw._state().snow.map(p => [p.x, p.y])
    f.advance(3000)
    const after = uw._state().snow
    expect(after.some((p, i) => Math.abs(p.y - before[i][1]) > 1)).toBe(true)
    expect(after.every(p => p.x >= -10 && p.x <= 422 && p.y >= -10 && p.y <= 925)).toBe(true)
  })
})

describe('texte qui ondule', () => {
  test('seule la phrase lue reçoit le filtre (nom unique), qui suit la phrase', () => {
    const { f } = setup()
    const o = opts(f), a = el(), b = el()
    o.setElement(a)
    const uw = createUnderwater(o)
    f.advance(100)
    expect(a.style.filter).toBe(url(uw.filterId))
    expect(filterOf(f).attrs.id).toBe(uw.filterId)
    o.setElement(b); f.advance(100)
    expect(a.style.filter).toBe('')
    expect(b.style.filter).toBe(url(uw.filterId))
    const uw2 = createUnderwater(opts(f))
    expect(uw2.filterId).not.toBe(uw.filterId)
  })
  test('filtre du labo : région, carte de bruit en 2 couches, déplacement', () => {
    const { f } = setup()
    createUnderwater(opts(f))
    expect(filterOf(f).attrs).toMatchObject({ x: '-5%', y: '-30%', width: '110%', height: '160%', filterUnits: 'objectBoundingBox', primitiveUnits: 'userSpaceOnUse' })
    const imgs = f.svg.filter(([t]) => t === 'feImage').map(([, n]) => n.attrs)
    expect(imgs.map(i => [i.href, i.width])).toEqual([['data:bruit', '600'], ['data:bruit', '780']])
    expect(dispOf(f).attrs).toMatchObject({ in: 'SourceGraphic', in2: 'm', xChannelSelector: 'R', yChannelSelector: 'G' })
  })
  test('l’onde monte doucement vers 21 px (profond), 30 % avec « Moins d’effets »', () => {
    const run = (lo) => { const { f } = setup(); const uw = createUnderwater(opts(f, { moins: () => lo })); f.advance(500); const early = uw._state().amp; f.advance(20000); return [early, uw._state().amp, Number(dispOf(f).attrs.scale)] }
    const [e, a, s] = run(false)
    expect(e).toBeLessThan(5)
    expect(a).toBeGreaterThan(21 * 0.6); expect(a).toBeLessThan(21 * 1.05)
    expect(s).toBeCloseTo(a, 1)
    const [, b] = run(true)
    expect(b / a).toBeGreaterThan(0.2); expect(b / a).toBeLessThan(0.4)
  })
  test('deux sous-marins qui se croisent (fin d’un bloc, début du suivant) : la phrase garde l’ondulation du nouveau', () => {
    const { f } = setup()
    const a = el(), b = el()
    const o1 = opts(f); o1.setElement(a)
    const old = createUnderwater(o1)
    f.advance(1000)
    old.end()                          // fin du bloc : l'onde retombe sur SA phrase
    o1.setElement(b); f.advance(100)
    expect(a.style.filter).toBe(url(old.filterId))
    expect(b.style.filter).toBe('')
    const o2 = opts(f); o2.setElement(b)
    const neu = createUnderwater(o2)  // le bloc suivant commence sur la phrase b
    f.advance(6000)                    // l'ancien a fini
    expect(old.done).toBe(true)
    expect(a.style.filter).toBe('')
    expect(b.style.filter).toBe(url(neu.filterId))
    // même si l'ancien filtre était encore sur la phrase du nouveau, le nouveau le reprend
    b.style.filter = 'url(#autre)'; f.advance(100)
    expect(b.style.filter).toBe(url(neu.filterId))
    const w = b.writes; f.advance(1000)
    expect(b.writes).toBe(w) // posé une fois, pas réécrit à chaque image
  })
  test('pas de carte de bruit (navigateur qui refuse) : l’eau sans ondulation, aucun filtre posé', () => {
    const { f } = setup()
    f.env.noiseUrl = () => null
    const o = opts(f), a = el(); o.setElement(a)
    createUnderwater(o); f.advance(200)
    expect(a.style.filter).toBe('')
    expect(f.svg).toHaveLength(0)
  })
})

describe('changement de segment', () => {
  test('poussée visqueuse calée sur la phrase (repère du calque arrière), puis éteinte', () => {
    const { f, gl } = setup()
    const o = opts(f)
    const uw = createUnderwater(o)
    f.advance(500)
    o.setRect({ x: 28, y: 400, width: 356, height: 100 })
    uw.react()
    f.advance(900)
    const s = lastDraw(gl).uSwell
    expect(s[0]).toBeCloseTo(1 - 450 / 915, 9)
    expect(s[1]).toBeCloseTo(swellEnvelope(0.9) * 0.5, 2) // force du labo : moitié de l'enveloppe
    f.advance(7000)
    expect(lastDraw(gl).uSwell[1]).toBe(0)
  })
  test('l’ondulation se renforce un instant', () => {
    const { f } = setup()
    const uw = createUnderwater(opts(f))
    f.advance(20000)
    const base = Number(dispOf(f).attrs.scale)
    uw.react(); f.advance(900)
    expect(Number(dispOf(f).attrs.scale)).toBeGreaterThan(base * 1.1)
  })
  test('rien avec « Moins d’effets », ni sans texte', () => {
    for (const o of [{ moins: () => true }, { getBackdropRect: () => null }]) {
      const { f, gl } = setup()
      const uw = createUnderwater(opts(f, o))
      f.advance(200); uw.react(); f.advance(900)
      expect(lastDraw(gl).uSwell[1]).toBe(0)
    }
  })
})

describe('entrée, sortie, mémoire', () => {
  test('fondu d’entrée 4 s ; sortie 5 s pendant que l’onde retombe à zéro ; puis tout est libéré', () => {
    const { f, gl } = setup()
    let done = 0
    const o = opts(f, { onDone: () => done++ }), a = el(); o.setElement(a)
    const uw = createUnderwater(o)
    const wrap = f.host.children[0]
    expect(wrap.style.transition).toBe('opacity 4000ms cubic-bezier(0.37, 0, 0.63, 1)')
    expect(wrap.style.opacity).toBe('1')
    f.advance(20000)
    const a0 = uw._state().amp
    uw.end()
    expect(wrap.style.transition).toBe('opacity 5000ms cubic-bezier(0.37, 0, 0.63, 1)')
    expect(wrap.style.opacity).toBe('0')
    f.advance(2250)
    expect(uw._state().amp).toBeCloseTo(a0 * 0.5, 0) // l'onde retombe (elle ne reste pas figée)
    expect(a.style.filter).not.toBe('')
    f.advance(2400)
    expect(uw._state().amp).toBeLessThan(a0 * 0.05)
    f.advance(600)
    expect(done).toBe(1)
    expect(uw.done).toBe(true)
    expect(a.style.filter).toBe('')
    expect(f.host.children).toHaveLength(0)
    expect(gl.lost).toBe(true)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
  test('on quitte l’histoire : tout retiré tout de suite', () => {
    const { f, gl } = setup()
    const o = opts(f), a = el(); o.setElement(a)
    const uw = createUnderwater(o)
    f.advance(300)
    uw.end(); uw.kill()
    expect(a.style.filter).toBe('')
    expect(f.host.children).toHaveLength(0)
    expect(gl.lost).toBe(true)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
  test('rotation : nouvelles tailles lues sur le calque', () => {
    const { f } = setup()
    const uw = createUnderwater(opts(f))
    f.size = { width: 915, height: 412 }
    uw.resize()
    expect([f.canvases[0].width, f.canvases[0].height]).toEqual([458, 206])
    expect([f.canvases[1].width, f.canvases[1].height]).toEqual([1830, 824])
  })
})

describe('secours (jamais d’écran vide)', () => {
  test('pas de WebGL2 : dégradé d’eau aux couleurs du mode, particules et ondulation gardées', () => {
    const { f } = setup({ webgl: false })
    const o = opts(f), a = el(); o.setElement(a)
    const uw = createUnderwater(o)
    expect(uw.kind).toBe('secours')
    f.advance(1000 / 60)
    const bg = f.host.children[0].children[0]
    expect(bg.tagName).toBe('DIV') // un simple dégradé, pas de toile WebGL vide
    expect(bg.style.background).toMatch(/^linear-gradient\(rgb\(12\.75,28\.05,43\.35\),rgb\(2\.55\d*,8\.92\d*,16\.575\)\)$/)
    expect(a.style.filter).toBe(url(uw.filterId))
    expect(f.host.children[0].dataset.vfxInfo).toBe('sous-marin de secours (eau sans reflets)')
  })
  test('programme qui ne se compile pas : secours, contexte rendu', () => {
    const { f, gl } = setup({ glOk: false })
    expect(createUnderwater(opts(f)).kind).toBe('secours')
    expect(gl.lost).toBe(true)
  })
  test('contexte perdu en cours de lecture : le dégradé remplace l’eau, le reste continue', () => {
    const { f, gl } = setup()
    const uw = createUnderwater(opts(f))
    f.advance(300)
    f.canvases[0].listeners.webglcontextlost()
    expect(uw.kind).toBe('secours')
    expect(gl.lost).toBe(true)
    const wrap = f.host.children[0]
    expect(wrap.children[0].tagName).toBe('DIV')
    const n = gl.draws.length, m = f.ops.length
    f.advance(200)
    expect(gl.draws.length).toBe(n)
    expect(drawImages(f, m)).toBeGreaterThan(0)
    expect(wrap.children[0].style.background).toContain('linear-gradient')
  })
})
