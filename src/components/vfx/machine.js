// Machine à fumée (étape 5 bis, 07/12/2026) — reprise du laboratoire (`machineC` =
// `fogC` sorte 3, version 1795623183-ae00), prise telle quelle le 03/12 :
//  - même simulation de fluide que le brouillard (vfx/fog.js) avec les programmes de la
//    machine (vfx/fogShaders.js, MACHINE_PROGRAMS), fumée plus fine (240 de large) ;
//  - salves de jets au hasard depuis les bords (gauche, droite, bas) : attaque sèche
//    « pschhh », puis la fumée s'ouvre en volutes, s'étale et traîne ;
//  - la phrase qui défile pousse l'air et creuse un sillage irrégulier ; un geste
//    (1 à 3 bouffées) à chaque défilement, comme le brouillard ;
//  - fumée translucide, éclairée par-dessus, plus claire autour du texte.
// Adaptations à ILi, comme le brouillard : boucle commune (arrêt réel quand l'app est
// cachée), taille du cadre, qualité automatique (pression 18 → 12 → 8, puis fumée
// 240 → 168), thème et « Moins d'effets » en direct.
// Version de secours (WebGL2 absent, refusé ou perdu) : le brouillard de secours léger
// (décision du 03/12). Jamais d'écran vide.
import {
  EASE, FOG_PARAMS, FOG_MOINS, MACHINE_FADE_IN, MACHINE_FADE_OUT, MACHINE_MOINS, MACHINE_PARAMS,
  MACHINE_QUALITY, machineColor, machineConfig,
} from './configs'
import { MACHINE_PROGRAMS } from './fogShaders'
import { createFogSim, fogDt, fogLine, fogPuffs, makeFogGesture, openFogGl, shiftOf } from './fog'
import { createFogFallback } from './fogFallback'
import { createLoop } from './loop'

// ───────── calculs purs (testés) ─────────

// Une salve de jets (labo `newJets`), dans le même ordre de tirage que le labo.
// Renvoie { jets, next } : les nouveaux jets et l'heure de la salve suivante (ms).
export function machineJets(conf, now, lo, rand) {
  const jets = []
  const n = 1 + Math.floor(rand() * conf.n), side = Math.floor(rand() * 3)
  for (let i = 0; i < n; i++) {
    const sd = rand() < 0.7 ? side : Math.floor(rand() * 3)
    const j = { t0: now + i * (120 + rand() * 380), dur: 500 + rand() * 900, p: 0.75 + rand() * 0.45, s: rand() * 50, r: 0.02 + rand() * 0.014 }
    if (sd === 0) Object.assign(j, { x: -0.01, y: 0.06 + rand() * 0.42, a: -0.15 + rand() * 0.65 })                   // bord gauche
    else if (sd === 1) Object.assign(j, { x: 1.01, y: 0.06 + rand() * 0.42, a: Math.PI + 0.15 - rand() * 0.65 })    // bord droit
    else Object.assign(j, { x: 0.12 + rand() * 0.76, y: -0.01, a: Math.PI / 2 + (rand() - 0.5) * 0.9 })             // bas
    jets.push(j)
  }
  const next = now + (conf.every[0] + rand() * (conf.every[1] - conf.every[0])) * (lo ? MACHINE_MOINS.every : 1)
  return { jets, next }
}

const P0 = [0, 0, 0.1, 0]
// Valeurs des 3 premiers jets vivants (labo `jetU`) : (x, y, angle, rayon) et puissance.
// Renvoie aussi la liste nettoyée des jets finis.
export function machineJetUniforms(jets, now, lo) {
  const J = [P0, P0, P0], w = [0, 0, 0]
  const live = jets.filter(j => now < j.t0 + j.dur + 300)
  live.slice(0, 3).forEach((j, i) => {
    const u = now - j.t0; if (u < 0) return
    const env = Math.min(1, u / 70) * (u > j.dur ? Math.max(0, 1 - (u - j.dur) / 300) : 1)
    J[i] = [j.x, j.y, j.a + 0.08 * Math.sin(u * 0.013 + j.s), j.r]
    w[i] = env * j.p * (0.8 + 0.2 * Math.sin(u * 0.041 + j.s)) * (lo ? MACHINE_MOINS.jet : 1)
  })
  return { J, w, live }
}

// Ligne lue : celle du brouillard, plus épaisse (labo : 26 px au lieu de 14).
export function machineLine(r, W, H) {
  const g = fogLine(r, W, H)
  return g && { ...g, lineR: (r.height / 2 + 26) / H }
}

// ───────── l'effet ─────────

// Arguments : ceux de useParticleEffect (comme le brouillard).
export function createMachine(args) {
  const { host, mode, size, isDark, moins, onDone, getLiveRect, getSettledRect, getIndex, textLength, env = {} } = args
  const doc = env.document ?? document
  const rand = env.random ?? Math.random
  const now0 = env.now ?? (() => performance.now())
  const setT = env.setTimeout ?? ((f, ms) => setTimeout(f, ms))
  const clearT = env.clearTimeout ?? ((id) => clearTimeout(id))
  const conf = machineConfig(mode)

  const fallback = (fadeMs, rise) => {
    const fb = createFogFallback({ host, mode: 'léger', size, isDark, moins, onDone, fadeMs, rise, env })
    if (fb._wrap?.dataset) fb._wrap.dataset.vfxInfo = 'machine de secours (brume légère)'
    return fb
  }
  const asSecours = (fb) => ({ ...fb, kind: 'secours', get stopping() { return fb.stopping }, get done() { return fb.done }, react() { fb.react(shiftOf(getSettledRect, getLiveRect)) } })

  const W0 = size?.width > 0 ? size.width : 1, H0 = size?.height > 0 ? size.height : 1
  const canvas = doc.createElement('canvas')
  const gl = openFogGl(canvas)
  if (!gl) return asSecours(fallback(MACHINE_FADE_IN))
  let sim
  try { sim = createFogSim(gl, { W: W0, H: H0, mist: MACHINE_PARAMS.mist, programs: MACHINE_PROGRAMS }) } catch {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return asSecours(fallback(MACHINE_FADE_IN))
  }

  const wrap = doc.createElement('div')
  wrap.dataset.vfxMachine = 'webgl'
  wrap.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none'
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  // Qualité automatique (même principe que le brouillard, avec la fumée de la machine).
  let level = 0, qT0 = 0, qAcc = 0, qN = 0
  const govern = (now, rawMs) => {
    if (!qT0) qT0 = now
    qAcc += rawMs; qN++
    if (now - qT0 < 1500) return false
    const avg = qAcc / qN; qAcc = 0; qN = 0; qT0 = now
    if (avg > 20 && level < MACHINE_QUALITY.length - 1) { level++; return true }
    return false
  }
  const jacobi = () => MACHINE_QUALITY[level].jacobi
  const info = () => { const z = sim.size; wrap.dataset.vfxInfo = `machine WebGL (air ${z.SW}×${z.SH}, fumée ${z.DW}×${z.DH}, pression ${jacobi()})` }
  const fitCanvas = () => { const z = sim.size; canvas.width = z.DW; canvas.height = z.DH; info() }
  wrap.appendChild(canvas)
  host.appendChild(wrap)

  let geom = machineLine(getLiveRect?.(), W0, H0) ?? { line: [0, 0, 0, 0], lineR: 0.03, zone: [0.5, 0.5, 0.3, 0.03] }
  let time = 0, seed = 0, gesture = null, moving = false, prevTop = null, lastIndex = getIndex?.()
  let jets = [], nextJet = now0() + 500
  let stopping = false, done = false, timer = null, lost = null
  fitCanvas()
  sim.init({ time, line: geom.line, lineR: geom.lineR, lineOn: 0, zone: geom.zone, seed, dens: conf.dens })

  const loop = createLoop(({ t: now, dtMs }) => {
    const dt = fogDt(dtMs)
    time += dt
    if (govern(now, dtMs)) { if (sim.resize(sim.size.W, sim.size.H, MACHINE_QUALITY[level].mist)) fitCanvas(); else info() }
    const lo = moins(), dark = isDark()
    const { W, H, SH } = sim.size
    const idx = getIndex?.()
    if (idx !== lastIndex) { lastIndex = idx; prevTop = null }
    const r = getLiveRect?.()
    let vy = 0
    if (r && r.height > 0) { vy = prevTop === null ? 0 : (r.y - prevTop) / dt; prevTop = r.y } else prevTop = null
    const lineOn = Math.min(1, Math.abs(vy) / 40)
    geom = machineLine(r, W, H) ?? geom
    if (lineOn > 0.05 && !moving) {
      moving = true
      gesture = makeFogGesture(geom.zone, textLength?.() ?? 0, Math.sign(-vy), now, FOG_PARAMS.chase / 1.6 * (lo ? MACHINE_MOINS.gesture : 1), rand)
      seed = gesture.seed
    } else if (lineOn < 0.02) moving = false
    const pf = fogPuffs(gesture, now)
    if (!pf.live) gesture = null
    if (now > nextJet) { const s = machineJets(conf, now, lo, rand); jets.push(...s.jets); nextJet = s.next }
    const jt = machineJetUniforms(jets, now, lo)
    jets = jt.live
    sim.step({
      dt, time, seed, line: geom.line, lineR: geom.lineR, lineOn, zone: geom.zone,
      lineVel: [0, -vy / (H / SH)], P: pf.P, w: pf.w,
      force: lo ? 0 : FOG_PARAMS.force,
      amb: MACHINE_PARAMS.amb * (lo ? MACHINE_MOINS.amb : 1),
      chase: lo ? FOG_MOINS.chase : FOG_PARAMS.chase,
      curl: MACHINE_PARAMS.curl * (lo ? MACHINE_MOINS.curl : 1),
      jacobi: jacobi(), damp: FOG_PARAMS.damp, relax: MACHINE_PARAMS.relax, slow: FOG_PARAMS.slow,
      cut: lo ? 0 : FOG_PARAMS.cut, dens: conf.dens, col: machineColor(dark), op: conf.op,
      extra: { uJ0: jt.J[0], uJ1: jt.J[1], uJ2: jt.J[2], uJw: jt.w },
    })
  }, env.loop)

  const release = () => {
    loop.stop()
    canvas.removeEventListener('webglcontextlost', onLost)
    try { sim.dispose() } catch { /* contexte déjà perdu */ }
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    wrap.remove()
  }
  const finish = () => {
    if (done) return
    done = true
    clearT(timer)
    if (lost) { lost.kill(); return }
    release()
    if (onDone) onDone()
  }
  // Contexte perdu (Android en arrière-plan) : la brume de secours arrive en fondu.
  function onLost() {
    if (lost || done) return
    release()
    if (stopping) { done = true; clearT(timer); if (onDone) onDone(); return }
    lost = fallback(1500, false)
  }
  canvas.addEventListener('webglcontextlost', onLost)

  void wrap.offsetHeight
  wrap.style.transition = `opacity ${MACHINE_FADE_IN}ms ${EASE}`
  wrap.style.opacity = '1'
  loop.start()

  return {
    get kind() { return lost ? 'secours' : 'webgl' },
    get stopping() { return stopping },
    get done() { return done || (lost ? lost.done : false) },
    // Le geste vient du mouvement du texte lui-même ; le secours entraîne ses nappes.
    react() { if (lost) lost.react(shiftOf(getSettledRect, getLiveRect)) },
    end() {
      if (stopping || done) return
      stopping = true
      if (lost) { lost.end(); return }
      wrap.style.transition = `opacity ${MACHINE_FADE_OUT}ms ${EASE}`
      wrap.style.opacity = '0'
      timer = setT(finish, MACHINE_FADE_OUT + 100)
    },
    kill: finish,
    resize(z) {
      if (lost || done || !(z?.width > 0) || !(z?.height > 0)) return
      if (sim.resize(z.width, z.height)) fitCanvas()
    },
    // pour les tests et le banc
    _sim: sim, _onLost: onLost, _wrap: wrap, _jets: () => jets,
  }
}
