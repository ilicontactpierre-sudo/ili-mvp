// Soleil (étape 6, 07/12/2026) — repris du laboratoire des effets (`sunB`, version
// 1795623183-ae00), validé par Pierre le 07/12 :
//  - la lumière (voile du ciel, halo, disque) est peinte UNE fois, en basse résolution
//    (dégradés lisses : rien ne se perd à l'agrandissement) ; ensuite on ne fait que la
//    déplacer et la doser ;
//  - deux couronnes de rayons, peintes une fois, qui tournent très lentement (6 passes de
//    largeur croissante : profil doux, sans bord ni flou coûteux) ;
//  - poussières dans la lumière : elles brillent quand un rayon les traverse ;
//  - un nuage passe de temps en temps devant le soleil (jamais à intervalle fixe) ;
//  - changement de segment : l'air bouge un peu, les poussières tourbillonnent autour
//    de la phrase.
// Pas de WebGL : aucune version de secours à prévoir.
//
// Adaptations à ILi :
//  - taille du CADRE (lecteur, panneau de l'admin, aperçu « téléphone »), jamais la
//    fenêtre ; rotation / changement de taille : la lumière et les rayons sont repeints ;
//  - temps réel par la boucle commune (vfx/loop.js) : arrêt réel quand l'app est cachée ;
//  - thème lu à chaque image : s'il change, tout est repeint tout de suite (décision du
//    07/12 ; le labo gardait les couleurs du départ) ;
//  - « Moins d'effets » lu en direct (SUN_MOINS, règle du labo seule) ;
//  - qualité automatique des poussières (createSunGovernor) : netteté 2 → 1,5 → 1, puis
//    une poussière sur deux (décision du 07/12 ; le labo n'en avait pas) ;
//  - thème clair plus fort et plus doré (choix « C » de Pierre, 07/12).
// Retouches du 07/12 après l'essai de Pierre sur le Pixel (voir configs.js) : nuage qui
// baisse toute la lumière (SUN_CLOUD_GLOW), poussières soufflées qui s'allument
// (SUN_GUST), « Moins d'effets » à 40 % d'intensité (SUN_MOINS.intensity).
import { EASE, SUN_CLOUD_GLOW, SUN_FADE_IN, SUN_FADE_OUT, SUN_GUST, SUN_LIGHT_DUST, SUN_LIGHT_K, SUN_MOINS, SUN_QUALITY, sunConfig, sunGustEnvelope } from './configs'
import { createLoop } from './loop'
import { QUALITY_SLOW_MS, QUALITY_WINDOW_MS } from './quality'
import { canvasPixels, capDpr } from './frame'

// Bruit lisse du labo (somme de sinus sans rapport simple) : jamais de boucle visible.
export const sn = (t, s = 0) => Math.sin(t * 1.31 + s) * 0.5 + Math.sin(t * 2.17 + s * 1.7) * 0.3 + Math.sin(t * 3.73 + s * 2.9) * 0.2

// Hasard reproductible du labo (`lcg`) : les rayons sont toujours les mêmes pour un mode.
export function lcg(seed) {
  let s = seed
  return () => { s = (Math.imul(1664525, s) + 1013904223) | 0; return (s >>> 0) / 0xffffffff }
}
export const raySeed = (mode) => mode.length * 977 + 13

// Intensité des rayons dans une direction (les poussières brillent quand un rayon les traverse).
export function rayAt(list, th) {
  let s = 0
  for (const r of list) {
    const dd = Math.abs(((th - r.ang) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI)
    s += r.al * Math.exp(-((dd / r.wd) ** 2) * 2)
  }
  return s
}

// Rayon de la toile des rayons : elle couvre tout le cadre, quelle que soit la place du soleil.
export const raysRadius = (M, W, H) => Math.hypot(Math.max(M.x, 1 - M.x) * W, Math.max(M.y + 0.1, 1.1 - M.y) * H) * 1.08

// Qualité automatique du soleil : comme vfx/quality.js (fenêtres de 1,5 s, seuil 20 ms ;
// netteté 2 → 1,5 → 1, puis allègement), mais rien n'est mesuré pendant SUN_QUALITY.warmupMs
// après le départ et après chaque retour dans l'app, et il faut SUN_QUALITY.windows
// mesures lentes d'affilée pour baisser d'un cran.
export function createSunGovernor(box, refit, Q = SUN_QUALITY) {
  let warmUntil = null, seenPauses = 0, t0 = 0, acc = 0, nf = 0, slow = 0
  return (now, dtMs, pauses = 0) => {
    if (warmUntil == null || pauses !== seenPauses) {
      warmUntil = now + Q.warmupMs; seenPauses = pauses; t0 = 0; acc = 0; nf = 0; slow = 0
      return null
    }
    if (now < warmUntil) return null
    if (!t0) t0 = now
    acc += dtMs; nf++
    if (now - t0 < QUALITY_WINDOW_MS) return null
    const avg = acc / nf
    acc = 0; nf = 0; t0 = now
    if (avg <= QUALITY_SLOW_MS) { slow = 0; return null }
    if (++slow < Q.windows) return null
    slow = 0
    if (box.dpr > 1) { box.cap = Math.max(1, box.dpr - 0.5); refit(); return 'netteté' }
    if (!box.thin) { box.thin = true; return 'allégé' }
    return null
  }
}

// Résolution de la lumière et des rayons (labo : 0,34 et 0,25).
export const GLOW_SCALE = 0.34
export const RAYS_SCALE = 0.25

// Petite particule douce pré-dessinée (labo : softDot).
function softDot(doc, px, rgb, core) {
  const c = doc.createElement('canvas'); c.width = c.height = px
  const x = c.getContext('2d'), g = x.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2)
  g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(core, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`)
  x.fillStyle = g; x.fillRect(0, 0, px, px)
  return c
}

// Peint la lumière (voile, halo, disque) dans `g` (labo, à l'identique).
function paintGlow(g, M, W, H, k) {
  const SC = GLOW_SCALE, gW = Math.round(W * 1.12 * SC), gH = Math.round(H * 1.12 * SC)
  g.width = gW; g.height = gH
  const gx = g.getContext('2d'), sx = (M.x * W + W * 0.06) * SC, sy = (M.y * H + H * 0.06) * SC
  const rg = (r, stops) => { const gr = gx.createRadialGradient(sx, sy, 0, sx, sy, r * SC); stops.forEach(([o, c]) => gr.addColorStop(o, c)); gx.fillStyle = gr; gx.fillRect(0, 0, gW, gH) }
  rg(Math.hypot(W, H) * 1.05, [[0, `rgba(${M.sky},${M.wash * k})`], [0.45, `rgba(${M.sky},${M.wash * 0.45 * k})`], [1, `rgba(${M.sky},0)`]])
  rg(M.r * 9, [[0, `rgba(${M.hal},${0.42 * k})`], [0.35, `rgba(${M.hal},${0.13 * k})`], [1, `rgba(${M.hal},0)`]])
  rg(M.r * 4.2, [[0, `rgba(${M.core},${0.92 * k})`], [0.13, `rgba(${M.core},${0.82 * k})`], [0.24, `rgba(${M.core},${0.4 * k})`], [0.5, `rgba(${M.hal},${0.14 * k})`], [1, `rgba(${M.hal},0)`]])
}

// Peint une couronne de rayons dans `c` ; renvoie la liste (angle, largeur, force).
function paintRays(c, M, W, H, k, rand, n, wMin, wMax, a) {
  const R = raysRadius(M, W, H), rp = Math.round(R * 2 * RAYS_SCALE)
  c.width = c.height = rp
  const x = c.getContext('2d'), o = rp / 2, list = []
  x.globalCompositeOperation = 'lighter'
  for (let i = 0; i < n; i++) {
    const ang = rand() * Math.PI * 2, wd = wMin + rand() * (wMax - wMin), al = a * (0.35 + 0.65 * rand()), len = 0.55 + 0.45 * rand()
    list.push({ ang, wd, al })
    for (let s = 0; s < 6; s++) {
      const ww = wd * (0.3 + s * 0.38), gr = x.createRadialGradient(o, o, 0, o, o, o * len)
      gr.addColorStop(0, `rgba(${M.core},0)`); gr.addColorStop(0.05, `rgba(${M.core},${al * 0.05 * k})`); gr.addColorStop(0.3, `rgba(${M.core},${al * 0.045 * k})`); gr.addColorStop(1, `rgba(${M.core},0)`)
      x.fillStyle = gr; x.beginPath(); x.moveTo(o, o); x.arc(o, o, o, ang - ww / 2, ang + ww / 2); x.closePath(); x.fill()
    }
  }
  c.style.width = `${R * 2}px`; c.style.height = `${R * 2}px`
  c.style.left = `${M.x * W - R}px`; c.style.top = `${M.y * H - R}px`
  return list
}

// Arguments : ceux de useParticleEffect (host = calque du soleil, mode, size, isDark,
// moins, onDone), plus getSettledRect() (texte lu à sa place finale, repère du cadre).
export function createSun({ host, mode, size, isDark, moins, onDone, getSettledRect, env = {} }) {
  const doc = env.document ?? document
  const rand = env.random ?? Math.random
  const nowFn = env.now ?? (() => performance.now())
  const setT = env.setTimeout ?? ((f, ms) => setTimeout(f, ms))
  const clearT = env.clearTimeout ?? ((id) => clearTimeout(id))
  const hostSize = () => {
    const w = host?.offsetWidth, h = host?.offsetHeight
    return w > 0 && h > 0 ? { width: w, height: h } : { width: size?.width || 1, height: size?.height || 1 }
  }
  let { width: W, height: H } = hostSize()

  // Calques (ordre du labo : lumière, rayons larges, rayons fins, poussières)
  const wrap = doc.createElement('div')
  wrap.dataset.vfxSun = ''
  wrap.style.cssText = 'position:absolute;inset:0;overflow:hidden;opacity:0;pointer-events:none'
  const mk = (css) => { const c = doc.createElement('canvas'); c.style.cssText = css; wrap.appendChild(c); return c }
  const g = mk('position:absolute;left:-6%;top:-6%;width:112%;height:112%;will-change:transform,opacity')
  const rB = mk('position:absolute;will-change:transform,opacity')
  const rA = mk('position:absolute;will-change:transform,opacity')
  const dust = mk('position:absolute;inset:0;width:100%;height:100%;display:block')
  const dx = dust.getContext('2d')
  host.appendChild(wrap)

  // Poussières : toile nette, qualité automatique
  const box = { dpr: 1, cap: capDpr(size?.dpr), thin: false }
  const fitDust = () => {
    box.dpr = box.cap
    const px = canvasPixels(W, H, box.dpr)
    dust.width = px.width; dust.height = px.height
    dx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0)
    lighterOn = false
  }
  const govern = createSunGovernor(box, () => fitDust())

  let dark = isDark(), M = sunConfig(mode, dark), listA = [], listB = [], dot = null, lighterOn = false
  const paint = () => {
    M = sunConfig(mode, dark)
    const k = dark ? 1 : SUN_LIGHT_K
    paintGlow(g, M, W, H, k)
    const r = lcg(raySeed(M.mode))
    listA = paintRays(rA, M, W, H, k, r, M.nRay, 0.04, 0.1, M.ray)
    listB = paintRays(rB, M, W, H, k, r, Math.round(M.nRay * 0.6), 0.12, 0.26, M.ray * 0.8)
    dot = softDot(doc, 24, dark ? '255,236,200' : '170,120,60', 0.18)
    info()
  }
  const info = () => { wrap.dataset.vfxInfo = `soleil (${W}×${H}, netteté ${box.dpr}${box.thin ? ', poussières allégées' : ''})` }
  paint()
  fitDust()

  // Poussières : toutes créées (ordre du hasard du labo) ; « Moins d'effets » n'anime et
  // ne dessine que le premier quart, toujours le même.
  const N = M.dust, nKeep = Math.round(N * SUN_MOINS.part)
  const P = Array.from({ length: N }, () => ({ x: rand() * W, y: rand() * H, z: 0.35 + rand() * 0.65, s: rand() * 100, vx: 0, vy: 0, glint: 0 }))

  const t0 = nowFn()
  let t = 0, cloud = 1, cloudEv = null, nextCloud = t0 + 9000 + rand() * 14000, gust = null
  let stopping = false, done = false, timer = null

  const loop = createLoop(({ t: now, dtMs, pauses }) => {
    const lo = moins(), d = isDark()
    if (d !== dark) { dark = d; paint() }
    if (govern(now, dtMs, pauses)) info()
    const sp = lo ? SUN_MOINS.speed : 1
    const I = lo ? SUN_MOINS.intensity : 1
    t += dtMs / 1000 * sp
    const dt = Math.min(0.05, dtMs / 1000) * sp
    // Nuage qui passe devant le soleil, de temps en temps
    if (!lo && !cloudEv && now > nextCloud) cloudEv = { t0: now, dur: 4000 + rand() * 5000, depth: 0.25 + rand() * 0.3 }
    if (cloudEv) {
      const u = (now - cloudEv.t0) / cloudEv.dur
      cloud = 1 - cloudEv.depth * Math.sin(Math.PI * Math.min(1, u)) ** 2
      if (u >= 1) { cloudEv = null; cloud = 1; nextCloud = now + 14000 + rand() * 22000 }
    }
    // Le soleil glisse très lentement, la lumière respire
    const drx = sn(t * 0.011, 1) * W * 0.02, dry = sn(t * 0.009, 4) * H * 0.012
    const breath = 1 + 0.025 * sn(t * 0.23, 2)
    g.style.transform = `translate3d(${drx}px,${dry}px,0) scale(${breath})`
    g.style.opacity = String((1 - (1 - cloud) * SUN_CLOUD_GLOW) * I)
    const aA = lo ? 0 : t * 0.006 + 0.05 * sn(t * 0.041, 3), aB = lo ? 0 : -t * 0.0042 + 0.07 * sn(t * 0.033, 7)
    rA.style.transform = `translate3d(${drx}px,${dry}px,0) rotate(${aA}rad)`
    rB.style.transform = `translate3d(${drx}px,${dry}px,0) rotate(${aB}rad)`
    const shimmer = 0.75 + 0.25 * sn(t * 0.17, 5)
    rA.style.opacity = String(cloud ** 2.2 * shimmer * (lo ? SUN_MOINS.rays : 1) * I)
    rB.style.opacity = String(cloud ** 1.8 * (0.8 + 0.2 * sn(t * 0.12, 9)) * (lo ? SUN_MOINS.rays : 1) * I)
    // Poussières
    const x = dx
    x.clearRect(0, 0, W, H)
    if (dark) { x.globalCompositeOperation = 'lighter'; lighterOn = true } else if (lighterOn) { x.globalCompositeOperation = 'source-over'; lighterOn = false }
    const cx = M.x * W + drx, cy = M.y * H + dry
    let gv = null
    if (gust) { const u = (now - gust.t0) / gust.dur; if (u >= 1) gust = null; else gv = { ...gust, f: sunGustEnvelope(u) } }   // part tout de suite (retouche du 07/12)
    const n = lo ? nKeep : N
    for (let i = 0; i < n; i++) {
      const p = P[i]
      const ax = sn(t * 0.13 * p.z + p.s, p.s) * 6, ay = sn(t * 0.11 * p.z + p.s * 1.3, p.s + 2) * 5 - 2.2
      if (gv) {
        const ex = p.x - gv.x, ey = p.y - gv.y, d2 = ex * ex + ey * ey, f = gv.f * gv.a * SUN_GUST.force * Math.exp(-d2 / (gv.r * gv.r))
        p.vx += (ex * SUN_GUST.push - ey * gv.sw) / (Math.sqrt(d2) + 1) * f * dt * 60
        p.vy += (ey * SUN_GUST.push + ex * gv.sw) / (Math.sqrt(d2) + 1) * f * dt * 60
        p.glint = Math.max(p.glint, gv.f * Math.exp(-d2 / (gv.r * gv.r)))   // la poussière soufflée attrape la lumière
      }
      if (p.glint) { p.glint *= Math.exp(-dt / SUN_GUST.fade); if (p.glint < 0.005) p.glint = 0 }
      p.vx += (ax - p.vx) * dt * 0.7; p.vy += (ay - p.vy) * dt * 0.7
      p.x += p.vx * dt * p.z * 3; p.y += p.vy * dt * p.z * 3
      if (p.x < -20) p.x += W + 40; if (p.x > W + 20) p.x -= W + 40; if (p.y < -20) p.y += H + 40; if (p.y > H + 20) p.y -= H + 40
      if (box.thin && i % 2 === 1) continue
      const th = Math.atan2(p.y - cy, p.x - cx), dist = Math.hypot(p.x - cx, p.y - cy)
      const lit = (rayAt(listA, th - aA) + rayAt(listB, th - aB) * 0.7) * cloud * Math.exp(-dist / (Math.hypot(W, H) * 0.7))
      const tw = 0.5 + 0.5 * Math.sin(t * (1.3 + p.z) + p.s * 7)
      const a = Math.min(1, (0.05 + lit * 2.6 * (0.4 + 0.6 * tw) + p.glint * SUN_GUST.glint) * p.z)
      if (a < 0.02) continue
      const sz = 2 + p.z * 4.5
      x.globalAlpha = a * (dark ? 1 : SUN_LIGHT_DUST) * I
      x.drawImage(dot, p.x - sz / 2, p.y - sz / 2, sz, sz)
    }
    x.globalAlpha = 1
  }, env.loop)

  const finish = () => {
    if (done) return
    done = true
    loop.stop()
    clearT(timer)
    wrap.remove()
    if (onDone) onDone()
  }

  void wrap.offsetHeight
  wrap.style.transition = `opacity ${SUN_FADE_IN}ms ${EASE}`
  wrap.style.opacity = '1'
  loop.start()

  return {
    get stopping() { return stopping },
    get done() { return done },
    // Changement de segment (le calque n'appelle pas react avec « Moins d'effets »)
    react() {
      if (stopping || done || moins()) return
      const r = getSettledRect?.()
      if (!r || !(r.height > 0)) return
      gust = {
        t0: nowFn(), dur: 1600 + rand() * 900, x: r.x + rand() * r.width, y: r.y + r.height / 2,
        r: (110 + rand() * 80) * SUN_GUST.radius, a: 2.4 + rand() * 2, sw: (rand() < 0.5 ? -1 : 1) * (0.4 + rand() * 0.6),
      }
    },
    end() {
      if (stopping || done) return
      stopping = true
      wrap.style.transition = `opacity ${SUN_FADE_OUT}ms ${EASE}`
      wrap.style.opacity = '0'
      timer = setT(finish, SUN_FADE_OUT + 100)
    },
    kill: finish,
    resize() {
      const s = hostSize()
      if (s.width === W && s.height === H) return
      W = s.width; H = s.height
      paint(); fitDust()
    },
    _state: () => ({ t, W, H, P, cloud, cloudEv, nextCloud, gust, dark, box, M, listA, listB, nKeep }),
    _wrap: wrap,
  }
}
