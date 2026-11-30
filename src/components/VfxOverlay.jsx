// Ambiances plein écran du lecteur (brouillard, feu, pluie, neige, sous l'eau, soleil).
//
// Depuis l'étape 0 du chantier des effets (30/11/2026), ce fichier ne fait plus que
// répartir le travail : chaque ambiance vit dans son propre fichier de components/vfx/,
// et les réglages des modes dans components/vfx/configs.js. Rendu identique à avant
// (prouvé par comparaison de l'ancien et du nouveau code, image par image).
//
// L'ordre des calques compte (ordre dans la page) : brouillard, feu, pluie, neige,
// sous l'eau, soleil. Chaque calque porte la classe `vfx-ambiance`, utilisée par
// « Moins d'effets » (styles/vfx.css).
import { useEffect, useRef } from 'react'
import { useVfxIsDark } from './vfx/useVfxIsDark'
import FogLayer from './vfx/FogLayer'
import FireLayer from './vfx/FireLayer'
import RainLayer from './vfx/RainLayer'
import SnowLayer from './vfx/SnowLayer'
import UnderwaterLayer from './vfx/UnderwaterLayer'
import SunLayer from './vfx/SunLayer'

function VfxOverlay({ activeType, activeMode }) {
  // ── Pause des animations quand l'app est cachée — économie batterie ──
  const pausedRef = useRef(false)
  useEffect(() => {
    const handleVisibility = () => { pausedRef.current = document.hidden }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  const isDark = useVfxIsDark()
  const props = { activeType, activeMode, isDark }

  return (
    <>
      <FogLayer {...props} />
      <FireLayer {...props} />
      <RainLayer {...props} pausedRef={pausedRef} />
      <SnowLayer {...props} pausedRef={pausedRef} />
      <UnderwaterLayer {...props} />
      <SunLayer {...props} />
    </>
  )
}

export default VfxOverlay
