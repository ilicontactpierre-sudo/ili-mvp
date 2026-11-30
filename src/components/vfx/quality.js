// Qualité automatique des toiles (pluie, neige) — reprise du laboratoire (`govern`).
//
// Toutes les 1,5 s, si l'image moyenne dépasse 20 ms (moins de 50 img/s), on baisse la
// netteté (2 → 1,5 → 1), puis, en dernier recours, on allège de moitié les particules.
// Une fois baissée, la qualité ne remonte pas (évite les va-et-vient).
export const QUALITY_WINDOW_MS = 1500
export const QUALITY_SLOW_MS = 20

// `box` : { dpr, cap, thin } ; `refit()` est appelé après une baisse de netteté.
export function createQualityGovernor(box, refit) {
  let t0 = 0, acc = 0, nf = 0
  return (now, rawDtMs) => {
    if (!t0) t0 = now
    acc += rawDtMs; nf++
    if (now - t0 < QUALITY_WINDOW_MS) return null
    const avg = acc / nf
    acc = 0; nf = 0; t0 = now
    if (avg > QUALITY_SLOW_MS && box.dpr > 1) {
      box.cap = Math.max(1, box.dpr - 0.5)
      refit()
      return 'netteté'
    }
    if (avg > QUALITY_SLOW_MS && !box.thin) {
      box.thin = true
      return 'allégé'
    }
    return null
  }
}
