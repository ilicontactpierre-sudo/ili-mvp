// Machine à fumée du laboratoire (étape 5 bis, 07/12/2026), testée sans navigateur :
// faux WebGL2 (chaque passe et ses valeurs), fausse horloge. Le rendu lui-même a été
// comparé au labo sur le banc de Claude (hors dépôt) ; le mouvement se juge sur le Pixel.
import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { createMachine, machineJets, machineJetUniforms, machineLine } from './machine'
import { MACHINE_MODES, MACHINE_MOINS, machineConfig, machineColor } from './configs'
import { FOG_PROGRAMS, MACHINE_PROGRAMS } from './fogShaders'
import { fogLine } from './fog'
import { createFogFallback, lcg } from './fogFallback'
import { setupGl } from './fakeWebgl'

const SIZE = { width: 412, height: 915, dpr: 2 }
function opts(f, over = {}) {
  let dark = true, lo = false, rect = { x: 30, y: 220, width: 352, height: 60 }, idx = 3
  const o = {
    host: f.host, mode: 'dense', size: SIZE, isDark: () => dark, moins: () => lo, env: f.env,
    getLiveRect: () => rect, getSettledRect: () => rect, getIndex: () => idx, textLength: () => 60, ...over,
  }
  o.setDark = (v) => { dark = v }; o.setMoins = (v) => { lo = v }
  o.move = (y) => { rect = { ...rect, y } }; o.next = () => { idx++ }
  return o
}
const last = (gl, prog) => [...gl.draws].reverse().find(d => d.prog === prog)
const frames = (gl) => { const out = []; let cur = null; for (const d of gl.draws) { if (d.prog === 'force') { cur = []; out.push(cur) } if (cur) cur.push(d) } return out }

describe('calculs de la machine', () => {
  test('programmes : seuls force, dye, init et show changent ; jets lus par force et dye', () => {
    for (const k of ['curl', 'vort', 'div', 'scale', 'jacobi', 'grad', 'advect']) expect(MACHINE_PROGRAMS[k]).toBe(FOG_PROGRAMS[k])
    for (const k of ['force', 'dye', 'show']) expect(MACHINE_PROGRAMS[k]).not.toBe(FOG_PROGRAMS[k])
    expect(MACHINE_PROGRAMS.init).toBe('void main(){ o = vec4(0, 0, 0, 1); }')
    expect(MACHINE_PROGRAMS.force).toContain('v += (dir * 42. * jw - v) * clamp(wj * .6, 0., 1.);')
    expect(MACHINE_PROGRAMS.dye).toContain('d += exp(-dot(rel, rel) / (J.w * J.w * 2.)) * jw * uDt * 1.8 * uDens;')
    expect(MACHINE_PROGRAMS.dye).toContain('d += (0. - d) * min(1., uRelax * mix(1., uSlow, z) * uDt);')
    expect(MACHINE_PROGRAMS.show).toContain('float a = (1. - exp(-dd * 1.5)) * uOp * (1. - .45 * zoneW(vUv));')
    // pas de chasse du brouillard (elle ne sert qu'au brouillard dans le labo)
    expect(MACHINE_PROGRAMS.force).not.toContain('uChase')
  })
  test('réglages (labo), léger par défaut', () => {
    expect(MACHINE_MODES).toEqual({
      léger: { dens: 0.9, op: 0.62, every: [6000, 11000], n: 1 },
      dense: { dens: 1, op: 0.72, every: [3500, 7000], n: 2 },
      épais: { dens: 1.1, op: 0.82, every: [1800, 4000], n: 3 },
    })
    for (const m of [null, '', 'xyz']) expect(machineConfig(m)).toEqual({ mode: 'léger', ...MACHINE_MODES.léger })
    expect(machineColor(true)).toEqual([0.84, 0.86, 0.885])
    expect(machineColor(false)).toEqual([0.6, 0.63, 0.66])
  })
  test('salves de jets : 1 à n jets, depuis un bord, vers l’intérieur ; écart du mode (× 2 avec « Moins d’effets »)', () => {
    for (const m of ['léger', 'dense', 'épais']) {
      const c = machineConfig(m), r = lcg(m.length * 7), counts = new Set(), sides = new Set()
      for (let k = 0; k < 400; k++) {
        const now = k * 10000, { jets, next } = machineJets(c, now, false, r)
        counts.add(jets.length)
        expect(next - now).toBeGreaterThanOrEqual(c.every[0]); expect(next - now).toBeLessThanOrEqual(c.every[1])
        jets.forEach((j, i) => {
          expect(j.t0 - now).toBeGreaterThanOrEqual(i * 120); expect(j.t0 - now).toBeLessThanOrEqual(i * 500)
          expect(j.dur).toBeGreaterThanOrEqual(500); expect(j.dur).toBeLessThanOrEqual(1400)
          if (j.x < 0) { sides.add('g'); expect(Math.cos(j.a)).toBeGreaterThan(0) }          // vers la droite
          else if (j.x > 1) { sides.add('d'); expect(Math.cos(j.a)).toBeLessThan(0) }        // vers la gauche
          else { sides.add('b'); expect(j.y).toBe(-0.01); expect(Math.sin(j.a)).toBeGreaterThan(0.8) }   // vers le haut
        })
      }
      expect([...counts].sort()).toEqual(Array.from({ length: c.n }, (_, i) => i + 1))
      expect([...sides].sort()).toEqual(['b', 'd', 'g'])
      const lo = machineJets(c, 0, true, lcg(3)), hi = machineJets(c, 0, false, lcg(3))
      expect(lo.next).toBeCloseTo(hi.next * MACHINE_MOINS.every, 6)
    }
  })
  test('une salve vient surtout d’un même bord (7 fois sur 10 par jet)', () => {
    const c = machineConfig('épais'), r = lcg(21)
    let multi = 0, same = 0
    const side = (j) => (j.x < 0 ? 'g' : j.x > 1 ? 'd' : 'b')
    for (let k = 0; k < 2000; k++) {
      const { jets } = machineJets(c, 0, false, r)
      if (jets.length < 2) continue
      multi++
      if (jets.every(j => side(j) === side(jets[0]))) same++
    }
    expect(same / multi).toBeGreaterThan(0.5)   // au hasard total : moins de 0,25
  })
  test('un jet : attaque sèche (70 ms), puissance tenue, extinction en 300 ms ; moitié avec « Moins d’effets »', () => {
    const j = { t0: 1000, dur: 800, p: 1, s: 0, r: 0.03, x: -0.01, y: 0.3, a: 0.2 }
    const w = (t, lo = false) => machineJetUniforms([j], t, lo).w[0]
    expect(w(999)).toBe(0)
    expect(w(1035)).toBeGreaterThan(0.35); expect(w(1035)).toBeLessThan(0.55)
    expect(w(1400)).toBeGreaterThan(0.59)   // puissance tenue : 0,6 à 1 (léger frémissement)
    expect(w(1950)).toBeGreaterThan(0.3); expect(w(1950)).toBeLessThan(0.55)
    expect(w(2099)).toBeLessThan(0.01)
    expect(machineJetUniforms([j], 2101, false).live).toEqual([])
    expect(w(1400, true)).toBeCloseTo(w(1400) * 0.5, 9)
    // trois jets au plus en même temps
    const many = Array.from({ length: 5 }, () => ({ ...j }))
    expect(machineJetUniforms(many, 1400, false).w.filter(x => x > 0)).toHaveLength(3)
  })
  test('ligne lue : celle du brouillard, plus épaisse (26 px)', () => {
    const r = { x: 30, y: 220, width: 352, height: 60 }
    expect(machineLine(r, 412, 915)).toEqual({ ...fogLine(r, 412, 915), lineR: 56 / 915 })
    expect(machineLine(null, 412, 915)).toBeNull()
  })
})

describe('machine WebGL2', () => {
  test('grilles (air 64 × 142, fumée 240 × 533), rien au départ, passes du labo', () => {
    const { f, gl } = setupGl()
    const m = createMachine(opts(f))
    expect(m.kind).toBe('webgl')
    expect(m._sim.size).toMatchObject({ SW: 64, SH: 142, DW: 240, DH: 533 })
    expect(gl.draws.map(d => d.prog)).toEqual(['init'])
    expect(m._wrap.dataset.vfxInfo).toBe('machine WebGL (air 64×142, fumée 240×533, pression 18)')
    f.advance(1000 / 60 * 2)
    const fr = frames(gl).at(-1)
    expect(fr.map(d => d.prog)).toEqual(['force', 'curl', 'vort', 'div', 'scale', ...Array(18).fill('jacobi'), 'grad', 'advect', 'dye', 'show'])
    const [force] = fr, vort = fr[2], dye = fr.at(-2), show = fr.at(-1)
    expect(force.u).toMatchObject({ uForce: 1, uAmb: 1, uZoneOn: 1, uLineR: 56 / 915 })
    expect(vort.u.uC).toBeCloseTo(18 * 1.4, 9)
    expect(dye.u).toMatchObject({ uRelax: 0.05, uSlow: 0.18, uCut: 0.3, uDens: 1 })
    expect(show.u).toMatchObject({ uCol: [0.84, 0.86, 0.885], uOp: 0.72 })
    expect(show.toScreen).toBe(true)
    m.kill()
  })
  test('jets : la 1re salve part vers 0,5 s, puis au rythme du mode ; jets envoyés à force et dye', () => {
    const { f, gl } = setupGl({ seed: 4 })
    const m = createMachine(opts(f, { mode: 'épais' }))
    f.advance(400)
    expect(last(gl, 'force').u.uJw).toEqual([0, 0, 0])
    let first = null, salves = 0, prev = false
    for (let i = 0; i < 60 * 30; i++) {
      f.advance(1000 / 60)
      const fw = last(gl, 'force').u.uJw, dw = last(gl, 'dye').u.uJw
      expect(dw).toEqual(fw)
      const on = fw.some(x => x > 0)
      if (on && first === null) first = i
      if (on && !prev) salves++
      prev = on
    }
    expect(first).toBeLessThan(20)
    expect(m._jets().length).toBeLessThanOrEqual(6)   // les jets finis sont oubliés
    expect(salves).toBeGreaterThan(30 / 4.5)
    expect(salves).toBeLessThan(30 / 1.5 + 2)
    m.kill()
  })
  test('le texte qui défile pousse l’air ; un geste à chaque défilement', () => {
    const { f, gl } = setupGl()
    const o = opts(f)
    const m = createMachine(o)
    f.advance(100)
    o.next(); o.move(150); f.advance(1000 / 60); o.move(100); f.advance(1000 / 60)
    const u = last(gl, 'force').u
    expect(u.uLineOn).toBe(1)
    expect(u.uLineVel[1]).toBeGreaterThan(0)
    expect(u.uPw.some(x => x > 0) || f.advance(200) || last(gl, 'force').u.uPw.some(x => x > 0)).toBe(true)
    m.kill()
  })
  test('« Moins d’effets » en direct : ni poussée ni sillage, remous et tourbillons à 40 %, jets à moitié', () => {
    const { f, gl } = setupGl({ seed: 4 })
    const o = opts(f, { mode: 'épais' })
    const m = createMachine(o)
    o.setMoins(true); f.advance(1000 / 60)
    expect(last(gl, 'force').u).toMatchObject({ uForce: 0, uAmb: 0.4 })
    expect(last(gl, 'vort').u.uC).toBeCloseTo(18 * 1.4 * 0.4, 9)
    expect(last(gl, 'dye').u.uCut).toBe(0)
    let maxW = 0
    for (let i = 0; i < 600; i++) { f.advance(1000 / 60); maxW = Math.max(maxW, ...last(gl, 'force').u.uJw) }
    expect(maxW).toBeGreaterThan(0); expect(maxW).toBeLessThanOrEqual(1.2 * 0.5)
    o.setMoins(false); f.advance(1000 / 60)
    expect(last(gl, 'force').u.uForce).toBe(1)
    m.kill()
  })
  test('thème lu en direct', () => {
    const { f, gl } = setupGl()
    const o = opts(f)
    const m = createMachine(o)
    f.advance(20); expect(last(gl, 'show').u.uCol).toEqual([0.84, 0.86, 0.885])
    o.setDark(false); f.advance(20); expect(last(gl, 'show').u.uCol).toEqual([0.6, 0.63, 0.66])
    m.kill()
  })
  test('qualité automatique : pression 18 → 12 → 8, puis fumée 240 → 168', () => {
    const { f, gl } = setupGl()
    const m = createMachine(opts(f))
    f.advance(1700, 40)
    expect(frames(gl).at(-1).filter(d => d.prog === 'jacobi')).toHaveLength(12)
    f.advance(6000, 40)
    expect(m._sim.size.DW).toBe(168)
    expect(m._wrap.dataset.vfxInfo).toContain('fumée 168×')
    m.kill()
  })
  test('fin du bloc : fondu de 7 s, puis tout est retiré et rendu', () => {
    const { f, gl } = setupGl()
    let done = 0
    const m = createMachine(opts(f, { onDone: () => done++ }))
    f.advance(500)
    m.end()
    expect(m._wrap.style.transition).toBe('opacity 7000ms cubic-bezier(0.37, 0, 0.63, 1)')
    f.advance(7000); expect(done).toBe(0)
    f.advance(200); expect(done).toBe(1)
    expect(f.host.children).toHaveLength(0)
    expect(gl.textures.size).toBe(0); expect(gl.programs.size).toBe(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
  test('rotation : la simulation change de taille, fumée gardée à 240', () => {
    const { f } = setupGl()
    const m = createMachine(opts(f))
    m.resize({ width: 915, height: 412, dpr: 2 })
    expect(m._sim.size).toMatchObject({ W: 915, H: 412, DW: 240 })
    m.kill()
  })
})

describe('machine de secours', () => {
  for (const [why, o] of [['sans WebGL2', { webgl: false }], ['programme refusé', { gl: { compileOk: false } }]]) {
    test(`${why} : brume de secours légère, jamais d’écran vide`, () => {
      const { f } = setupGl(o)
      const m = createMachine(opts(f, { mode: 'épais' }))
      expect(m.kind).toBe('secours')
      expect(f.host.children).toHaveLength(1)
      expect(f.host.children[0].dataset.vfxFog).toBe('secours')
      expect(f.host.children[0].dataset.vfxInfo).toBe('machine de secours (brume légère)')
      // toujours la brume LÉGÈRE (2 nappes), même pour une machine « épaisse »
      const count = (n) => 1 + (n.children ?? []).reduce((a, c) => a + count(c), 0)
      const ref = setupGl({ webgl: false })
      createFogFallback({ host: ref.f.host, mode: 'léger', size: SIZE, isDark: () => true, moins: () => false, env: ref.f.env })
      const dense = setupGl({ webgl: false })
      createFogFallback({ host: dense.f.host, mode: 'épais', size: SIZE, isDark: () => true, moins: () => false, env: dense.f.env })
      expect(count(f.host)).toBe(count(ref.f.host))
      expect(count(dense.f.host)).not.toBe(count(ref.f.host))
      m.end(); f.advance(8000)
      expect(f.host.children).toHaveLength(0)
      expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
    })
  }
  test('contexte perdu : la brume de secours arrive, plus aucun dessin WebGL', () => {
    const { f, gl } = setupGl()
    const m = createMachine(opts(f))
    f.advance(300)
    m._onLost()
    m._onLost()   // une seule fois
    expect(m.kind).toBe('secours')
    expect(gl.textures.size).toBe(0)
    const n = gl.draws.length
    f.advance(500)
    expect(gl.draws.length).toBe(n)
    expect(f.host.children).toHaveLength(1)
    m.kill()
    expect(f.host.children).toHaveLength(0)
    expect(f.pending()).toEqual({ rafs: 0, timers: 0 })
  })
})

test('calque (garde) : classe vfx-ambiance (« Moins d’effets » l’atténue), type machine branché', () => {
  const src = readFileSync(new URL('./MachineLayer.jsx', import.meta.url), 'utf8')
  expect(src).toContain('<div ref={machineRef} className="vfx-ambiance" style={{')
  expect(src).toContain("useParticleEffect({ type: 'machine', create: createMachine, activeType, activeMode, hostRef, textBand: false })")
})
