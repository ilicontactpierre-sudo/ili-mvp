// Faux WebGL2 et faux navigateur avec toiles WebGL2, pour tester le brouillard et le feu
// sans navigateur (tests seulement). Sorti de fog.test.js à l'étape 5 (03/12/2026), sans
// changement, plus les signatures des programmes du feu.
import { makeFakeEnv } from './fakeCanvasEnv'

// ───────── faux WebGL2 ─────────
export function makeFakeGl({ floatExt = true, compileOk = true } = {}) {
  const K = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ACTIVE_UNIFORMS: 5,
    TEXTURE_2D: 6, RGBA16F: 7, RGBA: 8, HALF_FLOAT: 9, TEXTURE_MIN_FILTER: 10, TEXTURE_MAG_FILTER: 11,
    LINEAR: 12, TEXTURE_WRAP_S: 13, TEXTURE_WRAP_T: 14, CLAMP_TO_EDGE: 15, FRAMEBUFFER: 16,
    COLOR_ATTACHMENT0: 17, FRAMEBUFFER_COMPLETE: 18, BLEND: 19, TRIANGLES: 20, TEXTURE0: 100,
  }
  const st = { draws: [], textures: new Set(), fbs: new Set(), programs: new Set(), lost: false, cur: null, target: null, viewport: null, texSizes: [] }
  let bound = null
  const gl = {
    ...K,
    getExtension: (n) => {
      if (n === 'WEBGL_lose_context') return { loseContext: () => { st.lost = true } }
      if (n === 'EXT_color_buffer_float') return floatExt ? {} : null
      return null
    },
    createShader: (type) => ({ type, src: '' }),
    shaderSource: (s, src) => { s.src = src },
    compileShader: () => {},
    getShaderParameter: (s) => compileOk || s.type === K.VERTEX_SHADER,
    getShaderInfoLog: () => 'erreur',
    deleteShader: () => {},
    createProgram: () => { const p = { shaders: [], uniforms: [] }; st.programs.add(p); return p },
    attachShader: (p, s) => p.shaders.push(s),
    linkProgram: (p) => {
      const names = new Set()
      for (const s of p.shaders) for (const m of s.src.matchAll(/uniform\s+(?:vec[234]|float|sampler2D)\s+([^;]+);/g)) m[1].split(',').forEach(n => names.add(n.trim()))
      p.uniforms = [...names]
    },
    getProgramParameter: (p, k) => (k === K.LINK_STATUS ? true : p.uniforms.length),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }),
    getUniformLocation: (p, n) => ({ p, n }),
    deleteProgram: (p) => st.programs.delete(p),
    createTexture: () => { const t = {}; st.textures.add(t); return t },
    bindTexture: (k, t) => { bound = t },
    texImage2D: (k, l, f, w, h) => { bound.w = w; bound.h = h },
    texParameteri: () => {},
    deleteTexture: (t) => st.textures.delete(t),
    createFramebuffer: () => { const f = {}; st.fbs.add(f); return f },
    bindFramebuffer: (k, f) => { st.target = f },
    framebufferTexture2D: (k, a, t2, tex) => { st.target.tex = tex },
    checkFramebufferStatus: () => K.FRAMEBUFFER_COMPLETE,
    deleteFramebuffer: (f) => st.fbs.delete(f),
    createVertexArray: () => ({}), bindVertexArray: () => {}, deleteVertexArray: () => {},
    disable: () => {}, activeTexture: () => {}, uniform1i: (l) => { st.cur.tex.push(l.n) }, // textures lues (étape 5)
    useProgram: (p) => { st.cur = { p, u: {}, tex: [] } },
    uniform1f: (l, v) => { st.cur.u[l.n] = v },
    uniform2fv: (l, v) => { st.cur.u[l.n] = [...v] }, uniform3fv: (l, v) => { st.cur.u[l.n] = [...v] }, uniform4fv: (l, v) => { st.cur.u[l.n] = [...v] },
    viewport: (x, y, w, h) => { st.viewport = [w, h] },
    drawArrays: () => {
      const src = st.cur.p.shaders[1].src
      st.draws.push({ prog: progName(src), u: st.cur.u, tex: st.cur.tex, toScreen: st.target == null, size: st.viewport })
    },
  }
  return { gl, st }
}
// Nom du programme d'après son code (premières lignes propres à chacun).
const SIGS = [
  ['force', 'uniform vec2 uLineVel'], ['curl', 'o = vec4(.5 * (R - L - T + B)'], ['vort', 'uniform float uC;'],
  ['div', 'o = vec4(.5 * (R - L + T - B)'], ['scale', 'uniform float uK;'], ['jacobi', 'uniform sampler2D uP, uDiv;'],
  ['grad', 'uniform sampler2D uP, uVel;'], ['advect', 'uniform float uDiss;'], ['dye', 'uniform vec2 uSimT;'],
  ['init', 'float fogInit'], ['show', 'uniform vec3 uCol;'],
  // feu (étape 5)
  ['force', 'uniform sampler2D uVel, uDye;'], ['init', 'void main(){ o = vec4(0, 0, 0, 1); }'], ['show', 'vec3 ramp(float h)'],
]
export const progName = (src) => SIGS.find(([, s]) => src.includes(s))?.[0] ?? '?'

// Faux navigateur (fakeCanvasEnv) + toiles WebGL2 + attributs `dataset` et événements.
export function setupGl({ gl: glOpts = {}, webgl = true, seed = 3 } = {}) {
  const f = makeFakeEnv({ seed })
  const fake = webgl ? makeFakeGl(glOpts) : null
  const create = f.env.document.createElement
  f.canvases = []
  f.env.document = {
    createElement(tag) {
      const n = create(tag)
      n.dataset = {}
      n.listeners = {}
      n.addEventListener = (k, fn) => { n.listeners[k] = fn }
      n.removeEventListener = (k) => { delete n.listeners[k] }
      if (tag === 'canvas') {
        const ctx2d = n.getContext
        n.getContext = (type) => (type === 'webgl2' ? (fake ? fake.gl : null) : ctx2d(type))
        f.canvases.push(n)
      }
      return n
    },
  }
  return { f, gl: fake?.st }
}
