// Ambiance « pluie » (type `rain`). Étape 2 du chantier des effets (30/11/2026) :
// la pluie du laboratoire (vfx/rain.js), branchée par useParticleEffect.
// Le calque garde la classe `vfx-ambiance` (« Moins d'effets » l'atténue en CSS) ;
// la zone intérieure porte la bande « texte protégé » (.vfx-text-band, styles/vfx.css).
import { useRef } from 'react'
import { createRain } from './rain'
import { useParticleEffect } from './useParticleEffect'
import { VFX_LEVELS } from './levels'

export default function RainLayer({ activeType, activeMode }) {
  const rainRef = useRef(null)
  const hostRef = useRef(null)
  useParticleEffect({ type: 'rain', create: createRain, activeType, activeMode, hostRef })

  return (
      <div ref={rainRef} className="vfx-ambiance" style={{
        position: 'fixed', inset: 0,
        zIndex: VFX_LEVELS.rain, pointerEvents: 'none', overflow: 'hidden',
      }}>
        <div ref={hostRef} className="vfx-text-band" style={{ position: 'absolute', inset: 0 }} />
      </div>
  )
}
