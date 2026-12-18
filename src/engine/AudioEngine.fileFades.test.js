import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import AudioEngine from './AudioEngine.js'

// Fondus du fichier (étape 2b, 18/12/2026) : un gain à part, après celui de Howler.
function fakeAudio() {
  const log = []
  const param = {
    cancelScheduledValues: (t) => log.push(['cancel', t]),
    setValueAtTime: (v, t) => log.push(['set', v, t]),
    linearRampToValueAtTime: (v, t) => log.push(['ramp', v, t]),
  }
  const links = []
  const mk = (name) => ({ name, connect: (n) => links.push(`${name}→${n.name}`), disconnect: () => links.push(`${name}×`) })
  const ctx = { currentTime: 10, createGain: () => ({ ...mk('fichier'), gain: param }) }
  const node = { ...mk('copie'), context: ctx }
  const howl = { _sprite: {}, duration: () => 6, play: () => 1, loop() {}, volume() {}, stereo() {}, off() {}, stop() {}, _soundById: () => ({ _node: node }) }
  return { log, links, howl }
}

describe('fondus du fichier', () => {
  beforeEach(() => { globalThis.Howler = { masterGain: { name: 'sortie' } } })
  afterEach(() => { delete globalThis.Howler; vi.useRealTimers() })

  it('entrée et sortie programmées sur la durée coupée du fichier', () => {
    const { log, links, howl } = fakeAudio()
    const engine = new AudioEngine(new Map([['s', howl]]))
    engine.setFileFades('t', 500, 1000)
    engine.playSound({ trackId: 't', soundId: 's', volume: 0.5, trimStart: 1000, trimEnd: 5000 })
    expect(links).toEqual(['copie×', 'copie→fichier', 'fichier×', 'fichier→sortie'])
    expect(log).toEqual([['cancel', 10], ['set', 0, 10], ['ramp', 1, 10.5], ['set', 1, 13], ['ramp', 0, 14]])
  })

  it('sans fondus : rien n\'est rebranché', () => {
    const { log, links, howl } = fakeAudio()
    const engine = new AudioEngine(new Map([['s', howl]]))
    engine.playSound({ trackId: 't', soundId: 's', volume: 0.5 })
    expect(links).toEqual([])
    expect(log).toEqual([])
  })

  it('les fondus viennent des blocs (fileFadeIn / fileFadeOut)', () => {
    const engine = new AudioEngine(new Map())
    engine._rememberCategories([{ id: 'a', soundId: 's', fileFadeIn: 300 }, { id: 'b', soundId: 's' }])
    expect(engine._fileFadesByKey.get('a')).toEqual({ fadeIn: 300, fadeOut: 0 })
    expect(engine._fileFadesByKey.has('b')).toBe(false)
  })

  it('boucle sans raccord : l\'enveloppe recommence à chaque tour', () => {
    vi.useFakeTimers()
    const { log, howl } = fakeAudio()
    const engine = new AudioEngine(new Map([['s', howl]]))
    engine.setFileFades('t', 200, 200)
    engine.playSound({ trackId: 't', soundId: 's', volume: 0.5, loop: true, loopCrossfade: 'none' })
    const n = log.length
    vi.advanceTimersByTime(6000)
    expect(log.length).toBe(n * 2)
    engine.stopSound('s', 't')
    vi.advanceTimersByTime(6000)
    expect(log.length).toBe(n * 2)
  })
})
