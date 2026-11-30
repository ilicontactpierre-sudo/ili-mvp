// Fondu d'entrée et de sortie d'un calque d'ambiance (étape 0, 30/11/2026).
//
// Même suite d'opérations que l'ancien VfxOverlay.jsx, où elle était écrite six fois :
//   entrée : afficher, forcer le calcul de la page, puis lancer la transition d'opacité ;
//   sortie : lancer la transition vers 0, puis masquer le calque une fois le fondu fini
//            (seulement s'il est toujours à 0 : une entrée a pu le rallumer entre-temps).

export function fadeInLayer(el, durationMs, ease, opacity = '1') {
  el.style.display = 'block'
  void el.offsetHeight
  el.style.transition = `opacity ${durationMs}ms ${ease}`
  el.style.opacity = String(opacity)
}

// Renvoie le minuteur (à annuler au nettoyage de l'effet avec clearTimeout).
// `onHidden` est appelé juste après le masquage (ex. arrêter l'animation).
export function fadeOutLayer(el, durationMs, ease, onHidden) {
  el.style.transition = `opacity ${durationMs}ms ${ease}`
  el.style.opacity = '0'
  return setTimeout(() => {
    if (el.style.opacity === '0') {
      el.style.display = 'none'
      if (onHidden) onHidden()
    }
  }, durationMs + 100)
}
