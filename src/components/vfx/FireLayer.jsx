// Ambiance « feu » (type `fire`). Étape 5 du chantier des effets (03/12/2026) : le feu
// fluide du laboratoire (vfx/fire.js, WebGL2, avec braises et version de secours),
// branché par useParticleEffect comme le brouillard et le sous-marin. L'ancien feu
// (ellipses SVG floues animées en CSS) est retiré : aucune histoire ne l'utilisait.
//
// Le feu se peint dans son propre calque fixe (`.vfx-fire-host`), mélangé à la page :
// « écran » en thème sombre (il ajoute sa lumière), « produit » en thème clair (il teinte
// le papier). Le texte garde son contraste.
// Le calque `vfx-ambiance` reste (garde de « Moins d'effets ») ; le feu, lui, n'est pas
// atténué par le CSS (décision du 03/12/2026 : il ne se verrait presque plus) ; « Moins
// d'effets » l'allège dans son calcul (FIRE_MOINS).
import { useMemo, useRef } from 'react'
import { createFire } from './fire'
import { useParticleEffect } from './useParticleEffect'
import { useVfx } from './hooks'
import { VFX_LEVELS } from './levels'

export default function FireLayer({ activeType, activeMode }) {
  const fireRef = useRef(null)
  const flameRef = useRef(null)
  const hostRef = useMemo(() => ({ get current() { return flameRef.current } }), [])
  const vfx = useVfx()
  useParticleEffect({ type: 'fire', create: createFire, activeType, activeMode, hostRef, textBand: false })

  return (
    <>
      <div ref={fireRef} className="vfx-ambiance" style={{
        position: 'fixed', inset: 0,
        zIndex: VFX_LEVELS.fire, pointerEvents: 'none', overflow: 'hidden',
      }} />
      <div ref={flameRef} className="vfx-fire-host" aria-hidden="true" style={{
        position: 'fixed', inset: 0, zIndex: VFX_LEVELS.fire, pointerEvents: 'none', overflow: 'hidden',
        mixBlendMode: vfx?.blend ?? 'screen',
      }} />
    </>
  )
}
