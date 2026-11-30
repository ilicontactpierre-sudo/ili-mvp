// Ambiance « soleil » (type `sun`) : disque, couronnes et rayons SVG floutés,
// déplacés image par image.
// `isDark` ne sert pas au dessin : il relance l’effet au changement de thème, comme avant.
// Recopié À L'IDENTIQUE de l'ancien VfxOverlay.jsx (étape 0 du chantier des effets,
// 30/11/2026) : rien ne change à l'écran. Les défauts connus sont listés dans le plan.
import { useEffect, useRef } from 'react'
import { EASE, SUN_FADE_IN, SUN_FADE_OUT, sunConfig } from './configs'
import { fadeInLayer, fadeOutLayer } from './ambianceFade'

// getSize : taille du cadre (la fenêtre, ou le panneau de l'admin ; étape 1).
export default function SunLayer({ activeType, activeMode, isDark, getSize }) {
  const sunRef    = useRef(null)
  const sunRafRef = useRef(null)
  useEffect(() => {
    const el = sunRef.current
    if (!el) return
    if (activeType !== 'sun') {
      const t = fadeOutLayer(el, SUN_FADE_OUT, EASE, () => {
        if (sunRafRef.current) { cancelAnimationFrame(sunRafRef.current); sunRafRef.current = null }
      })
      return () => clearTimeout(t)
    }
    fadeInLayer(el, SUN_FADE_IN, EASE)

    const diskEl   = el.querySelector('#sun-disk')
    const corona1  = el.querySelector('#sun-corona1')
    const corona2  = el.querySelector('#sun-corona2')
    const corona3  = el.querySelector('#sun-corona3')
    const corona4  = el.querySelector('#sun-corona4')
    const glowEl   = el.querySelector('#sun-glow')
    if (!diskEl) return

    // ── Config par mode ──
    // xCenter : position horizontale dominante [0..1]
    // yBase   : hauteur de base (0=haut, 1=bas)
    // arcH    : amplitude verticale de l'arc
    // cycleDur: durée d'un aller-retour complet (ms)
    // palette : [diskRGB, coronaRGB] selon température
    const modeCfg = sunConfig(activeMode)

    let startTs = null
    const tick = (ts) => {
      if (!startTs) startTs = ts
      const elapsed = ts - startTs

      const { w: W, h: H } = getSize()

      // Oscillation douce autour de xCenter
      const halfCycle = modeCfg.cycleDur / 2
      const phase  = (elapsed % modeCfg.cycleDur) / halfCycle
      const rawT   = phase <= 1 ? phase : 2 - phase
      const eased  = rawT < 0.5
        ? 2 * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 2) / 2
      // Dérive horizontale légère autour du centre du mode (±8% de l'écran)
      const xRatio = modeCfg.xCenter + (eased - 0.5) * 0.16
      // Arc vertical doux autour de yBase
      const yRatio = modeCfg.yBase - Math.sin(eased * Math.PI) * modeCfg.arcH

      const x = W * xRatio
      const y = H * yRatio

      const [dr, dg, db] = modeCfg.diskRGB
      const [cr, cg, cb] = modeCfg.coronaRGB
      const baseR = modeCfg.diskRadius

      // Pulsation douce du disque
      const pulse = 1 + 0.018 * Math.sin(ts * 0.00055)
      const R = baseR * pulse

      // ── Disque central ──
      diskEl.setAttribute('cx', x); diskEl.setAttribute('cy', y)
      diskEl.setAttribute('r', R)
      diskEl.setAttribute('fill', `rgba(${dr},${dg},${db},${modeCfg.diskAlpha})`)

      // ── Corona 1 — halo immédiat, flou fort ──
      const r1 = R + 22 + 6 * Math.sin(ts * 0.00038)
      corona1.setAttribute('cx', x); corona1.setAttribute('cy', y)
      corona1.setAttribute('r', r1)
      corona1.setAttribute('fill', `rgba(${cr},${cg},${cb},0.22)`)

      // ── Corona 2 — anneau diffus ──
      const r2 = R + 55 + 10 * Math.sin(ts * 0.00027 + 1.1)
      corona2.setAttribute('cx', x); corona2.setAttribute('cy', y)
      corona2.setAttribute('r', r2)
      corona2.setAttribute('fill', `rgba(${cr},${cg},${cb},0.10)`)

      // ── Corona 3 — grande auréole ──
      const r3 = R + 110 + 18 * Math.sin(ts * 0.00019 + 2.3)
      corona3.setAttribute('cx', x); corona3.setAttribute('cy', y)
      corona3.setAttribute('r', r3)
      corona3.setAttribute('fill', `rgba(${cr},${cg},${cb},0.055)`)

      // ── Corona 4 — diffusion atmosphérique extrême ──
      const r4 = R + 200 + 28 * Math.sin(ts * 0.00013 + 0.7)
      corona4.setAttribute('cx', x); corona4.setAttribute('cy', y)
      corona4.setAttribute('r', r4)
      corona4.setAttribute('fill', `rgba(${cr},${cg},${cb},0.022)`)

      // ── Glow au sol (halo bas allongé, uniquement proche horizon) ──
      const horizonFactor = Math.max(0, yRatio - 0.35) / 0.65
      glowEl.setAttribute('cx', x)
      glowEl.setAttribute('cy', String(y + R * 0.6))
      glowEl.setAttribute('rx', String((R + 80) * (1 + horizonFactor * 1.2)))
      glowEl.setAttribute('ry', String((R + 18) * (0.5 + horizonFactor * 0.6)))
      glowEl.setAttribute('fill', `rgba(${cr},${cg},${cb},${(0.08 + horizonFactor * 0.10).toFixed(3)})`)

      // ── Rayons diffus — ellipses floutées tournantes, aucun trait visible ──
      const rayEls = el.querySelectorAll('.sun-ray-blob')
      rayEls.forEach((blob, i) => {
        const totalBlobs = rayEls.length
        const baseAngle  = (i / totalBlobs) * Math.PI * 2
        const rot        = baseAngle + ts * (0.000018 + i * 0.000004)
        // Distance orbitale pulsée individuellement
        const dist = R * 1.1 + R * 0.5 * Math.sin(ts * (0.00022 + i * 0.000029) + i * 1.37)
        const bx   = x + Math.cos(rot) * dist
        const by   = y + Math.sin(rot) * dist
        // Taille et opacité pulsées
        const blobR  = R * (0.55 + 0.25 * Math.sin(ts * (0.00019 + i * 0.000037) + i * 0.91))
        const blobOp = (0.055 + 0.030 * Math.sin(ts * (0.00031 + i * 0.000021) + i * 1.1)).toFixed(4)
        blob.setAttribute('cx', String(bx))
        blob.setAttribute('cy', String(by))
        blob.setAttribute('r',  String(blobR))
        blob.setAttribute('fill', `rgba(${dr},${dg},${db},${blobOp})`)
      })

      sunRafRef.current = requestAnimationFrame(tick)
    }
    sunRafRef.current = requestAnimationFrame(tick)
    return () => {
      if (sunRafRef.current) { cancelAnimationFrame(sunRafRef.current); sunRafRef.current = null }
    }
  }, [activeType, activeMode, isDark, getSize])

  return (
      <div ref={sunRef} className="vfx-ambiance" style={{
        display: 'none', position: 'fixed', inset: 0,
        zIndex: 9000, pointerEvents: 'none', opacity: 0, overflow: 'hidden',
      }}>
        <svg
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            {/* Disque : flou fort pour fondre le bord dans la corona */}
            <filter id="sun-blur-disk" x="-120%" y="-120%" width="340%" height="340%">
              <feGaussianBlur stdDeviation="9"/>
            </filter>
            {/* Corona 1 : halo immédiat très doux */}
            <filter id="sun-blur-corona1" x="-100%" y="-100%" width="300%" height="300%">
              <feGaussianBlur stdDeviation="22"/>
            </filter>
            <filter id="sun-blur-corona2" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="38"/>
            </filter>
            <filter id="sun-blur-corona3" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="65"/>
            </filter>
            <filter id="sun-blur-corona4" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="110"/>
            </filter>
            <filter id="sun-blur-glow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="48"/>
            </filter>
            {/* Rayons diffus : flou extrême, aucun bord visible */}
            <filter id="sun-blur-ray" x="-150%" y="-150%" width="400%" height="400%">
              <feGaussianBlur stdDeviation="28"/>
            </filter>
          </defs>

          {/* Diffusion atmosphérique extrême */}
          <circle id="sun-corona4" cx="0" cy="0" r="230" fill="rgba(255,200,80,0.02)" filter="url(#sun-blur-corona4)"/>
          {/* Grande auréole */}
          <circle id="sun-corona3" cx="0" cy="0" r="140" fill="rgba(255,200,80,0.05)" filter="url(#sun-blur-corona3)"/>
          {/* Anneau diffus */}
          <circle id="sun-corona2" cx="0" cy="0" r="85"  fill="rgba(255,200,80,0.09)" filter="url(#sun-blur-corona2)"/>
          {/* Halo immédiat */}
          <circle id="sun-corona1" cx="0" cy="0" r="52"  fill="rgba(255,200,80,0.18)" filter="url(#sun-blur-corona1)"/>
          {/* Glow horizon */}
          <ellipse id="sun-glow" cx="0" cy="0" rx="110" ry="30" fill="rgba(255,160,40,0.07)" filter="url(#sun-blur-glow)"/>
          {/* Rayons diffus — 10 blobs elliptiques floutés, aucun trait */}
          {Array.from({ length: 10 }, (_, i) => (
            <circle key={i} className="sun-ray-blob" cx="0" cy="0" r="30"
              fill="rgba(255,220,120,0.05)" filter="url(#sun-blur-ray)"/>
          ))}
          {/* Disque central — très fondu dans la corona */}
          <circle id="sun-disk" cx="0" cy="0" r="30" fill="rgba(255,240,180,0.92)" filter="url(#sun-blur-disk)"/>
        </svg>
      </div>
  )
}
