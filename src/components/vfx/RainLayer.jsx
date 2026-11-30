// Ambiance « pluie » (type `rain`) : toile 2D animée image par image.
// Recopié À L'IDENTIQUE de l'ancien VfxOverlay.jsx (étape 0 du chantier des effets,
// 30/11/2026) : rien ne change à l'écran. Les défauts connus sont listés dans le plan.
import { useEffect, useRef } from 'react'
import { EASE, RAIN_FADE_IN, RAIN_FADE_OUT, rainConfig } from './configs'
import { fadeInLayer, fadeOutLayer } from './ambianceFade'
import { lcg } from './lcg'

// pausedRef : vrai quand l'app est cachée (l'animation tourne à vide, sans dessiner).
// getSize : taille de la toile (la fenêtre, ou le panneau de l'admin ; étape 1).
export default function RainLayer({ activeType, activeMode, isDark, pausedRef, getSize }) {
  const rainRef       = useRef(null)
  const rainCanvasRef = useRef(null)
  const rainRafRef    = useRef(null)

  useEffect(() => {
    const wrapper = rainRef.current
    const canvas  = rainCanvasRef.current
    if (!wrapper || !canvas) return

    if (activeType !== 'rain') {
      const t = fadeOutLayer(wrapper, RAIN_FADE_OUT, EASE, () => {
        if (rainRafRef.current) { cancelAnimationFrame(rainRafRef.current); rainRafRef.current = null }
      })
      return () => clearTimeout(t)
    }

    fadeInLayer(wrapper, RAIN_FADE_IN, EASE)

    const { w: W, h: H } = getSize()
    canvas.width  = W
    canvas.height = H
    const ctx = canvas.getContext('2d')

    // Paramètres selon mode
    const cfg = rainConfig(activeMode)

    const sinAngle = Math.sin(cfg.angleRad)
    const cosAngle = Math.cos(cfg.angleRad)

    // ── Spawn distribué sur toute la diagonale d'entrée ──
    // Pour couvrir TOUT l'écran même en biais, on initialise les gouttes
    // sur une zone étendue qui englobe la diagonale de défilement complète.
    // La zone de spawn horizontal est [-overflow … W + overflow] où overflow
    // compense exactement la dérive horizontale max pendant la traversée verticale.
    const maxDrift = (H / cosAngle) * sinAngle  // dérive X max pendant traversée
    const overflow = Math.ceil(Math.abs(maxDrift) + cfg.lenMax + 10)

    const drops = Array.from({ length: cfg.count }, (_, i) => {
      const r = lcg(i * 7919 + 1)
      // Distribution uniforme sur toute la zone élargie
      const spawnX = -overflow + r() * (W + overflow * 2)
      return {
        x:     spawnX,
        y:     r() * H,            // position initiale répartie sur toute la hauteur
        len:   cfg.lenMin + r() * (cfg.lenMax   - cfg.lenMin),
        speed: cfg.speedMin + r() * (cfg.speedMax - cfg.speedMin),
        op:    cfg.opMin + r() * (cfg.opMax - cfg.opMin),
        w:     cfg.widthMin + r() * (cfg.widthMax - cfg.widthMin),
        phase: r() * Math.PI * 2,
        phaseSpeed: 0.003 + r() * 0.009,
      }
    })

    let t = 0
    const tick = () => {
      if (pausedRef.current) { rainRafRef.current = requestAnimationFrame(tick); return }
      ctx.clearRect(0, 0, W, H)
      t++
      for (const d of drops) {
        d.x += d.speed * sinAngle
        d.y += d.speed * cosAngle
        // Recycle : dès que la goutte sort par le bas ou trop loin à droite,
        // elle réapparaît en haut dans la zone élargie
        if (d.y > H + d.len) {
          d.y = -d.len - Math.random() * 60
          d.x = -overflow + Math.random() * (W + overflow * 2)
        } else if (d.x > W + overflow) {
          d.x = -overflow
          d.y = Math.random() * H
        } else if (d.x < -overflow - 20) {
          d.x = W + overflow
          d.y = Math.random() * H
        }
        const opFactor = 0.75 + 0.25 * Math.sin(t * d.phaseSpeed + d.phase)
        ctx.save()
        ctx.globalAlpha = d.op * opFactor
        ctx.strokeStyle = isDark ? 'rgba(220,230,255,1)' : 'rgba(80,100,140,1)'
        ctx.lineWidth = d.w
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(d.x, d.y)
        ctx.lineTo(d.x + d.len * sinAngle, d.y + d.len * cosAngle)
        ctx.stroke()
        ctx.restore()
      }
      rainRafRef.current = requestAnimationFrame(tick)
    }
    rainRafRef.current = requestAnimationFrame(tick)

    return () => {
      if (rainRafRef.current) { cancelAnimationFrame(rainRafRef.current); rainRafRef.current = null }
      ctx.clearRect(0, 0, W, H)
    }
  }, [activeType, activeMode, isDark, pausedRef, getSize])

  return (
      <div ref={rainRef} className="vfx-ambiance" style={{
        display: 'none', position: 'fixed', inset: 0,
        zIndex: 9300, pointerEvents: 'none', opacity: 0,
      }}>
        <canvas ref={rainCanvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />
      </div>
  )
}
