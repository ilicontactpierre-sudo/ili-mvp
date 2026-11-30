// Bande « texte protégé » (pluie, neige) — reprise du laboratoire (masque #fx.mask.protect).
//
// L'effet est atténué à 30 % sur la hauteur du texte lu, avec des bords progressifs
// (pleine force 170 px au-dessus, atténué à partir de 60 px au-dessus ; atténué jusqu'à
// 70 px en dessous, pleine force à 190 px). La bande suit le texte en 0,7 s.
// Le masque lui-même est en CSS (styles/vfx.css, classe .vfx-text-band) ; ici, seulement
// le calcul des deux bornes.
//
// Adaptation à ILi : le labo centrait la bande sur le milieu d'une phrase courte (une ou
// deux lignes). Une phrase d'ILi peut faire plusieurs lignes : la bande couvre la hauteur
// du texte, moins 20 px de chaque côté (identique au labo pour une ligne).
export const BAND_INSET = 20

export function textBand(rect) {
  if (!rect || !(rect.height > 0)) return null
  const mid = rect.y + rect.height / 2
  const a = Math.min(mid, rect.y + BAND_INSET)
  const b = Math.max(mid, rect.y + rect.height - BAND_INSET)
  return { a, b }
}

// Pose les bornes sur l'élément masqué (variables CSS animées par la feuille de style).
export function applyTextBand(el, band) {
  if (!el || !band) return
  el.style.setProperty('--vfx-band-a', `${band.a.toFixed(1)}px`)
  el.style.setProperty('--vfx-band-b', `${band.b.toFixed(1)}px`)
}
