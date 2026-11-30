// Geste au changement de segment (pluie, neige) — repris du laboratoire des effets
// (version 1795623183-ae00, fonctions makeGesture / gestureForce), validé par Pierre.
//
// 1 à 3 bouffées autour du texte qui arrive ; sens, force, durée et position tirés au
// hasard ; une phrase longue donne un geste plus ample et plus lent.

// Boîte du texte (repère du cadre) : centre et demi-tailles.
export function textBoxFromRect(r) {
  if (!r) return null
  return { cx: r.x + r.width / 2, hw: r.width / 2, cy: r.y + r.height / 2, hh: r.height / 2 }
}

// `dy` : sens du défilement du texte (négatif quand on avance : le texte monte).
export function makeGesture(box, textLength, dy, now, rand = Math.random) {
  if (!box) return null
  const sz = Math.max(0.6, Math.min(1.8, textLength / 55))
  const n = Math.min(3, 1 + Math.floor(rand() * (sz > 1.1 ? 3 : 2)))
  return Array.from({ length: n }, () => ({
    x: box.cx + (rand() * 2 - 1) * box.hw * 0.9,
    y: box.cy + (rand() * 2 - 1) * box.hh * 1.3 + Math.sign(dy) * 10,
    r: (55 + rand() * 60) * Math.sqrt(sz),
    sw: (rand() < 0.5 ? -1 : 1) * (0.3 + rand() * 0.6),
    a: (0.18 + rand() * 0.3) / Math.sqrt(sz),
    t0: now + rand() * 220 * sz,
    dur: (380 + rand() * 380) * sz,
  }))
}

// Force d'un geste sur un point (x, y) à l'instant now : renvoie [fx, fy].
export function gestureForce(g, now, x, y) {
  let fx = 0, fy = 0
  if (!g) return [0, 0]
  for (const p of g) {
    const u = (now - p.t0) / p.dur
    if (u <= 0 || u >= 1) continue
    const dx = x - p.x, dy = y - p.y, d2 = dx * dx + dy * dy, R2 = p.r * p.r * 4
    if (d2 > R2) continue
    const d = Math.sqrt(d2) + 1, w = Math.exp(-d2 / (p.r * p.r)) * Math.sin(Math.PI * u) ** 1.5 * p.a
    const nx = dx / d, ny = dy / d
    fx += (nx * (1 - Math.abs(p.sw)) - ny * p.sw) * w
    fy += (ny * (1 - Math.abs(p.sw)) + nx * p.sw) * w
  }
  return [fx, fy]
}

// Le geste est-il fini (toutes les bouffées passées) ?
export function gestureOver(g, now) {
  return !g || g.every(p => now >= p.t0 + p.dur)
}
