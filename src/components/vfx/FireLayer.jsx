// Ambiance « feu » (type `fire`) : ellipses SVG floues animées en CSS.
// Recopié À L'IDENTIQUE de l'ancien VfxOverlay.jsx (étape 0 du chantier des effets,
// 30/11/2026) : rien ne change à l'écran. Les défauts connus sont listés dans le plan.
import { useEffect, useRef } from 'react'
import { EASE, FIRE_FADE_IN, FIRE_FADE_OUT, fireConfig } from './configs'
import { fadeInLayer, fadeOutLayer } from './ambianceFade'

export default function FireLayer({ activeType, activeMode, isDark }) {
  const fireRef = useRef(null)

  useEffect(() => {
    const el = fireRef.current
    if (!el) return
    if (activeType === 'fire') {
      fadeInLayer(el, FIRE_FADE_IN, EASE)
    } else {
      const t = fadeOutLayer(el, FIRE_FADE_OUT, EASE)
      return () => clearTimeout(t)
    }
  }, [activeType, activeMode])

  const { mode, fa, fb2, fc2, baseIntensity, topIntensity } = fireConfig(activeMode, isDark)
  const ff = (rgb, a) => `rgba(${rgb},${a})`

  return (
      <div ref={fireRef} className="vfx-ambiance" style={{
        display: 'none', position: 'fixed', inset: 0,
        zIndex: 9400, pointerEvents: 'none', opacity: 0, overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <svg style={{ width: '100%', height: '100%', overflow: 'visible' }}
            xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 1100" preserveAspectRatio="xMidYMid slice">
            <defs>
              <filter id="ff-a" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="38"/></filter>
              <filter id="ff-b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="50"/></filter>
              <filter id="ff-c" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="28"/></filter>
              <filter id="ff-d" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="44"/></filter>
              <filter id="ff-e" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="32"/></filter>
            </defs>
            <ellipse cx="300" cy="1180" rx="420" ry="280" fill={ff(fa, baseIntensity*0.90)} filter="url(#ff-b)" style={{animation:`fire-base-a ${mode==='bougie'?'7.7s':mode==='brasier'?'4.3s':'2.5s'} ease-in-out infinite`,animationDelay:'0s'}}/>
            <ellipse cx="80"  cy="1050" rx="280" ry="200" fill={ff(fa, baseIntensity*0.70)} filter="url(#ff-a)" style={{animation:`fire-base-b ${mode==='bougie'?'9.3s':mode==='brasier'?'5.1s':'3.1s'} ease-in-out infinite`,animationDelay:'-2.4s'}}/>
            <ellipse cx="520" cy="1080" rx="260" ry="190" fill={ff(fb2,baseIntensity*0.65)} filter="url(#ff-a)" style={{animation:`fire-base-c ${mode==='bougie'?'11.1s':mode==='brasier'?'6.3s':'3.8s'} ease-in-out infinite`,animationDelay:'-5.1s'}}/>
            <ellipse cx="300" cy="820"  rx="200" ry="160" fill={ff(fb2,baseIntensity*0.40)} filter="url(#ff-c)" style={{animation:`fire-ember-a ${mode==='bougie'?'6.2s':mode==='brasier'?'3.5s':'2.1s'} ease-in-out infinite`,animationDelay:'-1.8s'}}/>
            <ellipse cx="460" cy="700"  rx="160" ry="120" fill={ff(fc2,baseIntensity*0.28)} filter="url(#ff-e)" style={{animation:`fire-ember-b ${mode==='bougie'?'8.4s':mode==='brasier'?'4.8s':'2.9s'} ease-in-out infinite`,animationDelay:'-3.7s'}}/>
            <ellipse cx="140" cy="650"  rx="150" ry="110" fill={ff(fa, baseIntensity*0.25)} filter="url(#ff-e)" style={{animation:`fire-ember-c ${mode==='bougie'?'10.6s':mode==='brasier'?'5.9s':'3.6s'} ease-in-out infinite`,animationDelay:'-6.3s'}}/>
            <ellipse cx="300" cy="-80"  rx="380" ry="240" fill={ff(fc2,0.85)} filter="url(#ff-b)"
              style={{animation:`fire-top-a ${mode==='inferno'?'2.1s':'3.5s'} ease-in-out infinite alternate`,transition:'opacity 2800ms cubic-bezier(0.37,0,0.63,1)'}}
              ref={el => { if (el) el.style.opacity = String(topIntensity * 0.82) }}/>
            <ellipse cx="100" cy="-40"  rx="240" ry="160" fill={ff(fa, 0.65)} filter="url(#ff-a)"
              style={{animation:`fire-top-b ${mode==='inferno'?'1.7s':'2.9s'} ease-in-out infinite alternate`,transition:'opacity 2800ms cubic-bezier(0.37,0,0.63,1)'}}
              ref={el => { if (el) el.style.opacity = String(topIntensity * 0.65) }}/>
            <ellipse cx="500" cy="-60"  rx="220" ry="150" fill={ff(fb2,0.60)} filter="url(#ff-d)"
              style={{animation:`fire-top-c ${mode==='inferno'?'2.5s':'4.1s'} ease-in-out infinite alternate`,transition:'opacity 2800ms cubic-bezier(0.37,0,0.63,1)'}}
              ref={el => { if (el) el.style.opacity = String(topIntensity * 0.60) }}/>
            <ellipse cx="260" cy="180"  rx="180" ry="130" fill={ff(fc2,0.38)} filter="url(#ff-c)"
              style={{animation:`fire-top-d ${mode==='inferno'?'1.4s':'2.3s'} ease-in-out infinite alternate`,transition:'opacity 2800ms cubic-bezier(0.37,0,0.63,1)'}}
              ref={el => { if (el) el.style.opacity = String(topIntensity * 0.38) }}/>
            <defs>
              <radialGradient id="vign-top" cx="50%" cy="0%" r="70%">
                <stop offset="0%" stopColor={isDark?'rgba(5,2,0,0.55)':'rgba(15,5,0,0.20)'}/>
                <stop offset="100%" stopColor="rgba(0,0,0,0)"/>
              </radialGradient>
            </defs>
            <rect x="0" y="0" width="600" height="500" fill="url(#vign-top)"/>
            <style>{`
              @keyframes fire-base-a{0%{transform:translate(-30px,0px) scale(1);opacity:.85}8%{transform:translate(5px,-20px) scale(1.03);opacity:.60}19%{transform:translate(-15px,-45px) scale(.96);opacity:.92}31%{transform:translate(35px,-30px) scale(1.09);opacity:.50}44%{transform:translate(-25px,-60px) scale(1.14);opacity:.88}53%{transform:translate(10px,-40px) scale(.98);opacity:.55}68%{transform:translate(-40px,-70px) scale(1.06);opacity:.95}79%{transform:translate(20px,-50px) scale(.93);opacity:.45}88%{transform:translate(-10px,-35px) scale(1.11);opacity:.80}100%{transform:translate(-30px,-80px) scale(1.04);opacity:.70}}
              @keyframes fire-base-b{0%{transform:translate(0px,0px) scale(1);opacity:.78}11%{transform:translate(45px,-25px) scale(1.07);opacity:.45}24%{transform:translate(-20px,-50px) scale(.93);opacity:.88}37%{transform:translate(30px,-35px) scale(1.11);opacity:.38}51%{transform:translate(-35px,-65px) scale(.97);opacity:.92}63%{transform:translate(15px,-45px) scale(1.05);opacity:.52}74%{transform:translate(-50px,-55px) scale(1.13);opacity:.82}86%{transform:translate(25px,-30px) scale(.95);opacity:.42}100%{transform:translate(-40px,-75px) scale(1.08);opacity:.75}}
              @keyframes fire-base-c{0%{transform:translate(20px,0px) scale(1.02);opacity:.72}13%{transform:translate(-30px,-35px) scale(.94);opacity:.90}27%{transform:translate(40px,-55px) scale(1.10);opacity:.48}42%{transform:translate(-10px,-40px) scale(1.15);opacity:.85}56%{transform:translate(25px,-65px) scale(.96);opacity:.40}69%{transform:translate(-40px,-45px) scale(1.07);opacity:.88}81%{transform:translate(15px,-30px) scale(.92);opacity:.55}93%{transform:translate(-20px,-70px) scale(1.12);opacity:.78}100%{transform:translate(45px,-60px) scale(1.01);opacity:.62}}
              @keyframes fire-ember-a{0%{transform:translate(0px,0px) scale(1);opacity:.58}12%{transform:translate(28px,-55px) scale(1.10);opacity:.22}26%{transform:translate(-18px,-95px) scale(.90);opacity:.62}39%{transform:translate(42px,-115px) scale(1.14);opacity:.15}54%{transform:translate(-30px,-140px) scale(.95);opacity:.55}67%{transform:translate(15px,-105px) scale(1.08);opacity:.10}80%{transform:translate(-22px,-160px) scale(1.02);opacity:.45}100%{transform:translate(10px,-185px) scale(.88);opacity:.08}}
              @keyframes fire-ember-b{0%{transform:translate(0px,0px) scale(1);opacity:.50}15%{transform:translate(-25px,-60px) scale(1.08);opacity:.18}30%{transform:translate(38px,-95px) scale(.92);opacity:.55}46%{transform:translate(-15px,-125px) scale(1.12);opacity:.12}60%{transform:translate(30px,-105px) scale(.97);opacity:.48}75%{transform:translate(-40px,-145px) scale(1.05);opacity:.08}88%{transform:translate(12px,-165px) scale(.93);opacity:.38}100%{transform:translate(-20px,-170px) scale(1.10);opacity:.05}}
              @keyframes fire-ember-c{0%{transform:translate(0px,0px) scale(1.05);opacity:.45}17%{transform:translate(22px,-75px) scale(.91);opacity:.25}33%{transform:translate(-32px,-115px) scale(1.09);opacity:.52}50%{transform:translate(18px,-135px) scale(.94);opacity:.10}64%{transform:translate(-28px,-110px) scale(1.13);opacity:.48}78%{transform:translate(35px,-155px) scale(.98);opacity:.08}90%{transform:translate(-12px,-145px) scale(1.06);opacity:.35}100%{transform:translate(8px,-175px) scale(.90);opacity:.05}}
              @keyframes fire-top-a{0%{transform:translate(-25px,0px) scale(1);opacity:.82}20%{transform:translate(40px,60px) scale(1.12);opacity:.45}42%{transform:translate(-15px,35px) scale(.93);opacity:.88}63%{transform:translate(30px,70px) scale(1.08);opacity:.38}82%{transform:translate(-35px,45px) scale(1.05);opacity:.75}100%{transform:translate(20px,80px) scale(.96);opacity:.55}}
              @keyframes fire-top-b{0%{transform:translate(10px,0px) scale(1.04);opacity:.75}28%{transform:translate(-45px,50px) scale(.94);opacity:.35}52%{transform:translate(25px,75px) scale(1.10);opacity:.80}74%{transform:translate(-20px,40px) scale(.98);opacity:.28}100%{transform:translate(35px,85px) scale(1.06);opacity:.65}}
              @keyframes fire-top-c{0%{transform:translate(-15px,0px) scale(1);opacity:.68}32%{transform:translate(35px,55px) scale(1.09);opacity:.32}58%{transform:translate(-30px,80px) scale(.92);opacity:.78}80%{transform:translate(20px,45px) scale(1.05);opacity:.25}100%{transform:translate(-40px,90px) scale(.97);opacity:.60}}
              @keyframes fire-top-d{0%{transform:translate(0px,0px) scale(1);opacity:.48}35%{transform:translate(30px,90px) scale(1.14);opacity:.15}65%{transform:translate(-20px,60px) scale(.90);opacity:.52}100%{transform:translate(15px,110px) scale(1.08);opacity:.12}}
            `}</style>
          </svg>
        </div>
      </div>
  )
}
