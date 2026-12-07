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
//
// Étape 1 (30/11/2026) : branchements pour les nouveaux effets, sans rien changer aux
// ambiances d'origine dans le lecteur. VfxOverlay donne aux effets (VfxContext) :
//   - focus : segment lu (index, id, longueur du texte) ;
//   - getFocusFrameRect() / getFocusBackdropRect() : cadre du texte lu, à sa place
//     finale, dans le repère du calque d'effets / du calque arrière ;
//   - backdropHost : calque DERRIÈRE le texte (fourni par StoryReader) ;
//   - frame : taille du cadre et netteté plafonnée à 2 (suit la rotation) ;
//     getFrameSize() : la même, lue à l'instant ;
//   - blend : 'screen' (thème sombre) ou 'multiply' (clair), à poser par chaque NOUVEL
//     effet sur son propre conteneur fixe (jamais sur les calques d'origine) ;
//   - moinsEffets : « Moins d'effets » lu en direct ;
//   - ambiances : toutes les ambiances actives (une seule est jouée, comme avant).
//   - getFocusLiveFrameRect() (étape 3) : cadre du texte lu à sa position ACTUELLE.
// `framed` (panneau partagé de l'admin) : les ambiances d'origine prennent la taille du
// panneau au lieu de celle de la fenêtre.
// Étape 2 (30/11/2026) : pluie et neige du laboratoire (vfx/rain.js, vfx/snow.js) ; elles
// ont leur propre boucle, qui s'arrête vraiment quand l'app est cachée.
// Étape 3 (30/11/2026) : brouillard fluide du laboratoire (vfx/fog.js), WebGL2, avec
// version de secours (vfx/fogFallback.js).
// Étape 5 (03/12/2026) : feu fluide du laboratoire (vfx/fire.js, braises vfx/embers.js),
// même simulation que le brouillard, avec version de secours (lueur et braises).
// Étape 5 bis (07/12/2026) : machine à fumée du laboratoire (vfx/machine.js, type
// `machine`), même simulation, secours = brouillard de secours léger.
import { useCallback, useMemo, useRef, useState } from 'react'
import { useVfxIsDark } from './vfx/useVfxIsDark'
import { VfxContext, useFrameSize, useMoinsEffetsLive } from './vfx/hooks'
import { blendModeFor, capDpr, isVfxDebug, rectIn } from './vfx/frame'
import FogLayer from './vfx/FogLayer'
import FireLayer from './vfx/FireLayer'
import MachineLayer from './vfx/MachineLayer'
import RainLayer from './vfx/RainLayer'
import SnowLayer from './vfx/SnowLayer'
import UnderwaterLayer from './vfx/UnderwaterLayer'
import SunLayer from './vfx/SunLayer'
import VfxDebug from './vfx/VfxDebug'

// Sonde invisible : sa boîte EST le cadre des effets (même position fixe que les calques).
const PROBE_STYLE = { position: 'fixed', inset: 0, visibility: 'hidden', pointerEvents: 'none' }

function VfxOverlay({ activeType, activeMode, focus = null, backdropHost = null, ambiances = null, framed = false }) {
  const isDark = useVfxIsDark()
  const probeRef = useRef(null)
  const frame = useFrameSize(probeRef)
  const moinsEffets = useMoinsEffetsLive()
  const [debug] = useState(() => typeof window !== 'undefined' && isVfxDebug(window.location?.search))

  // Taille utilisée par les ambiances d'origine : la fenêtre (comme avant), ou le
  // panneau de l'admin quand `framed`.
  const getSize = useCallback(() => (
    framed && probeRef.current
      ? { w: probeRef.current.offsetWidth, h: probeRef.current.offsetHeight }
      : { w: window.innerWidth, h: window.innerHeight }
  ), [framed])

  // Taille du cadre lue à l'instant (au démarrage d'un effet, avant toute mesure).
  const getFrameSize = useCallback(() => {
    const el = probeRef.current
    return {
      width: el?.offsetWidth || window.innerWidth,
      height: el?.offsetHeight || window.innerHeight,
      dpr: capDpr(window.devicePixelRatio),
    }
  }, [])

  const getRect = focus?.getRect
  const getFocusFrameRect = useCallback(() => rectIn(probeRef.current, getRect?.()), [getRect])
  const getFocusBackdropRect = useCallback(() => rectIn(backdropHost, getRect?.()), [getRect, backdropHost])
  // Étape 3 : position ACTUELLE du texte lu (pendant le défilement), pour le brouillard.
  const getLiveRect = focus?.getLiveRect
  const getFocusLiveFrameRect = useCallback(() => rectIn(probeRef.current, getLiveRect?.()), [getLiveRect])

  const vfx = useMemo(() => ({
    focus, getFocusFrameRect, getFocusBackdropRect, getFocusLiveFrameRect, backdropHost, frame, getFrameSize, isDark,
    blend: blendModeFor(isDark), moinsEffets, ambiances, framed,
  }), [focus, getFocusFrameRect, getFocusBackdropRect, getFocusLiveFrameRect, backdropHost, frame, getFrameSize, isDark, moinsEffets, ambiances, framed])

  const props = { activeType, activeMode, isDark }

  return (
    <VfxContext.Provider value={vfx}>
      <div ref={probeRef} aria-hidden="true" data-vfx-probe="" style={PROBE_STYLE} />
      <FogLayer {...props} />
      <FireLayer {...props} />
      <MachineLayer {...props} />
      <RainLayer {...props} />
      <SnowLayer {...props} />
      <UnderwaterLayer {...props} />
      <SunLayer {...props} getSize={getSize} />
      {debug && <VfxDebug />}
    </VfxContext.Provider>
  )
}

export default VfxOverlay
