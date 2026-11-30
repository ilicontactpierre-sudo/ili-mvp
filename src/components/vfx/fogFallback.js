// Brouillard de secours (étape 3, 30/11/2026) : quand WebGL2 manque, refuse de
// démarrer ou se perd en cours de lecture, on n'affiche JAMAIS un écran vide.
// Repris du laboratoire (`fogB` + `fogTexture`, version 1795623183-ae00) : une vraie
// texture de brume (bruit fractal calculé une fois, plus dense au sol), en nappes qui
// glissent à des vitesses différentes. Animé par la carte graphique seulement (CSS).
//
// Adaptations à ILi : taille du cadre au lieu de la fenêtre ; « Moins d'effets » lu au
// démarrage (une seule nappe, pas de balancement, glissement plus lent) ; la bande CSS
// du labo (« sillage ») est abandonnée pour le brouillard (décision du 22/11) ; seul
// l'entraînement des nappes au changement de segment est gardé.
import { EASE, FADE_IN, FADE_OUT, fogFallbackConfig, fogFallbackRgb, fogOpacity } from './configs'

// Générateur pseudo-aléatoire du labo (même texture à chaque fois).
export function lcg(seed) {
  let s = seed
  return () => { s = (Math.imul(1664525, s) + 1013904223) | 0; return (s >>> 0) / 0xffffffff }
}

// Alpha de la texture (128 × 96), ligne par ligne : bruit fractal à 4 octaves, plus
// dense vers le bas (brume au sol), jamais nul en haut. Fonction pure (testée).
export const FOG_TEX_W = 128
export const FOG_TEX_H = 96
export function fogTextureAlpha(seed) {
  const N = FOG_TEX_W, NH = FOG_TEX_H, r = lcg(seed)
  const oct = [3, 6, 12, 24].map(G => ({ G, GY: G * 3, v: Array.from({ length: G * G * 3 }, r) }))
  const sm = x => x * x * (3 - 2 * x)
  const out = new Float32Array(N * NH)
  for (let y = 0; y < NH; y++) for (let x = 0; x < N; x++) {
    let s = 0, amp = 1, tot = 0
    for (const { G, GY, v } of oct) {
      const fx = x / N * G, fy = y / NH * (GY - 1), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0)
      const at = (i, j) => v[(Math.min(j, GY - 1) * G) + (i % G)]
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx, bb = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx
      s += (a + (bb - a) * ty) * amp; tot += amp; amp *= 0.5
    }
    const vert = 0.35 + 0.65 * (y / (NH - 1)) ** 1.3
    const n = s / tot
    out[y * N + x] = Math.max(0, Math.min(1, (n - 0.22) * 1.55)) ** 1.15 * vert
  }
  return out
}

function fogTextureUrl(doc, rgb, seed) {
  const c = doc.createElement('canvas'); c.width = FOG_TEX_W; c.height = FOG_TEX_H
  const g = c.getContext && c.getContext('2d')
  if (!g || !g.createImageData) return null
  const img = g.createImageData(FOG_TEX_W, FOG_TEX_H), al = fogTextureAlpha(seed)
  if (!img?.data) return null
  for (let i = 0; i < al.length; i++) {
    const p = i * 4
    img.data[p] = rgb[0]; img.data[p + 1] = rgb[1]; img.data[p + 2] = rgb[2]; img.data[p + 3] = al[i] * 255
  }
  g.putImageData(img, 0, 0)
  try { return c.toDataURL() } catch { return null }
}

// Textures gardées par thème (calculées une seule fois par visite).
const cache = new Map()
export const FOG_SEEDS = [11, 23, 37]
function textures(doc, isDark) {
  const key = isDark ? 'dark' : 'light'
  if (!cache.has(key)) cache.set(key, FOG_SEEDS.map(sd => fogTextureUrl(doc, fogFallbackRgb(isDark), sd)))
  return cache.get(key)
}

// Les 3 nappes : taille (× largeur), durée du glissement (s), sens, opacité, entraînement.
export const FOG_PLANS = [
  { s: 2.4, dur: 110, dir: 'l', op: 0.9, k: 0.12 },
  { s: 3.2, dur: 170, dir: 'r', op: 0.7, k: 0.07 },
  { s: 1.8, dur: 80, dir: 'l', op: 0.55, k: 0.2 },
]

// `rise` : les nappes montent en place pendant le fondu d'entrée (pas quand le secours
// remplace en cours de lecture un brouillard déjà là : sinon une bande vide en haut).
export function createFogFallback({ host, mode, size, isDark, moins, onDone, fadeMs = FADE_IN, rise = true, env = {} }) {
  const doc = env.document ?? document
  const setT = env.setTimeout ?? ((f, ms) => setTimeout(f, ms))
  const clearT = env.clearTimeout ?? ((id) => clearTimeout(id))
  const dark = isDark(), lo = moins()
  const conf = fogFallbackConfig(mode)
  const tex = textures(doc, dark)
  const width = Math.max(size?.width || 0, 360)

  const wrap = doc.createElement('div')
  wrap.dataset.vfxFog = 'secours'
  wrap.dataset.vfxInfo = 'brouillard de secours (nappes CSS)'
  wrap.style.cssText = 'position:absolute;inset:0;overflow:hidden;opacity:0;pointer-events:none'
  const inner = doc.createElement('div')
  inner.style.cssText = `position:absolute;inset:0;transform:translateY(${rise ? '10%' : '0'});transition:transform 9s cubic-bezier(.2,.6,.3,1)`
  if (conf.veil) {
    const v = doc.createElement('div')
    v.style.cssText = `position:absolute;inset:0;background:${dark ? `rgba(200,206,212,${conf.veil})` : `rgba(255,255,255,${conf.veil * 1.6})`}`
    inner.appendChild(v)
  }
  const movers = []
  const layers = lo ? 1 : conf.L
  for (let i = 0; i < layers; i++) {
    const p = FOG_PLANS[i], sz = Math.round(width * p.s)
    const bob = doc.createElement('div')
    bob.style.cssText = `position:absolute;inset:0;${lo ? '' : `animation:vfx-fog-bob ${17 + i * 6}s ease-in-out ${-i * 5}s infinite alternate`}`
    const rw = doc.createElement('div')
    rw.style.cssText = 'position:absolute;inset:0'
    const sheet = doc.createElement('div')
    sheet.className = 'vfx-fog-sheet'
    sheet.style.cssText = `--s:${sz}px;width:${sz * 2 + width}px;opacity:${p.op};` +
      (tex[i] ? `background-image:url(${tex[i]});` : '') +
      `background-repeat:repeat-x;background-size:${sz}px 100%;animation:vfx-fog-drift-${p.dir} ${p.dur * (lo ? 1.6 : 1)}s linear infinite`
    rw.appendChild(sheet); bob.appendChild(rw); inner.appendChild(bob)
    movers.push({ el: rw, k: p.k })
  }
  wrap.appendChild(inner)
  host.appendChild(wrap)

  // Fondu d'entrée : les nappes montent doucement en place.
  void wrap.offsetHeight
  wrap.style.transition = `opacity ${fadeMs}ms ${EASE}`
  wrap.style.opacity = String(fogOpacity(conf.op, dark)) // thème clair : plus épais (choix D)
  inner.style.transform = 'translateY(0)'

  let stopping = false, done = false, timer = null
  const finish = () => {
    if (done) return
    done = true
    clearT(timer)
    wrap.remove()
    if (onDone) onDone()
  }

  return {
    kind: 'secours',
    get stopping() { return stopping },
    get done() { return done },
    // Changement de segment : les nappes sont un peu entraînées (les plus proches
    // davantage), puis reviennent avec un léger rebond. `shift` : déplacement du texte (px).
    react(shift) {
      if (stopping || done || !Number.isFinite(shift) || !shift) return
      for (const { el, k } of movers) {
        if (!el.animate) continue
        const y = Math.max(-60, Math.min(60, shift * k))
        el.animate([
          { transform: 'translate3d(0,0,0)' },
          { transform: `translate3d(0,${y}px,0) scale(1.015)`, offset: 0.22 },
          { transform: `translate3d(0,${-y * 0.12}px,0)`, offset: 0.62 },
          { transform: 'translate3d(0,0,0)' },
        ], { duration: 2800, easing: 'cubic-bezier(.25,.6,.3,1)', composite: 'add' })
      }
    },
    end() {
      if (stopping || done) return
      stopping = true
      wrap.style.transition = `opacity ${FADE_OUT}ms ${EASE}`
      wrap.style.opacity = '0'
      inner.style.transform = 'translateY(6%)'
      timer = setT(finish, FADE_OUT + 100)
    },
    kill: finish,
    resize() {}, // les nappes suivent la taille du cadre en CSS
    _wrap: wrap,
  }
}
