// Petit générateur de hasard reproductible (LCG) : une même graine donne toujours
// la même suite de nombres entre 0 et 1. Sert à placer gouttes et flocons au départ.
// Recopié tel quel de l'ancien VfxOverlay.jsx (étape 0, 30/11/2026).
export function lcg(seed) {
  let s = seed
  return () => {
    s = Math.imul(1664525, s) + 1013904223 | 0
    return (s >>> 0) / 0xffffffff
  }
}
