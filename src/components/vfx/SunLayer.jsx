// Ambiance « soleil » (type `sun`). Étape 6 du chantier des effets (07/12/2026) : le
// soleil du laboratoire (vfx/sun.js : lumière et rayons peints une fois, puis déplacés
// et dosés ; poussières dans la lumière), branché par useParticleEffect comme le feu.
// L'ancien soleil (disque et couronnes SVG floutés, redessinés à chaque image) est
// retiré : seule l'histoire de test `test-vfx-2` l'utilisait.
//
// Le soleil se peint dans son propre calque fixe (`.vfx-sun-host`), à la taille du CADRE
// (lecteur, panneau de l'admin, aperçu « téléphone »), mélangé à la page : « écran » en
// thème sombre (il ajoute sa lumière), « produit » en thème clair (il teinte le papier).
// Niveau : VFX_LEVELS.sun (7000, étape 7) : SOUS le menu des réglages (7999), qu'il
// teintait entièrement au niveau 9000 (mesuré dans le vrai lecteur, 07/12/2026), mais
// toujours au-dessus du texte qu'il éclaire ; le plus bas des ambiances, comme avant.
// Le calque `vfx-ambiance` reste (garde de « Moins d'effets ») ; le soleil, lui, n'est
// pas atténué par le CSS (décision du 07/12/2026 : règle du labo seule, SUN_MOINS).
import { useMemo, useRef } from 'react'
import { createSun } from './sun'
import { useParticleEffect } from './useParticleEffect'
import { useVfx } from './hooks'
import { VFX_LEVELS } from './levels'

export default function SunLayer({ activeType, activeMode }) {
  const sunRef = useRef(null)
  const lightRef = useRef(null)
  const hostRef = useMemo(() => ({ get current() { return lightRef.current } }), [])
  const vfx = useVfx()
  useParticleEffect({ type: 'sun', create: createSun, activeType, activeMode, hostRef, textBand: false })

  return (
    <>
      <div ref={sunRef} className="vfx-ambiance" style={{
        position: 'fixed', inset: 0,
        zIndex: VFX_LEVELS.sun, pointerEvents: 'none', overflow: 'hidden',
      }} />
      <div ref={lightRef} className="vfx-sun-host" aria-hidden="true" style={{
        position: 'fixed', inset: 0, zIndex: VFX_LEVELS.sun, pointerEvents: 'none', overflow: 'hidden',
        mixBlendMode: vfx?.blend ?? 'screen',
      }} />
    </>
  )
}
