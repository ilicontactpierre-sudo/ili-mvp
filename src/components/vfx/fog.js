// Brouillard fluide (étape 3, 30/11/2026) — repris du laboratoire des effets (`fogC`,
// version 1795623183-ae00), validé par Pierre (version « Fluide ») :
//  - simulation de fluide WebGL2 : grille d'air de 64 cases de large, brume de 168 ;
//  - brume continue, plus dense au sol, remous de fond sans courant d'ensemble ;
//  - zone du texte : la brume s'y éclaircit (bord irrégulier, calé sur le texte réel)
//    et y revient plus lentement que sur le reste de l'écran ;
//  - la phrase qui défile pousse l'air, et chaque nouveau segment chasse la brume par
//    un geste tiré au hasard (1 à 3 bouffées ; phrase longue = geste ample et lent).
//
// Adaptations à ILi :
//  - temps réel par la boucle commune (vfx/loop.js) : arrêt réel quand l'app est cachée ;
//  - taille du cadre (lecteur, aperçu de l'admin, panneau) au lieu de la fenêtre ;
//    rotation : la simulation change de taille sans à-coup (textures recopiées) ;
//  - la « ligne » est le texte lu à sa position ACTUELLE (le labo mesurait le fil de
//    texte) ; au changement de segment, la mesure repart de zéro (l'élément lu change) ;
//  - qualité automatique : moins de calculs de pression (18 → 12 → 8), puis brume plus
//    grossière (168 → 120) si les images dépassent 20 ms ;
//  - « Moins d'effets » en direct (voir FOG_MOINS) ;
//  - version de secours (vfx/fogFallback.js) si WebGL2 manque, refuse de démarrer, ou se
//    perd en cours de lecture : jamais d'écran vide.
import { EASE, FADE_IN, FADE_OUT, FOG_GRID, FOG_JACOBI, FOG_JACOBI_MOINS, FOG_MOINS, FOG_PARAMS, fogColor, fogConfig, fogOpacity } from './configs'
import { FOG_HEAD, FOG_PROGRAMS, FOG_VERTEX } from './fogShaders'
import { createFogFallback } from './fogFallback'
import { createLoop } from './loop'

// ───────── calculs purs (testés) ─────────

// dt de la simulation (secondes), comme le labo : entre 1/120 et 1/30.
export function fogDt(dtMs) {
  return Math.min(1 / 30, Math.max(1 / 120, dtMs / 1000))
}

// Ligne lue et zone du texte, dans le repère de la simulation (0..1, y vers le haut).
// `r` : rectangle du texte dans le cadre (x, y, width, height) ; W × H : taille du cadre.
export function fogLine(r, W, H) {
  if (!r || !(r.width > 0) || !(r.height > 0) || !(W > 0) || !(H > 0)) return null
  const left = r.x, right = r.x + r.width, cy = 1 - (r.y + r.height / 2) / H
  return {
    line: [(left + 6) / W, cy, (right - 6) / W, cy],
    lineR: (r.height / 2 + 14) / H,
    zone: [(left + right) / 2 / W, cy, (right - left) / 2 / W, r.height / 2 / H],
  }
}

// Un geste = 1 à 3 bouffées autour du texte. Phrase courte : vive et serrée ; phrase
// longue : ample, lente, plus de bouffées. `k` : force (chasse / 1,6, × 0,3 avec
// « Moins d'effets ») ; `dir` : sens du mouvement du texte. Le tableau porte aussi
// `seed` (bord irrégulier de la zone), tiré dans le même ordre que le labo.
export function makeFogGesture(zone, textLength, dir, now, k, rand = Math.random) {
  const sz = Math.max(0.6, Math.min(1.8, textLength / 55))
  const n = Math.min(3, 1 + Math.floor(rand() * (sz > 1.1 ? 3 : 2)))
  const seed = rand() * 100
  const g = Array.from({ length: n }, () => ({
    x: zone[0] + (rand() * 2 - 1) * zone[2] * 0.9,            // le long du texte
    y: (rand() * 2 - 1) * zone[3] * 1.2 - dir * 0.015,        // un peu au-dessus ou au-dessous
    r: (0.045 + rand() * 0.05) * Math.sqrt(sz),               // taille de la bouffée
    sw: (rand() < 0.5 ? -1 : 1) * (0.25 + rand() * 0.65),     // sens et part de rotation
    a: (5 + rand() * 9) * k / Math.sqrt(sz),                  // force
    t0: now + rand() * 260 * sz, dur: (320 + rand() * 380) * sz,
  }))
  g.seed = seed
  return g
}

const P0 = [0, 0, 0.1, 0]
// Bouffées actives à l'instant `now` (au plus 3) et leur intensité.
export function fogPuffs(gesture, now) {
  const P = [P0, P0, P0], w = [0, 0, 0]
  let live = false
  if (gesture) gesture.forEach((g, i) => {
    const u = (now - g.t0) / g.dur
    if (u < 1) live = true
    if (u <= 0 || u >= 1) return
    P[i] = [g.x, g.y, g.r, g.sw]; w[i] = g.a * Math.sin(Math.PI * u) ** 1.5
  })
  return { P, w, live }
}

// Qualité automatique : toutes les 1,5 s, si l'image moyenne dépasse 20 ms, un cran
// de moins. Ne remonte jamais (évite les va-et-vient).
export const FOG_QUALITY = [
  { jacobi: 18, mist: FOG_GRID.mist },
  { jacobi: 12, mist: FOG_GRID.mist },
  { jacobi: 8, mist: FOG_GRID.mist },
  { jacobi: 8, mist: 120 },
]
export function createFogGovernor() {
  let t0 = 0, acc = 0, nf = 0, level = 0
  return {
    get level() { return level },
    tick(now, rawMs) {
      if (!t0) t0 = now
      acc += rawMs; nf++
      if (now - t0 < 1500) return false
      const avg = acc / nf
      acc = 0; nf = 0; t0 = now
      if (avg > 20 && level < FOG_QUALITY.length - 1) { level++; return true }
      return false
    },
  }
}

// ───────── moteur WebGL2 ─────────

// Ouvre WebGL2 sur la toile. Renvoie null si impossible (pas de WebGL2, pas de textures
// flottantes rendues) : le brouillard de secours prend alors le relais.
export function openFogGl(canvas) {
  let gl
  try {
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false })
  } catch { gl = null }
  if (!gl) return null
  if (!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return null
  }
  return gl
}

// La simulation elle-même. Lance une erreur si un programme ne se compile pas ou si une
// texture ne peut pas servir de cible (l'appelant passe alors au secours).
// Étape 5 (feu) : `programs` (FOG_PROGRAMS par défaut, FIRE_PROGRAMS pour le feu) ; à
// chaque image, `extra` (valeurs propres au feu, envoyées à tous les programmes) et
// `forceDye` (le programme `force` lit aussi la chaleur). Sans eux, rien ne change pour
// le brouillard.
export function createFogSim(gl, { W, H, mist = FOG_GRID.mist, programs = FOG_PROGRAMS }) {
  const prog = {}
  const shaders = []
  const sh = (type, src) => {
    const x = gl.createShader(type); shaders.push(x)
    gl.shaderSource(x, src); gl.compileShader(x)
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || 'shader')
    return x
  }
  const vs = sh(gl.VERTEX_SHADER, FOG_VERTEX)
  for (const [k, src] of Object.entries(programs)) {
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FOG_HEAD + src)); gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || 'program')
    const u = {}, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(pr, i).name; u[nm] = gl.getUniformLocation(pr, nm) }
    prog[k] = { pr, u }
  }
  const all = new Set()
  const fbo = (w, h) => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b)
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    const t = { tex, fb, w, h }
    all.add(t)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer')
    return t
  }
  const free = (t) => { if (!t || !all.has(t)) return; gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); all.delete(t) }
  const dbl = (w, h) => { const d = { a: fbo(w, h), b: fbo(w, h), swap() { [d.a, d.b] = [d.b, d.a] } }; return d }

  const s = { W, H, SW: FOG_GRID.air, SH: 0, DW: mist, DH: 0 }
  const size = () => {
    s.SH = Math.max(2, Math.round(s.SW * s.H / s.W))
    s.DH = Math.max(2, Math.round(s.DW * s.H / s.W))
  }
  size()
  let vel = dbl(s.SW, s.SH), pres = dbl(s.SW, s.SH), dye = dbl(s.DW, s.DH)
  let div = fbo(s.SW, s.SH), curl = fbo(s.SW, s.SH)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao); gl.disable(gl.BLEND)

  let base = {}
  const run = (name, target, uni, texs = {}) => {
    const { pr, u } = prog[name]; gl.useProgram(pr)
    let unit = 0
    for (const [k, tx] of Object.entries(texs)) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tx.tex); gl.uniform1i(u[k], unit++) }
    const vals = { ...base, ...uni }
    for (const [k, v] of Object.entries(vals)) {
      const loc = u[k]; if (!loc) continue
      if (Array.isArray(v)) gl['uniform' + v.length + 'fv'](loc, v); else gl.uniform1f(loc, v)
    }
    if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); gl.viewport(0, 0, target.w, target.h) }
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, s.DW, s.DH) }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  // Recopie (rééchantillonnée) d'une texture dans une nouvelle, d'une autre taille.
  const resample = (src, w, h) => { const t = fbo(w, h); run('scale', t, { uK: 1 }, { uSrc: src }); return t }
  const resampleDbl = (d, w, h) => { const a = resample(d.a, w, h); const n = { a, b: fbo(w, h), swap() { [n.a, n.b] = [n.b, n.a] } }; free(d.a); free(d.b); return n }

  const common = (u) => ({
    uT: [1 / s.SW, 1 / s.SH], uDt: 0, uAspect: s.W / s.H, uTime: u.time, uLine: u.line, uLineR: u.lineR,
    uLineOn: u.lineOn, uZone: u.zone, uSeed: u.seed, uZoneOn: 1,
  })

  return {
    get size() { return { ...s } },
    // Brume de départ (déjà là, calée sur le texte), comme le labo.
    init(u) {
      base = { ...common(u), ...u.extra }
      run('init', dye.a, { uDens: u.dens })
    },
    // Une image de simulation, puis affichage sur la toile (taille DW × DH).
    step(u) {
      base = { ...common(u), ...u.extra }
      const simT = [1 / s.SW, 1 / s.SH], dyeT = [1 / s.DW, 1 / s.DH]
      run('force', vel.b, { uDt: u.dt, uLineVel: u.lineVel, uForce: u.force, uAmb: u.amb, uChase: u.chase, uP0: u.P[0], uP1: u.P[1], uP2: u.P[2], uPw: u.w }, u.forceDye ? { uVel: vel.a, uDye: dye.a } : { uVel: vel.a }); vel.swap()
      run('curl', curl, {}, { uVel: vel.a })
      run('vort', vel.b, { uDt: u.dt, uC: u.curl }, { uVel: vel.a, uCurl: curl }); vel.swap()
      run('div', div, {}, { uVel: vel.a })
      run('scale', pres.b, { uK: 0.8 }, { uSrc: pres.a }); pres.swap()
      for (let i = 0; i < u.jacobi; i++) { run('jacobi', pres.b, {}, { uP: pres.a, uDiv: div }); pres.swap() }
      run('grad', vel.b, {}, { uP: pres.a, uVel: vel.a }); vel.swap()
      run('advect', vel.b, { uDt: u.dt, uDiss: u.damp }, { uVel: vel.a, uSrc: vel.a }); vel.swap()
      run('dye', dye.b, { uDt: u.dt, uSimT: simT, uT: dyeT, uRelax: u.relax, uDens: u.dens, uSlow: u.slow, uCut: u.cut }, { uVel: vel.a, uSrc: dye.a }); dye.swap()
      run('show', null, { uT: dyeT, uCol: u.col, uOp: u.op }, { uSrc: dye.a })
    },
    // Nouvelle taille du cadre et/ou de la brume : textures recopiées, pas d'à-coup.
    resize(W2, H2, mist2 = s.DW) {
      if (W2 === s.W && H2 === s.H && mist2 === s.DW) return false
      s.W = W2; s.H = H2; s.DW = mist2; size()
      vel = resampleDbl(vel, s.SW, s.SH); pres = resampleDbl(pres, s.SW, s.SH); dye = resampleDbl(dye, s.DW, s.DH)
      const d2 = fbo(s.SW, s.SH), c2 = fbo(s.SW, s.SH); free(div); free(curl); div = d2; curl = c2
      return true
    },
    textures: () => all.size,
    dispose() {
      for (const t of [...all]) free(t)
      for (const { pr } of Object.values(prog)) gl.deleteProgram(pr)
      for (const x of shaders) gl.deleteShader(x)
      gl.deleteVertexArray(vao)
    },
  }
}

// ───────── l'effet ─────────

// Arguments : ceux de useParticleEffect (host, mode, size, isDark, moins, onDone), plus
// getLiveRect() (texte lu, position actuelle, repère du cadre), getIndex() (segment lu),
// textLength() (longueur de la phrase), getSettledRect() (position finale, secours).
export function createFog(args) {
  const { host, mode, size, isDark, moins, onDone, getLiveRect, getSettledRect, getIndex, textLength, env = {} } = args
  const doc = env.document ?? document
  const rand = env.random ?? Math.random
  const setT = env.setTimeout ?? ((f, ms) => setTimeout(f, ms))
  const clearT = env.clearTimeout ?? ((id) => clearTimeout(id))
  const conf = fogConfig(mode)

  // Version de secours (au départ ou en cours de lecture).
  const fallback = (fadeMs, rise) => createFogFallback({ host, mode, size, isDark, moins, onDone, fadeMs, rise, env })

  const W0 = size?.width > 0 ? size.width : 1, H0 = size?.height > 0 ? size.height : 1
  const canvas = doc.createElement('canvas')
  const gl = openFogGl(canvas)
  if (!gl) return withShift(fallback(FADE_IN), args)
  let sim
  try { sim = createFogSim(gl, { W: W0, H: H0 }) } catch {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return withShift(fallback(FADE_IN), args)
  }

  const wrap = doc.createElement('div')
  wrap.dataset.vfxFog = 'webgl'
  wrap.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none'
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  const fitCanvas = () => { const z = sim.size; canvas.width = z.DW; canvas.height = z.DH; info() }
  const info = () => { const z = sim.size; wrap.dataset.vfxInfo = `brouillard WebGL (air ${z.SW}×${z.SH}, brume ${z.DW}×${z.DH}, pression ${jacobi()})` }
  wrap.appendChild(canvas)
  host.appendChild(wrap)

  const gov = createFogGovernor()
  const jacobi = () => Math.min(FOG_QUALITY[gov.level].jacobi, moins() ? FOG_JACOBI_MOINS : FOG_JACOBI)
  let geom = fogLine(getLiveRect?.(), W0, H0) ?? { line: [0, 0, 0, 0], lineR: 0.03, zone: [0.5, 0.5, 0.3, 0.03] }
  let time = 0, seed = 0, gesture = null, moving = false, prevTop = null, lastIndex = getIndex?.()
  let stopping = false, done = false, timer = null, lost = null
  fitCanvas()
  sim.init({ time, line: geom.line, lineR: geom.lineR, lineOn: 0, zone: geom.zone, seed, dens: conf.dens })

  const loop = createLoop(({ t: now, dtMs }) => {
    const dt = fogDt(dtMs)
    time += dt
    if (gov.tick(now, dtMs)) { if (sim.resize(sim.size.W, sim.size.H, FOG_QUALITY[gov.level].mist)) fitCanvas(); else info() }
    const lo = moins(), dark = isDark()
    const { W, H, SH } = sim.size
    // La ligne lue = la « main » qui traverse la brume. Nouveau segment : l'élément lu
    // change, la mesure de vitesse repart de zéro (pas de faux mouvement).
    const idx = getIndex?.()
    if (idx !== lastIndex) { lastIndex = idx; prevTop = null }
    const r = getLiveRect?.()
    let vy = 0
    if (r && r.height > 0) { vy = prevTop === null ? 0 : (r.y - prevTop) / dt; prevTop = r.y } else prevTop = null
    const lineOn = Math.min(1, Math.abs(vy) / 40)
    geom = fogLine(r, W, H) ?? geom
    if (lineOn > 0.05 && !moving) {
      moving = true
      gesture = makeFogGesture(geom.zone, textLength?.() ?? 0, Math.sign(-vy), now, FOG_PARAMS.chase / 1.6 * (lo ? FOG_MOINS.gesture : 1), rand)
      seed = gesture.seed
    } else if (lineOn < 0.02) moving = false
    const pf = fogPuffs(gesture, now)
    if (!pf.live) gesture = null
    sim.step({
      dt, time, seed, line: geom.line, lineR: geom.lineR, lineOn, zone: geom.zone,
      lineVel: [0, -vy / (H / SH)], P: pf.P, w: pf.w,
      force: lo ? 0 : FOG_PARAMS.force,
      amb: FOG_PARAMS.amb * (lo ? FOG_MOINS.amb : 1) * 1.1,
      chase: lo ? FOG_MOINS.chase : FOG_PARAMS.chase,
      curl: FOG_PARAMS.curl * (lo ? FOG_MOINS.curl : 1) * 0.6,
      jacobi: jacobi(), damp: FOG_PARAMS.damp, relax: FOG_PARAMS.relax, slow: FOG_PARAMS.slow,
      cut: FOG_PARAMS.cut + 0.8, dens: conf.dens, col: fogColor(dark), op: fogOpacity(conf.op, dark),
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
  // Contexte perdu (fréquent sur Android en arrière-plan) : la brume de secours arrive
  // en fondu, la toile (vide) est retirée.
  function onLost() {
    if (lost || done) return
    release()
    if (stopping) { done = true; clearT(timer); if (onDone) onDone(); return }
    lost = fallback(1500, false)
  }
  canvas.addEventListener('webglcontextlost', onLost)

  void wrap.offsetHeight
  wrap.style.transition = `opacity ${FADE_IN}ms ${EASE}`
  wrap.style.opacity = '1'
  loop.start()

  return {
    get kind() { return lost ? 'secours' : 'webgl' },
    get stopping() { return stopping },
    get done() { return done || (lost ? lost.done : false) },
    // Le geste vient du mouvement du texte lui-même (comme le labo) ; le secours, lui,
    // entraîne ses nappes.
    react() { if (lost) lost.react(shiftOf(getSettledRect, getLiveRect)) },
    end() {
      if (stopping || done) return
      stopping = true
      if (lost) { lost.end(); return }
      wrap.style.transition = `opacity ${FADE_OUT}ms ${EASE}`
      wrap.style.opacity = '0'
      timer = setT(finish, FADE_OUT + 100)
    },
    kill: finish,
    resize(z) {
      if (lost || done || !(z?.width > 0) || !(z?.height > 0)) return
      if (sim.resize(z.width, z.height)) fitCanvas()
    },
    // pour les tests et le banc
    _sim: sim, _onLost: onLost, _wrap: wrap,
  }
}

// Déplacement restant du texte (px) : position finale − position actuelle.
export function shiftOf(getSettledRect, getLiveRect) {
  const a = getSettledRect?.(), b = getLiveRect?.()
  return a && b ? a.y - b.y : 0
}

function withShift(fb, { getSettledRect, getLiveRect }) {
  return { ...fb, kind: 'secours', get stopping() { return fb.stopping }, get done() { return fb.done }, react() { fb.react(shiftOf(getSettledRect, getLiveRect)) } }
}
