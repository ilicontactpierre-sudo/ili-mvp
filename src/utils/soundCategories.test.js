// Chantier Musique et Bruitages, étape 4 (09/12/2026) : interrupteurs du menu et lecteur.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { loadSoundPrefs, saveSoundPrefs, createSoundCategories, SOUND_PREF_KEYS, FADE_OFF_MS, FADE_ON_MS } from './soundCategories.js'
import { createFakeHowler, createFakeSound, pathFrom } from '../engine/testing/fakeWebAudio.js'

function fakeStorage(initial = {}, { broken = false } = {}) {
  const m = new Map(Object.entries(initial))
  return {
    map: m,
    getItem: (k) => { if (broken) throw new Error('x'); return m.has(k) ? m.get(k) : null },
    setItem: (k, v) => { if (broken) throw new Error('x'); m.set(k, String(v)) },
  }
}
const announce = (target, detail) => target.dispatchEvent(new CustomEvent('ili:settings', { detail }))
const nearDb = (v, d) => Math.abs(20 * Math.log10(v) - d) < 1e-6

describe('choix retenus par le téléphone', () => {
  it('clés et durées décidées', () => {
    expect(SOUND_PREF_KEYS).toEqual({ music: 'ili_musique', sfx: 'ili_bruitages' })
    expect(FADE_OFF_MS).toBe(2000)   // 09/12 : plus progressif (choix de Pierre : 2 s / 3 s)
    expect(FADE_ON_MS).toBe(3000)
  })
  it('par défaut tout est allumé ; seul « false » coupe', () => {
    expect(loadSoundPrefs(fakeStorage())).toEqual({ music: true, sfx: true })
    expect(loadSoundPrefs(fakeStorage({ ili_musique: 'false' }))).toEqual({ music: false, sfx: true })
    expect(loadSoundPrefs(fakeStorage({ ili_bruitages: 'false', ili_musique: 'n’importe quoi' }))).toEqual({ music: true, sfx: false })
    expect(loadSoundPrefs(fakeStorage({}, { broken: true }))).toEqual({ music: true, sfx: true })
    expect(loadSoundPrefs(null)).toEqual({ music: true, sfx: true })
  })
  it('enregistrement, et stockage indisponible sans erreur', () => {
    const st = fakeStorage()
    saveSoundPrefs({ music: false, sfx: true }, st)
    expect(Object.fromEntries(st.map)).toEqual({ ili_musique: 'false', ili_bruitages: 'true' })
    expect(() => saveSoundPrefs({ music: true, sfx: true }, fakeStorage({}, { broken: true }))).not.toThrow()
  })
})

describe('contrôleur du lecteur', () => {
  function setup({ prefs = {}, withHowler = true } = {}) {
    const howler = withHowler ? createFakeHowler() : { ctx: null, masterGain: null }
    const target = new EventTarget()
    const storage = fakeStorage(prefs)
    const cat = createSoundCategories({ howler, storage, target })
    return { howler, target, storage, cat }
  }
  const gains = (howler) => {
    const sound = createFakeSound(howler)
    return sound
  }

  it('choix enregistré appliqué tout de suite, sans fondu', () => {
    const { howler, cat } = setup({ prefs: { ili_musique: 'false' } })
    const a = gains(howler)
    expect(cat.route({ _soundById: () => a }, 1, 'music')).toBe(true)
    const music = [...a._node.outs][0]
    expect(music.gain.valueAt(0)).toBe(0)
    expect(cat.isEnabled('music')).toBe(false)
    expect(cat.isEnabled('sfx')).toBe(true)
  })
  it('couper puis remettre depuis le menu : fondus naturels de 2 s et 3 s', () => {
    const { howler, target, cat } = setup()
    const a = gains(howler)
    cat.route({ _soundById: () => a }, 1, 'music')
    const music = [...a._node.outs][0]
    howler.ctx.setTime(10)
    announce(target, { type: 'sound', music: false, sfx: true })
    expect(nearDb(music.gain.valueAt(11), -30)).toBe(true)
    expect(music.gain.valueAt(12)).toBe(0)
    howler.ctx.setTime(20)
    announce(target, { type: 'sound', music: true, sfx: true })
    expect(nearDb(music.gain.valueAt(21.5), -30)).toBe(true)
    expect(music.gain.valueAt(23)).toBe(1)
  })
  it('une annonce qui ne change rien ne relance pas de fondu ; les autres réglages sont ignorés', () => {
    const { howler, target, cat } = setup()
    const a = gains(howler)
    cat.route({ _soundById: () => a }, 1, 'sfx')
    const sfx = [...a._node.outs][0]
    const before = sfx.gain.events.length
    announce(target, { type: 'sound', music: true, sfx: true })
    announce(target, { type: 'reading', showProgress: false })
    announce(target, { type: 'sound', music: 'non' })
    target.dispatchEvent(new CustomEvent('ili:settings'))
    expect(sfx.gain.events.length).toBe(before)
  })
  it('contexte audio pas encore créé : le choix attend et s’applique au premier son', () => {
    const howler = { ctx: null, masterGain: null }
    const target = new EventTarget()
    const cat = createSoundCategories({ howler, storage: fakeStorage(), target })
    announce(target, { type: 'sound', music: false, sfx: true })
    const real = createFakeHowler()
    howler.ctx = real.ctx
    howler.masterGain = real.masterGain
    const a = createFakeSound(howler)
    expect(cat.route({ _soundById: () => a }, 1, 'music')).toBe(true)
    expect([...a._node.outs][0].gain.valueAt(0)).toBe(0)
  })
  it('quitter l’histoire : curseurs remis à fond, plus d’écoute, choix enregistré intact', () => {
    const { howler, target, storage, cat } = setup({ prefs: { ili_musique: 'false', ili_bruitages: 'false' } })
    const a = gains(howler)
    cat.route({ _soundById: () => a }, 1, 'music')
    const music = [...a._node.outs][0]
    howler.ctx.setTime(3)
    cat.stop()
    expect(music.gain.valueAt(3)).toBe(1)
    announce(target, { type: 'sound', music: false, sfx: false })
    expect(music.gain.valueAt(100)).toBe(1)
    expect(cat.route({ _soundById: () => a }, 1, 'music')).toBe(false)
    expect(storage.map.get('ili_musique')).toBe('false')
    expect(() => cat.stop()).not.toThrow()
  })
  it('sans Howler du tout : rien ne casse', () => {
    const { cat } = setup({ withHowler: false })
    expect(cat.route({}, 1, 'music')).toBe(false)
    expect(() => cat.stop()).not.toThrow()
  })
  it('une nouvelle histoire repart du choix enregistré (pas de l’état d’avant)', () => {
    const howler = createFakeHowler()
    const storage = fakeStorage({ ili_musique: 'false' })
    const first = createSoundCategories({ howler, storage, target: new EventTarget() })
    first.stop()
    const a = createFakeSound(howler)
    const second = createSoundCategories({ howler, storage, target: new EventTarget() })
    second.route({ _soundById: () => a }, 1, 'music')
    expect(pathFrom(a._node).startsWith('son → ')).toBe(true)
    expect([...a._node.outs][0].gain.valueAt(howler.ctx.currentTime)).toBe(0)
    second.stop()
  })
})

describe('branchements (gardes, lecture du code)', () => {
  const rs = readFileSync(new URL('../components/ReaderSettings.jsx', import.meta.url), 'utf8')
  const sp = readFileSync(new URL('../pages/StoryPage.jsx', import.meta.url), 'utf8')
  const menu = rs.slice(rs.indexOf('{/* ── Menu ── */}'))
  it('menu : Musique puis Bruitages, en tête du dépliant Immersion, avant la barre de progression', () => {
    const fold = menu.slice(menu.indexOf("onClick={() => toggleFold('immersion')}"), menu.indexOf('{/* Aller à (chapitres)'))
    const i = (t) => fold.indexOf(t)
    expect(i('{showImmersion && (')).toBeGreaterThan(-1)
    expect(i('<span className="rs-switch-label">Musique</span>')).toBeGreaterThan(i('{showImmersion && ('))
    expect(i('<span className="rs-switch-label">Bruitages</span>')).toBeGreaterThan(i('<span className="rs-switch-label">Musique</span>'))
    expect(i('ref={progressSectionRef}')).toBeGreaterThan(i('<span className="rs-switch-label">Bruitages</span>'))
  })
  it('menu : chaque interrupteur bascule son choix, avec le son active / désactive', () => {
    expect(menu).toContain('onClick={() => { playToggle(!soundPrefs.music); setSoundPrefs(p => ({ ...p, music: !p.music })) }}')
    expect(menu).toContain('onClick={() => { playToggle(!soundPrefs.sfx); setSoundPrefs(p => ({ ...p, sfx: !p.sfx })) }}')
    expect(menu).toContain('aria-checked={soundPrefs.music}')
    expect(menu).toContain('aria-checked={soundPrefs.sfx}')
  })
  it('menu : le choix est enregistré et annoncé au lecteur', () => {
    expect(rs).toContain('const [soundPrefs, setSoundPrefs] = useState(() => loadSoundPrefs())')
    expect(rs).toContain("emitSettingsChange({ type: 'sound', music: soundPrefs.music, sfx: soundPrefs.sfx })")
    expect(rs).toContain('saveSoundPrefs(soundPrefs)')
  })
  it('lecteur : un contrôleur le temps de la lecture, arrêté en quittant', () => {
    const eff = sp.slice(sp.indexOf('// ── Musique et Bruitages'), sp.indexOf('// ── Clavier'))
    expect(eff).toContain('const categories = createSoundCategories()')
    expect(eff).toContain('categories.stop()')
    expect(eff).toContain('}, [])')
  })
  it('lecteur : chaque moteur créé reçoit les curseurs (avec et sans seuil)', () => {
    const creations = sp.split('new AudioEngine(').length - 1
    expect(creations).toBe(2)
    expect(sp.match(/audioEngineRef\.current\.setCategoryBus\(soundCategoriesRef\.current\)/g)).toHaveLength(2)
  })
})
