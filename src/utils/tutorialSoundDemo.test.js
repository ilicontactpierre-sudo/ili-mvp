// Chantier Musique et Bruitages, étape 5 (09/12/2026) : démonstration sonore du tutoriel.
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import AudioEngine from '../engine/AudioEngine.js'
import { createClock, installClock, TraceHowl } from '../engine/testing/audioTrace.js'
import { createTutorialSoundDemo, DEMO_SOUNDS, DEMO_TRACKS, DEMO_SEGMENTS, LEAVE_FADE_MS } from './tutorialSoundDemo.js'

function fakeHowl(src, { loaded = false } = {}) {
  const h = { src, loaded, unloaded: false, offs: 0, listeners: [] }
  h.state = () => (h.loaded ? 'loaded' : 'loading')
  h.once = (ev, cb) => { if (ev === 'load') h.listeners.push(cb) }
  h.load = () => { h.loaded = true; h.listeners.splice(0).forEach((cb) => cb()) }
  h.off = () => { h.offs++ }
  h.unload = () => { h.unloaded = true }
  return h
}
function fakeEngineClass(log) {
  return class {
    constructor(map) { this.map = map; log.push('nouveau moteur'); this.bus = null }
    setCategoryBus(b) { this.bus = b; log.push('curseurs') }
    onSegmentChange(i, t, s) { log.push(`segment ${i} : ${[...this.map.keys()].join('+') || 'aucun son prêt'}`); expect(t).toBe(DEMO_TRACKS); expect(s).toBe(DEMO_SEGMENTS) }
    onSoundReady(id, i) { log.push(`son prêt ${id} (segment ${i})`) }
    stopAll(ms) { log.push(`arrêt ${ms}`) }
  }
}
const fakeCategories = (log) => ({ stop: () => log.push('curseurs remis à fond'), route: () => true })

describe('sons de la démonstration', () => {
  it('les deux fichiers de Pierre sont dans le dépôt', () => {
    for (const src of Object.values(DEMO_SOUNDS)) {
      expect(existsSync(new URL(`../../public${src}`, import.meta.url)), src).toBe(true)
    }
  })
  it('musique : étiquetée musique, jouée de 4,5 s à 36 s, en boucle ; ambiance : bruitage, en boucle, stéréo d’origine', () => {
    const [m, a] = DEMO_TRACKS
    expect(m).toMatchObject({ soundId: 'tuto-musique', category: 'music', loop: true, loopCrossfade: 'long', trimStart: 4500, trimEnd: 36000 })
    expect(a).toMatchObject({ soundId: 'tuto-ambiance', loop: true, pan: 0, panMode: 'static' })
    expect(a.category).toBeUndefined()
    // boucle plus longue que deux crossfades (sinon elle s'éteindrait : défaut connu du 08/12)
    expect(m.trimEnd - m.trimStart).toBeGreaterThan(2 * 1800)
  })
})

describe('déroulé', () => {
  it('téléchargement dès la création ; l’étape démarre les sons ; la quitter fait un fondu de sortie', () => {
    const log = []
    const made = []
    const demo = createTutorialSoundDemo({
      createHowl: (src) => { const h = fakeHowl(src, { loaded: true }); made.push(h); return h },
      Engine: fakeEngineClass(log), categories: fakeCategories(log),
    })
    expect(made.map((h) => h.src)).toEqual(Object.values(DEMO_SOUNDS))
    expect(log).toEqual([])
    demo.enter()
    demo.enter() // un second appel ne relance rien
    expect(demo.isPlaying()).toBe(true)
    demo.leave()
    demo.leave()
    expect(demo.isPlaying()).toBe(false)
    expect(log).toEqual(['nouveau moteur', 'curseurs', 'segment 0 : tuto-musique+tuto-ambiance', `arrêt ${LEAVE_FADE_MS}`])
  })
  it('sons pas encore chargés : l’étape commence quand même, chaque son arrive en fondu dès qu’il est prêt', () => {
    const log = []
    const made = []
    const demo = createTutorialSoundDemo({
      createHowl: (src) => { const h = fakeHowl(src); made.push(h); return h },
      Engine: fakeEngineClass(log), categories: fakeCategories(log),
    })
    demo.enter()
    made[1].load()
    made[0].load()
    expect(log).toEqual(['nouveau moteur', 'curseurs', 'segment 0 : aucun son prêt', 'son prêt tuto-ambiance (segment 0)', 'son prêt tuto-musique (segment 0)'])
  })
  it('chargé hors de l’étape : rien ne joue ; à l’étape suivante, il démarre normalement', () => {
    const log = []
    const made = []
    const demo = createTutorialSoundDemo({
      createHowl: (src) => { const h = fakeHowl(src); made.push(h); return h },
      Engine: fakeEngineClass(log), categories: fakeCategories(log),
    })
    made.forEach((h) => h.load())
    expect(log).toEqual([])
    demo.enter()
    expect(log.at(-1)).toBe('segment 0 : tuto-musique+tuto-ambiance')
  })
  it('quitter l’écran : arrêt, sons libérés, curseurs remis à fond, plus rien ne démarre', () => {
    const log = []
    const made = []
    const demo = createTutorialSoundDemo({
      createHowl: (src) => { const h = fakeHowl(src); made.push(h); return h },
      Engine: fakeEngineClass(log), categories: fakeCategories(log),
    })
    demo.enter()
    demo.dispose()
    expect(log.slice(-2)).toEqual(['arrêt 0', 'curseurs remis à fond'])
    expect(made.every((h) => h.unloaded && h.offs === 1)).toBe(true)
    made.forEach((h) => h.load())
    expect(demo.loadedIds()).toEqual([]) // chargé après avoir quitté l'écran : rien n'est gardé
    demo.enter()
    demo.dispose()
    expect(log.filter((l) => l.startsWith('son prêt') || l === 'nouveau moteur')).toEqual(['nouveau moteur'])
  })
})

describe('avec le vrai moteur (horloge virtuelle)', () => {
  it('musique coupée 4,5 s → 36 s et relancée par crossfade, ambiance en boucle, chaque son sur son curseur', () => {
    const clock = createClock()
    const restore = installClock(clock)
    try {
      const log = []
      const routes = []
      const demo = createTutorialSoundDemo({
        createHowl: (src) => {
          const name = src.includes('musique') ? 'm' : 'a'
          const h = new TraceHowl(name, { duration: name === 'm' ? 40.2 : 54.5 }, log, clock)
          h._soundById = (id) => ({ _node: { name, id } })
          return h
        },
        Engine: AudioEngine,
        categories: { route: (h, id, c) => { routes.push(`${h._soundById(id)._node.name}:${c}`); return true }, stop() {} },
      })
      demo.enter()
      clock.advance(32000)
      demo.leave()
      clock.advance(1000)
      demo.dispose()
      expect(log).toContain('0 m.play("trim_tuto-musique_4500_36000")')
      expect(log).toContain('0 a.play()')
      expect(log.filter((l) => l.includes('m.play(')).length).toBe(2) // crossfade de boucle vers 29,7 s
      expect(routes).toEqual(['m:music', 'a:sfx', 'm:music'])
      expect(log.some((l) => / m\.fade\(.*,800,/.test(l) || / m\.volume\(0,/.test(l))).toBe(true)
    } finally {
      restore()
    }
  })
})

describe('branchements (gardes, lecture du code)', () => {
  const tuto = readFileSync(new URL('../pages/TutorialPage.jsx', import.meta.url), 'utf8')
  const menu = readFileSync(new URL('../components/ReaderSettings.jsx', import.meta.url), 'utf8')
  it('l’écran crée la démonstration à son arrivée et la libère en partant, coupure en arrière-plan comprise', () => {
    expect(tuto).toContain('const demo = createTutorialSoundDemo()')
    expect(tuto).toContain('const stopMute = watchBackgroundMute()')
    expect(tuto).toContain('demo.dispose()')
  })
  it('les sons jouent seulement pendant l’étape « son »', () => {
    expect(tuto).toContain("if (current.key === 'son') demo.enter()")
    expect(tuto).toContain('else demo.leave()')
  })
  it('le menu éclaire Musique et Bruitages ensemble', () => {
    const fold = menu.slice(menu.indexOf('<div ref={sonSectionRef}>'), menu.indexOf('{/* Barre de progression */}'))
    expect(fold).toContain('<span className="rs-switch-label">Musique</span>')
    expect(fold).toContain('<span className="rs-switch-label">Bruitages</span>')
    expect(menu).toContain('        son: sonSectionRef.current?.getBoundingClientRect() ?? null,')
  })
})
