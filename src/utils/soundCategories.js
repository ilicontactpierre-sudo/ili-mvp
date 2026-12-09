// Interrupteurs Musique et Bruitages du menu des réglages (chantier Musique et Bruitages,
// étape 4, 08-09/12/2026). Décisions de Pierre :
// - le téléphone retient le choix (comme les autres réglages) ; par défaut, tout est allumé ;
// - couper = fondu de sortie 2 s ; remettre = fondu d'entrée 3 s, courbe naturelle
//   (09/12/2026, après la première écoute : « plus progressif ») ;
// - pendant la coupure, les sons continuent en silence et reviennent là où ils en sont ;
// - en quittant l'histoire, les curseurs sont remis à fond (rien ne reste coupé ailleurs :
//   admin, jeux, accueil) ; seul le choix enregistré demeure ;
// - les sons de l'interface (clics, whooshes) ne sont jamais concernés.
//
// Le menu (ReaderSettings) enregistre le choix et l'annonce par l'événement 'ili:settings'
// (type 'sound'). Le lecteur (StoryPage) crée un contrôleur pour la durée de l'histoire : il
// donne au moteur de quoi brancher chaque son, et applique les choix aux curseurs.
import { Howler } from 'howler'
import { getCategoryBus, CATEGORIES } from '../engine/categoryBus.js'

export const SOUND_PREF_KEYS = { music: 'ili_musique', sfx: 'ili_bruitages' }
export const FADE_OFF_MS = 2000
export const FADE_ON_MS = 3000

function defaultStorage() {
  try { return globalThis.localStorage ?? null } catch { return null }
}

// Choix enregistrés. Seule la valeur 'false' coupe ; tout le reste (absent, illisible) = allumé.
export function loadSoundPrefs(storage = defaultStorage()) {
  const out = { music: true, sfx: true }
  for (const c of CATEGORIES) {
    try { out[c] = storage?.getItem(SOUND_PREF_KEYS[c]) !== 'false' } catch { out[c] = true }
  }
  return out
}

export function saveSoundPrefs(prefs, storage = defaultStorage()) {
  for (const c of CATEGORIES) {
    try { storage?.setItem(SOUND_PREF_KEYS[c], String(prefs[c] !== false)) } catch { /* stockage indisponible */ }
  }
}

// Contrôleur pour une histoire. `howler` : Howler (ou un faux dans les tests).
// Les curseurs n'existent qu'une fois le contexte audio créé (premier son chargé) : on les
// cherche au moment où l'on en a besoin, et on leur applique alors les choix sans fondu.
export function createSoundCategories({ howler = Howler, storage = defaultStorage(), target = globalThis.window } = {}) {
  const wanted = loadSoundPrefs(storage)
  let bus = null
  let stopped = false
  const resolve = () => {
    if (stopped) return null
    if (!bus) {
      bus = getCategoryBus(howler)
      if (bus) for (const c of CATEGORIES) bus.setEnabled(c, wanted[c], 0)
    }
    return bus
  }
  const onSettings = (e) => {
    const d = e && e.detail
    if (!d || d.type !== 'sound') return
    for (const c of CATEGORIES) {
      if (typeof d[c] !== 'boolean' || d[c] === wanted[c]) continue
      wanted[c] = d[c]
      const b = resolve()
      if (b) b.setEnabled(c, d[c], d[c] ? FADE_ON_MS : FADE_OFF_MS)
    }
  }
  target?.addEventListener?.('ili:settings', onSettings)
  resolve()
  return {
    // Donné au moteur (AudioEngine.setCategoryBus) : branche une copie de son.
    route(howl, id, category) {
      const b = resolve()
      return b ? b.route(howl, id, category) : false
    },
    isEnabled(category) { return wanted[category] !== false },
    // En quittant l'histoire : plus d'écoute, curseurs remis à fond.
    stop() {
      if (stopped) return
      stopped = true
      target?.removeEventListener?.('ili:settings', onSettings)
      if (bus) bus.reset()
      bus = null
    },
  }
}
