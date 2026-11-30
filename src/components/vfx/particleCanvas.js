// Outils communs à la pluie et à la neige (étape 2, 30/11/2026), repris du laboratoire.
import { createLoop } from './loop'
import { createQualityGovernor } from './quality'
import { canvasPixels, capDpr } from './frame'

// Environnement : le vrai navigateur par défaut, de faux objets dans les tests.
export function particleEnv(env = {}) {
  return {
    document: env.document ?? document,
    random: env.random ?? Math.random,
    now: env.now ?? (() => performance.now()),
    setTimeout: env.setTimeout ?? ((f, ms) => setTimeout(f, ms)),
    clearTimeout: env.clearTimeout ?? ((id) => clearTimeout(id)),
    loop: env.loop, // { raf, caf, doc } pour createLoop
  }
}

// Calque d'un effet : un conteneur qui fond à l'entrée / la sortie, une toile nette.
// `size` : { width, height, dpr } du cadre (pixels CSS).
export function createParticleCanvas(host, size, env) {
  const doc = env.document
  const wrap = doc.createElement('div')
  wrap.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none'
  const canvas = doc.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  wrap.appendChild(canvas)
  host.appendChild(wrap)
  const ctx = canvas.getContext('2d')
  const box = { W: 0, H: 0, dpr: 1, cap: capDpr(size?.dpr), thin: false }
  const fit = (s = { width: box.W, height: box.H }) => {
    box.W = s.width; box.H = s.height; box.dpr = box.cap
    const px = canvasPixels(box.W, box.H, box.dpr)
    canvas.width = px.width; canvas.height = px.height
    ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0)
  }
  fit(size)
  const govern = createQualityGovernor(box, () => fit())
  return {
    wrap, canvas, ctx, box, govern,
    resize(s) { if (s && s.width > 0 && s.height > 0) fit(s) },
    fadeIn(ms, ease) {
      void wrap.offsetHeight
      wrap.style.transition = `opacity ${ms}ms ${ease}`
      wrap.style.opacity = '1'
    },
    fadeOut(ms) {
      wrap.style.transition = `opacity ${ms}ms ease-in`
      wrap.style.opacity = '0'
    },
    remove() { wrap.remove() },
  }
}

// Boucle de l'effet : `k` plafonné à 3 (comme le labo : dt = min(3, écart / 16,67 ms)).
export function particleLoop(step, env) {
  return createLoop(({ t, dtMs, k }) => step(t, dtMs, Math.min(3, k)), env.loop)
}
