// Brouillard du laboratoire (étape 3, 30/11/2026), testé sans navigateur : un faux
// WebGL2 enregistre chaque passe (programme, cible, valeurs envoyées), une fausse
// horloge pilote les images. Le RENDU lui-même (pixels) a été comparé au labo dans un
// vrai Chrome sur le banc de Claude (hors dépôt).
import { describe, expect, test } from 'vitest'
import { createFog, createFogGovernor, fogDt, fogLine, fogPuffs, makeFogGesture, shiftOf, FOG_QUALITY } from './fog'
import { createFogFallback, fogTextureAlpha, lcg, FOG_TEX_W, FOG_TEX_H } from './fogFallback'
import { makeFakeEnv } from './fakeCanvasEnv'

const SIZE = { width: 412, height: 915, dpr: 2 }
const TEXT = { x: 28, y: 220, width: 356, height: 72 }

// ───────── faux WebGL2 ─────────
function makeFakeGl({ floatExt = true, compileOk = true } = {}) {
  const K = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ACTIVE_UNIFORMS: 5,
    TEXTURE_2D: 6, RGBA16F: 7, RGBA: 8, HALF_FLOAT: 9, TEXTURE_MIN_FILTER: 10, TEXTURE_MAG_FILTER: 11,
    LINEAR: 12, TEXTURE_WRAP_S: 13, TEXTURE_WRAP_T: 14, CLAMP_TO_EDGE: 15, FRAMEBUFFER: 16,
    COLOR_ATTACHMENT0: 17, FRAMEBUFFER_COMPLETE: 18, BLEND: 19, TRIANGLES: 20, TEXTURE0: 100,
  }
  const st = { draws: [], textures: new Set(), fbs: new Set(), programs: new Set(), lost: false, cur: null, target: null, viewport: null, texSizes: [] }
  let bound = null
  const gl = {
    ...K,
    getExtension: (n) => {
      if (n === 'WEBGL_lose_context') return { loseContext: () => { st.lost = true } }
      if (n === 'EXT_color_buffer_float') return floatExt ? {} : null
      return null
    },
    createShader: (type) => ({ type, src: '' }),
    shaderSource: (s, src) => { s.src = src },
    compileShader: () => {},
    getShaderParameter: (s) => compileOk || s.type === K.VERTEX_SHADER,
    getShaderInfoLog: () => 'erreur',
    deleteShader: () => {},
    createProgram: () => { const p = { shaders: [], uniforms: [] }; st.programs.add(p); return p },
    attachShader: (p, s) => p.shaders.push(s),
    linkProgram: (p) => {
      const names = new Set()
      for (const s of p.shaders) for (const m of s.src.matchAll(/uniform\s+(?:vec[234]|float|sampler2D)\s+([^;]+);/g)) m[1].split(',').forEach(n => names.add(n.trim()))
      p.uniforms = [...names]
    },
    getProgramParameter: (p, k) => (k === K.LINK_STATUS ? true : p.uniforms.length),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }),
    getUniformLocation: (p, n) => ({ p, n }),
    deleteProgram: (p) => st.programs.delete(p),
    createTexture: () => { const t = {}; st.textures.add(t); return t },
    bindTexture: (k, t) => { bound = t },
    texImage2D: (k, l, f, w, h) => { bound.w = w; bound.h = h },
    texParameteri: () => {},
    deleteTexture: (t) => st.textures.delete(t),
    createFramebuffer: () => { const f = {}; st.fbs.add(f); return f },
    bindFramebuffer: (k, f) => { st.target = f },
    framebufferTexture2D: (k, a, t2, tex) => { st.target.tex = tex },
    checkFramebufferStatus: () => K.FRAMEBUFFER_COMPLETE,
    deleteFramebuffer: (f) => st.fbs.delete(f),
    createVertexArray: () => ({}), bindVertexArray: () => {}, deleteVertexArray: () => {},
    disable: () => {}, activeTexture: () => {}, uniform1i: () => {},
    useProgram: (p) => { st.cur = { p, u: {} } },
    uniform1f: (l, v) => { st.cur.u[l.n] = v },
    uniform2fv: (l, v) => { st.cur.u[l.n] = [...v] }, uniform3fv: (l, v) => { st.cur.u[l.n] = [...v] }, uniform4fv: (l, v) => { st.cur.u[l.n] = [...v] },
    viewport: (x, y, w, h) => { st.viewport = [w, h] },
    drawArrays: () => {
      const src = st.cur.p.shaders[1].src
      st.draws.push({ prog: progName(src), u: st.cur.u, toScreen: st.target == null, size: st.viewport })
    },
  }
  return { gl, st }
}
// Nom du programme d'après son code (premières lignes propres à chacun).
const SIGS = [
  ['force', 'uniform vec2 uLineVel'], ['curl', 'o = vec4(.5 * (R - L - T + B)'], ['vort', 'uniform float uC;'],
  ['div', 'o = vec4(.5 * (R - L + T - B)'], ['scale', 'uniform float uK;'], ['jacobi', 'uniform sampler2D uP, uDiv;'],
  ['grad', 'uniform sampler2D uP, uVel;'], ['advect', 'uniform float uDiss;'], ['dye', 'uniform vec2 uSimT;'],
  ['init', 'float fogInit'], ['show', 'uniform vec3 uCol;'],
]
const progName = (src) => SIGS.find(([, s]) => src.includes(s))?.[0] ?? '?'

// Faux navigateur (fakeCanvasEnv) + toiles WebGL2 + attributs `dataset` et événements.
function setup({ gl: glOpts = {}, webgl = true, seed = 3 } = {}) {
  const f = makeFakeEnv({ seed })
  const fake = webgl ? makeFakeGl(glOpts) : null
  const create = f.env.document.createElement
  f.canvases = []
  f.env.document = {
    createElement(tag) {
      const n = create(tag)
      n.dataset = {}
      n.listeners = {}
      n.addEventListener = (k, fn) => { n.listeners[k] = fn }
      n.removeEventListener = (k) => { delete n.listeners[k] }
      if (tag === 'canvas') {
        const ctx2d = n.getContext
        n.getContext = (type) => (type === 'webgl2' ? (fake ? fake.gl : null) : ctx2d(type))
        f.canvases.push(n)
      }
      return n
    },
  }
  return { f, gl: fake?.st }
}
function fogOpts(f, over = {}) {
  let rect = { ...TEXT }, index = 0
  const o = {
    host: f.host, mode: 'léger', size: SIZE, isDark: () => true, moins: () => false, env: f.env,
    getLiveRect: () => rect, getSettledRect: () => ({ ...TEXT }), getIndex: () => index, textLength: () => 60,
    ...over,
  }
  o.move = (y) => { rect = { ...rect, y } }
  o.setIndex = (i) => { index = i }
  return o
}
const framesOf = (gl, from = 0) => {
  const out = []; let cur = null
  for (const d of gl.draws.slice(from)) { if (d.prog === 'force') { cur = []; out.push(cur) } if (cur) cur.push(d) }
  return out
}
const last = (gl, prog) => [...gl.draws].reverse().find(d => d.prog === prog)

// ───────── calculs purs ─────────
describe('calculs du brouillard', () => {
  test('dt de la simulation entre 1/120 et 1/30 s (comme le labo)', () => {
    expect(fogDt(16.67)).toBeCloseTo(0.01667, 5)
    expect(fogDt(1)).toBe(1 / 120)
    expect(fogDt(500)).toBe(1 / 30)
  })
  test('ligne et zone du texte dans le repère de la simulation (y vers le haut)', () => {
    const g = fogLine(TEXT, 412, 915)
    const cy = 1 - (220 + 36) / 915
    expect(g.line.map(v => +v.toFixed(6))).toEqual([34 / 412, cy, 378 / 412, cy].map(v => +v.toFixed(6)))
    expect(g.lineR).toBeCloseTo(50 / 915, 9)
    expect(g.zone.map(v => +v.toFixed(6))).toEqual([206 / 412, cy, 178 / 412, 36 / 915].map(v => +v.toFixed(6)))
    expect(fogLine(null, 412, 915)).toBeNull()
    expect(fogLine({ ...TEXT, height: 0 }, 412, 915)).toBeNull()
    expect(fogLine(TEXT, 0, 915)).toBeNull()
  })
  test('geste : 1 à 2 bouffées pour une phrase courte, jusqu’à 3 pour une longue ; plus ample et plus lent', () => {
    const zone = [0.5, 0.7, 0.4, 0.04]
    const counts = (len) => new Set(Array.from({ length: 200 }, (_, i) => {
      return makeFogGesture(zone, len, -1, 0, 1, lcg(i * 7919 + 1)).length
    }))
    expect([...counts(30)].sort()).toEqual([1, 2])
    expect([...counts(110)].sort()).toEqual([1, 2, 3])
    const fixed = () => 0.5
    const short = makeFogGesture(zone, 33, -1, 1000, 1, fixed)[0]
    const long = makeFogGesture(zone, 99, -1, 1000, 1, fixed)[0]
    expect(long.r).toBeGreaterThan(short.r)
    expect(long.dur).toBeGreaterThan(short.dur)
    expect(long.a).toBeLessThan(short.a)
    expect(makeFogGesture(zone, 33, -1, 1000, 1, fixed).seed).toBe(50)
    expect(short).toEqual({ x: 0.5, y: 0.015, r: 0.07 * Math.sqrt(0.6), sw: 0.25 + 0.325, a: 9.5 / Math.sqrt(0.6), t0: 1000 + 130 * 0.6, dur: 510 * 0.6 })
    // force proportionnelle à k (« Moins d'effets » : 0,3)
    expect(makeFogGesture(zone, 33, -1, 0, 0.3, fixed)[0].a).toBeCloseTo(short.a * 0.3, 9)
    // le sens du texte décale les bouffées
    expect(makeFogGesture(zone, 33, 1, 0, 1, fixed)[0].y).toBeCloseTo(-0.015, 9)
  })
  test('bouffées : intensité nulle avant et après, maximale au milieu', () => {
    const g = [{ x: 0.3, y: 0, r: 0.1, sw: 0.5, a: 10, t0: 100, dur: 400 }]
    expect(fogPuffs(g, 50).w[0]).toBe(0)
    expect(fogPuffs(g, 50).live).toBe(true)
    expect(fogPuffs(g, 300).w[0]).toBeCloseTo(10, 9)
    expect(fogPuffs(g, 200).w[0]).toBeCloseTo(10 * Math.SQRT1_2 ** 1.5, 9) // montée en sin^1,5
    expect(fogPuffs(g, 300).P[0]).toEqual([0.3, 0, 0.1, 0.5])
    expect(fogPuffs(g, 500)).toMatchObject({ live: false, w: [0, 0, 0] })
    expect(fogPuffs(null, 0).live).toBe(false)
  })
  test('qualité automatique : un cran toutes les 1,5 s si les images dépassent 20 ms, jamais de remontée', () => {
    const g = createFogGovernor()
    let t = 1
    const run = (ms, dur) => { let changed = 0; for (let e = 0; e < dur; e += ms) { t += ms; if (g.tick(t, ms)) changed++ } return changed }
    run(16, 3000); expect(g.level).toBe(0)
    run(25, 1600); expect(g.level).toBe(1)
    run(25, 10000); expect(g.level).toBe(FOG_QUALITY.length - 1)
    run(10, 5000); expect(g.level).toBe(FOG_QUALITY.length - 1)
    expect(FOG_QUALITY.map(q => [q.jacobi, q.mist])).toEqual([[18, 168], [12, 168], [8, 168], [8, 120]])
  })
  test('déplacement restant du texte (secours) : position finale − position actuelle', () => {
    expect(shiftOf(() => ({ y: 200 }), () => ({ y: 330 }))).toBe(-130)
    expect(shiftOf(() => null, () => ({ y: 330 }))).toBe(0)
  })
  test('texture de secours : identique à chaque fois, plus dense au sol, jamais vide en haut', () => {
    const a = fogTextureAlpha(11)
    expect(a.length).toBe(FOG_TEX_W * FOG_TEX_H)
    expect(fogTextureAlpha(11)).toEqual(a)
    expect(fogTextureAlpha(23)).not.toEqual(a)
    const row = (y) => a.slice(y * FOG_TEX_W, (y + 1) * FOG_TEX_W).reduce((s, v) => s + v, 0)
    expect(row(FOG_TEX_H - 1)).toBeGreaterThan(row(0) * 1.6)
    expect(Math.max(...a)).toBeLessThanOrEqual(1)
  })
})

// ───────── simulation (faux WebGL2) ─────────
describe('brouillard WebGL2', () => {
  test('grilles du labo : air 64 × 142, brume 168 × 373 (téléphone 412 × 915) ; brume de départ', () => {
    const { f, gl } = setup()
    const fog = createFog(fogOpts(f))
    expect(fog.kind).toBe('webgl')
    expect(fog._sim.size).toMatchObject({ SW: 64, SH: 142, DW: 168, DH: 373 })
    expect([f.canvases[0].width, f.canvases[0].height]).toEqual([168, 373])
    expect(gl.draws.map(d => d.prog)).toEqual(['init'])
    expect(gl.draws[0].u.uDens).toBe(0.55)
    expect(gl.draws[0].u.uZoneOn).toBe(1)
    expect(f.host.children[0].dataset.vfxFog).toBe('webgl')
  })

  test('une image = les passes du labo, dans l’ordre, 18 calculs de pression, affichage à l’écran', () => {
    const { f, gl } = setup()
    createFog(fogOpts(f))
    f.advance(1000 / 60)
    const [frame] = framesOf(gl)
    expect(frame.map(d => d.prog)).toEqual(['force', 'curl', 'vort', 'div', 'scale', ...Array(18).fill('jacobi'), 'grad', 'advect', 'dye', 'show'])
    expect(frame.filter(d => d.toScreen).map(d => d.prog)).toEqual(['show'])
    expect(frame.at(-1).size).toEqual([168, 373])
    expect(frame.find(d => d.prog === 'scale').u.uK).toBe(0.8)
  })

  test('réglages du labo envoyés à la simulation', () => {
    const { f, gl } = setup()
    createFog(fogOpts(f, { mode: 'dense' }))
    f.advance(1000 / 60)
    expect(last(gl, 'force').u).toMatchObject({ uForce: 1, uChase: 1.6 })
    expect(last(gl, 'force').u.uAmb).toBeCloseTo(1.1, 9)
    expect(last(gl, 'vort').u.uC).toBeCloseTo(18 * 0.6, 9)
    expect(last(gl, 'advect').u.uDiss).toBe(0.8)
    expect(last(gl, 'dye').u).toMatchObject({ uRelax: 0.22, uSlow: 0.18, uDens: 0.8 })
    expect(last(gl, 'dye').u.uCut).toBeCloseTo(1.1, 9)
    expect(last(gl, 'show').u.uOp).toBe(0.8)
    expect(last(gl, 'show').u.uCol).toEqual([0.8, 0.83, 0.86])
    expect(last(gl, 'dye').u.uT.map(v => +v.toFixed(8))).toEqual([1 / 168, 1 / 373].map(v => +v.toFixed(8)))
    expect(last(gl, 'jacobi').u.uT.map(v => +v.toFixed(8))).toEqual([1 / 64, 1 / 142].map(v => +v.toFixed(8)))
  })

  test('thème lu en direct : la couleur change sans redémarrer', () => {
    const { f, gl } = setup()
    let dark = true
    createFog(fogOpts(f, { isDark: () => dark }))
    f.advance(1000 / 60)
    expect(last(gl, 'show').u.uOp).toBe(0.62)
    dark = false
    f.advance(1000 / 60)
    expect(last(gl, 'show').u.uCol).toEqual([0.42, 0.45, 0.49])
    expect(last(gl, 'show').u.uOp).toBeCloseTo(0.93, 9) // thème clair : plus épais (choix D)
  })

  test('« Moins d’effets » en direct : remous et tourbillons à 40 %, plus de poussée, chasse à 30 %, 10 calculs de pression', () => {
    const { f, gl } = setup()
    let lo = false
    createFog(fogOpts(f, { moins: () => lo }))
    f.advance(1000 / 60)
    lo = true
    const from = gl.draws.length
    f.advance(1000 / 60)
    const [frame] = framesOf(gl, from)
    expect(frame.filter(d => d.prog === 'jacobi')).toHaveLength(10)
    const u = frame[0].u
    expect(u.uForce).toBe(0)
    expect(u.uChase).toBe(0.3)
    expect(u.uAmb).toBeCloseTo(0.44, 9)
    expect(frame.find(d => d.prog === 'vort').u.uC).toBeCloseTo(18 * 0.4 * 0.6, 9)
  })

  test('texte immobile : ni poussée ni geste ; texte qui défile : poussée et geste de 1 à 3 bouffées', () => {
    const { f, gl } = setup()
    const o = fogOpts(f)
    createFog(o)
    f.advance(500)
    expect(last(gl, 'force').u.uLineOn).toBe(0)
    expect(last(gl, 'force').u.uPw).toEqual([0, 0, 0])
    // le texte monte (on avance d'un segment) : 130 px en 0,7 s
    let y = TEXT.y + 130
    o.setIndex(1); o.move(y)
    f.advance(1000 / 60) // l'élément lu change : pas de mouvement compté
    expect(last(gl, 'force').u.uLineOn).toBe(0)
    const seen = { on: 0, puffs: 0, vel: 0 }
    for (let i = 0; i < 42; i++) {
      y -= 130 / 42; o.move(y); f.advance(1000 / 60)
      const u = last(gl, 'force').u
      if (u.uLineOn > 0.05) seen.on++
      if (u.uPw.some(w => w > 0)) seen.puffs++
      if (u.uLineVel[1] > 0) seen.vel++ // le texte monte : l'air est poussé vers le haut
    }
    expect(seen.on).toBeGreaterThan(30)
    expect(seen.puffs).toBeGreaterThan(5)
    expect(seen.vel).toBeGreaterThan(30)
    // la ligne et la zone suivent le texte actuel
    const z = last(gl, 'dye').u.uZone
    expect(z[1]).toBeCloseTo(1 - (y + 36) / 915, 6)
    // le texte s'arrête : plus de poussée, le geste finit
    f.advance(3000)
    expect(last(gl, 'force').u.uLineOn).toBe(0)
    expect(last(gl, 'force').u.uPw).toEqual([0, 0, 0])
  })

  test('poussée proportionnelle à la vitesse du texte (pleine à 40 px/s)', () => {
    const { f, gl } = setup()
    const o = fogOpts(f)
    createFog(o)
    f.advance(100)
    let y = TEXT.y
    for (let i = 0; i < 5; i++) { y -= 0.3; o.move(y); f.advance(1000 / 60) } // 18 px/s
    expect(last(gl, 'force').u.uLineOn).toBeCloseTo(18 / 40, 2)
  })

  test('deux défilements séparés : deux gestes', () => {
    const { f, gl } = setup()
    const o = fogOpts(f)
    createFog(o)
    f.advance(100)
    let y = TEXT.y
    const seeds = new Set()
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 30; i++) { y -= 3; o.move(y); f.advance(1000 / 60); seeds.add(last(gl, 'force').u.uSeed) }
      f.advance(500)
    }
    seeds.delete(0)
    expect(seeds.size).toBe(2)
  })

  test('un seul geste par défilement, même s’il dure', () => {
    const { f, gl } = setup()
    const o = fogOpts(f)
    createFog(o)
    f.advance(100)
    let y = TEXT.y, seeds = new Set()
    for (let i = 0; i < 60; i++) { y -= 3; o.move(y); f.advance(1000 / 60); seeds.add(last(gl, 'force').u.uSeed) }
    seeds.delete(0)
    expect(seeds.size).toBe(1)
  })

  test('« Moins d’effets » : geste à 30 % de sa force', () => {
    const run = (lo) => {
      const { f, gl } = setup({ seed: 9 })
      const o = fogOpts(f, { moins: () => lo })
      createFog(o)
      f.advance(100)
      let y = TEXT.y, max = 0
      for (let i = 0; i < 60; i++) { y -= 3; o.move(y); f.advance(1000 / 60); max = Math.max(max, ...last(gl, 'force').u.uPw) }
      return max
    }
    expect(run(true) / run(false)).toBeCloseTo(0.3, 2)
  })

  test('même temps simulé à 60 et à 120 images/s', () => {
    const a = setup(), b = setup()
    createFog(fogOpts(a.f)); createFog(fogOpts(b.f))
    // (la 1re image compte pour 16,7 ms faute d'image précédente : on mesure après)
    a.f.advance(100, 60); b.f.advance(100, 120)
    const t0a = last(a.gl, 'force').u.uTime, t0b = last(b.gl, 'force').u.uTime
    a.f.advance(1000, 60); b.f.advance(1000, 120)
    expect(last(a.gl, 'force').u.uTime - t0a).toBeCloseTo(1, 2)
    expect(last(b.gl, 'force').u.uTime - t0b).toBeCloseTo(1, 2)
    expect(framesOf(b.gl).length).toBeGreaterThan(framesOf(a.gl).length * 1.8)
  })

  test('fondu d’entrée 6 s, sortie 7 s, puis tout est libéré', () => {
    const { f, gl } = setup()
    let done = 0
    const fog = createFog(fogOpts(f, { onDone: () => done++ }))
    const wrap = f.host.children[0]
    expect(wrap.style.transition).toBe('opacity 6000ms cubic-bezier(0.37, 0, 0.63, 1)')
    expect(wrap.style.opacity).toBe('1')
    f.advance(500)
    fog.end()
    expect(fog.stopping).toBe(true)
    expect(wrap.style.transition).toBe('opacity 7000ms cubic-bezier(0.37, 0, 0.63, 1)')
    expect(wrap.style.opacity).toBe('0')
    f.advance(6900)
    expect(done).toBe(0)
    expect(f.host.children).toHaveLength(1) // la brume reste visible pendant le fondu
    f.advance(400)
    expect(done).toBe(1)
    expect(fog.done).toBe(true)
    expect(f.host.children).toHaveLength(0)
    expect(gl.textures.size).toBe(0)
    expect(gl.fbs.size).toBe(0)
    expect(gl.programs.size).toBe(0)
    expect(gl.lost).toBe(true)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })

  test('on quitte l’histoire : tout retiré tout de suite', () => {
    const { f, gl } = setup()
    const fog = createFog(fogOpts(f))
    f.advance(200)
    fog.end(); fog.kill()
    expect(f.host.children).toHaveLength(0)
    expect(gl.textures.size).toBe(0)
    expect(gl.lost).toBe(true)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })

  test('app cachée : plus aucune image calculée', () => {
    const { f, gl } = setup()
    createFog(fogOpts(f))
    f.advance(100)
    f.setHidden(true)
    const n = gl.draws.length
    f.advance(1000)
    expect(gl.draws.length).toBe(n)
    f.setHidden(false)
    f.advance(100)
    expect(gl.draws.length).toBeGreaterThan(n)
  })

  test('rotation : nouvelle taille, textures recopiées (pas d’à-coup), aucune fuite', () => {
    const { f, gl } = setup()
    const fog = createFog(fogOpts(f))
    f.advance(100)
    const n = gl.textures.size
    const from = gl.draws.length
    fog.resize({ width: 915, height: 412, dpr: 2 })
    expect(fog._sim.size).toMatchObject({ SW: 64, SH: 29, DW: 168, DH: 76 })
    expect([f.canvases[0].width, f.canvases[0].height]).toEqual([168, 76])
    expect(gl.draws.slice(from).map(d => d.prog)).toEqual(Array(3).fill('scale')) // vitesse, pression, brume
    expect(gl.draws.slice(from).every(d => d.u.uK === 1)).toBe(true)
    expect(gl.textures.size).toBe(n)
    fog.resize({ width: 915, height: 412, dpr: 2 }) // même taille : rien
    expect(gl.draws.length).toBe(from + 3)
  })

  test('téléphone qui peine : moins de calculs de pression, puis brume plus grossière', () => {
    const { f, gl } = setup()
    createFog(fogOpts(f))
    f.advance(1700, 30) // images de 33 ms
    let [fr] = framesOf(gl, gl.draws.length - 30).slice(-1)
    expect(fr.filter(d => d.prog === 'jacobi')).toHaveLength(12)
    f.advance(3200, 30)
    ;[fr] = framesOf(gl, gl.draws.length - 30).slice(-1)
    expect(fr.filter(d => d.prog === 'jacobi')).toHaveLength(8)
    expect(f.canvases[0].width).toBe(120)
    expect(f.host.children[0].dataset.vfxInfo).toBe('brouillard WebGL (air 64×142, brume 120×267, pression 8)')
  })
})

// ───────── secours ─────────
describe('brouillard de secours (jamais d’écran vide)', () => {
  const kinds = (o) => [o.kind, o.f.host.children[0]?.dataset.vfxFog]
  test('pas de WebGL2 : les nappes du labo', () => {
    const { f } = setup({ webgl: false })
    const fog = createFog(fogOpts(f))
    expect(kinds({ kind: fog.kind, f })).toEqual(['secours', 'secours'])
  })
  test('WebGL2 sans textures flottantes : secours, et le contexte est rendu', () => {
    const { f, gl } = setup({ gl: { floatExt: false } })
    const fog = createFog(fogOpts(f))
    expect(fog.kind).toBe('secours')
    expect(gl.lost).toBe(true)
  })
  test('programme qui ne se compile pas : secours, contexte rendu', () => {
    const { f, gl } = setup({ gl: { compileOk: false } })
    const fog = createFog(fogOpts(f))
    expect(fog.kind).toBe('secours')
    expect(gl.lost).toBe(true)
    expect(f.host.children).toHaveLength(1)
  })
  test('contexte perdu en cours de lecture : le secours arrive en 1,5 s, la toile est retirée', () => {
    const { f, gl } = setup()
    let done = 0
    const fog = createFog(fogOpts(f, { onDone: () => done++ }))
    f.advance(300)
    f.canvases[0].listeners.webglcontextlost()
    expect(fog.kind).toBe('secours')
    expect(f.host.children).toHaveLength(1)
    const w = f.host.children[0]
    expect(w.dataset.vfxFog).toBe('secours')
    expect(w.style.transition).toBe('opacity 1500ms cubic-bezier(0.37, 0, 0.63, 1)')
    expect(w.children[0].style.cssText).toContain('transform:translateY(0);') // nappes déjà en place
    expect(gl.textures.size).toBe(0)
    const n = gl.draws.length
    f.advance(500)
    expect(gl.draws.length).toBe(n) // plus de simulation
    fog.end()
    f.advance(7200)
    expect(done).toBe(1)
    expect(fog.done).toBe(true)
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
  test('contexte perdu pendant la sortie : fini, sans secours', () => {
    const { f } = setup()
    let done = 0
    const fog = createFog(fogOpts(f, { onDone: () => done++ }))
    f.advance(300)
    fog.end()
    f.canvases[0].listeners.webglcontextlost()
    expect(done).toBe(1)
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
  test('nappes : 2 en léger, 3 en dense et épais, 1 seule et sans balancement avec « Moins d’effets »', () => {
    const sheets = (mode, lo = false) => {
      const { f } = setup({ webgl: false })
      createFogFallback({ host: f.host, mode, size: SIZE, isDark: () => true, moins: () => lo, env: f.env })
      const inner = f.host.children[0].children[0]
      return inner.children.filter(c => c.style.cssText.includes('animation:vfx-fog-bob') || c.style.cssText === 'position:absolute;inset:0;')
    }
    expect(sheets('léger')).toHaveLength(2)
    expect(sheets('dense')).toHaveLength(3)
    expect(sheets('épais', true)).toHaveLength(1)
    expect(sheets('épais', true)[0].style.cssText).not.toContain('animation')
  })
  test('secours : opacité du mode, fondu 6 s, sortie 7 s, entraînement des nappes borné', () => {
    const { f } = setup({ webgl: false })
    let done = 0
    const fog = createFog(fogOpts(f, { mode: 'dense', onDone: () => done++, getSettledRect: () => ({ y: 100 }), getLiveRect: () => ({ y: 500 }) }))
    const w = f.host.children[0]
    expect(w.style.opacity).toBe('0.8')
    expect(w.style.transition).toBe('opacity 6000ms cubic-bezier(0.37, 0, 0.63, 1)')
    // thème clair (étape 3 ter) : plus épais, comme la simulation ; sombre inchangé ci-dessus
    const clair = setup({ webgl: false })
    createFogFallback({ host: clair.f.host, mode: 'léger', size: SIZE, isDark: () => false, moins: () => false, env: clair.f.env })
    expect(Number(clair.f.host.children[0].style.opacity)).toBeCloseTo(0.825, 9)
    expect(w.children[0].style.cssText).toContain('transform:translateY(10%);') // les nappes montent en place
    fog.react()
    const movers = w.children[0].children.filter(c => c.children.length).map(c => c.children[0])
    const ys = movers.map(m => Number(/translate3d\(0,(-?[\d.]+)px,0\) scale\(1\.015\)/.exec(m.animations[0].frames[1].transform)[1]))
    expect(ys[0]).toBeCloseTo(-48, 9); expect(ys[1]).toBeCloseTo(-28, 9); expect(ys[2]).toBe(-60) // -400 × 0,2 = -80, borné à -60
    expect(movers[0].animations[0].opts).toMatchObject({ duration: 2800, composite: 'add' })
    fog.end()
    expect(w.style.transition).toBe('opacity 7000ms cubic-bezier(0.37, 0, 0.63, 1)')
    f.advance(7200)
    expect(done).toBe(1)
    expect(f.host.children).toHaveLength(0)
  })
})
