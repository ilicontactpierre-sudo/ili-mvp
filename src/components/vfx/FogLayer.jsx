// Ambiance « brouillard » (type `fog`). Étape 3 du chantier des effets (30/11/2026) :
// le brouillard fluide du laboratoire (vfx/fog.js, WebGL2), avec version de secours
// (vfx/fogFallback.js), branché par useParticleEffect comme la pluie et la neige.
// Pas de bande CSS « texte protégé » (abandonnée pour le brouillard le 22/11) : la
// simulation éclaircit elle-même la brume autour du texte.
// Le calque garde la classe `vfx-ambiance` (« Moins d'effets » l'atténue en CSS).
import { useRef } from 'react'
import { createFog } from './fog'
import { useParticleEffect } from './useParticleEffect'
import { VFX_LEVELS } from './levels'

export default function FogLayer({ activeType, activeMode }) {
  const fogRef = useRef(null)
  const hostRef = useRef(null)
  useParticleEffect({ type: 'fog', create: createFog, activeType, activeMode, hostRef, textBand: false })

  return (
      <div ref={fogRef} className="vfx-ambiance" style={{
        position: 'fixed', inset: 0,
        zIndex: VFX_LEVELS.fog, pointerEvents: 'none', overflow: 'hidden',
      }}>
        <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      </div>
  )
}
