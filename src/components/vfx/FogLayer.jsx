// Ambiance « brouillard » (type `fog`) : nappes SVG floues animées en CSS.
// Recopié À L'IDENTIQUE de l'ancien VfxOverlay.jsx (étape 0 du chantier des effets,
// 30/11/2026) : rien ne change à l'écran. Les défauts connus sont listés dans le plan.
import { useEffect, useRef } from 'react'
import { EASE, FADE_IN, FADE_OUT, fogRgb, fogTargetOpacity } from './configs'
import { fadeInLayer, fadeOutLayer } from './ambianceFade'

export default function FogLayer({ activeType, activeMode, isDark }) {
  const fogRef = useRef(null)

  useEffect(() => {
    const el = fogRef.current
    if (!el) return
    if (activeType === 'fog') {
      fadeInLayer(el, FADE_IN, EASE, fogTargetOpacity(activeMode))
    } else {
      const t = fadeOutLayer(el, FADE_OUT, EASE)
      return () => clearTimeout(t)
    }
  }, [activeType, activeMode])

  const fc = (a) => `rgba(${fogRgb(isDark)},${a})`

  return (
      <div ref={fogRef} className="vfx-ambiance" style={{
        display: 'none', position: 'fixed', inset: 0,
        zIndex: 9500, pointerEvents: 'none', opacity: 0, overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <svg style={{ width: '100%', height: '100%', overflow: 'visible' }}
            xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 1100" preserveAspectRatio="xMidYMid slice">
            <defs>
              <filter id="fb-a" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="55"/></filter>
              <filter id="fb-b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter>
              <filter id="fb-c" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="48"/></filter>
              <filter id="fb-d" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="62"/></filter>
              <filter id="fb-e" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="42"/></filter>
            </defs>
            <ellipse cx="300" cy="980" rx="440" ry="260" fill={fc(0.62)} filter="url(#fb-a)" style={{ animation: 'fog-a 14s ease-in-out infinite alternate' }}/>
            <ellipse cx="80"  cy="550" rx="340" ry="200" fill={fc(0.48)} filter="url(#fb-b)" style={{ animation: 'fog-b 18s ease-in-out infinite alternate' }}/>
            <ellipse cx="420" cy="420" rx="300" ry="180" fill={fc(0.40)} filter="url(#fb-c)" style={{ animation: 'fog-c 11s ease-in-out infinite alternate' }}/>
            <ellipse cx="500" cy="680" rx="280" ry="190" fill={fc(0.42)} filter="url(#fb-d)" style={{ animation: 'fog-d 16s ease-in-out infinite alternate' }}/>
            <ellipse cx="200" cy="120" rx="360" ry="210" fill={fc(0.35)} filter="url(#fb-e)" style={{ animation: 'fog-e 22s ease-in-out infinite alternate' }}/>
            <style>{`
              @keyframes fog-a { 0%{transform:translate(-50px,0px) scale(1)} 30%{transform:translate(30px,-70px) scale(1.07)} 70%{transform:translate(-20px,-40px) scale(0.96)} 100%{transform:translate(60px,-110px) scale(1.11)} }
              @keyframes fog-b { 0%{transform:translate(0px,30px) scale(1)} 25%{transform:translate(70px,-50px) scale(1.09)} 60%{transform:translate(40px,20px) scale(1.03)} 100%{transform:translate(-60px,-80px) scale(0.94)} }
              @keyframes fog-c { 0%{transform:translate(40px,-30px) scale(1.05)} 40%{transform:translate(-50px,60px) scale(0.95)} 70%{transform:translate(20px,40px) scale(1.08)} 100%{transform:translate(-70px,-50px) scale(1.01)} }
              @keyframes fog-d { 0%{transform:translate(-30px,40px) scale(1)} 35%{transform:translate(50px,-60px) scale(1.06)} 75%{transform:translate(-40px,-25px) scale(0.97)} 100%{transform:translate(20px,70px) scale(1.1)} }
              @keyframes fog-e { 0%{transform:translate(30px,50px) scale(1.04)} 20%{transform:translate(-40px,90px) scale(1.01)} 65%{transform:translate(60px,70px) scale(1.07)} 100%{transform:translate(-30px,120px) scale(0.96)} }
            `}</style>
          </svg>
        </div>
      </div>
  )
}
