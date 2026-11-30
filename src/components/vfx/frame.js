// Petits calculs de cadre pour les nouveaux effets (étape 1, 30/11/2026).
// Fonctions pures : testées sans navigateur.

// « Cadre » = la zone où les effets se dessinent : tout l'écran dans le lecteur, le
// faux téléphone dans l'aperçu de l'admin (réduit à 79 %), le panneau partagé de l'admin.

// Translation verticale lue dans une valeur CSS `transform` calculée
// ('none', 'matrix(a, b, c, d, e, f)' ou 'matrix3d(… 16 valeurs)').
export function parseTranslateY(transform) {
  if (!transform || transform === 'none') return 0
  const m = /^matrix(3d)?\(([^)]*)\)$/.exec(transform.trim())
  if (!m) return 0
  const v = m[2].split(',').map(Number)
  const y = m[1] ? v[13] : v[5]
  return Number.isFinite(y) ? y : 0
}

// Rectangle du texte une fois le défilement terminé, en coordonnées de l'écran.
// `currentY` : translation actuelle du fil de texte (en cours d'animation) ;
// `targetY` : translation visée ; `scale` : réduction d'affichage (0,792 dans l'aperçu).
export function settledRect(rect, currentY, targetY, scale = 1) {
  if (!rect) return null
  const dy = (targetY - currentY) * scale
  return { left: rect.left, top: rect.top + dy, width: rect.width, height: rect.height }
}

// Passe d'un rectangle de l'écran au repère du cadre (pixels CSS du cadre, non réduits).
export function toFrameRect(rect, frameRect, scale = 1) {
  if (!rect || !frameRect) return null
  const s = scale > 0 ? scale : 1
  return {
    x: (rect.left - frameRect.left) / s,
    y: (rect.top - frameRect.top) / s,
    width: rect.width / s,
    height: rect.height / s,
  }
}

// Réduction d'affichage d'un élément : taille à l'écran / taille CSS.
export function displayScale(clientWidth, cssWidth) {
  return clientWidth > 0 && cssWidth > 0 ? clientWidth / cssWidth : 1
}

// Netteté d'une toile : densité de l'écran plafonnée (2 par défaut : au-delà, le coût
// grimpe sans gain visible sur téléphone).
export function capDpr(dpr, cap = 2) {
  const d = Number(dpr)
  return Math.min(cap, Number.isFinite(d) && d > 0 ? d : 1)
}

export function canvasPixels(width, height, dpr) {
  return { width: Math.max(1, Math.round(width * dpr)), height: Math.max(1, Math.round(height * dpr)) }
}

// Mélange du calque d'effets avec le texte : « écran » sur fond sombre (n'assombrit
// jamais), « produit » sur fond clair (n'éclaircit jamais).
export function blendModeFor(isDark) {
  return isDark ? 'screen' : 'multiply'
}

// Cadre de contrôle : seulement avec `?vfx-debug` dans l'adresse (retiré à l'étape 8).
export function isVfxDebug(search) {
  try { return new URLSearchParams(search || '').has('vfx-debug') } catch { return false }
}

// Convertit un rectangle d'écran dans le repère d'un élément (cadre, calque arrière),
// en tenant compte de sa réduction d'affichage.
export function rectIn(el, rect) {
  if (!el || !rect) return null
  const r = el.getBoundingClientRect()
  return toFrameRect(rect, r, displayScale(r.width, el.offsetWidth))
}
