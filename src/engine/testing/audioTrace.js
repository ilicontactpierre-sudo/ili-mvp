// Relevé complet d'AudioEngine (chantier Musique et Bruitages, étape 2, 08/12/2026).
//
// But : figer TOUT ce que le moteur demande à Howler (lecture, volume, fondu, pan, boucle,
// arrêt), dans l'ordre et à l'instant près, sur des scénarios qui couvrent ses chemins
// délicats : démarrage normal (avec délai), fondu d'entrée, démarrage à froid avec
// automation, automation pendant la lecture, crossfade de boucle (plusieurs cycles), boucle
// trop courte pour son crossfade, son coupé au début et à la fin (trim), pan fixe et animé,
// trois façons de sortir d'un bloc, son arrivé en retard, volume général, arrêt avec fondu,
// ancien système audioEvents.
//
// Le relevé attendu est dans audioEngine.trace.json. Il a été produit par le moteur AVANT
// le chantier : il ne se modifie pas pour faire passer un changement (règle du 16/11/2026).
// Si un changement voulu le modifie, on le montre à Pierre et on décide ensemble.
//
// Ce n'est pas la vraie librairie Howler (faux Howl ci-dessous) : le rendu sonore réel se
// vérifie à l'écoute.

// ── Horloge virtuelle : setTimeout / setInterval / Date.now remplacés pendant un scénario ──
export function createClock() {
  let now = 0
  let seq = 0
  const timers = new Map()
  const add = (fn, ms, every) => {
    const id = ++seq
    const delay = Math.max(0, Number(ms) || 0)
    timers.set(id, { key: id, fn, at: now + delay, every: every ? Math.max(1, delay) : 0, seq: id })
    return id
  }
  const clear = (id) => { timers.delete(id) }
  const clock = {
    now: () => now,
    setTimeout: (fn, ms) => add(fn, ms, false),
    setInterval: (fn, ms) => add(fn, ms, true),
    clearTimeout: clear,
    clearInterval: clear,
    advance(ms) {
      const end = now + ms
      let guard = 0
      for (;;) {
        if (++guard > 20000) throw new Error('horloge virtuelle : trop de minuteurs, boucle sans fin ?')
        let next = null
        for (const t of timers.values()) {
          if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.seq < next.seq))) next = t
        }
        if (!next) break
        now = next.at
        if (next.every) { next.at = now + next.every; next.seq = ++seq } else timers.delete(next.key)
        next.fn()
      }
      now = end
    },
    pending: () => timers.size,
  }
  return clock
}

export function installClock(clock) {
  const saved = {
    setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval,
    clearTimeout: globalThis.clearTimeout, clearInterval: globalThis.clearInterval,
    dateNow: Date.now, window: globalThis.window,
  }
  globalThis.setTimeout = clock.setTimeout
  globalThis.setInterval = clock.setInterval
  globalThis.clearTimeout = clock.clearTimeout
  globalThis.clearInterval = clock.clearInterval
  Date.now = clock.now
  if (typeof globalThis.window === 'undefined') globalThis.window = globalThis
  return () => {
    globalThis.setTimeout = saved.setTimeout
    globalThis.setInterval = saved.setInterval
    globalThis.clearTimeout = saved.clearTimeout
    globalThis.clearInterval = saved.clearInterval
    Date.now = saved.dateNow
    if (saved.window === undefined) delete globalThis.window
  }
}

// ── Faux Howl qui note chaque ordre reçu ──
const num = (v) => (typeof v === 'number' ? Number(v.toPrecision(12)) : v)
const fmt = (args) => args.map((a) => (a === undefined ? '-' : JSON.stringify(num(a)))).join(',')

export class TraceHowl {
  constructor(name, { duration = 3 } = {}, log, clock) {
    this.name = name
    this._duration = duration
    this._log = log
    this._clock = clock
    this._nextId = 1
    this._ids = new Map() // id -> { volume, loop, playing, sprite, endTimer }
    this._listeners = new Map()
    this._sprite = {}
  }
  _rec(call, args) { this._log.push(`${this._clock.now()} ${this.name}.${call}(${fmt(args)})`) }
  state() { return 'loaded' }
  duration() { return this._duration }
  _len(sprite) {
    const sp = sprite && this._sprite[sprite]
    return sp ? sp[1] : this._duration * 1000
  }
  _armEnd(id) {
    const s = this._ids.get(id)
    if (!s) return
    if (s.endTimer != null) this._clock.clearTimeout(s.endTimer)
    s.endTimer = null
    if (s.loop || !s.playing) return
    s.endTimer = this._clock.setTimeout(() => {
      const cur = this._ids.get(id)
      if (!cur || cur.loop || !cur.playing) return
      cur.playing = false
      cur.endTimer = null
      this._rec('~end', [id])
      this._emit('end', id)
    }, this._len(s.sprite))
  }
  play(sprite) {
    const id = this._nextId++
    this._rec('play', sprite === undefined ? [] : [sprite])
    this._ids.set(id, { volume: 1, loop: false, playing: false, sprite, endTimer: null })
    this._clock.setTimeout(() => {
      const s = this._ids.get(id)
      if (!s) return
      s.playing = true
      this._armEnd(id)
      this._emit('play', id)
    }, 0)
    return id
  }
  playing(id) { return Boolean(this._ids.get(id)?.playing) }
  stop(id) {
    this._rec('stop', id === undefined ? [] : [id])
    const list = id == null ? [...this._ids.keys()] : [id]
    for (const k of list) {
      const s = this._ids.get(k)
      if (!s) continue
      if (s.endTimer != null) this._clock.clearTimeout(s.endTimer)
      s.playing = false
      s.endTimer = null
    }
    return this
  }
  volume(v, id) {
    if (v === undefined) {
      const s = id != null ? this._ids.get(id) : null
      return s ? s.volume : 1
    }
    this._rec('volume', id === undefined ? [v] : [v, id])
    if (id != null) { const s = this._ids.get(id); if (s) s.volume = v } else this._ids.forEach((s) => { s.volume = v })
    return this
  }
  loop(l, id) {
    if (l === undefined) return Boolean(this._ids.get(id)?.loop)
    this._rec('loop', id === undefined ? [l] : [l, id])
    const list = id == null ? [...this._ids.keys()] : [id]
    for (const k of list) { const s = this._ids.get(k); if (s) { s.loop = l; this._armEnd(k) } }
    return this
  }
  fade(from, to, len, id) {
    this._rec('fade', id === undefined ? [from, to, len] : [from, to, len, id])
    const list = id == null ? [...this._ids.keys()] : [id]
    for (const k of list) { const s = this._ids.get(k); if (s) s.volume = from }
    this._clock.setTimeout(() => {
      for (const k of list) { const s = this._ids.get(k); if (s) s.volume = to }
      this._emit('fade', id)
    }, len)
    return this
  }
  stereo(pan, id) {
    if (pan === undefined) return 0
    this._rec('stereo', id === undefined ? [pan] : [pan, id])
    return this
  }
  on(event, cb) {
    if (!this._listeners.has(event)) this._listeners.set(event, [])
    this._listeners.get(event).push({ cb, id: undefined, once: false })
    return this
  }
  once(event, cb, id) {
    if (!this._listeners.has(event)) this._listeners.set(event, [])
    this._listeners.get(event).push({ cb, id, once: true })
    return this
  }
  off(event, fnOrId) {
    if (!event) { this._listeners.clear(); return this }
    const arr = this._listeners.get(event) || []
    if (typeof fnOrId === 'function') this._listeners.set(event, arr.filter((l) => l.cb !== fnOrId))
    else if (fnOrId == null) this._listeners.delete(event)
    else this._listeners.set(event, arr.filter((l) => l.id !== fnOrId))
    return this
  }
  _emit(event, id) {
    const arr = (this._listeners.get(event) || []).slice()
    for (const l of arr) {
      if (l.id != null && id != null && l.id !== id) continue
      if (l.once) this._listeners.set(event, (this._listeners.get(event) || []).filter((x) => x !== l))
      l.cb(id)
    }
  }
}

// ── Données de test (originales) ──
// Étiquettes de catégorie (étape 3) : tA et tH sont de la musique ; tI porte une étiquette
// mal écrite (« musique ») et compte donc comme bruitage. Elles ne changent rien au relevé.
const SEGMENTS = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}` }))
const SOUNDS = { m: 3, b: 4, c: 2, d: 1.5, g: 2.5, x: 1 } // durées en secondes

const TRACKS = [
  { id: 'tA', soundId: 'm', category: 'music', startSegmentId: 's0', endSegmentId: 's6', column: 0, volume: 0.6, gainDb: -3, loop: true, loopCrossfade: 'medium',
    fadeIn: 0, fadeOut: 1000, delay: 0, muted: false, pan: -0.5, panMode: 'static',
    automationPoints: [{ segmentId: 's2', volume: 0.3, fadeMs: 800 }, { segmentId: 's4', volume: 0.8, fadeMs: 0 }, { segmentId: 's5', volume: 0.5, fadeMs: 60 }] },
  { id: 'tB', soundId: 'b', startSegmentId: 's1', endSegmentId: 's1', column: 1, volume: 0.7, loop: false, fadeIn: 400, fadeOut: 0, delay: 200,
    muted: false, pan: 0, panMode: 'sweep-lr', trimStart: 500, trimEnd: 2500 },
  { id: 'tC', soundId: 'c', startSegmentId: 's3', endSegmentId: 's5', column: 2, volume: 0.5, loop: true, loopCrossfade: 'none',
    fadeIn: 0, fadeOut: 0, delay: 0, muted: false, pan: 0.3, panMode: 'oscillate-slow', panSpeedMs: 1000 },
  { id: 'tD', soundId: 'd', startSegmentId: 's2', endSegmentId: 's4', column: 3, volume: 0.4, loop: true, loopCrossfade: 'long',
    fadeIn: 300, fadeOut: 500, delay: 0, muted: false, pan: 0.8, panMode: 'static' },
  { id: 'tE', soundId: 'x', startSegmentId: 's0', endSegmentId: 's9', column: 4, volume: 1, loop: true, fadeIn: 0, fadeOut: 0, delay: 0, muted: true },
  { id: 'tF', soundId: 'x', startSegmentId: 's0', endSegmentId: 's9', column: 5, volume: 1, loop: true, fadeIn: 0, fadeOut: 0, delay: 0, muted: false, broken: true },
  { id: 'tG', soundId: 'g', startSegmentId: 's5', endSegmentId: 's8', column: 1, volume: 0.9, loop: false, fadeIn: 0, fadeOut: 600, delay: 0,
    muted: false, pan: 0, panMode: 'converge', trimStart: 200 },
  { id: 'tH', soundId: 'c', category: 'music', startSegmentId: 's7', endSegmentId: 's9', column: 2, volume: 0.35, loop: true, loopCrossfade: 'medium',
    fadeIn: 0, fadeOut: 0, delay: 0, muted: false, pan: -0.2, panMode: 'oscillate-fast', trimStart: 100, trimEnd: 1900 },
  { id: 'tI', soundId: 'x', category: 'musique', startSegmentId: 's4', endSegmentId: 's6', column: 4, volume: 0.45, loop: false, fadeIn: 0, fadeOut: 300, delay: 250,
    muted: false, pan: -0.9, panMode: 'static' },
]

function makeHowls(log, clock) {
  return new Map(Object.entries(SOUNDS).map(([k, d]) => [k, new TraceHowl(k, { duration: d }, log, clock)]))
}

// Chaque scénario reçoit { engine, clock, mark } et joue une suite d'actions.
export const SCENARIOS = {
  // Lecture du début à la fin, rythme varié (lent, rapide), tous les types de sortie de bloc.
  lectureComplete: ({ engine, clock, mark }) => {
    const go = (i) => { mark(`segment ${i}`); engine.onSegmentChange(i, TRACKS, SEGMENTS) }
    go(0); clock.advance(1200)
    go(1); clock.advance(150)           // le délai de 200 ms de tB n'est pas fini
    clock.advance(1600)
    go(2); clock.advance(2500)          // automation de tA (800 ms), tD trop court pour son crossfade
    go(3); clock.advance(1800)
    go(4); clock.advance(900)
    go(5); clock.advance(2200)
    go(6); clock.advance(700)
    go(7); clock.advance(2600)          // tA sort avec fondu 1000 ms, tH crossfade
    go(8); clock.advance(400)
    go(9); clock.advance(3000)
    mark('volume général 0,5'); engine.setMasterVolume(0.5); clock.advance(500)
    mark('arrêt général avec fondu 1500'); engine.stopAll(1500); clock.advance(2000)
  },
  // Reprise directe au segment 3 : démarrage à froid (sans fondu ni délai) au volume automatisé.
  repriseAFroid: ({ engine, clock, mark }) => {
    mark('reprise au segment 3'); engine.onSegmentChange(3, TRACKS, SEGMENTS); clock.advance(2000)
    mark('segment 4'); engine.onSegmentChange(4, TRACKS, SEGMENTS); clock.advance(1500)
    mark('saut au segment 8'); engine.onSegmentChange(8, TRACKS, SEGMENTS); clock.advance(1500)
    mark('retour au segment 1'); engine.onSegmentChange(1, TRACKS, SEGMENTS); clock.advance(3000)
    mark('saut au segment 3 (par-dessus un point d’automation, son en cours)'); engine.onSegmentChange(3, TRACKS, SEGMENTS); clock.advance(1500)
    mark('volume général 1,6'); engine.setMasterVolume(1.6); clock.advance(300)
    engine.stopAll(); clock.advance(100)
  },
  // Sons arrivés en retard (onSoundReady) : bloc long avec et sans fondu, effet ponctuel annulé,
  // lecteur au-delà de la fin.
  sonsEnRetard: ({ engine, clock, mark, howls }) => {
    const partial = new Map()
    const e2 = engine
    e2.howlMap = partial
    mark('segment 3 sans aucun son chargé'); e2.onSegmentChange(3, TRACKS, SEGMENTS); clock.advance(500)
    partial.set('m', howls.get('m')); mark('arrivée de m'); e2.onSoundReady('m', 3, TRACKS, SEGMENTS); clock.advance(1500)
    partial.set('d', howls.get('d')); mark('arrivée de d'); e2.onSoundReady('d', 3, TRACKS, SEGMENTS); clock.advance(1000)
    partial.set('b', howls.get('b')); mark('arrivée de b (effet ponctuel)'); e2.onSoundReady('b', 1, TRACKS, SEGMENTS); clock.advance(500)
    partial.set('c', howls.get('c')); mark('arrivée de c, lecteur au segment 6'); e2.onSoundReady('c', 6, TRACKS, SEGMENTS); clock.advance(500)
    mark('segment 4'); e2.onSegmentChange(4, TRACKS, SEGMENTS); clock.advance(1500)
    engine.stopAll(800); clock.advance(1000)
  },
  // Ancien système (audioEvents), joué quand une histoire n'a pas de blocs son.
  ancienSysteme: ({ engine, clock, mark }) => {
    mark('événements')
    engine.executeEvents([
      { action: 'play', soundId: 'b', volume: 0.5 },
      { action: 'fadeIn', soundId: 'c', volume: 0.6, duration: 300, loop: true },
      { action: 'volume', soundId: 'c', volume: 0.2, duration: 200 },
      { action: 'fadeOut', soundId: 'b', duration: 500 },
    ])
    clock.advance(800)
    engine.executeEvents([{ action: 'stop', soundId: 'c' }, { action: 'volume', soundId: 'm', volume: 0.1 }, { action: 'inconnue', soundId: 'm' }])
    clock.advance(200)
  },
}

export function runScenario(AudioEngine, name) {
  const clock = createClock()
  const restore = installClock(clock)
  const log = []
  try {
    const howls = makeHowls(log, clock)
    const engine = new AudioEngine(howls)
    const mark = (text) => log.push(`${clock.now()} ── ${text}`)
    SCENARIOS[name]({ engine, clock, mark, howls })
    log.push(`${clock.now()} ── fin (minuteurs encore programmés : ${clock.pending()})`)
  } finally {
    restore()
  }
  return log
}
