// Feu fluide (étape 5, 03/12/2026) — repris du laboratoire (`fireC` = `fogC` sorte 2 +
// `embersLayer`, version 1795623183-ae00), retenu par Pierre comme direction le 25/11,
// pris tel quel le 03/12 :
//  - même simulation de fluide que le brouillard (vfx/fog.js) avec les programmes du feu
//    (vfx/fogShaders.js, FIRE_PROGRAMS) : chaleur injectée au ras du bas, qui monte et
//    refroidit en proportion (passage par le rouge sombre), fumée grise translucide
//    teintée par le feu en bas, lueur sur la page ;
//  - vacillement : frémissement continu et brèves baisses au hasard ;
//  - gerbes au hasard (jamais à intervalle fixe) : une flamme s'élève 1,6 à 3 s et crache
//    une fontaine d'étincelles (vfx/embers.js) ;
//  - changement de segment : une rafale pousse les flammes et les braises de côté.
//    Le texte ne pousse pas l'air du feu (c'était la cause des pics de vitesse dans le labo).
//
// Le calque se mélange à la page : « écran » en thème sombre, « produit » en clair (posé
// par FireLayer sur son conteneur). Adaptations à ILi, comme le brouillard : boucle
// commune (arrêt réel quand l'app est cachée), taille du cadre, qualité automatique
// (pression 18 → 12 → 8, puis feu 168 → 120 de large ; braises allégées à part), thème
// et « Moins d'effets » en direct (FIRE_MOINS, sans atténuation CSS : décision du 03/12).
//
// Version de secours (WebGL2 absent, refusé ou perdu en cours de lecture) : la lueur du
// feu (même forme que celle de la simulation, peinte une fois, qui vacille) et les
// braises. Jamais d'écran vide, jamais l'ancien feu SVG (lourd, jugé « trop fake »).
import { EASE, FIRE_FADE_IN, FIRE_FADE_OUT, FIRE_MOINS, FIRE_PARAMS, FOG_JACOBI, fireConfig } from './configs'
import { FIRE_PROGRAMS } from './fogShaders'
import { createFogGovernor, createFogSim, fogDt, openFogGl, FOG_QUALITY } from './fog'
import { createEmbers } from './embers'
import { createLoop } from './loop'
import { sn } from './underwater'

// ───────── calculs purs (testés) ─────────

// Vacillement (labo) : de brèves baisses au hasard, plus un frémissement continu.
// `st` = { dip } (modifié). Renvoie l'intensité du moment (≈ 1).
export function fireFlicker(st, time, dt, lo, rand) {
  if (!lo && rand() < dt * 0.7) st.dip = 0.1 + rand() * 0.15
  st.dip *= Math.exp(-dt * 6)
  return 1 + (lo ? FIRE_MOINS.flick : 1) * (0.06 * sn(time * 2.1, 1) + 0.03 * sn(time * 6.7, 3) - st.dip)
}

// Gerbes (labo). `st` = { burst, next } ; `now` en ms. Renvoie la gerbe qui vient de
// partir (pour la fontaine d'étincelles), ou null.
export function fireBurstStep(st, now, cfg, lo, rand) {
  let started = null
  if (!lo && !st.burst && now > st.next) {
    st.burst = { x: 0.15 + rand() * 0.7, t0: now, dur: 1600 + rand() * 1400, p: cfg.burst[2] * 0.7 * (0.7 + rand() * 0.6), w: 0.05 + rand() * 0.06 }
    started = st.burst
  }
  if (st.burst && now > st.burst.t0 + st.burst.dur) {
    st.burst = null
    st.next = now + cfg.burst[0] + rand() * (cfg.burst[1] - cfg.burst[0])
  }
  return started
}
// Valeur envoyée aux programmes : (position, puissance du moment, largeur, -).
export function fireBurstUniform(b, now) {
  return b ? [b.x, b.p * Math.sin(Math.PI * (now - b.t0) / b.dur) ** 2, b.w, 0] : [0.5, 0, 0.1, 0]
}

// Lueur de secours : même forme que celle des programmes du feu (`pool`), à l'intensité
// 1. Renvoie les pixels RGBA (0..255) d'une petite image w × h.
export function fireGlowPixels(w, h, cfg, dark) {
  const out = new Uint8ClampedArray(w * h * 4), aspect = w / h
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const y = 1 - (j + 0.5) / h, cx = ((i + 0.5) / w - 0.5) * aspect
    const pool = cfg.pool > 0.5 ? Math.exp(-Math.hypot(cx, y + 0.1) * 2.3) : Math.exp(-y * 2.6) * (0.5 + 0.5 * Math.exp(-cx * cx * 1.6))
    const k = pool * cfg.glow, o = (j * w + i) * 4
    const rgb = dark ? [k, 0.42 * k, 0.1 * k] : [1 - 0.05 * Math.min(1, k * 0.9), 1 - 0.3 * Math.min(1, k * 0.9), 1 - 0.6 * Math.min(1, k * 0.9)]
    out[o] = rgb[0] * 255; out[o + 1] = rgb[1] * 255; out[o + 2] = rgb[2] * 255; out[o + 3] = 255
  }
  return out
}
export const FIRE_GLOW_W = 48

// ───────── l'effet ─────────

const P0 = [0, 0, 0.1, 0]
const NO_PUFFS = [P0, P0, P0]

// Arguments : ceux de useParticleEffect (host, mode, size, isDark, moins, onDone).
export function createFire(args) {
  const { host, mode, size, isDark, moins, onDone, env = {} } = args
  const doc = env.document ?? document
  const rand = env.random ?? Math.random
  const now0 = env.now ?? (() => performance.now())
  const setT = env.setTimeout ?? ((f, ms) => setTimeout(f, ms))
  const clearT = env.clearTimeout ?? ((id) => clearTimeout(id))
  const cfg = fireConfig(mode)
  const W0 = size?.width > 0 ? size.width : 1, H0 = size?.height > 0 ? size.height : 1
  const frame = { width: W0, height: H0, dpr: size?.dpr ?? 1 }

  // La simulation (ou la lueur de secours) dessous, les braises au-dessus.
  const wrap = doc.createElement('div')
  wrap.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none'
  host.appendChild(wrap)

  const canvas = doc.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  let gl = openFogGl(canvas), sim = null
  if (gl) {
    try { sim = createFogSim(gl, { W: W0, H: H0, programs: FIRE_PROGRAMS }) } catch {
      gl.getExtension('WEBGL_lose_context')?.loseContext(); gl = null; sim = null
    }
  }

  const gov = createFogGovernor()
  const jacobi = () => Math.min(FOG_QUALITY[gov.level].jacobi, FOG_JACOBI)
  const info = () => {
    if (sim) { const z = sim.size; wrap.dataset.vfxInfo = `feu WebGL (air ${z.SW}×${z.SH}, feu ${z.DW}×${z.DH}, pression ${jacobi()})` }
    else wrap.dataset.vfxInfo = 'feu de secours (lueur et braises)'
    wrap.dataset.vfxFire = sim ? 'webgl' : 'secours'
  }
  const fitCanvas = () => { const z = sim.size; canvas.width = z.DW; canvas.height = z.DH; info() }

  // Lueur de secours : peinte une fois (et à chaque changement de thème ou de taille).
  let glow = null
  const paintGlow = (dark) => {
    const w = FIRE_GLOW_W, h = Math.max(2, Math.round(FIRE_GLOW_W * frame.height / frame.width))
    glow.width = w; glow.height = h
    const x = glow.getContext('2d'), img = x.createImageData(w, h)
    img.data.set(fireGlowPixels(w, h, cfg, dark))
    x.putImageData(img, 0, 0)
    glow.dataset.dark = dark ? '1' : '0'
  }
  const toFallback = () => {
    glow = doc.createElement('canvas')
    glow.dataset.vfxFireGlow = ''
    glow.style.cssText = 'display:block;width:100%;height:100%;position:absolute;inset:0'
    paintGlow(isDark())
    wrap.insertBefore(glow, wrap.children[0] ?? null)   // sous les braises
    info()
  }

  if (sim) {
    wrap.appendChild(canvas)
    fitCanvas()
    sim.init({ time: 0, line: [0, 0, 0, 0], lineR: 0.03, lineOn: 0, zone: [0.5, 0.5, 0.3, 0.03], seed: 0, dens: 1 })
  } else toFallback()

  // Ordre du labo : le feu tire sa 1re gerbe, puis les braises naissent.
  const fl = { dip: 0 }, bs = { burst: null, next: now0() + 2500 + rand() * 3000 }
  const embers = createEmbers({ host: wrap, mode: cfg.mode, size: frame, isDark, moins, env: { document: doc, random: rand, now: now0, setTimeout: setT, clearTimeout: clearT } })

  let time = 0, gust = 0, stopping = false, done = false, timer = null
  const loop = createLoop(({ t: now, dtMs }) => {
    const dt = fogDt(dtMs)
    time += dt
    const lo = moins(), dark = isDark()
    const f = fireFlicker(fl, time, dt, lo, rand)
    gust *= Math.exp(-dt * 0.9)
    const started = fireBurstStep(bs, now, cfg, lo, rand)
    if (started) embers.fountain(started.x, started.p / cfg.burst[2], started.dur)
    const bu = fireBurstUniform(bs.burst, now)
    if (sim) {
      if (gov.tick(now, dtMs)) { if (sim.resize(sim.size.W, sim.size.H, FOG_QUALITY[gov.level].mist)) fitCanvas(); else info() }
      sim.step({
        dt, time, seed: 0, line: [0, 0, 0, 0], lineR: 0.03, lineOn: 0, zone: [0.5, 0.5, 0.3, 0.03],
        lineVel: [0, 0], P: NO_PUFFS, w: [0, 0, 0], force: 0, chase: 0,
        amb: FIRE_PARAMS.amb * (lo ? FIRE_MOINS.amb : 1),
        curl: FIRE_PARAMS.curl * (lo ? FIRE_MOINS.curl : 1),
        jacobi: jacobi(), damp: FIRE_PARAMS.damp, relax: 0, slow: 0, cut: 0, dens: 1, col: [0, 0, 0], op: 1,
        forceDye: true,
        extra: { uFHeat: cfg.heat, uFBuoy: cfg.buoy, uFFlick: f, uFGlow: cfg.glow, uFPool: cfg.pool, uFLT: dark ? 0 : 1, uFGust: gust, uFire: cfg.fire, uFBurst: bu },
      })
    } else if (glow) {
      if ((glow.dataset.dark === '1') !== dark) paintGlow(dark)
      glow.style.opacity = String(Math.max(0, Math.min(1, f)))
    }
    embers.step(now, dtMs)
  }, env.loop)

  const releaseGl = () => {
    canvas.removeEventListener('webglcontextlost', onLost)
    if (sim) { try { sim.dispose() } catch { /* contexte déjà perdu */ } }
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    canvas.remove()
    sim = null; gl = null
  }
  const finish = () => {
    if (done) return
    done = true
    clearT(timer)
    loop.stop()
    releaseGl()
    embers.kill()
    wrap.remove()
    if (onDone) onDone()
  }
  // Contexte perdu (Android en arrière-plan) : la lueur de secours prend la place de la
  // simulation, les braises continuent.
  function onLost() {
    if (done || !sim) return   // une seule fois : la simulation est rendue tout de suite
    releaseGl()
    toFallback()
  }
  if (sim) canvas.addEventListener('webglcontextlost', onLost)

  void wrap.offsetHeight
  wrap.style.transition = `opacity ${FIRE_FADE_IN}ms ${EASE}`
  wrap.style.opacity = '1'
  embers.fadeIn()
  loop.start()

  return {
    get kind() { return sim ? 'webgl' : 'secours' },
    get stopping() { return stopping },
    get done() { return done },
    // Changement de segment (jamais avec « Moins d'effets ») : rafale de côté.
    react() {
      if (done || stopping || moins()) return
      const g = (rand() < 0.5 ? -1 : 1) * (0.25 + rand() * 0.3)
      gust = g; embers.burst(g)
    },
    end() {
      if (stopping || done) return
      stopping = true
      wrap.style.transition = `opacity ${FIRE_FADE_OUT}ms ${EASE}`
      wrap.style.opacity = '0'
      embers.fadeOut()
      timer = setT(finish, FIRE_FADE_OUT + 100)
    },
    kill: finish,
    resize(z) {
      if (done || !(z?.width > 0) || !(z?.height > 0)) return
      frame.width = z.width; frame.height = z.height; if (z.dpr) frame.dpr = z.dpr
      embers.resize(frame)
      if (sim) { if (sim.resize(z.width, z.height)) fitCanvas() }
      else if (glow) paintGlow(isDark())
    },
    // pour les tests et le banc
    _sim: () => sim, _onLost: onLost, _wrap: wrap, _embers: embers,
  }
}
