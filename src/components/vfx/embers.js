// Braises du feu fluide (étape 5, 03/12/2026) — reprises du laboratoire (`embersLayer`,
// version 1795623183-ae00), dans le même ordre de calcul (prouvé identique au labo sur
// le banc de Claude : mêmes dessins, image par image, avec le même hasard) :
//  - braises nettes qui montent, tournoient et refroidissent (jaune → orange → rouge) ;
//  - grosses braises floues « devant l'objectif », lentes, à peine visibles ;
//  - poussière de braises : minuscules points qui flottent, scintillent et s'éteignent ;
//  - gerbe : fontaine d'étincelles en éventail (appelée par le feu) ;
//  - rafale au changement de segment : quelques braises de plus, poussées de côté ;
//  - qualité automatique : si les images dépassent 20 ms, moins de particules (jamais
//    moins de feu).
// Adaptations à ILi : taille du cadre (pas la fenêtre), netteté plafonnée à 2, couleurs
// et « Moins d'effets » lus en direct, avancées par la boucle du feu (une seule boucle).
import { canvasPixels, capDpr } from './frame'
import { EMBERS_FADE, EMBERS_MODES, FIRE_MOINS, embersColors } from './configs'
import { sn } from './underwater'

// Petite particule douce pré-dessinée (une fois), copiée ensuite (labo : softDot).
function softDot(doc, px, rgb, core) {
  const c = doc.createElement('canvas'); c.width = c.height = px
  const x = c.getContext('2d'), g = x.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2)
  g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(core, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`)
  x.fillStyle = g; x.fillRect(0, 0, px, px)
  return c
}

// Couleurs des traits, par niveau d'opacité (21 crans) : aucune couleur recalculée par braise.
export function emberStrokes(isDark) {
  const c = embersColors(isDark)
  return c.lines.map(rgb => Array.from({ length: 21 }, (_, i) => `rgba(${rgb},${(i / 20 * c.maxA).toFixed(3)})`))
}

// `env` : { document, random, now, setTimeout } (vrai navigateur ou faux, dans les tests).
export function createEmbers({ host, mode, size, isDark, moins, env }) {
  const doc = env.document, rand = env.random
  const name = EMBERS_MODES[mode] ? mode : 'bougie'
  const M = EMBERS_MODES[name]
  const box = { W: size.width, H: size.height, dpr: capDpr(size.dpr) }

  const wrap = doc.createElement('div')
  wrap.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none'
  const canvas = doc.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  wrap.appendChild(canvas)
  host.appendChild(wrap)
  const x = canvas.getContext('2d')
  const fit = () => {
    const px = canvasPixels(box.W, box.H, box.dpr)
    canvas.width = px.width; canvas.height = px.height
    x.setTransform(box.dpr, 0, 0, box.dpr, 0, 0)
  }
  fit()

  // Sprites et couleurs, refaits si le thème change.
  let dark = isDark(), spr = null
  const paint = () => {
    const c = embersColors(dark)
    spr = { bok: softDot(doc, 48, c.bok, 0.35), dA: softDot(doc, 8, c.dustA, 0.3), dB: softDot(doc, 8, c.dustB, 0.3), SC: emberStrokes(dark), c }
  }
  paint()

  const embers = [], bokeh = [], B = {}
  const spawn = burst => embers.push({ x: rand() * box.W, y: box.H + 6 - rand() * box.H * M.h, vx: (rand() - 0.5) * 20, vy: -(30 + rand() * 50) * (burst ? 1.4 : 1), life: 0, max: 2 + rand() * 3, s: rand() * 100, r: 0.7 + rand() * 1.3 })
  const newDust = any => ({ x: rand() * box.W, y: any ? rand() * box.H : box.H + 4, vy: -(5 + rand() * 16), z: 0.4 + rand() * 0.6, s: rand() * 100, life: 0, max: 5 + rand() * 7 })
  // Toute la poussière est créée (toujours les mêmes points) ; « Moins d'effets » en
  // dessine le quart.
  const dust = Array.from({ length: M.dust }, () => newDust(true))
  const sparkAt = (x0) => embers.push({ x: x0 + (rand() - 0.5) * 50, y: box.H - box.H * M.h * (0.2 + rand() * 0.8), vx: (rand() - 0.5) * 140 * M.fx * 3, vy: -(110 + rand() * 190), life: 0, max: 1.2 + rand() * 2.4, s: rand() * 100, r: 0.7 + rand() * 1.5 })

  let t = 0, acc = 0, accB = 0, gust = 0, alive = true, jet = null, accJ = 0
  let q = 1, qT = env.now(), qN = 0, qS = 0
  const timers = new Set()

  // Une image : `now` en ms (horloge de la boucle), `dtMs` écart depuis la précédente.
  const step = (now, dtMs) => {
    if (!alive) return
    const lo = moins(), d = isDark()
    if (d !== dark) { dark = d; paint() }
    const dt = Math.min(0.05, dtMs / 1000)
    // qualité automatique : si le téléphone peine (images de plus de 20 ms), on allège les particules, jamais le feu
    qS += dt; qN++; if (now - qT > 1500) { if (qS / qN > 0.02 && q > 0.35) q *= 0.75; qT = now; qS = 0; qN = 0 }
    t += dt * (lo ? FIRE_MOINS.speed : 1); gust *= Math.exp(-dt * 0.9)
    acc += dt * M.emb * (lo ? FIRE_MOINS.part : 1) * 0.5 * q; while (acc > 1) { acc--; spawn(false) }
    if (jet) { if (now > jet.end) jet = null; else { accJ += dt * jet.rate * q * Math.sin(Math.PI * (now - jet.t0) / (jet.end - jet.t0)); while (accJ > 1) { accJ--; sparkAt(jet.x) } } }
    accB += dt * M.bok * (lo ? 0 : 1) * 0.12; while (accB > 1) { accB--; bokeh.push({ x: rand() * box.W, y: box.H + 40, vy: -(14 + rand() * 18), life: 0, max: 4 + rand() * 4, s: rand() * 100, r: 14 + rand() * 26 }) }
    const { c, SC } = spr
    x.clearRect(0, 0, box.W, box.H); if (d) x.globalCompositeOperation = 'lighter'
    for (let i = bokeh.length - 1; i >= 0; i--) {
      const p = bokeh[i]; p.life += dt; if (p.life > p.max) { bokeh.splice(i, 1); continue }
      p.x += (sn(t * 0.4 + p.s, p.s) * 12 + gust * 60) * dt; p.y += p.vy * dt
      x.globalAlpha = Math.sin(Math.PI * p.life / p.max) * c.bokA; x.drawImage(spr.bok, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2)
    }
    const nAll = lo ? Math.round(dust.length * FIRE_MOINS.part) : dust.length
    for (let i = 0, nD = Math.round(nAll * q); i < nD; i++) {
      const p = dust[i]; p.life += dt; if (p.life > p.max || p.y < -6) { dust[i] = newDust(false); continue }
      p.x += (sn(t * 0.25 * p.z + p.s, p.s) * 9 + gust * 40) * dt; p.y += p.vy * p.z * dt
      const a = Math.sin(Math.PI * p.life / p.max) * (0.35 + 0.65 * Math.max(0, Math.sin(now * 0.004 * (1 + p.z) + p.s * 5))) * p.z * c.dustK
      if (a < 0.03) continue
      x.globalAlpha = a; const z = 2.4 + p.z * 2; x.drawImage(p.s > 50 ? spr.dA : spr.dB, p.x - z / 2, p.y - z / 2, z, z)
    }
    x.globalAlpha = 1; x.lineCap = 'round'
    for (let i = embers.length - 1; i >= 0; i--) {
      const p = embers[i]; p.life += dt; if (p.life > p.max || p.y < -10) { embers.splice(i, 1); continue }
      const px = p.x, py = p.y
      p.vx += (sn(t * 1.5 + p.s, p.s) * 50 + gust * 160 - p.vx) * dt * 1.4; p.vy += (-(42 + 26 * sn(t + p.s, p.s)) - p.vy) * dt * 0.8
      p.x += p.vx * dt; p.y += p.vy * dt
      const heat = 1 - p.life / p.max, tw = 0.6 + 0.4 * Math.sin(now * 0.017 + p.s * 9), ci = heat > 0.6 ? 0 : heat > 0.3 ? 1 : 2
      const ai = Math.min(20, Math.round(Math.min(1, p.life * 4) * heat * tw * 20)); if (!ai) continue
      const key = (ci * 21 + ai) * 2 + (p.r * (0.6 + heat * 0.7) > 1.2 ? 1 : 0); (B[key] || (B[key] = [])).push(px, py, p.x, p.y)
    }
    // tracé groupé : un seul trait par couleur et épaisseur (au lieu d'un par braise)
    for (const key in B) {
      const L = B[key]; if (!L.length) continue
      x.strokeStyle = SC[(key >> 1) / 21 | 0][(key >> 1) % 21]; x.lineWidth = key & 1 ? 1.7 : 1
      x.beginPath(); for (let j = 0; j < L.length; j += 4) { x.moveTo(L[j], L[j + 1]); x.lineTo(L[j + 2], L[j + 3]) } x.stroke(); L.length = 0
    }
    x.globalCompositeOperation = 'source-over'
  }

  return {
    wrap,
    step,
    get count() { return { embers: embers.length, bokeh: bokeh.length, dust: dust.length, q } },
    fadeIn() {
      void wrap.offsetHeight
      wrap.style.transition = `opacity ${EMBERS_FADE}ms ease`
      wrap.style.opacity = '1'
    },
    fadeOut() {
      wrap.style.transition = `opacity ${EMBERS_FADE}ms ease`
      wrap.style.opacity = '0'
    },
    // Changement de segment : l'air pousse de côté, quelques braises de plus.
    burst(g) { gust = g; if (M.emb) for (let i = 0; i < 4 + rand() * 6; i++) spawn(true) },
    // Gerbe : fontaine d'étincelles qui jaillit de la flamme, en éventail, plus vive et plus
    // haut que les braises ordinaires. `xf` : position (0..1), `k` : puissance relative.
    fountain(xf, k, dur = 1000) {
      if (moins()) return
      const x0 = xf * box.W, n = Math.round((name === 'bougie' ? 8 : 40 + rand() * 40) * k)
      for (let i = 0; i < n; i++) {
        const id = env.setTimeout(() => { timers.delete(id); if (alive) sparkAt(x0) }, rand() * 350)   // première poussée
        timers.add(id)
      }
      const now = env.now(); jet = { x: x0, t0: now, end: now + dur * 1.3, rate: (name === 'bougie' ? 18 : 140) * k }
    },
    resize(s) {
      if (!(s?.width > 0) || !(s?.height > 0)) return
      box.W = s.width; box.H = s.height; if (s.dpr) box.dpr = capDpr(s.dpr); fit()
    },
    kill() {
      alive = false
      for (const id of timers) env.clearTimeout(id)
      timers.clear()
      wrap.remove()
    },
  }
}
