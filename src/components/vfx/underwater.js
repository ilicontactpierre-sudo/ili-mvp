// Sous-marin (étape 4, 01/12/2026) — repris du laboratoire des effets (`underwaterB`,
// version 1795623183-ae00), validé par Pierre le 26/11 (option « texte déformé ») :
//  - l'eau se peint DERRIÈRE le texte (calque fixe placé sous le texte, voir
//    UnderwaterLayer.jsx) : le texte n'est jamais couvert. Un seul passage WebGL à demi-résolution : couleur selon la profondeur,
//    reflets en « crêtes » qui vont et viennent par plaques, rayons de surface à bords
//    très doux, tramage ; abysse : lueur lointaine venue d'en haut, bords assombris ;
//  - particules en suspension (parallaxe) ; abysse : grosses particules floues « devant
//    l'objectif » et rares lueurs vivantes. Pas de bulles (décision de Pierre) ;
//  - seule la phrase lue ondule : carte de bruit peinte une fois à sa taille réelle, que
//    l'on fait glisser (filtre SVG au nom unique) ;
//  - changement de segment : poussée visqueuse (monte en ~1 s, s'éteint en 3 à 4 s) qui
//    écarte reflets et particules autour de la phrase et renforce un instant l'ondulation.
//
// Adaptations à ILi :
//  - temps réel par la boucle commune (vfx/loop.js) : arrêt réel quand l'app est cachée,
//    l'ondulation reprend sans saut (temps cumulé, pas l'heure) ;
//  - taille du calque (lecteur, aperçu de l'admin) au lieu de la fenêtre ;
//  - thème et « Moins d'effets » lus en direct ;
//  - sortie : l'eau s'efface en 5 s pendant que l'ondulation retombe à zéro, puis le
//    filtre est retiré du texte (l'ancien sous-marin restait figé) ;
//  - qualité automatique : eau en 1/3 de résolution, puis moitié moins de particules ;
//  - sans WebGL2 (ou contexte perdu) : dégradé d'eau sans reflets (secours du labo),
//    particules et ondulation gardées.
import { EASE, UW_FADE_IN, UW_FADE_OUT, UW_MOINS, underwaterConfig } from './configs'
import { FOG_HEAD, FOG_VERTEX } from './fogShaders'
import { createLoop } from './loop'

// Programme de l'eau : recopié du labo (`UW_FS`), sans changement.
export const UW_FS = `uniform vec3 uTop, uDeep, uLight; uniform float uCaus, uRays, uLT, uScale, uSway, uDim, uAbyss; uniform vec2 uSwell;
// reflets en « crêtes » d'un bruit continu : aucun bord de cellule, donc aucune ligne parasite
float ridge(vec2 p){ return 1. - abs(noise(p) * 2. - 1.); }
void main(){ vec2 uv = vUv; float y = uv.y, t = uTime;
  vec2 p = vec2(uv.x * uAspect, uv.y) * uScale + vec2(uSway, 0.);
  float dy = uv.y - uSwell.x; p.y += uSwell.y * sign(dy) * exp(-dy * dy / .02) * .9;   // la phrase qui arrive écarte l'eau, lentement
  vec2 wq = vec2(noise(p * .45 + vec2(t * .05, 0.)), noise(p * .45 + vec2(5.2, 1.3) - vec2(0., t * .04)));
  vec2 q = p + (wq - .5) * 1.7;
  float c = 0.;
  if (uCaus > 0.) { float a = ridge(q * 1.3 + vec2(t * .11, -t * .07)), b = ridge(q * 1.9 + vec2(3.1, 7.7) - vec2(t * .08, t * .1));
    c = pow(a, 6.) * .6 + pow(b, 6.) * .45 + pow(a * b, 3.) * .5; }   // reflets doux qui se croisent, jamais des traits
  c *= .55 + .45 * smoothstep(.2, .8, noise(p * .3 - t * .03));          // les caustiques vont et viennent par plaques
  float near = smoothstep(.15, 1., y);                                 // plus fortes près de la surface
  float ang = (uv.x - .5) * uAspect * 1.4 + (1. - y) * .55;            // rayons inclinés venant d'en haut
  float r = fbm(vec2(ang * 3.3, t * .06)) * .7 + noise(vec2(ang * 7.1 + 3., t * .09)) * .3;
  float rays = smoothstep(.36, .9, r) * smoothstep(.36, .9, r) * pow(y, 1.8) * (.7 + .3 * sin(t * .21 + ang * 2.));   // bords très doux : rien de net à agrandir
  float lum = c * uCaus * mix(.25, 1., near) + rays * uRays;
  vec3 water = mix(uDeep, uTop, pow(y, 1.4));
  vec3 col = uLT < .5 ? water + uLight * lum : mix(water, uLight, clamp(lum * 1.1, 0., .8));
  if (uAbyss > 0.) {   // abysse : une lueur très lointaine venue d'en haut, qui faiblit et revient ; bords plus sombres
    float cx = (uv.x - .5 - .06 * sin(t * .05)) * uAspect;
    float far = exp(-cx * cx * 5.) * pow(y, 2.4) * (.55 + .45 * noise(vec2(t * .07, 1.3))) * (.8 + .2 * fbm(vec2(cx * 4., y * 3. - t * .05)));
    col += (uLT < .5 ? vec3(.08, .2, .26) : vec3(.06, .06, .055)) * far * uAbyss;
    vec2 vg = (uv - .5) * vec2(1.1, .9); col *= 1. - uAbyss * (uLT < .5 ? .6 : .22) * smoothstep(.15, .62, length(vg)); }   // en clair, vignette légère (le mode clair te convenait)
  o = vec4(col + (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 160., 1.);   // tramage : pas de bandes dans le dégradé
}`

// Bruit lisse du labo (somme de sinus sans rapport simple) : jamais de boucle visible.
export const sn = (t, s = 0) => Math.sin(t * 1.31 + s) * 0.5 + Math.sin(t * 2.17 + s * 1.7) * 0.3 + Math.sin(t * 3.73 + s * 2.9) * 0.2

// Poussée du changement de segment : enveloppe (monte en ~1 s, s'éteint en 3 à 4 s).
export function swellEnvelope(u) {
  return u <= 0 ? 0 : (1 - Math.exp(-u / 0.45)) * Math.exp(-u / 1.5)
}

// Carte de bruit du texte (2 × 2 répétitions d'une tuile de T px, raccord invisible) :
// canaux R et G = déplacement. Fonction pure (testée).
export const UW_TILE = 300
export function uwNoiseMap(T = UW_TILE) {
  const N = T * 2, data = new Uint8ClampedArray(N * N * 4)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / T * Math.PI * 2, v = j / T * Math.PI * 2, o = (j * N + i) * 4
    const r = Math.sin(u + Math.sin(v) * 1.3) * 0.5 + Math.sin(2 * u - v + 1.7) * 0.3 + Math.sin(3 * v + u * 0.5) * 0.2
    const g = Math.sin(v + Math.cos(u) * 1.2 + 0.8) * 0.5 + Math.sin(2 * v + u + 2.1) * 0.3 + Math.sin(3 * u - v * 0.5 + 0.4) * 0.2
    data[o] = 128 + r * 110; data[o + 1] = 128 + g * 110; data[o + 2] = 128; data[o + 3] = 255
  }
  return data
}
let noiseUrl = null // calculée une fois par visite
function defaultNoiseUrl(doc) {
  if (noiseUrl) return noiseUrl
  const N = UW_TILE * 2, c = doc.createElement('canvas'); c.width = N; c.height = N
  const x = c.getContext && c.getContext('2d'), id = x?.createImageData?.(N, N)
  if (!id?.data) return null
  id.data.set(uwNoiseMap())
  x.putImageData(id, 0, 0)
  try { noiseUrl = c.toDataURL() } catch { noiseUrl = null }
  return noiseUrl
}

// Qualité automatique : toutes les 1,5 s, si l'image moyenne dépasse 20 ms, un cran de moins.
export const UW_QUALITY = [{ res: 1 / 2, part: 1 }, { res: 1 / 3, part: 1 }, { res: 1 / 3, part: 0.5 }]
export function createUwGovernor() {
  let t0 = 0, acc = 0, nf = 0, level = 0
  return {
    get level() { return level },
    tick(now, rawMs) {
      if (!t0) t0 = now
      acc += rawMs; nf++
      if (now - t0 < 1500) return false
      const avg = acc / nf
      acc = 0; nf = 0; t0 = now
      if (avg > 20 && level < UW_QUALITY.length - 1) { level++; return true }
      return false
    },
  }
}

// Ouvre le passage WebGL2 de l'eau. Renvoie null si impossible (secours : dégradé).
export function openWaterGl(canvas) {
  let gl
  try {
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
  } catch { gl = null }
  if (!gl) return null
  try {
    const shaders = []
    const sh = (type, src) => {
      const x = gl.createShader(type); shaders.push(x)
      gl.shaderSource(x, src); gl.compileShader(x)
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || 'shader')
      return x
    }
    const pr = gl.createProgram()
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, FOG_VERTEX)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FOG_HEAD + UW_FS)); gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || 'program')
    const u = {}
    for (let i = 0, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i < n; i++) { const nm = gl.getActiveUniform(pr, i).name; u[nm] = gl.getUniformLocation(pr, nm) }
    const vao = gl.createVertexArray()
    gl.useProgram(pr); gl.bindVertexArray(vao)
    return {
      draw(uni) {
        gl.viewport(0, 0, canvas.width, canvas.height)
        for (const k in uni) { const l = u[k], v = uni[k]; if (!l) continue; if (Array.isArray(v)) gl['uniform' + v.length + 'fv'](l, v); else gl.uniform1f(l, v) }
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      },
      dispose() {
        try { gl.deleteProgram(pr); shaders.forEach(x => gl.deleteShader(x)); gl.deleteVertexArray(vao) } catch { /* contexte déjà perdu */ }
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      },
    }
  } catch {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return null
  }
}

// Petite particule douce pré-dessinée (une fois), copiée ensuite (labo : softDot).
function softDot(doc, px, rgb, core) {
  const c = doc.createElement('canvas'); c.width = c.height = px
  const x = c.getContext('2d'), g = x.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2)
  g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(core, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`)
  x.fillStyle = g; x.fillRect(0, 0, px, px)
  return c
}
const dots = (doc, dark) => ({
  snow: softDot(doc, 16, dark ? '200,230,240' : '60,90,110', 0.2),
  glow: softDot(doc, 32, '120,255,230', 0.12),
  bok: softDot(doc, 96, dark ? '150,190,200' : '80,95,105', 0.08),
})

let filterCount = 0
const SVG = 'http://www.w3.org/2000/svg'

// Arguments : ceux de useParticleEffect (host = calque de l'eau, mode, size, isDark,
// moins, onDone), plus getElement() (texte lu) et getSettledRect() (texte lu à sa
// position finale, repère du cadre des effets : celui du calque de l'eau).
export function createUnderwater({ host, mode, size, isDark, moins, onDone, getElement, getSettledRect, env = {} }) {
  const doc = env.document ?? document
  const rand = env.random ?? Math.random
  const setT = env.setTimeout ?? ((f, ms) => setTimeout(f, ms))
  const clearT = env.clearTimeout ?? ((id) => clearTimeout(id))
  const hostSize = () => {
    const w = host?.offsetWidth, h = host?.offsetHeight
    return w > 0 && h > 0 ? { width: w, height: h } : { width: size?.width || 1, height: size?.height || 1 }
  }
  let { width: W, height: H } = hostSize()
  const dpr = Math.min(2, size?.dpr || 1)
  const gov = createUwGovernor()

  // Calques : eau (WebGL ou dégradé), particules, filtre du texte.
  const wrap = doc.createElement('div')
  wrap.dataset.vfxUnderwater = ''
  wrap.style.cssText = 'position:absolute;inset:0;overflow:hidden;opacity:0;pointer-events:none'
  const cv = doc.createElement('canvas')
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  let water = openWaterGl(cv)
  let bg = cv
  const fallbackBg = () => {
    const d = doc.createElement('div')
    d.style.cssText = 'position:absolute;inset:0'
    return d
  }
  if (!water) bg = fallbackBg()
  const part = doc.createElement('canvas')
  part.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  const px = part.getContext('2d')
  wrap.appendChild(bg); wrap.appendChild(part)

  const fit = () => {
    const res = UW_QUALITY[gov.level].res
    cv.width = Math.max(2, Math.round(W * res)); cv.height = Math.max(2, Math.round(H * res))
    part.width = Math.max(1, Math.round(W * dpr)); part.height = Math.max(1, Math.round(H * dpr))
    px.setTransform(dpr, 0, 0, dpr, 0, 0)
    info()
  }
  const info = () => { wrap.dataset.vfxInfo = water ? `sous-marin WebGL (eau ${cv.width}×${cv.height}${UW_QUALITY[gov.level].part < 1 ? ', particules allégées' : ''})` : 'sous-marin de secours (eau sans reflets)' }

  // Ondulation du texte : filtre SVG au nom unique (deux lecteurs dans l'admin ne se mélangent pas).
  const filterId = `ili-uw-${++filterCount}`
  const url = (env.noiseUrl ?? defaultNoiseUrl)(doc)
  let svg = null, img1 = null, img2 = null, dm = null
  if (url && doc.createElementNS) {
    const T = UW_TILE, mk = (tag, attrs) => { const e = doc.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e }
    svg = mk('svg', { width: '0', height: '0', 'aria-hidden': 'true' })
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
    const f = mk('filter', { id: filterId, x: '-5%', y: '-30%', width: '110%', height: '160%', 'color-interpolation-filters': 'sRGB', filterUnits: 'objectBoundingBox', primitiveUnits: 'userSpaceOnUse' })
    img1 = mk('feImage', { href: url, x: '0', y: '0', width: String(T * 2), height: String(T * 2), preserveAspectRatio: 'none', result: 'a' })
    img2 = mk('feImage', { href: url, x: '0', y: '0', width: String(T * 2 * 1.3), height: String(T * 2 * 1.3), preserveAspectRatio: 'none', result: 'b' })
    for (const im of [img1, img2]) im.setAttributeNS?.('http://www.w3.org/1999/xlink', 'xlink:href', url) // anciens Safari
    const comp = mk('feComposite', { in: 'a', in2: 'b', operator: 'arithmetic', k2: '.5', k3: '.5', result: 'm' })
    dm = mk('feDisplacementMap', { in: 'SourceGraphic', in2: 'm', scale: '0', xChannelSelector: 'R', yChannelSelector: 'G' })
    f.appendChild(img1); f.appendChild(img2); f.appendChild(comp); f.appendChild(dm); svg.appendChild(f)
    wrap.appendChild(svg)
  }
  host.appendChild(wrap)
  fit()

  // Particules (positions dans le calque ; flag `keep` : gardées avec « Moins d'effets »)
  const cfg0 = underwaterConfig(mode, isDark())
  const keep = (n, k) => Array.from({ length: n }, (_, i) => i < Math.round(n * k))
  const kS = keep(cfg0.snow, UW_MOINS.part), kG = [true, true, false, false, false], kB = [true, true, true, false, false, false, false, false, false]
  const snowP = Array.from({ length: cfg0.snow }, (_, i) => ({ x: rand() * W, y: rand() * H, z: 0.25 + rand() * 0.75, s: rand() * 100, keep: kS[i % kS.length], odd: i % 2 === 1 }))
  const glowP = cfg0.glow ? Array.from({ length: 5 }, (_, i) => ({ x: rand() * W, y: H * (0.3 + rand() * 0.7), s: rand() * 100, z: 0.5 + rand() * 0.5, keep: kG[i] })) : []
  const bokP = cfg0.abyss ? Array.from({ length: 9 }, (_, i) => ({ x: rand() * W, y: rand() * H, r: 22 + rand() * 46, s: rand() * 100, a: 0.09 + rand() * 0.1, keep: kB[i] })) : []
  let dotsDark = isDark(), sprites = dots(doc, dotsDark)

  let t = 0, amp = 0, swell = null, stopping = false, stopT = 0, stopAmp = 0, done = false, timer = null
  let prevEl = null, lost = false
  // Filtre de la phrase lue. Deux sous-marins peuvent se croiser (l'un finit, l'autre
  // commence) : chacun ne retire QUE son propre filtre, et le sous-marin en cours le
  // repose s'il a été retiré.
  // (le navigateur réécrit la valeur en url("#…") : on compare sur le nom du filtre)
  const mine = `url(#${filterId})`
  const isMine = (el) => /url\(["']?#([^"')]+)["']?\)/.exec(el?.style.filter || '')?.[1] === filterId
  const setFilter = (el) => {
    if (!svg) return
    if (prevEl && prevEl !== el && isMine(prevEl)) prevEl.style.filter = ''
    if (el && !isMine(el)) el.style.filter = mine
    prevEl = el
  }

  const loop = createLoop(({ t: now, dtMs }) => {
    const lo = moins(), dark = isDark()
    const sp = lo ? UW_MOINS.speed : 1
    const dt = Math.min(0.05, dtMs / 1000) * sp
    t += dt
    if (gov.tick(now, dtMs)) fit()
    if (dark !== dotsDark) { dotsDark = dark; sprites = dots(doc, dark) }
    const M = underwaterConfig(mode, dark)
    // Poussée visqueuse du changement de segment
    let envl = 0
    // (au bout de 7 s la poussée est finie : force remise à zéro AVANT d'oublier la
    // poussée ; le labo lisait encore la poussée effacée et s'arrêtait net)
    if (swell) { const u = (now - swell.t0) / 1000; if (u > 7) swell = null; else envl = swellEnvelope(u) }
    if (water) {
      water.draw({
        uTime: t, uAspect: W / H, uTop: M.top, uDeep: M.deep, uLight: M.light, uCaus: M.caus, uRays: M.rays,
        uLT: dark ? 0 : 1, uDim: 0, uAbyss: M.abyss ? 1 : 0, uSwell: [swell ? swell.y : 0.5, envl * 0.5], uScale: 3.4, uSway: sn(t * 0.07, 1) * 0.5,
      })
    } else {
      bg.style.background = `linear-gradient(rgb(${M.top.map(v => v * 255)}),rgb(${M.deep.map(v => v * 255)}))`
    }
    // Particules : dérive lente, parallaxe ; les proches sont plus grosses et plus rapides
    const thin = UW_QUALITY[gov.level].part < 1
    px.clearRect(0, 0, W, H)
    const cur = sn(t * 0.05, 3) * 7 // courant lent qui change de sens
    const push = (py, k) => { if (!envl) return 0; const dy = py - swell.py; return envl * 26 * k * Math.sign(dy) * Math.exp(-dy * dy / 26000) }
    for (const p of snowP) {
      p.x += (cur * p.z + sn(t * 0.3 * p.z + p.s, p.s) * 4) * dt
      p.y += ((2.5 + sn(t * 0.2 + p.s, p.s + 1) * 3) * p.z + push(p.y, p.z)) * dt
      if (p.y > H + 10) { p.y = -10; p.x = rand() * W }
      if (p.x < -10) p.x += W + 20; if (p.x > W + 10) p.x -= W + 20
      if ((lo && !p.keep) || (thin && p.odd)) continue
      const sz = 1.2 + p.z * p.z * 4.5
      px.globalAlpha = (0.2 + 0.45 * p.z) * (dark ? 0.6 : 0.35)
      px.drawImage(sprites.snow, p.x - sz / 2, p.y - sz / 2, sz, sz)
    }
    for (const p of glowP) { // abysse : rares lueurs vivantes, lointaines et floues
      p.x += sn(t * 0.05 + p.s, p.s) * 4 * dt; p.y += sn(t * 0.04 + p.s, p.s + 3) * 3 * dt
      if (lo && !p.keep) continue
      const a = Math.max(0, sn(t * 0.11 + p.s, p.s * 2)) ** 3 * p.z
      if (a < 0.02) continue
      const sz = 26 + p.z * 30
      px.globalAlpha = a * (dark ? 0.45 : 0.18)
      px.drawImage(sprites.glow, p.x - sz / 2, p.y - sz / 2, sz, sz)
    }
    for (const p of bokP) { // abysse : grosses particules hors mise au point, toutes proches
      p.x += (cur * 2.2 + sn(t * 0.07 + p.s, p.s) * 9) * dt
      p.y += (4 + sn(t * 0.05 + p.s, p.s + 1) * 6 + push(p.y, 1.3)) * dt
      if (p.y > H + p.r) { p.y = -p.r; p.x = rand() * W }
      if (p.x < -p.r) p.x += W + 2 * p.r; if (p.x > W + p.r) p.x -= W + 2 * p.r
      if (lo && !p.keep) continue
      px.globalAlpha = p.a * (0.7 + 0.3 * sn(t * 0.13 + p.s, p.s)) * (dark ? 1 : 0.6)
      px.drawImage(sprites.bok, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2)
    }
    px.globalAlpha = 1
    // Texte : seule la phrase lue est réfractée ; l'onde monte doucement, puis respire
    if (svg) {
      if (!stopping) setFilter(getElement?.() ?? null) // en fin de bloc, l'onde retombe sur sa phrase
      const target = M.amp * (lo ? UW_MOINS.amp : 1) * (0.8 + 0.2 * sn(t * 0.19, 2))
      if (stopping) amp = stopAmp * Math.max(0, 1 - (now - stopT) / 4500)
      else amp += (target - amp) * Math.min(1, dt * 0.6)
      const T = UW_TILE, T2 = T * 1.3
      img1.setAttribute('x', String(-((t * 9) % T))); img1.setAttribute('y', String(-((t * 4.3) % T)))
      img2.setAttribute('x', String(-(T2 - (t * 6.1) % T2))); img2.setAttribute('y', String(-((t * 7.7) % T2)))
      dm.setAttribute('scale', (amp * (1 + envl * 0.45)).toFixed(2))
    }
  }, env.loop)

  const finish = () => {
    if (done) return
    done = true
    loop.stop()
    clearT(timer)
    cv.removeEventListener?.('webglcontextlost', onLost)
    if (prevEl && isMine(prevEl)) prevEl.style.filter = ''
    prevEl = null
    if (water) water.dispose()
    water = null
    wrap.remove()
    if (onDone) onDone()
  }
  // Contexte perdu : l'eau passe au dégradé de secours, le reste continue.
  function onLost() {
    if (lost || done) return
    lost = true
    water?.dispose(); water = null
    const d = fallbackBg()
    wrap.replaceChild ? wrap.replaceChild(d, bg) : null
    bg = d
    info()
  }
  cv.addEventListener?.('webglcontextlost', onLost)

  void wrap.offsetHeight
  wrap.style.transition = `opacity ${UW_FADE_IN}ms ${EASE}`
  wrap.style.opacity = '1'
  loop.start()

  return {
    get kind() { return water ? 'webgl' : 'secours' },
    get stopping() { return stopping },
    get done() { return done },
    get filterId() { return filterId },
    // Changement de segment (le calque n'appelle pas react avec « Moins d'effets »)
    react() {
      if (stopping || done || moins()) return
      const r = getSettledRect?.()
      if (!r || !(r.height > 0)) return
      const py = r.y + r.height / 2
      swell = { t0: env.now ? env.now() : performance.now(), y: 1 - py / H, py }
    },
    end() {
      if (stopping || done) return
      stopping = true
      stopT = env.now ? env.now() : performance.now()
      stopAmp = amp
      wrap.style.transition = `opacity ${UW_FADE_OUT}ms ${EASE}`
      wrap.style.opacity = '0'
      timer = setT(finish, UW_FADE_OUT + 100)
    },
    kill: finish,
    resize() {
      const s = hostSize()
      if (s.width === W && s.height === H) return
      W = s.width; H = s.height
      fit()
    },
    _state: () => ({ t, amp, W, H, snow: snowP, glow: glowP, bok: bokP, level: gov.level, prevEl }),
    _onLost: onLost,
    _wrap: wrap,
  }
}
