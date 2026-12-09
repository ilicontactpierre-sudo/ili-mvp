// Tutoriel, écran « réglages », étape « son » (chantier Musique et Bruitages, étape 5,
// 09/12/2026) : une musique et une ambiance de Pierre jouent pendant l'étape, pour essayer
// pour de vrai les interrupteurs Musique et Bruitages.
//
// Elles passent par le VRAI moteur du lecteur (AudioEngine), comme une mini-histoire de
// deux blocs sur un seul segment : mêmes curseurs, mêmes fondus (2 s / 3 s, courbe
// naturelle), même crossfade de boucle. Si un interrupteur est déjà sur « non », son son
// démarre en silence et revient en fondu quand on le rallume.
// - Les fichiers se téléchargent à l'arrivée sur l'écran « réglages » (pas avant).
// - En quittant l'étape : fondu de sortie (800 ms). En quittant l'écran : tout est arrêté,
//   libéré, et les curseurs sont remis à fond.
// - Musique : « Go Away » (teaser), jouée de 4,5 s à 36 s (sans l'intro douce ni le fondu
//   final), en boucle. Ambiance : voix lointaines d'équipage, en boucle, stéréo d'origine.
import { Howl } from 'howler'
import AudioEngine from '../engine/AudioEngine.js'
import { createSoundCategories } from './soundCategories.js'

export const DEMO_SOUNDS = {
  'tuto-musique': '/sounds/tutoriel-musique.mp3',
  'tuto-ambiance': '/sounds/tutoriel-ambiance.mp3',
}
export const DEMO_SEGMENTS = [{ id: 'tuto-son' }]
export const DEMO_TRACKS = [
  { id: 'tuto-musique', soundId: 'tuto-musique', category: 'music',
    startSegmentId: 'tuto-son', endSegmentId: 'tuto-son',
    volume: 0.45, loop: true, loopCrossfade: 'long', trimStart: 4500, trimEnd: 36000,
    fadeIn: 1500, fadeOut: 0, delay: 0, pan: 0, panMode: 'static', muted: false },
  { id: 'tuto-ambiance', soundId: 'tuto-ambiance',
    startSegmentId: 'tuto-son', endSegmentId: 'tuto-son',
    volume: 0.85, loop: true, loopCrossfade: 'medium',
    fadeIn: 1500, fadeOut: 0, delay: 0, pan: 0, panMode: 'static', muted: false },
]
export const LEAVE_FADE_MS = 800

const defaultCreateHowl = (src) => new Howl({ src: [src], preload: true, html5: false })

export function createTutorialSoundDemo({
  createHowl = defaultCreateHowl,
  Engine = AudioEngine,
  categories = createSoundCategories(),
} = {}) {
  const howls = new Map()        // tous les sons créés (téléchargement lancé)
  const ready = new Map()        // ceux qui sont chargés, donnés au moteur
  let engine = null
  let disposed = false

  for (const [id, src] of Object.entries(DEMO_SOUNDS)) {
    const howl = createHowl(src)
    howls.set(id, howl)
    const onLoad = () => {
      if (disposed || ready.has(id)) return
      ready.set(id, howl)
      // Arrivé pendant l'étape : démarre comme un son en retard (fondu d'entrée).
      if (engine) engine.onSoundReady(id, 0, DEMO_TRACKS, DEMO_SEGMENTS)
    }
    if (typeof howl.state === 'function' && howl.state() === 'loaded') onLoad()
    else howl.once?.('load', onLoad)
  }

  return {
    // L'étape « son » commence.
    enter() {
      if (disposed || engine) return
      engine = new Engine(ready)
      engine.setCategoryBus(categories)
      engine.onSegmentChange(0, DEMO_TRACKS, DEMO_SEGMENTS)
    },
    // L'étape « son » se termine : fondu de sortie.
    leave() {
      if (!engine) return
      engine.stopAll(LEAVE_FADE_MS)
      engine = null
    },
    // L'écran « réglages » se ferme : tout s'arrête, sons libérés, curseurs remis à fond.
    dispose() {
      if (disposed) return
      disposed = true
      if (engine) engine.stopAll(0)
      engine = null
      categories.stop()
      howls.forEach((h) => { try { h.off?.(); h.unload?.() } catch { /* déjà libéré */ } })
      howls.clear()
      ready.clear()
    },
    isPlaying: () => engine !== null,
    loadedIds: () => [...ready.keys()],
  }
}
