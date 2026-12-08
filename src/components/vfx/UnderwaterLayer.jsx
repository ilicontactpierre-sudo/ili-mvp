// Ambiance « sous l'eau » (type `underwater`). Étape 4 du chantier des effets
// (01/12/2026) : le sous-marin du laboratoire (vfx/underwater.js), branché par
// useParticleEffect comme la pluie, la neige et le brouillard.
//
// L'eau se peint dans un calque FIXE SANS z-index (`.vfx-water-host`), placé avant le
// texte du lecteur dans la page (VfxOverlay est rendu avant <main>) : il passe donc
// SOUS le texte, jamais par-dessus. Étape 4 bis (essai de Pierre) : l'eau était d'abord
// dans le calque arrière, À L'INTÉRIEUR de <main> ; Chrome cachait alors des morceaux
// de l'eau sous les éléments opaques (bande en bas sous le titre de chapitre, bande à
// droite sur le Pixel). Hors de <main>, plus de défaut (mesuré dans un vrai Chrome).
// Seule la phrase lue ondule (filtre SVG).
// Le calque `vfx-ambiance` reste (garde de « Moins d'effets ») ; l'eau, elle, n'est pas
// atténuée par le CSS (c'est un fond : décision du 01/12/2026).
import { useMemo, useRef } from 'react'
import { createUnderwater } from './underwater'
import { useParticleEffect } from './useParticleEffect'
import { VFX_LEVELS } from './levels'

const WATER_HOST_STYLE = { position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden' }

export default function UnderwaterLayer({ activeType, activeMode }) {
  const uwRef = useRef(null)
  const waterRef = useRef(null)
  const hostRef = useMemo(() => ({ get current() { return waterRef.current } }), [])
  useParticleEffect({ type: 'underwater', create: createUnderwater, activeType, activeMode, hostRef, textBand: false })

  return (
    <>
      <div ref={uwRef} className="vfx-ambiance" style={{
        position: 'fixed', inset: 0,
        zIndex: VFX_LEVELS.underwater, pointerEvents: 'none', overflow: 'hidden',
      }} />
      <div ref={waterRef} className="vfx-water-host" aria-hidden="true" style={WATER_HOST_STYLE} />
    </>
  )
}
