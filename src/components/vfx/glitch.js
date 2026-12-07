// Glitch (étape 6 bis, 07/12/2026) — repris du laboratoire des effets (`glitchB`, version
// 1795623183-ae00) :
//  - au repos, le texte est normal, une seule fois ;
//  - de temps en temps (au hasard, jamais à intervalle fixe), une brève rafale de 2 à 5
//    images : copies rouge et cyan du texte, décalées, sur 1 à 3 bandes ; le texte lui-même
//    tressaille à peine (une fois sur trois environ) ;
//  - à l'arrivée d'une phrase, parfois (une fois sur deux environ) un « accroc ».
//
// Adaptations à ILi (décisions de Pierre du 07/12/2026) :
//  - les copies sont posées dans un calque À PART (`.vfx-glitch-layer`, rendu vide par
//    React dans le segment lu), jamais dans le texte que React gère ;
//  - elles reprennent le texte AFFICHÉ, mise en forme comprise (polices DYS, mode emoji,
//    taille, fonctions de texte animées) : copie du contenu affiché du segment, figée dans
//    l'état du moment (opacité, transformation, flou), animations coupées. Jamais le texte
//    brut avec ses balises ;
//  - le calque est masqué aux lecteurs d'écran (aria-hidden) ;
//  - « Moins d'effets » : aucune rafale ni accroc ; s'il s'allume pendant une rafale, les
//    copies sont retirées à l'image suivante ;
//  - le texte tressaille par la propriété CSS `translate` (elle s'ajoute à la
//    transformation du lecteur au lieu de la remplacer).

// Réglages du labo, par mode (mean : attente moyenne entre deux rafales, ms ; frames :
// nombre d'images d'une rafale ; amp : décalage des copies, px ; bands : bandes au plus).
export const GLITCH_MODES = {
  faible:  { mean: 5200, frames: [2, 3], amp: 3, bands: 1 },
  normal:  { mean: 2600, frames: [2, 4], amp: 5, bands: 2 },
  intense: { mean: 1100, frames: [3, 5], amp: 9, bands: 3 },
}
export function glitchConfig(mode) {
  const c = GLITCH_MODES[mode] ?? GLITCH_MODES.normal // mode inconnu : normal
  return { ...c, frames: [...c.frames] }
}
// Couleurs des copies : [rouge, cyan], plus foncées en thème clair (mélange « produit »).
export const glitchColors = (dark) => (dark ? ['#ff2a55', '#26e8ff'] : ['#e0003c', '#0090b8'])

const NEUTRAL_TRANSFORM = new Set(['none', 'matrix(1, 0, 0, 1, 0, 0)', 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)'])
const NEUTRAL_FILTER = new Set(['none', 'blur(0px)'])

// Copie figée du texte affiché : mêmes éléments, état du moment (opacité, transformation,
// flou, visibilité), sans animation ni transition, sans identifiant. Les couleurs sont
// imposées par le CSS du calque (.vfx-glitch-layer), même sur une couleur écrite dans le
// texte (fonction `couleur`).
export function snapshotText(inner, getStyle) {
  const clone = inner.cloneNode(true)
  const src = [inner, ...inner.querySelectorAll('*')]
  const dst = [clone, ...clone.querySelectorAll('*')]
  for (let i = 0; i < src.length; i++) {
    const s = src[i], d = dst[i]
    if (!d || !d.style) continue
    const cs = getStyle(s)
    d.removeAttribute?.('id')
    d.style.animation = 'none'
    d.style.transition = 'none'
    d.style.opacity = cs.opacity
    // valeurs neutres (fin d'une apparition : identité, flou nul) non recopiées : elles
    // changeraient le lissage des lettres sans rien montrer
    d.style.transform = NEUTRAL_TRANSFORM.has(cs.transform) ? '' : cs.transform
    d.style.filter = NEUTRAL_FILTER.has(cs.filter) ? '' : cs.filter
    d.style.visibility = cs.visibility
  }
  // les fonctions animées glissent leurs règles CSS dans le texte (<style>) : inutile de
  // les recopier dans chaque copie
  for (const st of clone.querySelectorAll('style')) st.remove()
  return clone
}

// Arguments : el (le segment lu), layer (calque des copies, dans le segment), inner (le
// texte affiché du segment), mode, isDark(), moins().
export function createGlitch({ el, layer, inner, mode, isDark, moins, env = {} }) {
  const doc = env.document ?? document
  const rand = env.random ?? Math.random
  const setT = env.setTimeout ?? ((f, ms) => setTimeout(f, ms))
  const clearT = env.clearTimeout ?? ((id) => clearTimeout(id))
  const getStyle = env.getStyle ?? ((n) => getComputedStyle(n))
  const M = glitchConfig(mode)
  const timers = new Set()
  const later = (f, ms) => { const id = setT(() => { timers.delete(id); f() }, ms); timers.add(id); return id }
  let alive = true, schedTimer = null, copies = 0, bursts = 0

  const clear = () => {
    layer.replaceChildren?.() ?? (layer.innerHTML = '')
    copies = 0
    el.style.translate = ''
  }
  const frame = (k, n) => {
    clear()
    if (!alive || moins()) return
    const dark = isDark()
    const snap = snapshotText(inner, getStyle)
    const H = el.offsetHeight
    const nb = 1 + Math.floor(rand() * M.bands)
    const [red, cyan] = glitchColors(dark)
    for (let b = 0; b < nb; b++) {
      const top = rand() * 85, h = 6 + rand() * (H > 60 ? 22 : 40), off = (rand() < 0.5 ? -1 : 1) * M.amp * (0.4 + rand() * 0.8)
      const clip = `inset(${top}% 0 ${Math.max(0, 100 - top - h)}% 0)`
      for (const [col, dx] of [[red, off], [cyan, -off * 0.7]]) {
        const s = doc.createElement('span')
        s.appendChild(snap.cloneNode(true))
        s.style.cssText = `color:${col};clip-path:${clip};transform:translateX(${dx.toFixed(1)}px);mix-blend-mode:${dark ? 'screen' : 'multiply'};opacity:${(0.7 + rand() * 0.3).toFixed(2)}`
        layer.appendChild(s)
        copies++
      }
    }
    if (rand() < 0.35) el.style.translate = `${((rand() - 0.5) * M.amp * 0.4).toFixed(1)}px 0` // le texte lui-même tressaille à peine
    if (k + 1 < n) later(() => frame(k + 1, n), 28 + rand() * 46)
    else later(clear, 30 + rand() * 50)
  }
  const burst = () => {
    if (!alive || moins()) return
    bursts++
    const n = M.frames[0] + Math.floor(rand() * (M.frames[1] - M.frames[0] + 1))
    frame(0, n)
  }
  const schedule = () => {
    if (!alive) return
    const wait = Math.max(350, -Math.log(1 - rand()) * M.mean)
    schedTimer = later(() => { burst(); schedule() }, wait)
  }
  schedule()

  const kill = () => {
    alive = false
    for (const id of timers) clearT(id)
    timers.clear()
    clear()
  }
  return {
    // À l'arrivée d'une phrase, parfois un « accroc » de signal (jamais avec « Moins d'effets »)
    react() { if (!alive || moins()) return; if (rand() < 0.55) later(burst, 120 + rand() * 260) },
    kill,
    _state: () => ({ alive, copies, bursts, timers: timers.size, schedTimer }),
  }
}
