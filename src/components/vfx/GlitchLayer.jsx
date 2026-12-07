// Calque du glitch (étape 6 bis, 07/12/2026), rendu par StoryReader DANS le segment lu
// quand un bloc « glitch » le couvre. React le rend vide et n'y touche plus : le moteur
// (vfx/glitch.js) y pose ses copies du texte affiché. Masqué aux lecteurs d'écran.
// Un nouveau segment lu = un nouveau calque (clé du segment) : c'est « l'arrivée d'une
// phrase », qui donne parfois un accroc.
import { useEffect, useRef } from 'react'
import { createGlitch } from './glitch'
import { useIsLightTheme } from '../../utils/theme.js'
import { isMoinsEffets } from '../../utils/moinsEffets.js'

export default function GlitchLayer({ mode }) {
  const layerRef = useRef(null)
  const isLight = useIsLightTheme()
  const darkRef = useRef(!isLight)
  useEffect(() => { darkRef.current = !isLight }, [isLight])

  useEffect(() => {
    const layer = layerRef.current
    const el = layer?.parentElement
    const inner = el?.querySelector('.story-reader__segment-inner')
    if (!layer || !el || !inner) return
    const g = createGlitch({ el, layer, inner, mode, isDark: () => darkRef.current, moins: () => isMoinsEffets() })
    g.react()
    return () => g.kill()
  }, [mode])

  return <span ref={layerRef} className="vfx-glitch-layer" aria-hidden="true" />
}
