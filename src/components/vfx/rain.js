// Pluie (étape 2, 30/11/2026) — reprise du laboratoire des effets (rainB, version
// 1795623183-ae00), validée par Pierre : nette (densité de l'écran, plafonnée à 2),
// 3 plans de profondeur, vent en rafales, commence goutte à goutte et s'arrête
// naturellement, impacts au sol (averse, tempête), éclairs lointains discrets (tempête),
// légère déviation des gouttes proches du texte à chaque segment.
//
// Adaptations à ILi (même rendu) :
//  - temps réel par la boucle commune (vfx/loop.js), arrêt réel quand l'app est cachée ;
//  - taille du cadre (lecteur, aperçu de l'admin, panneau) au lieu de la fenêtre ;
//  - thème et « Moins d'effets » lus en direct (pas de redémarrage) : avec « Moins
//    d'effets », 40 % des gouttes (toujours les mêmes), rafales de moitié, ni geste ni éclair.
import { EASE, MOINS_PART, RAIN_FADE_IN, RAIN_FADE_OUT, RAIN_LAYERS, rainConfig, rainRgb } from './configs'
import { gestureForce } from './gesture'
import { createParticleCanvas, particleEnv, particleLoop } from './particleCanvas'

const AREA_REF = 412 * 915
const MAX_SPLASHES = 60
const SAFETY_MS = 15000 // au pire, la pluie qui s'arrête est retirée au bout de 15 s

export function createRain({ host, mode, size, isDark, moins, onDone, env: envIn }) {
  const env = particleEnv(envIn)
  const rnd = (a, b) => a + env.random() * (b - a)
  const cfg = rainConfig(mode)
  const pc = createParticleCanvas(host, size, env)
  const { ctx, box } = pc
  const flash = env.document.createElement('div')
  flash.style.cssText = 'position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none'
  pc.wrap.appendChild(flash)

  const n = Math.max(1, Math.round(cfg.n * (box.W * box.H) / AREA_REF))
  const spawn = (d, first) => {
    const l = env.random(); d.l = l < 0.55 ? 0 : l < 0.88 ? 1 : 2
    const k = RAIN_LAYERS[d.l].k
    d.sp = rnd(...cfg.sp) * k; d.len = rnd(...cfg.len) * k
    d.x = rnd(-0.3, 1.3) * box.W; d.y = first ? rnd(-box.H * 1.1, -20) : rnd(-80, -20)
    d.ground = cfg.splash && d.l > 0 ? box.H * rnd(0.86, 1.02) : box.H + 80
  }
  const drops = Array.from({ length: n }, (_, i) => {
    const d = { odd: i % 2 === 1, keep: env.random() < MOINS_PART, vx: 0 }
    spawn(d, true)
    return d
  })
  const hidden = (d) => (box.thin && d.odd) || (moins() && !d.keep)
  const splashes = []
  let gest = null, t = 0, stopping = false, alive = n, done = false, safety = null, lastAng = cfg.ang
  let flashT = cfg.light ? env.now() + rnd(5000, 9000) : Infinity

  const finish = () => {
    if (done) return
    done = true
    loop.stop()
    env.clearTimeout(safety)
    pc.remove()
    if (onDone) onDone()
  }

  const loop = particleLoop((now, rawMs, dt) => {
    t += dt / 60
    pc.govern(now, rawMs)
    if (stopping) killHidden() // allègement ou « Moins d'effets » allumés pendant l'arrêt
    const lo = moins()
    const ang = cfg.ang + cfg.gust * (Math.sin(t * 0.37) + 0.6 * Math.sin(t * 0.91 + 1.3)) * (lo ? 0.5 : 1)
    lastAng = ang
    const sx = Math.sin(ang), cy = Math.cos(ang)
    const rgb = rainRgb(isDark())
    ctx.clearRect(0, 0, box.W, box.H)
    ctx.lineCap = 'round'
    for (let L = 0; L < 3; L++) {
      ctx.beginPath()
      for (const d of drops) {
        if (d.l !== L || d.dead || hidden(d)) continue
        if (gest) { const [gx] = gestureForce(gest, now, d.x, d.y); d.vx += gx * 1.6 * dt }
        if (d.vx) { d.vx *= Math.pow(0.93, dt); d.x += d.vx * dt; if (Math.abs(d.vx) < 0.01) d.vx = 0 }
        d.x += d.sp * sx * dt; d.y += d.sp * cy * dt
        if (d.y > d.ground) {
          if (d.ground < box.H + 50 && splashes.length < MAX_SPLASHES) {
            splashes.push({ x: d.x, y: d.ground, r: 0, a: RAIN_LAYERS[d.l].a * 1.4, big: d.l === 2 })
          }
          if (stopping) { d.dead = true; alive -= 1; continue }
          spawn(d, false)
        }
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.len * sx, d.y - d.len * cy)
      }
      ctx.strokeStyle = `rgba(${rgb},${RAIN_LAYERS[L].a})`
      ctx.lineWidth = RAIN_LAYERS[L].w
      ctx.stroke()
    }
    ctx.lineWidth = 0.8
    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i]; s.r += 0.55 * dt; s.a -= 0.018 * dt
      if (s.a <= 0) { splashes.splice(i, 1); continue }
      ctx.strokeStyle = `rgba(${rgb},${s.a})`
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r * (s.big ? 2.6 : 1.8), s.r * 0.45, 0, 0, Math.PI * 2); ctx.stroke()
    }
    if (now > flashT && !stopping) {
      flashT = now + rnd(9000, 22000)
      if (!lo && flash.animate) {
        const dk = isDark()
        flash.animate([{ opacity: 0 }, { opacity: dk ? 0.07 : 0.25, offset: 0.08 }, { opacity: 0.015, offset: 0.25 }, { opacity: dk ? 0.11 : 0.35, offset: 0.35 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' })
      }
    }
    if (stopping && alive <= 0 && !splashes.length) finish()
  }, env)

  // À l'arrêt, les gouttes cachées (allègement, « Moins d'effets ») ne tomberont jamais.
  function killHidden() {
    for (const d of drops) if (!d.dead && hidden(d)) { d.dead = true; alive -= 1 }
  }

  pc.fadeIn(RAIN_FADE_IN, EASE)
  loop.start()

  return {
    get stopping() { return stopping },
    get done() { return done },
    get count() { return n },
    // Geste au changement de segment (déjà calculé par le calque) ; rien avec « Moins d'effets ».
    react(g) { if (!stopping && !moins()) gest = g },
    end() {
      if (stopping || done) return
      stopping = true
      killHidden()
      pc.fadeOut(RAIN_FADE_OUT)
      safety = env.setTimeout(finish, SAFETY_MS)
    },
    kill: finish,
    resize: (s) => pc.resize(s),
    // pour les tests
    _state: () => ({ drops, splashes, alive, box, t, ang: lastAng }),
  }
}
