// Ambiance « neige » (type `snow`) : toile 2D animée image par image.
// Recopié À L'IDENTIQUE de l'ancien VfxOverlay.jsx (étape 0 du chantier des effets,
// 30/11/2026) : rien ne change à l'écran. Les défauts connus sont listés dans le plan.
import { useEffect, useRef } from 'react'
import { EASE, SNOW_FADE_IN, SNOW_FADE_OUT, snowConfig } from './configs'
import { fadeInLayer, fadeOutLayer } from './ambianceFade'
import { lcg } from './lcg'

// pausedRef : vrai quand l'app est cachée (l'animation tourne à vide, sans dessiner).
// getSize : taille de la toile (la fenêtre, ou le panneau de l'admin ; étape 1).
export default function SnowLayer({ activeType, activeMode, isDark, pausedRef, getSize }) {
  const snowRef       = useRef(null)
  const snowCanvasRef = useRef(null)
  const snowRafRef    = useRef(null)

  useEffect(() => {
    const wrapper = snowRef.current
    const canvas  = snowCanvasRef.current
    if (!wrapper || !canvas) return

    if (activeType !== 'snow') {
      const t = fadeOutLayer(wrapper, SNOW_FADE_OUT, EASE, () => {
        if (snowRafRef.current) { cancelAnimationFrame(snowRafRef.current); snowRafRef.current = null }
      })
      return () => clearTimeout(t)
    }

    fadeInLayer(wrapper, SNOW_FADE_IN, EASE)

    const { w: W, h: H } = getSize()
    canvas.width  = W
    canvas.height = H
    const ctx = canvas.getContext('2d')

    const cfg = snowConfig(activeMode)

    const flakes = Array.from({ length: cfg.count }, (_, i) => {
      const r = lcg(i * 6271 + 42)
      return {
        x:          r() * W,
        y:          r() * H,
        rad:        cfg.radMin + r() * (cfg.radMax - cfg.radMin),
        speed:      cfg.speedMin + r() * (cfg.speedMax - cfg.speedMin),
        op:         cfg.opMin + r() * (cfg.opMax - cfg.opMin),
        driftPhase: r() * Math.PI * 2,
        driftFreq:  cfg.driftFreq * (0.6 + r() * 0.8),
        driftAmp:   cfg.driftAmp  * (0.4 + r() * 1.2),
        opPhase:    r() * Math.PI * 2,
        opFreq:     0.0005 + r() * 0.0015,
      }
    })

    // ── Pré-simulation : on avance chaque flocon de N ticks AVANT
    // le premier rendu. Le nombre de ticks est propre à chaque flocon
    // (entre 600 et 4000), ce qui garantit un état chaotique naturel
    // dès le frame 1, sans aucune synchro visible. ──
    for (const f of flakes) {
      const preSteps = 600 + Math.floor(Math.abs(Math.sin(f.driftPhase * 1000)) * 3400)
      for (let s = 0; s < preSteps; s++) {
        f.y += f.speed
        f.x += Math.sin(s * f.driftFreq * 1000 + f.driftPhase) * 0.4
        if (activeMode === 'blizzard') f.x += 0.6
        if (f.y > H + f.rad * 2) { f.y = -f.rad * 2; f.x = Math.random() * W }
        if (f.x > W + 40) f.x = -40
        if (f.x < -40)    f.x = W + 40
      }
    }

    let t = 0
    const tick = () => {
      if (pausedRef.current) { snowRafRef.current = requestAnimationFrame(tick); return }
      ctx.clearRect(0, 0, W, H)
      t++
      for (const f of flakes) {
        f.y += f.speed
        f.x += Math.sin(t * f.driftFreq * 1000 + f.driftPhase) * 0.4
        if (activeMode === 'blizzard') f.x += 0.6
        if (f.y > H + f.rad * 2) {
          f.y = -f.rad * 2 - Math.random() * 80
          f.x = Math.random() * W
        }
        if (f.x > W + 40) f.x = -40
        if (f.x < -40)    f.x = W + 40
        const opFactor = 0.80 + 0.20 * Math.sin(t * f.opFreq * 1000 + f.opPhase)
        ctx.save()
        ctx.globalAlpha = f.op * opFactor
        ctx.fillStyle = isDark ? 'rgba(235,242,255,1)' : 'rgba(100,120,160,1)'
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.rad, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      snowRafRef.current = requestAnimationFrame(tick)
    }
    snowRafRef.current = requestAnimationFrame(tick)

    return () => {
      if (snowRafRef.current) { cancelAnimationFrame(snowRafRef.current); snowRafRef.current = null }
      ctx.clearRect(0, 0, W, H)
    }
  }, [activeType, activeMode, isDark, pausedRef, getSize])

  return (
      <div ref={snowRef} className="vfx-ambiance" style={{
        display: 'none', position: 'fixed', inset: 0,
        zIndex: 9200, pointerEvents: 'none', opacity: 0,
      }}>
        <canvas ref={snowCanvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />
      </div>
  )
}
