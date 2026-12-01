// Ambiance « sous l'eau » (type `underwater`). Étape 4 du chantier des effets
// (01/12/2026) : le sous-marin du laboratoire (vfx/underwater.js), branché par
// useParticleEffect comme la pluie, la neige et le brouillard.
// L'eau se peint dans le CALQUE ARRIÈRE du lecteur (sous le texte, jamais par-dessus) ;
// seule la phrase lue ondule (filtre SVG). Si le calque arrière manque, l'eau se peint
// dans ce calque-ci (comme une ambiance ordinaire).
// Le calque garde la classe `vfx-ambiance` (garde de « Moins d'effets ») ; l'eau, elle,
// n'est pas atténuée par le CSS (c'est un fond : décision du 01/12/2026).
import { useMemo, useRef } from 'react'
import { createUnderwater } from './underwater'
import { useParticleEffect } from './useParticleEffect'
import { useVfx } from './hooks'

export default function UnderwaterLayer({ activeType, activeMode }) {
  const uwRef = useRef(null)
  const ownRef = useRef(null)
  const backdrop = useVfx()?.backdropHost ?? null
  // Hôte lu au démarrage de l'effet : le calque arrière, sinon ce calque-ci.
  const hostRef = useMemo(() => ({ get current() { return backdrop ?? ownRef.current } }), [backdrop])
  useParticleEffect({ type: 'underwater', create: createUnderwater, activeType, activeMode, hostRef, textBand: false })

  return (
      <div ref={uwRef} className="vfx-ambiance" style={{
        position: 'fixed', inset: 0,
        zIndex: 9100, pointerEvents: 'none', overflow: 'hidden',
      }}>
        <div ref={ownRef} style={{ position: 'absolute', inset: 0 }} />
      </div>
  )
}
