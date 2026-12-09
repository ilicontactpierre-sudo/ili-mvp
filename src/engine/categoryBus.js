// Deux curseurs, Musique et Bruitages (chantier Musique et Bruitages, étape 3, 08/12/2026).
//
// Chemin d'un son dans Howler (Web Audio) : source → panoramique → volume du son → sortie
// générale (Howler.masterGain). Chaque copie de son lancée par AudioEngine est rebranchée
// pour passer par l'un des deux curseurs avant la sortie générale :
//   source → panoramique → volume du son → curseur Musique ou Bruitages → sortie générale.
// - Le panoramique est AVANT : la stéréo n'est jamais touchée.
// - AudioEngine continue de régler le volume de chaque son comme avant (fondus, automation,
//   crossfade des boucles, démarrage à froid) : il ne sait pas qu'une catégorie est coupée.
// - Couper une catégorie = baisser son curseur en douceur. Les sons continuent en silence
//   (le lecteur reste synchronisé) et reviennent là où ils en sont.
// - La coupure en arrière-plan (Howler.mute, sortie générale) reste au-dessus de tout.
//
// Un seul jeu de curseurs par contexte audio, créé une fois et JAMAIS débranché : Howler
// réutilise ses copies de son et `unload()` ne les débranche pas ; un son rejoué ailleurs
// (admin, jeux) sur une copie passée par un curseur doit rester audible. On remet donc les
// curseurs à fond (reset) au lieu de les recréer.
//
// Utilise deux éléments internes de Howler 2.2.4 : `howl._soundById(id)` et `sound._node`
// (volume du son). S'ils manquent, le son n'est pas rebranché et joue normalement (jamais de
// silence imposé, jamais d'erreur). Vérifié avec le vrai Howler (banc hors dépôt, 08/12).

export const CATEGORIES = ['music', 'sfx']

// Catégorie d'un bloc son : seule l'étiquette `category: "music"` compte. Sans étiquette (ou
// toute autre valeur), c'est un bruitage.
export function categoryOf(track) {
  return track && track.category === 'music' ? 'music' : 'sfx'
}

const buses = new WeakMap()

// Fondu « naturel » (09/12/2026, demande de Pierre : plus progressif) : linéaire en dB,
// plancher à -60 dB, comme les fondus 'natural' d'AudioEngine. L'oreille entend une baisse
// (ou une montée) régulière, au lieu d'un son qui reste fort puis chute d'un coup. Le fondu
// est fait de petits paliers enchaînés (un toutes les 50 ms environ) par le navigateur.
const FLOOR_DB = -60
const FLOOR = Math.pow(10, FLOOR_DB / 20)
const STEP_MS = 50
const toDb = (v) => (v <= FLOOR ? FLOOR_DB : 20 * Math.log10(v))
export function naturalFadePoints(from, to, fadeMs) {
  const steps = Math.max(8, Math.ceil(fadeMs / STEP_MS))
  const a = toDb(from)
  const b = toDb(to)
  const points = []
  for (let i = 1; i <= steps; i++) {
    const k = i / steps
    const value = i === steps ? to : Math.pow(10, (a + (b - a) * k) / 20)
    points.push({ at: (fadeMs * k) / 1000, value })
  }
  return points
}

export function getCategoryBus(howler) {
  const ctx = howler && howler.ctx
  const master = howler && howler.masterGain
  if (!ctx || !master || typeof ctx.createGain !== 'function') return null
  const known = buses.get(ctx)
  if (known && known.master === master) return known

  const gains = { music: ctx.createGain(), sfx: ctx.createGain() }
  gains.music.connect(master)
  gains.sfx.connect(master)
  const enabled = { music: true, sfx: true }

  // Va vers `target` (0 ou 1) en `fadeMs`, en partant du niveau ACTUEL (même au milieu d'un
  // fondu inverse : pas de saut).
  function moveTo(category, target, fadeMs) {
    const param = gains[category].gain
    const t = ctx.currentTime
    const now = param.value
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(t)
    } else {
      param.cancelScheduledValues(t)
      param.setValueAtTime(now, t)
    }
    if (fadeMs > 0) {
      for (const p of naturalFadePoints(now, target, fadeMs)) param.linearRampToValueAtTime(p.value, t + p.at)
    } else {
      param.setValueAtTime(target, t)
    }
  }

  const bus = {
    master,
    gains,
    // Rebranche une copie de son (renvoyée par howl.play) sur son curseur. true si fait.
    route(howl, id, category) {
      try {
        const sound = howl && typeof howl._soundById === 'function' ? howl._soundById(id) : null
        const node = sound && sound._node
        if (!node || typeof node.connect !== 'function' || typeof node.disconnect !== 'function') return false
        node.disconnect()
        node.connect(gains[category === 'music' ? 'music' : 'sfx'])
        return true
      } catch {
        return false
      }
    },
    isEnabled(category) {
      return enabled[category] !== false
    },
    // Allume ou coupe une catégorie, avec un fondu de `fadeMs` (0 = immédiat).
    setEnabled(category, on, fadeMs = 0) {
      if (!gains[category]) return
      enabled[category] = Boolean(on)
      moveTo(category, on ? 1 : 0, Math.max(0, Number(fadeMs) || 0))
    },
    // Les deux curseurs à fond, tout de suite (en quittant l'histoire).
    reset() {
      for (const c of CATEGORIES) {
        enabled[c] = true
        moveTo(c, 1, 0)
      }
    },
  }
  buses.set(ctx, bus)
  return bus
}
