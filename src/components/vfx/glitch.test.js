// Glitch du laboratoire (étape 6 bis, 07/12/2026), testé sans navigateur : faux DOM
// minimal (copie d'éléments, styles relevés), horloge et hasard à la main. Le calcul a été
// comparé au labo, et les copies au vrai texte affiché dans un vrai Chrome (banc de
// Claude, hors dépôt).
import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { createGlitch, glitchConfig, glitchColors, snapshotText, GLITCH_MODES } from './glitch'
import { getVfxClass } from '../admin/constants'

// ── Faux DOM ──
function node(tag, attrs = {}, children = []) {
  const n = {
    tagName: tag.toUpperCase(), attrs: { ...attrs }, style: {}, children: [], parent: null, text: '',
    appendChild(c) { c.parent = n; n.children.push(c); return c },
    replaceChildren() { n.children.forEach(c => { c.parent = null }); n.children = [] },
    removeAttribute(k) { delete n.attrs[k] },
    cloneNode(deep) {
      const c = node(tag, n.attrs); c.text = n.text; c.style = { ...n.style }
      if (deep) n.children.forEach(ch => c.appendChild(ch.cloneNode(true)))
      return c
    },
    querySelectorAll(sel) { const out = []; const walk = (x) => x.children.forEach(ch => { if (sel === '*' || ch.tagName === sel.toUpperCase()) out.push(ch); walk(ch) }); walk(n); return out },
    remove() { if (n.parent) n.parent.children = n.parent.children.filter(x => x !== n); n.parent = null },
    get textContent() { return n.text + n.children.map(c => c.textContent).join('') },
    offsetHeight: 0,
  }
  children.forEach(c => n.appendChild(c))
  return n
}
const txt = (s, attrs, style) => { const n = node('span', attrs); n.text = s; if (style) n.style = style; return n }

function setup({ mode = 'normal', seed = 5, height = 80 } = {}) {
  let s = seed
  const st = { rnd: () => { s = (Math.imul(1103515245, s) + 12345) | 0; return (s >>> 0) / 4294967296 } }
  let now = 0, id = 1
  const timers = new Map()
  const env = {
    document: { createElement: (t) => node(t) },
    random: () => st.rnd(),
    setTimeout: (f, ms) => { const i = id++; timers.set(i, { f, at: now + ms }); return i },
    clearTimeout: (i) => timers.delete(i),
    // styles « affichés » : une lettre d'apparition à moitié visible, avec un flou
    getStyle: (n) => { if (n === inner) f.snaps++; return { opacity: n.attrs['data-op'] ?? '1', transform: n.attrs['data-tr'] ?? 'none', filter: n.attrs['data-fi'] ?? 'none', visibility: 'visible' } },
  }
  const inner = node('span', { class: 'story-reader__segment-inner' }, [
    txt('Le signal '), txt('vacille', { id: 'x1', 'data-op': '0.5', 'data-fi': 'blur(2px)' }, { animation: 'apparition 1s', color: 'rgb(200, 0, 0)' }), txt(' encore.'),
  ])
  // une fonction animée glisse ses règles CSS dans le texte
  const style = node('style'); style.text = '@keyframes x {}'; inner.children[1].appendChild(style)
  const el = node('p'); el.offsetHeight = height
  const layer = node('span', { class: 'vfx-glitch-layer' })
  el.appendChild(inner); el.appendChild(layer)
  const f = { st, env, el, layer, inner, dark: true, lo: false, timers, snaps: 0 }
  f.make = (m = mode) => createGlitch({ el, layer, inner, mode: m, isDark: () => f.dark, moins: () => f.lo, env })
  f.advance = (ms, step = 1) => {
    const end = now + ms
    while (true) {
      const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      if (!due) break
      now = Math.max(now, due[1].at); timers.delete(due[0]); due[1].f()
      f.onTick?.()
    }
    now = end
    void step
  }
  f.now = () => now
  return f
}

describe('réglages', () => {
  test('modes du labo ; mode inconnu : normal ; objet neuf', () => {
    expect(GLITCH_MODES).toEqual({
      faible:  { mean: 5200, frames: [2, 3], amp: 3, bands: 1 },
      normal:  { mean: 2600, frames: [2, 4], amp: 5, bands: 2 },
      intense: { mean: 1100, frames: [3, 5], amp: 9, bands: 3 },
    })
    expect(glitchConfig('weak')).toEqual(glitchConfig('normal'))
    expect(glitchConfig(null)).toEqual(glitchConfig('normal'))
    glitchConfig('faible').frames[0] = 9
    expect(glitchConfig('faible').frames[0]).toBe(2)
  })
  test('couleurs : vives en sombre, plus foncées en clair', () => {
    expect(glitchColors(true)).toEqual(['#ff2a55', '#26e8ff'])
    expect(glitchColors(false)).toEqual(['#e0003c', '#0090b8'])
  })
})

describe('copie du texte affiché', () => {
  test('mêmes éléments et même texte ; état du moment figé, animations coupées, sans identifiant', () => {
    const f = setup()
    const c = snapshotText(f.inner, f.env.getStyle)
    expect(c.textContent).toBe('Le signal vacille encore.')   // sans le <style> glissé par la fonction animée
    expect(c.querySelectorAll('style')).toHaveLength(0)
    expect(f.inner.querySelectorAll('style')).toHaveLength(1)    // l'original garde le sien
    expect(c.children).toHaveLength(3)
    const v = c.children[1]
    expect(v.attrs.id).toBeUndefined()
    expect(v.style).toMatchObject({ animation: 'none', transition: 'none', opacity: '0.5', filter: 'blur(2px)', transform: '', visibility: 'visible' })
    // valeurs neutres (fin d'une apparition) : non recopiées
    const f2 = setup()
    f2.inner.children[1].attrs['data-tr'] = 'matrix(1, 0, 0, 1, 0, 0)'
    f2.inner.children[1].attrs['data-fi'] = 'blur(0px)'
    const c2 = snapshotText(f2.inner, f2.env.getStyle)
    expect(c2.children[1].style).toMatchObject({ transform: '', filter: '' })
    f2.inner.children[1].attrs['data-tr'] = 'matrix(1, 0, 0, 1, 0, 4)'
    expect(snapshotText(f2.inner, f2.env.getStyle).children[1].style.transform).toBe('matrix(1, 0, 0, 1, 0, 4)')
    // l'original n'est pas touché
    expect(f.inner.children[1].attrs.id).toBe('x1')
    expect(f.inner.children[1].style.animation).toBe('apparition 1s')
  })
})

describe('rafales', () => {
  test('« faible » fait enfin quelque chose (le CSS d’avant ne réagissait pas à « faible »)', () => {
    const f = setup({ mode: 'faible' })
    const g = f.make()
    f.advance(60000)
    expect(g._state().bursts).toBeGreaterThan(3)
  })
  test('au repos, aucune copie ; pendant une rafale, 2 copies par bande (rouge et cyan), puis plus rien', () => {
    const f = setup({ mode: 'intense' })
    const g = f.make()
    let seen = 0, maxCopies = 0
    f.onTick = () => {
      const n = f.layer.children.length
      if (n) {
        seen++
        maxCopies = Math.max(maxCopies, n)
        expect(n % 2).toBe(0)
        expect(n).toBeLessThanOrEqual(2 * 3)
        for (const [i, s] of f.layer.children.entries()) {
          expect(s.style.cssText).toContain(`color:${i % 2 ? '#26e8ff' : '#ff2a55'}`)
          expect(s.style.cssText).toContain('mix-blend-mode:screen')
          expect(s.style.cssText).toMatch(/clip-path:inset\([\d.]+% 0 [\d.]+% 0\)/)
          expect(s.children[0].textContent).toBe('Le signal vacille encore.')   // texte affiché, jamais de balise
          const op = Number(/opacity:([\d.]+)/.exec(s.style.cssText)[1])
          expect(op).toBeGreaterThanOrEqual(0.7); expect(op).toBeLessThanOrEqual(1)
        }
      }
    }
    f.advance(30000)
    expect(seen).toBeGreaterThan(10)
    expect(maxCopies).toBeGreaterThanOrEqual(2)
    void g
  })
  test('thème clair : couleurs foncées, mélange « produit »', () => {
    const f = setup({ mode: 'intense' })
    f.dark = false
    f.make()
    let ok = 0
    f.onTick = () => { for (const s of f.layer.children) { expect(s.style.cssText).toMatch(/color:#(e0003c|0090b8)/); expect(s.style.cssText).toContain('mix-blend-mode:multiply'); ok++ } }
    f.advance(20000)
    expect(ok).toBeGreaterThan(0)
  })
  test('attente entre deux rafales : jamais moins de 350 ms ; au hasard forcé, valeur exacte', () => {
    const f = setup()
    f.st.rnd = () => 0
    const g = f.make('normal')
    expect([...f.timers.values()][0].at).toBe(350)   // -ln(1) × 2600 = 0 → 350
    g.kill()
    const h = setup()
    h.st.rnd = () => 0.9
    h.make('normal')
    expect([...h.timers.values()][0].at).toBeCloseTo(-Math.log(0.1) * 2600, 6)
  })
  test('nombre d’images d’une rafale : bornes du mode (hasard forcé aux deux bouts)', () => {
    for (const [mode, r, n] of [['normal', 0, 2], ['normal', 0.9999, 4], ['intense', 0, 3], ['intense', 0.9999, 5], ['faible', 0, 2], ['faible', 0.9999, 3]]) {
      const f = setup({ mode })
      f.st.rnd = () => r
      const g = f.make()
      // une copie du texte par image : on compte jusqu'à la fin de la première rafale
      const wait = Math.max(350, -Math.log(1 - r) * GLITCH_MODES[mode].mean)
      f.advance(wait)
      expect(f.snaps).toBe(1)
      g.kill()                    // pas de 2e rafale : on ne garde que les images déjà prévues
      const h = setup({ mode }); h.st.rnd = () => r; h.make(); h.advance(wait + (n - 1) * (28 + 46 * r) + 1)   // juste après la dernière image prévue
      expect(h.snaps).toBe(n)
    }
  })
  test('le texte tressaille parfois (translate), puis revient', () => {
    const f = setup({ mode: 'intense' })
    f.make()
    const seen = new Set()
    f.onTick = () => seen.add(f.el.style.translate)
    f.advance(30000)
    expect([...seen].some(v => /^-?\d+(\.\d)?px 0$/.test(v))).toBe(true)
    expect(seen.has('')).toBe(true)
    expect(f.el.style.translate).toBe('')
    expect(f.el.style.transform).toBeUndefined() // jamais la transformation du lecteur
  })
})

describe('arrivée d’une phrase', () => {
  test('accroc une fois sur deux environ (hasard < 0,55), 120 à 380 ms après', () => {
    for (const [r, attendu] of [[0.54, true], [0.55, false]]) {
      const f = setup()
      const g = f.make()
      const before = f.timers.size
      f.st.rnd = () => r
      g.react()
      expect(f.timers.size > before).toBe(attendu)
    }
  })
})

describe('« Moins d’effets »', () => {
  test('aucune rafale ni accroc pendant 60 s', () => {
    const f = setup({ mode: 'intense' })
    f.lo = true
    const g = f.make()
    g.react()
    f.onTick = () => expect(f.layer.children).toHaveLength(0)
    f.advance(60000)
    expect(g._state().bursts).toBe(0)
  })
  test('allumé pendant une rafale : copies retirées à l’image suivante, plus rien ensuite', () => {
    const f = setup({ mode: 'intense' })
    f.make()
    let caught = false
    f.onTick = () => { if (!caught && f.layer.children.length) { caught = true; f.lo = true } }
    f.advance(20000)
    expect(caught).toBe(true)
    expect(f.layer.children).toHaveLength(0)
    expect(f.el.style.translate).toBe('')
  })
})

describe('fin', () => {
  test('on quitte la phrase ou l’histoire : 0 minuteur, 0 copie, texte remis', () => {
    const f = setup({ mode: 'intense' })
    const g = f.make()
    let pendingAtKill = null
    f.onTick = () => { if (pendingAtKill === null && f.layer.children.length && f.el.style.translate) { g.kill(); pendingAtKill = f.timers.size } }
    f.advance(30000)
    expect(pendingAtKill).toBe(0)   // tous les minuteurs annulés tout de suite, rien ne reste à attendre
    expect(g._state()).toMatchObject({ alive: false, copies: 0, timers: 0 })
    expect(f.timers.size).toBe(0)
    expect(f.layer.children).toHaveLength(0)
    expect(f.el.style.translate).toBe('')
    g.react()
    expect(f.timers.size).toBe(0)
  })
})

describe('branchements (lecture du code)', () => {
  const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  test('StoryReader pose le calque dans le segment lu couvert par un bloc glitch ; plus de texte brut en attribut', () => {
    const src = lire('../StoryReader.jsx')
    expect(src).toContain("import GlitchLayer from './vfx/GlitchLayer'")
    expect(src).toContain("const glitchTrack = getActiveTrack('glitch')")
    // dans le <p> du segment, APRÈS le texte affiché
    const inner = src.indexOf('<span className="story-reader__segment-inner">')
    const layer = src.indexOf('{glitchTrack && <GlitchLayer key={`glitch_${segment.id}`} mode={glitchTrack.mode} />}')
    expect(inner).toBeGreaterThan(0)
    expect(layer).toBeGreaterThan(inner)
    expect(layer).toBeLessThan(src.indexOf('</p>', inner))
    expect(src).not.toContain('data-vfx-text')
    // getActiveTrack ne regarde que le segment lu
    expect(src).toContain('if (!isFocused || !storyData?.vfxTracks) return null')
  })
  test('getVfxClass ne donne plus de classe au glitch', () => {
    expect(getVfxClass({ type: 'glitch', mode: 'faible' })).toBe('')
    expect(getVfxClass({ type: 'glitch', mode: 'intense' })).toBe('')
  })
  test('GlitchLayer : calque vide, masqué aux lecteurs d’écran ; thème et « Moins d’effets » lus en direct', () => {
    const src = lire('./GlitchLayer.jsx')
    expect(src).toContain('return <span ref={layerRef} className="vfx-glitch-layer" aria-hidden="true" />')
    expect(src).toContain("const inner = el?.querySelector('.story-reader__segment-inner')")
    expect(src).toContain('isDark: () => darkRef.current, moins: () => isMoinsEffets()')
    expect(src).toContain('g.react()')
    expect(src).toContain('return () => g.kill()')
  })
  test('CSS du calque : posé sur le segment, couleur des copies imposée à tout le texte copié', () => {
    const css = lire('../../styles/vfx.css')
    expect(css).toContain('.vfx-glitch-layer {\n  position: absolute;\n  inset: 0;\n  padding: inherit;\n  pointer-events: none;\n}')
    expect(css).toContain('.vfx-glitch-layer > span * {\n  color: inherit !important;')
  })
})
