// Chantier Musique et Bruitages, étape 3 (08/12/2026) : AudioEngine branche chaque copie de
// son sur le curseur de sa catégorie, sans rien changer d'autre.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import AudioEngine from './AudioEngine.js'
import { SCENARIOS, runScenario } from './testing/audioTrace.js'

const REFERENCE = JSON.parse(readFileSync(new URL('./testing/audioEngine.trace.json', import.meta.url), 'utf8'))

// Moteur avec de faux curseurs qui notent chaque branchement (copie de son, catégorie).
function engineWithBus(routes) {
  return class extends AudioEngine {
    constructor(howlMap) {
      super(howlMap)
      howlMap.forEach((howl, name) => {
        howl._soundById = (id) => ({ _node: { name, id } })
      })
      this.setCategoryBus({
        route: (howl, id, category) => {
          const node = howl._soundById(id)._node
          routes.push(`${node.name}#${node.id}:${category}`)
          return true
        },
      })
    }
  }
}
// Catégorie attendue d'après la ligne « play » du relevé (voir les blocs de audioTrace.js) :
// m = tA (musique) ; c avec la coupe de tH = musique ; tout le reste = bruitage.
function expectedRoutes(trace) {
  const count = {}
  const out = []
  for (const line of trace) {
    const m = /^\d+ (\w)\.play\((.*)\)$/.exec(line)
    if (!m) continue
    const [, name, arg] = m
    count[name] = (count[name] || 0) + 1
    const music = name === 'm' || (name === 'c' && arg.includes('trim_tH_'))
    out.push(`${name}#${count[name]}:${music ? 'music' : 'sfx'}`)
  }
  return out
}

describe('avec les curseurs, les deux catégories allumées', () => {
  for (const name of Object.keys(SCENARIOS)) {
    it(`« ${name} » : relevé identique à la référence, chaque copie lancée sur le bon curseur`, () => {
      const routes = []
      const got = runScenario(engineWithBus(routes), name)
      expect(got).toEqual(REFERENCE[name])
      expect(routes).toEqual(expectedRoutes(REFERENCE[name]))
    })
  }
  it('le relevé contient bien de la musique ET des bruitages, crossfade compris', () => {
    const routes = []
    runScenario(engineWithBus(routes), 'lectureComplete')
    expect(routes.filter((r) => r.startsWith('m#') && r.endsWith(':music')).length).toBeGreaterThanOrEqual(4)
    expect(routes.filter((r) => r.startsWith('c#') && r.endsWith(':music')).length).toBeGreaterThanOrEqual(4)
    expect(routes.some((r) => r.startsWith('c#') && r.endsWith(':sfx'))).toBe(true)
    expect(routes).toContain('x#1:sfx') // étiquette « musique » mal écrite : bruitage
  })
  it('sons arrivés en retard : branchés aussi', () => {
    const routes = []
    runScenario(engineWithBus(routes), 'sonsEnRetard')
    expect(routes[0]).toBe('m#1:music')
    expect(routes).toContain('d#1:sfx')
  })
})

describe('sans curseurs (admin, tests) : rien ne change', () => {
  it('aucun branchement demandé', () => {
    const engine = new AudioEngine(new Map())
    expect(engine.categoryBus).toBeNull()
    let asked = 0
    const howl = {
      _sprite: {}, duration: () => 2, play: () => 7, loop() {}, volume() {}, stereo() {},
      _soundById: () => { asked++; return { _node: {} } },
    }
    engine.howlMap = new Map([['s', howl]])
    engine.playSound({ trackId: 't', soundId: 's', volume: 0.5 })
    expect(asked).toBe(0)
    engine.setCategoryBus(null)
    expect(engine.categoryBus).toBeNull()
  })
})

describe('catégorie retenue par bloc', () => {
  const segs = [{ id: 'a' }, { id: 'b' }]
  const howl = () => ({ _sprite: {}, duration: () => 2, play: () => 1, stop() {}, loop() {}, volume() {}, stereo() {}, on() {}, off() {} })
  it('suit l’étiquette la plus récente du bloc', () => {
    const routes = []
    const engine = new AudioEngine(new Map([['s', howl()]]))
    engine.setCategoryBus({ route: (h, id, c) => { routes.push(c); return true } })
    engine.onSegmentChange(1, [{ id: 't', soundId: 's', startSegmentId: 'a', endSegmentId: 'b', category: 'music' }], segs)
    engine.stopAll()
    engine.onSegmentChange(1, [{ id: 't', soundId: 's', startSegmentId: 'a', endSegmentId: 'b' }], segs)
    expect(routes).toEqual(['music', 'sfx'])
  })
  it('son en retard arrivé avant tout changement de segment : sa catégorie est connue', () => {
    const routes = []
    const engine = new AudioEngine(new Map([['s', howl()]]))
    engine.setCategoryBus({ route: (h, id, c) => { routes.push(c); return true } })
    engine.onSoundReady('s', 1, [{ id: 't', soundId: 's', startSegmentId: 'a', endSegmentId: 'b', category: 'music' }], segs)
    expect(routes).toEqual(['music'])
  })
  it('ancien système (audioEvents, sans blocs) : bruitage', () => {
    const routes = []
    const engine = new AudioEngine(new Map([['s', howl()]]))
    engine.setCategoryBus({ route: (h, id, c) => { routes.push(c); return true } })
    engine.executeEvents([{ action: 'play', soundId: 's' }])
    expect(routes).toEqual(['sfx'])
  })
})

describe('gardes (lecture du code)', () => {
  const src = readFileSync(new URL('./AudioEngine.js', import.meta.url), 'utf8')
  it('une seule porte de lancement : howl.play n’est appelé que dans _playInstance, qui branche', () => {
    const fn = src.slice(src.indexOf('  _playInstance('), src.indexOf('  _crossfadeMs('))
    expect(src.match(/howl\.play\(/g)).toHaveLength(2)
    expect(fn.match(/howl\.play\(/g)).toHaveLength(2)
    expect(src.match(/categoryBus\.route\(/g)).toHaveLength(1)
    expect(fn).toContain('this.categoryBus.route(howl, instanceId,')
  })
  it('la catégorie est relue à chaque changement de segment et à chaque son en retard', () => {
    for (const head of ['onSegmentChange(currentIndex, soundTracks = [], segments = []) {\n    this._rememberCategories(soundTracks)',
                        "if (!soundId || !this.howlMap.get(soundId)) return\n    this._rememberCategories(soundTracks)"]) {
      expect(src).toContain(head)
    }
  })
})
