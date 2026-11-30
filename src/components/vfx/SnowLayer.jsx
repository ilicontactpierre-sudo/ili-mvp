// Ambiance « neige » (type `snow`). Étape 2 du chantier des effets (30/11/2026) :
// la neige du laboratoire (vfx/snow.js), branchée par useParticleEffect.
// Le calque garde la classe `vfx-ambiance` (« Moins d'effets » l'atténue en CSS) ;
// la zone intérieure porte la bande « texte protégé » (.vfx-text-band, styles/vfx.css).
import { useRef } from 'react'
import { createSnow } from './snow'
import { useParticleEffect } from './useParticleEffect'

export default function SnowLayer({ activeType, activeMode }) {
  const snowRef = useRef(null)
  const hostRef = useRef(null)
  useParticleEffect({ type: 'snow', create: createSnow, activeType, activeMode, hostRef })

  return (
      <div ref={snowRef} className="vfx-ambiance" style={{
        position: 'fixed', inset: 0,
        zIndex: 9200, pointerEvents: 'none', overflow: 'hidden',
      }}>
        <div ref={hostRef} className="vfx-text-band" style={{ position: 'absolute', inset: 0 }} />
      </div>
  )
}
