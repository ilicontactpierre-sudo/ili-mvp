// Neige (étape 2, 30/11/2026) — reprise du laboratoire des effets (snowB, version
// 1795623183-ae00), validée par Pierre : flocons doux (petites images floues dessinées
// une fois), 3 plans + quelques gros flocons très proches et flous (profondeur de champ),
// tourbillons et rafales, vrai fondu de sortie, réaction au changement de segment
// (1 à 3 bouffées autour de la phrase, élan qui s'éteint).
//
// Adaptations à ILi (même rendu) : boucle commune en temps réel, taille du cadre, thème
// et « Moins d'effets » lus en direct (40 % des flocons, toujours les mêmes ; vent de
// moitié ; aucun geste).
import { EASE, MOINS_PART, SNOW_FADE_IN, SNOW_FADE_OUT, SNOW_LAYERS, snowConfig, snowRgb } from './configs'
import { gestureForce } from './gesture'
import { createParticleCanvas, particleEnv, particleLoop } from './particleCanvas'

const AREA_REF = 412 * 915

// Petite image d'un flocon : dur (net) ou doux (flou, pour les flocons proches).
function sprite(doc, px, hard) {
  const c = doc.createElement('canvas'); c.width = c.height = px
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2)
  if (hard) { gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)') }
  else { gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.55, 'rgba(255,255,255,.4)'); gr.addColorStop(0.8, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)') }
  g.fillStyle = gr; g.fillRect(0, 0, px, px)
  return c
}
function tint(doc, src, rgb) {
  const c = doc.createElement('canvas'); c.width = src.width; c.height = src.height
  const g = c.getContext('2d')
  g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = `rgb(${rgb})`; g.fillRect(0, 0, c.width, c.height)
  return c
}

export function createSnow({ host, mode, size, isDark, moins, onDone, env: envIn }) {
  const env = particleEnv(envIn)
  const doc = env.document
  const rnd = (a, b) => a + env.random() * (b - a)
  const cfg = snowConfig(mode)
  const pc = createParticleCanvas(host, size, env)
  const { ctx, box } = pc

  // Images des flocons, teintées selon le thème (gardées pour chaque couleur déjà vue).
  const baseHard = sprite(doc, 32, true), baseSoft = sprite(doc, 96, false)
  const tinted = new Map()
  const imagesFor = (rgb) => {
    if (!tinted.has(rgb)) tinted.set(rgb, { hard: tint(doc, baseHard, rgb), soft: tint(doc, baseSoft, rgb) })
    return tinted.get(rgb)
  }

  const mk = (bok) => {
    const l = bok ? 3 : env.random() < 0.5 ? 0 : env.random() < 0.7 ? 1 : 2
    const k = bok ? 1.7 : SNOW_LAYERS[l].k
    return {
      l, x: rnd(0, box.W), y: rnd(-20, box.H), s: bok ? rnd(14, 26) : rnd(...cfg.sz) * k,
      sp: rnd(...cfg.sp) * k * (bok ? 1.2 : 1), ph: rnd(0, 6.28), fq: rnd(0.4, 1.1), amp: rnd(0.15, 0.55) * k,
      a: bok ? rnd(0.1, 0.2) : 1, odd: !bok && env.random() < 0.5, keep: env.random() < MOINS_PART, vx: 0, vy: 0,
    }
  }
  const area = (box.W * box.H) / AREA_REF
  const fl = Array.from({ length: Math.max(1, Math.round(cfg.n * area)) }, () => mk(false))
  for (let i = 0; i < cfg.bokeh; i++) fl.push(mk(true))
  imagesFor(snowRgb(isDark()))

  let gest = null, t = 0, stopping = false, done = false, endTimer = null

  const finish = () => {
    if (done) return
    done = true
    loop.stop()
    env.clearTimeout(endTimer)
    pc.remove()
    if (onDone) onDone()
  }

  const loop = particleLoop((now, rawMs, dt) => {
    t += dt / 60
    pc.govern(now, rawMs)
    const lo = moins()
    const damp = Math.pow(0.955, dt)
    const wind = (cfg.wind + cfg.gust * (Math.sin(t * 0.23) + 0.5 * Math.sin(t * 0.61 + 2))) * (lo ? 0.5 : 1)
    const img = imagesFor(snowRgb(isDark()))
    ctx.clearRect(0, 0, box.W, box.H)
    for (let L = 0; L < 4; L++) {
      ctx.globalAlpha = L < 3 ? SNOW_LAYERS[L].a : 1
      const pic = L === 3 ? img.soft : img.hard
      for (const f of fl) {
        if (f.l !== L || f.dead || (box.thin && f.odd) || (lo && !f.keep)) continue
        if (gest) {
          const [gx, gy] = gestureForce(gest, now, f.x, f.y), k = f.l === 3 ? 1.5 : 0.35 + f.l * 0.4
          f.vx += gx * k * dt; f.vy += gy * k * dt
        }
        if (f.vx) { f.vx *= damp; f.vy *= damp; f.x += f.vx * dt; f.y += f.vy * dt; if (Math.abs(f.vx) + Math.abs(f.vy) < 0.01) f.vx = f.vy = 0 }
        f.y += f.sp * dt; f.x += (wind * (0.4 + f.l * 0.3) + Math.sin(t * f.fq + f.ph) * f.amp) * dt
        if (f.y > box.H + f.s) { if (stopping) { f.dead = true; continue } f.y = -f.s; f.x = rnd(-40, box.W + 40) }
        if (f.x > box.W + 40) f.x = -40; else if (f.x < -40) f.x = box.W + 40
        if (L === 3) ctx.globalAlpha = f.a
        ctx.drawImage(pic, f.x - f.s / 2, f.y - f.s / 2, f.s, f.s)
      }
    }
    ctx.globalAlpha = 1
  }, env)

  pc.fadeIn(SNOW_FADE_IN, EASE)
  loop.start()

  return {
    get stopping() { return stopping },
    get done() { return done },
    get count() { return fl.length },
    react(g) { if (!stopping && !moins()) gest = g },
    end() {
      if (stopping || done) return
      stopping = true
      pc.fadeOut(SNOW_FADE_OUT)
      endTimer = env.setTimeout(finish, SNOW_FADE_OUT + 100)
    },
    kill: finish,
    resize: (s) => pc.resize(s),
    _state: () => ({ flakes: fl, box, t, tints: tinted.size }),
  }
}
