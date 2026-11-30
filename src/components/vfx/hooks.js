// Outils React communs aux nouveaux effets (étape 1, 30/11/2026).
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { capDpr } from './frame'
import { createLoop } from './loop'
import { MOINS_EFFETS_CLASS } from '../../utils/moinsEffets'

// Ce que VfxOverlay donne aux effets : voir VfxOverlay.jsx.
export const VfxContext = createContext(null)
export const useVfx = () => useContext(VfxContext)

// Taille du cadre (pixels CSS, non réduits) et netteté plafonnée à 2.
// Recalculée quand le cadre change de taille (rotation, fenêtre, panneau de l'admin).
export function useFrameSize(probeRef) {
  const [size, setSize] = useState({ width: 0, height: 0, dpr: 1 })
  useEffect(() => {
    const el = probeRef.current
    if (!el) return
    const read = () => {
      const next = { width: el.offsetWidth, height: el.offsetHeight, dpr: capDpr(window.devicePixelRatio) }
      setSize(prev => (prev.width === next.width && prev.height === next.height && prev.dpr === next.dpr ? prev : next))
    }
    read()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null
    if (ro) ro.observe(el)
    window.addEventListener('resize', read)
    window.addEventListener('orientationchange', read)
    return () => {
      if (ro) ro.disconnect()
      window.removeEventListener('resize', read)
      window.removeEventListener('orientationchange', read)
    }
  }, [probeRef])
  return size
}

// « Moins d'effets » lu en direct (classe posée sur <html> par les réglages).
// Sert aux nouveaux effets à alléger VRAIMENT le calcul, pas seulement à s'atténuer.
export function useMoinsEffetsLive() {
  const read = () => typeof document !== 'undefined' && document.documentElement.classList.contains(MOINS_EFFETS_CLASS)
  const [on, setOn] = useState(read)
  useEffect(() => {
    const root = document.documentElement
    const update = () => setOn(root.classList.contains(MOINS_EFFETS_CLASS))
    update()
    const mo = new MutationObserver(update)
    mo.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])
  return on
}

// Lance `step({ t, dtMs, k })` à chaque image tant que `active` est vrai (voir loop.js).
// `step` peut changer d'un rendu à l'autre : la boucle appelle toujours la dernière.
export function useAnimationLoop(step, active) {
  const stepRef = useRef(step)
  const loopRef = useRef(null)
  useEffect(() => { stepRef.current = step })
  useEffect(() => {
    if (!active) return
    const loop = createLoop((f) => stepRef.current(f))
    loopRef.current = loop
    loop.start()
    return () => { loop.stop(); loopRef.current = null }
  }, [active])
  return loopRef
}
