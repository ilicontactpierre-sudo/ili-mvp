// Cadre de contrôle des branchements (étape 1, 30/11/2026). Affiché SEULEMENT avec
// `?vfx-debug` dans l'adresse ; à retirer à l'étape 8.
//
// Ce qu'il montre, pour que Pierre vérifie sur son téléphone et dans l'admin :
//  - un cadre vert autour du texte lu, à sa place FINALE (après le défilement) ;
//  - un anneau qui s'allume à chaque changement de segment ;
//  - une bande hachurée DERRIÈRE le texte (calque arrière) : le texte doit rester net
//    par-dessus, jamais recouvert ;
//  - une bande grise mélangée au texte (« écran » en sombre, « produit » en clair) :
//    le texte doit rester lisible à travers ;
//  - une étiquette : segment, cadre, netteté, mélange, Moins d'effets, images/s, pauses.
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useAnimationLoop, useVfx } from './hooks'

const box = (el, r) => {
  if (!el) return
  if (!r) { el.style.display = 'none'; return }
  el.style.display = 'block'
  el.style.transform = `translate(${r.x}px, ${r.y}px)`
  el.style.width = `${r.width}px`
  el.style.height = `${r.height}px`
}

export default function VfxDebug() {
  const vfx = useVfx()
  const outlineRef = useRef(null)
  const ringRef = useRef(null)
  const blendRef = useRef(null)
  const backRef = useRef(null)
  const labelRef = useRef(null)
  const stats = useRef({ frames: 0, since: 0, fps: 0 })

  // Anneau à chaque changement de segment
  const index = vfx.focus?.index
  useEffect(() => {
    const el = ringRef.current
    if (!el) return
    el.style.transition = 'none'
    el.style.opacity = '1'
    void el.offsetHeight
    el.style.transition = 'opacity 1200ms ease-out'
    el.style.opacity = '0'
  }, [index])

  useAnimationLoop(({ t, pauses }) => {
    const s = stats.current
    s.frames++
    if (t - s.since >= 1000) { s.fps = Math.round((s.frames * 1000) / (t - s.since)); s.frames = 0; s.since = t }
    const r = vfx.getFocusFrameRect()
    box(outlineRef.current, r)
    box(ringRef.current, r && { x: r.x - 8, y: r.y - 8, width: r.width + 16, height: r.height + 16 })
    box(blendRef.current, r && { x: r.x, y: r.y + r.height / 2, width: r.width, height: r.height / 2 })
    box(backRef.current, vfx.getFocusBackdropRect())
    const f = vfx.frame
    const n = vfx.ambiances?.length ?? 0
    if (labelRef.current) {
      labelRef.current.textContent =
        `vfx-debug · segment ${index ?? '–'} · ${vfx.focus?.textLength ?? 0} car.` +
        `\ncadre ${f.width}×${f.height} · netteté ${f.dpr}${vfx.framed ? ' · panneau' : ''}` +
        `\nmélange ${vfx.blend === 'screen' ? 'écran' : 'produit'} · moins d'effets ${vfx.moinsEffets ? 'oui' : 'non'}` +
        `\n${s.fps} img/s · pauses ${pauses}` +
        `\nambiances ${n ? vfx.ambiances.map(a => `${a.type} ${a.mode ?? ''}`.trim()).join(' + ') : 'aucune'}${n > 1 ? ' (seule la 1re joue)' : ''}` +
        [...document.querySelectorAll('[data-vfx-info]')].map(el => `\n${el.dataset.vfxInfo}`).join('')
    }
  }, true)

  const fixed = { position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden' }
  const abs = { position: 'absolute', left: 0, top: 0, display: 'none', boxSizing: 'border-box' }

  return (
    <>
      <div data-vfx-debug="blend" style={{ ...fixed, zIndex: 9690, mixBlendMode: vfx.blend }}>
        <div ref={blendRef} style={{ ...abs, background: 'rgba(128,128,128,0.9)' }} />
      </div>
      <div data-vfx-debug="front" style={{ ...fixed, zIndex: 9700 }}>
        <div ref={outlineRef} style={{ ...abs, border: '2px solid #2ecc71' }} />
        <div ref={ringRef} style={{ ...abs, border: '3px solid #f1c40f', borderRadius: '10px', opacity: 0 }} />
        <div ref={labelRef} style={{
          position: 'absolute', left: 8, bottom: 8, maxWidth: 'calc(100% - 16px)', whiteSpace: 'pre-wrap',
          font: '11px/1.35 ui-monospace, Menlo, monospace', color: '#fff', background: 'rgba(0,0,0,0.72)',
          padding: '6px 8px', borderRadius: 6,
        }} />
      </div>
      {vfx.backdropHost && createPortal(
        <div ref={backRef} data-vfx-debug="back" style={{
          ...abs,
          background: 'repeating-linear-gradient(45deg, rgba(231,76,60,0.55) 0 10px, rgba(52,152,219,0.55) 10px 20px)',
        }} />,
        vfx.backdropHost,
      )}
    </>
  )
}

