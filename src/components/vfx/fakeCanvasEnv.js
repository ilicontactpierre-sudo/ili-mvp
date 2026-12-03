// Faux navigateur minimal pour tester la pluie et la neige sans navigateur (tests seulement).
// Il enregistre chaque opération de dessin, et donne une horloge et un hasard contrôlés.
export function makeFakeEnv({ seed = 1 } = {}) {
  const ops = []
  let s = seed
  const random = () => { s = (Math.imul(1103515245, s) + 12345) | 0; return (s >>> 0) / 4294967296 }

  const ctx2d = (tag) => new Proxy({ _tag: tag }, {
    get(t, k) {
      if (k in t) return t[k]
      if (k === 'createRadialGradient') return () => ({ addColorStop() {} })
      if (k === 'createImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) // feu de secours (étape 5)
      return (...a) => ops.push([tag, String(k), a])
    },
    set(t, k, v) { t[k] = v; ops.push([tag, String(k) + '=', [v]]); return true },
  })

  let nCanvas = 0
  const el = (tag) => {
    const node = {
      tagName: tag.toUpperCase(), style: { cssText: '' }, children: [], parent: null, width: 0, height: 0,
      animations: [],
      get offsetHeight() { return 0 },
      appendChild(c) { c.parent = node; node.children.push(c); return c },
      insertBefore(c, ref) { c.parent = node; const i = node.children.indexOf(ref); if (i < 0) node.children.push(c); else node.children.splice(i, 0, c); return c }, // étape 5
      remove() { if (node.parent) node.parent.children = node.parent.children.filter(x => x !== node); node.parent = null },
      animate(frames, opts) { node.animations.push({ frames, opts }) },
    }
    if (tag === 'canvas') { const ctx = ctx2d('c' + nCanvas++); node.getContext = () => ctx }
    return node
  }
  const document = { createElement: el }

  // Images et minuteurs à la main
  let now = 0, id = 1
  const rafs = new Map(), timers = new Map()
  const listeners = new Set()
  const loopDoc = {
    hidden: false,
    addEventListener: (n, f) => listeners.add(f),
    removeEventListener: (n, f) => listeners.delete(f),
  }
  const env = {
    document, random, now: () => now,
    setTimeout: (f, ms) => { const i = id++; timers.set(i, { f, at: now + ms }); return i },
    clearTimeout: (i) => timers.delete(i),
    loop: { raf: (f) => { const i = id++; rafs.set(i, f); return i }, caf: (i) => rafs.delete(i), doc: loopDoc },
  }
  // Avance de `ms` à `fps` images par seconde.
  const advance = (ms, fps = 60) => {
    const end = now + ms, step = 1000 / fps
    while (now + step <= end + 1e-9) {
      now += step
      for (const [i, t] of [...timers]) if (t.at <= now) { timers.delete(i); t.f() }
      const list = [...rafs.values()]; rafs.clear(); list.forEach(f => f(now))
    }
  }
  const setHidden = (h) => { loopDoc.hidden = h; listeners.forEach(f => f()) }
  const host = el('div')
  return { env, ops, host, advance, setHidden, pending: () => ({ rafs: rafs.size, timers: timers.size }), get now() { return now } }
}
