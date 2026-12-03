// Feu fluide du laboratoire (étape 5, 03/12/2026), testé sans navigateur : un faux
// WebGL2 enregistre chaque passe (programme, valeurs envoyées), une fausse horloge pilote
// les images. Le RENDU lui-même (pixels) a été comparé au labo dans un vrai Chrome sur le
// banc de Claude (hors dépôt) ; le mouvement se juge sur le Pixel de Pierre.
import { describe, expect, test } from 'vitest'
import { createFire, fireBurstStep, fireBurstUniform, fireFlicker, fireGlowPixels, FIRE_GLOW_W } from './fire'
import { FIRE_MODES, FIRE_MOINS, fireConfig } from './configs'
import { FIRE_PROGRAMS, FOG_PROGRAMS } from './fogShaders'
import { setupGl } from './fakeWebgl'
import { lcg } from './fogFallback'
import { createEmbers } from './embers'
import { makeFakeEnv } from './fakeCanvasEnv'

const SIZE = { width: 412, height: 915, dpr: 2 }

function fireOpts(f, over = {}) {
  let dark = true, lo = false
  const o = { host: f.host, mode: 'brasier', size: SIZE, isDark: () => dark, moins: () => lo, env: f.env, ...over }
  o.setDark = (v) => { dark = v }
  o.setMoins = (v) => { lo = v }
  return o
}
const framesOf = (gl, from = 0) => {
  const out = []; let cur = null
  for (const d of gl.draws.slice(from)) { if (d.prog === 'force') { cur = []; out.push(cur) } if (cur) cur.push(d) }
  return out
}
const last = (gl, prog) => [...gl.draws].reverse().find(d => d.prog === prog)
const embersWrap = (fire) => fire._embers.wrap

// ───────── calculs purs ─────────
describe('calculs du feu', () => {
  test('les programmes du feu remplacent seulement force, dye, init et show ; le reste est celui du brouillard', () => {
    for (const k of ['curl', 'vort', 'div', 'scale', 'jacobi', 'grad', 'advect']) expect(FIRE_PROGRAMS[k]).toBe(FOG_PROGRAMS[k])
    for (const k of ['force', 'dye', 'init', 'show']) expect(FIRE_PROGRAMS[k]).not.toBe(FOG_PROGRAMS[k])
    expect(Object.keys(FIRE_PROGRAMS).sort()).toEqual(Object.keys(FOG_PROGRAMS).sort())
    // le texte ne pousse pas l'air du feu ; la chaleur pousse vers le haut ; jamais d'emballement
    expect(FIRE_PROGRAMS.force).not.toContain('lineW')
    expect(FIRE_PROGRAMS.force).toContain('v.y += T * uFBuoy * uDt * 60.')
    expect(FIRE_PROGRAMS.force).toContain('v *= min(1., 26. / max(length(v), 1e-3));')
    expect(FIRE_PROGRAMS.show).toContain('float dith = (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 128.;')
    expect(FIRE_PROGRAMS.init).toBe('void main(){ o = vec4(0, 0, 0, 1); }')
  })
  test('vacillement : frémissement autour de 1, baisses soudaines ; « Moins d’effets » : ni baisse, quart de l’amplitude', () => {
    const r = lcg(7), st = { dip: 0 }
    const v = Array.from({ length: 3000 }, (_, i) => fireFlicker(st, i / 60, 1 / 60, false, r))
    expect(Math.max(...v)).toBeLessThan(1.1)
    expect(Math.min(...v)).toBeLessThan(0.85)   // une baisse soudaine a eu lieu
    expect(Math.min(...v)).toBeGreaterThan(0.6)
    let calls = 0; const counted = () => { calls++; return 0 }
    const st2 = { dip: 0 }
    const lo = Array.from({ length: 3000 }, (_, i) => fireFlicker(st2, i / 60, 1 / 60, true, counted))
    expect(calls).toBe(0)                        // aucun tirage : jamais de baisse
    const amp = (a) => Math.max(...a.map(x => Math.abs(x - 1)))
    expect(amp(lo)).toBeLessThanOrEqual(0.09 * FIRE_MOINS.flick + 1e-9)
    // la baisse retombe vite (en 0,5 s, il n'en reste presque rien)
    const st3 = { dip: 0.2 }; for (let i = 0; i < 30; i++) fireFlicker(st3, 0, 1 / 60, true, counted)
    expect(st3.dip).toBeLessThan(0.2 * Math.exp(-2.9))
  })
  test('gerbes : écart tiré entre les bornes du mode, jamais avec « Moins d’effets »', () => {
    for (const m of ['bougie', 'brasier', 'inferno']) {
      const cfg = fireConfig(m), r = lcg(m.length * 31), st = { burst: null, next: 0 }
      const starts = []
      for (let now = 1; now < 600000; now += 16) {
        const b = fireBurstStep(st, now, cfg, false, r)
        if (b) {
          starts.push(now)
          expect(b.dur).toBeGreaterThanOrEqual(1600); expect(b.dur).toBeLessThanOrEqual(3000)
          expect(b.x).toBeGreaterThanOrEqual(0.15); expect(b.x).toBeLessThanOrEqual(0.85)
          expect(b.p / cfg.burst[2]).toBeGreaterThanOrEqual(0.49); expect(b.p / cfg.burst[2]).toBeLessThanOrEqual(0.91)
        }
      }
      const gaps = starts.slice(1).map((t, i) => t - starts[i])
      // écart entre deux départs = durée de la gerbe (1,6 à 3 s) + attente du mode
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(cfg.burst[0] + 1600)
      expect(Math.max(...gaps)).toBeLessThanOrEqual(cfg.burst[1] + 3000 + 32)
      expect(starts.length).toBeGreaterThan(600000 / (cfg.burst[1] + 3000) - 2)
    }
    const st = { burst: null, next: 0 }
    for (let now = 1; now < 100000; now += 16) expect(fireBurstStep(st, now, fireConfig('inferno'), true, Math.random)).toBeNull()
  })
  test('valeur de la gerbe : nulle au départ et à la fin, pleine au milieu', () => {
    const b = { x: 0.4, t0: 1000, dur: 2000, p: 1.2, w: 0.07 }
    expect(fireBurstUniform(null, 0)).toEqual([0.5, 0, 0.1, 0])
    expect(fireBurstUniform(b, 1000)[1]).toBe(0)
    expect(fireBurstUniform(b, 2000)).toEqual([0.4, 1.2, 0.07, 0])
    expect(fireBurstUniform(b, 3000)[1]).toBeCloseTo(0, 9)
  })
  test('lueur de secours : plus forte en bas ; ronde pour la bougie ; sombre = lumière, clair = teinte', () => {
    const w = FIRE_GLOW_W, h = 107
    const at = (px, i, j) => px[(j * w + i) * 4]
    const g = fireGlowPixels(w, h, fireConfig('brasier'), true)
    expect(at(g, 24, h - 1)).toBeGreaterThan(at(g, 24, 0) * 5)
    expect(g[3]).toBe(255)
    const b = fireGlowPixels(w, h, fireConfig('bougie'), true)
    expect(at(b, 24, h - 1)).toBeGreaterThan(at(b, 2, h - 1) * 1.25)   // la bougie éclaire au centre
    expect(at(b, 24, h - 1)).toBeGreaterThan(at(g, 24, h - 1) * 1.3)   // et plus fort qu’un brasier (lueur 0,55 contre 0,3)
    const l = fireGlowPixels(w, h, fireConfig('inferno'), false)
    expect(at(l, 24, 0)).toBeGreaterThan(250)                          // en clair : presque blanc en haut (sans effet en « produit »)
    expect(l[(h - 1) * w * 4 + 24 * 4 + 2]).toBeLessThan(l[(h - 1) * w * 4 + 24 * 4])   // bleu retiré en bas : teinte chaude
  })
})

// ───────── simulation (faux WebGL2) ─────────
describe('feu WebGL2', () => {
  test('grilles du brouillard (air 64 × 142, feu 168 × 373), programmes du feu, rien au départ', () => {
    const { f, gl } = setupGl()
    const fire = createFire(fireOpts(f))
    expect(fire.kind).toBe('webgl')
    expect(fire._sim().size).toMatchObject({ SW: 64, SH: 142, DW: 168, DH: 373 })
    expect(gl.draws).toHaveLength(1)
    expect(gl.draws[0].prog).toBe('init')
    expect(fire._wrap.dataset.vfxFire).toBe('webgl')
    expect(fire._wrap.dataset.vfxInfo).toBe('feu WebGL (air 64×142, feu 168×373, pression 18)')
    // la simulation dessous, les braises au-dessus
    expect(fire._wrap.children.map(c => c.tagName)).toEqual(['CANVAS', 'DIV'])
    expect(fire._wrap.children[1]).toBe(embersWrap(fire))
    fire.kill()
  })
  test('une image : les passes du labo, la chaleur lue par force, 18 calculs de pression, affichage à l’écran', () => {
    const { f, gl } = setupGl()
    const fire = createFire(fireOpts(f, { mode: 'inferno' }))
    f.advance(1000 / 60 * 3)
    const fr = framesOf(gl)
    expect(fr.length).toBe(3)
    expect(fr[2].map(d => d.prog)).toEqual(['force', 'curl', 'vort', 'div', 'scale', ...Array(18).fill('jacobi'), 'grad', 'advect', 'dye', 'show'])
    const [force] = fr[2], vort = fr[2][2], dye = fr[2].at(-2), show = fr[2].at(-1)
    const c = FIRE_MODES.inferno
    expect(force.u).toMatchObject({ uFBuoy: c.buoy, uFHeat: c.heat, uAmb: 0.35, uFire: c.fire, uFGlow: c.glow, uFPool: 0, uFLT: 0, uFGust: 0 })
    expect(force.u.uFBurst).toEqual([0.5, 0, 0.1, 0])
    expect(force.tex).toEqual(['uVel', 'uDye'])   // l'air chaud monte : force lit la chaleur
    expect(dye.tex).toEqual(['uVel', 'uSrc'])
    expect(vort.u.uC).toBeCloseTo(18 * 0.7, 9)
    expect(dye.u.uFFlick).toBe(show.u.uFFlick)
    expect(Math.abs(show.u.uFFlick - 1)).toBeLessThan(0.3)
    expect(show.toScreen).toBe(true)
    expect(show.size).toEqual([168, 373])
    expect(dye.u.uT).toEqual([1 / 168, 1 / 373])
    expect(force.u.uT).toEqual([1 / 64, 1 / 142])
    fire.kill()
  })
  test('thème lu en direct (sombre / clair) ; « Moins d’effets » en direct : remous et tourbillons à 40 %', () => {
    const { f, gl } = setupGl()
    const o = fireOpts(f)
    const fire = createFire(o)
    f.advance(50)
    expect(last(gl, 'show').u.uFLT).toBe(0)
    o.setDark(false); f.advance(20)
    expect(last(gl, 'show').u.uFLT).toBe(1)
    o.setMoins(true); f.advance(20)
    expect(last(gl, 'force').u.uAmb).toBeCloseTo(0.35 * 0.4, 9)
    expect(last(gl, 'vort').u.uC).toBeCloseTo(18 * 0.7 * 0.4, 9)
    o.setMoins(false); f.advance(20)
    expect(last(gl, 'force').u.uAmb).toBeCloseTo(0.35, 9)
    fire.kill()
  })
  test('gerbes : une flamme s’élève (uFBurst) et une fontaine d’étincelles jaillit ; aucune avec « Moins d’effets »', () => {
    const { f, gl } = setupGl({ seed: 5 })
    const fire = createFire(fireOpts(f, { mode: 'inferno' }))
    let maxP = 0, maxEmb = 0
    for (let i = 0; i < 600; i++) { f.advance(1000 / 60); maxP = Math.max(maxP, last(gl, 'force').u.uFBurst[1]); maxEmb = Math.max(maxEmb, fire._embers.count.embers) }
    expect(maxP).toBeGreaterThan(0.5)
    fire.kill()
    // même chose avec « Moins d'effets » : jamais de gerbe
    const s2 = setupGl({ seed: 5 })
    const o = fireOpts(s2.f, { mode: 'inferno' }); o.setMoins(true)
    const fire2 = createFire(o)
    let max2 = 0, maxEmb2 = 0
    for (let i = 0; i < 600; i++) { s2.f.advance(1000 / 60); max2 = Math.max(max2, last(s2.gl, 'force').u.uFBurst[1]); maxEmb2 = Math.max(maxEmb2, fire2._embers.count.embers) }
    expect(max2).toBe(0)
    expect(maxEmb2).toBeLessThan(maxEmb / 3)
    fire2.kill()
  })
  test('changement de segment : rafale de côté (flammes et braises), jamais avec « Moins d’effets »', () => {
    const { f, gl } = setupGl()
    const o = fireOpts(f)
    const fire = createFire(o)
    f.advance(500)
    const before = fire._embers.count.embers
    fire.react()
    f.advance(1000 / 60)
    const g = last(gl, 'force').u.uFGust
    expect(Math.abs(g)).toBeGreaterThan(0.24); expect(Math.abs(g)).toBeLessThan(0.56)
    expect(fire._embers.count.embers).toBeGreaterThanOrEqual(before + 4)
    f.advance(5000)
    expect(Math.abs(last(gl, 'force').u.uFGust)).toBeLessThan(Math.abs(g) * Math.exp(-4))   // la rafale retombe
    o.setMoins(true)
    fire.react(); f.advance(1000 / 60)
    expect(Math.abs(last(gl, 'force').u.uFGust)).toBeLessThan(0.01)
    fire.kill()
  })
  test('qualité automatique : pression 18 → 12 → 8, puis feu 168 → 120 si les images dépassent 20 ms', () => {
    const { f, gl } = setupGl()
    const fire = createFire(fireOpts(f))
    f.advance(1700, 40)
    expect(framesOf(gl).at(-1).filter(d => d.prog === 'jacobi')).toHaveLength(12)
    f.advance(6000, 40)
    expect(fire._sim().size.DW).toBe(120)
    expect(fire._wrap.dataset.vfxInfo).toContain('feu 120×')
    fire.kill()
  })
  test('rotation : la simulation et les braises changent de taille', () => {
    const { f } = setupGl()
    const fire = createFire(fireOpts(f))
    fire.resize({ width: 915, height: 412, dpr: 2 })
    expect(fire._sim().size).toMatchObject({ W: 915, H: 412, SW: 64, SH: 29 })
    const c = embersWrap(fire).children[0]
    expect([c.width, c.height]).toEqual([1830, 824])
    fire.kill()
  })
  test('fin du bloc : fondu de 4 s (braises 3 s), puis tout est retiré et rendu', () => {
    const { f, gl } = setupGl()
    let done = 0
    const fire = createFire(fireOpts(f, { onDone: () => done++ }))
    f.advance(1000)
    fire.end()
    expect(fire._wrap.style.transition).toBe('opacity 4000ms cubic-bezier(0.37, 0, 0.63, 1)')
    expect(fire._wrap.style.opacity).toBe('0')
    expect(embersWrap(fire).style.transition).toBe('opacity 3000ms ease')
    f.advance(4000)
    expect(done).toBe(0)
    expect(framesOf(gl).length).toBeGreaterThan(290)   // le feu bouge pendant le fondu
    f.advance(200)
    expect(done).toBe(1)
    expect(fire.done).toBe(true)
    expect(f.host.children).toHaveLength(0)
    expect(gl.textures.size).toBe(0); expect(gl.fbs.size).toBe(0); expect(gl.programs.size).toBe(0)
    expect(gl.lost).toBe(true)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
  test('on quitte l’histoire en pleine gerbe : tout est retiré tout de suite (minuteurs des étincelles compris)', () => {
    const { f, gl } = setupGl({ seed: 5 })
    const fire = createFire(fireOpts(f, { mode: 'inferno' }))
    let n = 0
    while (n++ < 2000 && !(last(gl, 'force')?.u.uFBurst[1] > 0)) f.advance(1000 / 60)
    expect(f.pending().timers).toBeGreaterThan(0)   // étincelles de la gerbe en attente
    fire.kill()
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
    expect(gl.textures.size).toBe(0)
  })
  test('app cachée : plus aucune image ; au retour, pas de bond', () => {
    const { f, gl } = setupGl()
    const fire = createFire(fireOpts(f))
    f.advance(200)
    const n = gl.draws.length
    f.setHidden(true); f.advance(3000)
    expect(gl.draws.length).toBe(n)
    f.setHidden(false); f.advance(1000 / 60)
    expect(last(gl, 'force').u.uDt).toBeCloseTo(1 / 60, 3)
    fire.kill()
  })
})

// ───────── version de secours ─────────
describe('feu de secours', () => {
  for (const [why, opts] of [['sans WebGL2', { webgl: false }], ['sans textures flottantes', { gl: { floatExt: false } }], ['programme refusé', { gl: { compileOk: false } }]]) {
    test(`${why} : lueur qui vacille + braises, jamais d’écran vide`, () => {
      const { f, gl } = setupGl(opts)
      const o = fireOpts(f)
      const fire = createFire(o)
      expect(fire.kind).toBe('secours')
      expect(fire._wrap.dataset.vfxInfo).toBe('feu de secours (lueur et braises)')
      const [glow, emb] = fire._wrap.children
      expect(glow.tagName).toBe('CANVAS')
      expect(glow.dataset.vfxFireGlow).toBe('')
      expect(emb).toBe(embersWrap(fire))
      expect([glow.width, glow.height]).toEqual([48, 107])
      const seen = new Set()
      for (let i = 0; i < 120; i++) { f.advance(1000 / 60); seen.add(glow.style.opacity) }
      expect(seen.size).toBeGreaterThan(20)                    // elle vacille
      for (const v of seen) { expect(+v).toBeGreaterThan(0.5); expect(+v).toBeLessThanOrEqual(1) }
      expect(fire._embers.count.embers).toBeGreaterThan(0)
      // thème clair : lueur repeinte
      expect(glow.dataset.dark).toBe('1'); o.setDark(false); f.advance(20); expect(glow.dataset.dark).toBe('0')
      if (gl) expect(gl.draws.filter(d => d.toScreen)).toHaveLength(0)
      fire.end(); f.advance(4200)
      expect(f.host.children).toHaveLength(0)
      expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
    })
  }
  test('contexte perdu en cours de lecture : la lueur prend la place, sous les braises ; plus aucun dessin WebGL', () => {
    const { f, gl } = setupGl()
    const fire = createFire(fireOpts(f))
    f.advance(500)
    fire._onLost()
    expect(fire.kind).toBe('secours')
    expect(gl.textures.size).toBe(0)
    const kids = fire._wrap.children
    expect(kids).toHaveLength(2)
    expect(kids[0].dataset.vfxFireGlow).toBe('')
    expect(kids[1]).toBe(embersWrap(fire))
    const n = gl.draws.length
    f.advance(500)
    expect(gl.draws.length).toBe(n)
    expect(kids[0].style.opacity).not.toBe('')
    fire._onLost()   // une seule fois
    expect(fire._wrap.children).toHaveLength(2)
    fire.kill()
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
})

// ───────── braises seules ─────────
describe('braises', () => {
  const mk = (over = {}) => {
    const f = makeFakeEnv({ seed: 9 })
    let lo = false
    const e = createEmbers({ host: f.host, mode: 'inferno', size: SIZE, isDark: () => true, moins: () => lo, env: f.env, ...over })
    return { f, e, setMoins: (v) => { lo = v } }
  }
  test('fontaine d’étincelles : 40 à 80 étincelles en 0,35 s ; aucune avec « Moins d’effets »', () => {
    const a = mk()
    a.e.fountain(0.5, 1, 1000)
    expect(a.f.pending().timers).toBeGreaterThanOrEqual(40); expect(a.f.pending().timers).toBeLessThanOrEqual(80)
    const b = mk(); b.setMoins(true)
    b.e.fountain(0.5, 1, 1000)
    expect(b.f.pending().timers).toBe(0)
    a.e.kill(); expect(a.f.pending().timers).toBe(0)
  })
  test('« Moins d’effets » : quatre fois moins de braises, pas de braises floues', () => {
    const run = (lo) => { const r = mk(); r.setMoins(lo); let n = 0, bok = 0; for (let i = 0; i < 600; i++) { r.e.step(i * 1000 / 60, 1000 / 60); n += r.e.count.embers; bok += r.e.count.bokeh } return { n, bok } }
    const full = run(false), lo = run(true)
    expect(lo.n).toBeLessThan(full.n * 0.4); expect(lo.n).toBeGreaterThan(full.n * 0.1)
    expect(full.bok).toBeGreaterThan(0); expect(lo.bok).toBe(0)
  })
})
