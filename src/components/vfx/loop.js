// Boucle d'animation des nouveaux effets (étape 1, 30/11/2026).
//
// - Temps réel : chaque image reçoit `dtMs` (temps écoulé) et `k = dtMs / 16,67`
//   (et `pauses` : nombre de mises en pause depuis le départ),
//   comme dans le laboratoire (vitesses réglées à 120 images/s sur le Pixel de
//   Pierre : la même vitesse à 60, 90 ou 120 images/s).
// - `dtMs` plafonné (100 ms par défaut) : un téléphone qui rame ou une image en retard
//   ne fait pas sauter la simulation.
// - S'arrête VRAIMENT quand l'app est cachée (aucune image demandée) et repart au
//   retour sans bond (le temps passé caché n'est pas compté).
//
// Les effets d'origine (étape 0) gardent leur propre boucle, image par image.
const FRAME_MS = 1000 / 60

export function createLoop(step, env = {}) {
  const raf = env.raf ?? ((f) => requestAnimationFrame(f))
  const caf = env.caf ?? ((id) => cancelAnimationFrame(id))
  const doc = env.doc ?? (typeof document !== 'undefined' ? document : null)
  const maxDt = env.maxDtMs ?? 100

  let id = null
  let last = null
  let running = false
  let pauses = 0

  const frame = (t) => {
    id = null
    if (!running) return
    const dtMs = last == null ? FRAME_MS : Math.min(maxDt, Math.max(0, t - last))
    last = t
    step({ t, dtMs, k: dtMs / FRAME_MS, pauses })
    if (running && id == null) id = raf(frame)
  }

  const schedule = () => {
    if (running && id == null && !(doc && doc.hidden)) id = raf(frame)
  }

  const onVisibility = () => {
    if (doc.hidden) {
      if (id != null) { caf(id); id = null; pauses++ }
    } else {
      last = null // pas de bond au retour
      schedule()
    }
  }

  return {
    start() {
      if (running) return
      running = true
      last = null
      if (doc) doc.addEventListener('visibilitychange', onVisibility)
      schedule()
    },
    stop() {
      running = false
      if (id != null) { caf(id); id = null }
      if (doc) doc.removeEventListener('visibilitychange', onVisibility)
    },
    get running() { return running },
    get pauses() { return pauses },
  }
}
