// Branchement d'une ambiance à particules (pluie, neige) dans VfxOverlay (étape 2).
//
// - Début d'un bloc : un nouvel effet démarre (il commence doucement).
// - Fin d'un bloc, ou changement de mode : l'effet en cours s'arrête NATURELLEMENT
//   (dernières gouttes, fondu) pendant que le suivant démarre ; plus de coupure nette.
//   Deux effets au plus à la fois (lecture rapide : les plus anciens sont retirés).
// - On quitte l'histoire : tout est retiré tout de suite (toiles, boucles, minuteurs).
// - Changement de taille du cadre (rotation…) : les toiles se recalculent.
// - Changement de segment : bande « texte protégé » recalée sur le texte, et geste
//   (1 à 3 bouffées autour de la phrase), sauf avec « Moins d'effets ».
// - Étape 3 (brouillard) : `textBand: false` ne pose pas la bande CSS (le brouillard
//   protège le texte par sa simulation) ; chaque effet reçoit aussi la position ACTUELLE
//   du texte lu, sa position finale, le segment lu et la longueur de la phrase.
// - Étape 4 (sous-marin) : aussi l'élément du texte lu et sa position finale dans le
//   repère du calque arrière ; l'hôte peut être le calque arrière (hostRef fourni).
import { useEffect, useRef } from 'react'
import { useVfx } from './hooks'
import { makeGesture, textBoxFromRect } from './gesture'
import { applyTextBand, textBand } from './textBand'

// Nombre d'images attendues avant de lire la place du texte : le lecteur calcule son
// défilement à l'image suivante, puis se redessine.
const SETTLE_FRAMES = 3

export function useParticleEffect({ type, create, activeType, activeMode, hostRef, textBand: withBand = true }) {
  const vfx = useVfx()
  const vfxRef = useRef(vfx)
  const liveRef = useRef(null)   // effets en cours (dont ceux qui s'arrêtent)
  const curRef = useRef(null)    // effet du bloc actuel
  const active = activeType === type

  useEffect(() => { vfxRef.current = vfx })

  // Début / fin naturelle
  useEffect(() => {
    if (!active) return
    const live = liveRef.current ?? (liveRef.current = new Set())
    // Deux effets au plus : celui qui démarre et le dernier qui s'arrête (les plus
    // anciens, encore en train de finir, sont retirés : lecture rapide, blocs courts).
    const ending = [...live].filter(i => i.stopping)
    for (const old of ending.slice(0, -1)) old.kill()
    const v = vfxRef.current
    const inst = create({
      host: hostRef.current,
      mode: activeMode,
      size: v.getFrameSize(),
      isDark: () => vfxRef.current.isDark,
      moins: () => vfxRef.current.moinsEffets,
      onDone: () => live.delete(inst),
      getLiveRect: () => vfxRef.current.getFocusLiveFrameRect?.() ?? null,
      getSettledRect: () => vfxRef.current.getFocusFrameRect?.() ?? null,
      getIndex: () => vfxRef.current.focus?.index ?? null,
      textLength: () => vfxRef.current.focus?.textLength ?? 0,
      getElement: () => vfxRef.current.focus?.getElement?.() ?? null,
      getBackdropRect: () => vfxRef.current.getFocusBackdropRect?.() ?? null,
    })
    live.add(inst)
    curRef.current = inst
    return () => {
      if (curRef.current === inst) curRef.current = null
      inst.end()
    }
  }, [active, activeMode, create, hostRef])

  // On quitte l'histoire : tout retirer (après les fins naturelles lancées juste avant)
  useEffect(() => {
    const live = liveRef.current ?? (liveRef.current = new Set())
    return () => {
      for (const inst of [...live]) inst.kill()
      live.clear()
    }
  }, [])

  // Taille du cadre
  const frame = vfx.frame
  useEffect(() => {
    for (const inst of liveRef.current ?? []) inst.resize(frame)
  }, [frame])

  // Changement de segment : bande protégée + geste
  const index = vfx.focus?.index
  const prevIndexRef = useRef(index)
  useEffect(() => {
    const prev = prevIndexRef.current
    prevIndexRef.current = index
    if (!active) return
    let raf = 0, left = SETTLE_FRAMES
    const run = () => {
      if (--left > 0) { raf = requestAnimationFrame(run); return }
      const v = vfxRef.current
      const r = v.getFocusFrameRect()
      if (withBand) applyTextBand(hostRef.current, textBand(r))
      const inst = curRef.current
      if (inst && r && prev != null && index != null && index !== prev && !v.moinsEffets) {
        const dy = -Math.sign(index - prev) // on avance : le texte monte
        inst.react(makeGesture(textBoxFromRect(r), v.focus?.textLength ?? 0, dy, performance.now()))
      }
    }
    raf = requestAnimationFrame(run)
    return () => cancelAnimationFrame(raf)
  }, [index, active, frame, hostRef, withBand])
}
