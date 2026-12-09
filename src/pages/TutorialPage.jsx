import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import ReaderSettings from '../components/ReaderSettings.jsx'
import { BACK_ZONE_RATIO } from '../utils/tapZone.js'
import { safeInset } from '../utils/safeArea.js'
import { isBackTap } from '../utils/tapZone.js'
import { applyEmojiMode } from '../utils/emojiDict.jsx'
import { applyBionicReading } from '../utils/bionicReading.jsx'
import { createUiSound } from '../utils/uiSounds.js'
import { playClicSettings } from '../App.jsx'
import { loadMoinsEffets } from '../utils/moinsEffets.js'
import { createTutorialSoundDemo } from '../utils/tutorialSoundDemo.js'
import { watchBackgroundMute } from '../utils/backgroundMute.js'

// Whoosh de passage entre écrans (Howler, même son et même volume que ceux du menu)
const WHOOSH = createUiSound('/sounds/Whoosh-3.mp3', 0.15)

// ── Courbes d'animation (cohérentes avec le reste de l'app) ─────────────────
const EASE = {
  out:    'cubic-bezier(0.16, 1, 0.3, 1)',
  inOut:  'cubic-bezier(0.76, 0, 0.24, 1)',
  s:      'cubic-bezier(0.87, 0, 0.13, 1)',
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
}

// L'écran « progression » est retiré : la barre est présentée dans les réglages (20/11/2026)
const SCREENS = ['navigation', 'headphones', 'settings', 'outro']
// Délai minimum (ms) avant de pouvoir taper "suivant" sur chaque écran
const MIN_DELAY = { navigation: 0, headphones: 4500, settings: 99999, outro: 1800 }

// ── Bouton "suivant" discret, façon ContinueBtn de GameOverlay ──────────────
function NextHint({ visible, label = 'continuer' }) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        bottom: '8%',
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 50,
      }}
    >
      <span style={{
        fontFamily: 'var(--font-logo, sans-serif)',
        fontSize: '0.68rem',
        letterSpacing: '0.18em',
        textTransform: 'uppercase',
        color: 'color-mix(in srgb, var(--color-text-focus) 45%, transparent)',
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(6px)',
        transition: `opacity 500ms ${EASE.out}, transform 500ms ${EASE.out}`,
      }}>
        {label}
      </span>
    </div>
  )
}

// ── Bouton quitter, coin haut-gauche ──────────────────────────────────────
function ExitButton({ onExit }) {
  return (
    <button
      onClick={onExit}
      className="tut-a-croix"
      aria-label="Quitter le tutoriel"
      style={{
        position: 'fixed',
        top: safeInset('top', '1.5rem'),
        left: safeInset('left', '1.5rem'),
        zIndex: 9999,
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        padding: '0.5rem',
        opacity: 0.35,
        transition: 'opacity 300ms ease',
        lineHeight: 1,
      }}
      onMouseEnter={(e) => { e.currentTarget.style.opacity = '0.7' }}
      onMouseLeave={(e) => { e.currentTarget.style.opacity = '0.35' }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-focus, #fff)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    </button>
  )
}

// ── Points de progression (1 par écran), en haut ────────────────────────────
function ProgressDots({ count, current }) {
  return (
    <div
      className="tut-a-points"
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: safeInset('top', '1.8rem'),
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        gap: '0.5rem',
        zIndex: 9999,
        pointerEvents: 'none',
      }}
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          style={{
            width: i === current ? '1.3rem' : '0.35rem',
            height: '0.35rem',
            borderRadius: '999px',
            backgroundColor: 'var(--color-text-focus)',
            opacity: i === current ? 0.75 : i < current ? 0.4 : 0.15,
            transition: `all 500ms ${EASE.out}`,
          }}
        />
      ))}
    </div>
  )
}

// ── Flèche fine (écran 1), à la couleur du texte ───────────────────────────
function NavArrow({ direction }) {
  return (
    <svg
      width="1.1em" height="1.1em" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// ÉCRAN 1 — Navigation tactile (next / previous)
// ══════════════════════════════════════════════════════════════════════════
function ScreenNavigation({ onUnlock }) {
  const [leftDone, setLeftDone] = useState(false)
  const [rightDone, setRightDone] = useState(false)
  const [flashSide, setFlashSide] = useState(null) // 'left' | 'right' | null

  useEffect(() => {
    if (leftDone && rightDone) {
      const t = setTimeout(onUnlock, 500)
      return () => clearTimeout(t)
    }
  }, [leftDone, rightDone, onUnlock])

  const handleTap = (side) => {
    playClicSettings() // chaque action du tutoriel a son son (22/11/2026)
    setFlashSide(side)
    setTimeout(() => setFlashSide(null), 220)
    if (side === 'left') setLeftDone(true)
    else setRightDone(true)
  }

  const label = !leftDone && !rightDone
    ? 'Touche un côté de l\u2019écran pour avancer ou reculer'
    : !leftDone
      ? 'Essaie maintenant la zone de gauche (précédent)'
      : !rightDone
        ? 'Essaie maintenant la zone de droite (suivant)'
        : 'Parfait.'

  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex' }}>
      <div
        onClick={() => handleTap('left')}
        aria-label="Précédent"
        style={{
          flex: `0 0 ${BACK_ZONE_RATIO * 100}%`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          backgroundColor: flashSide === 'left' ? 'color-mix(in srgb, var(--color-text-focus) 13%, transparent)' : 'transparent',
          transition: flashSide === 'left' ? 'background-color 80ms ease' : `background-color 400ms ${EASE.out}`,
        }}
      >
        <span className="tut-a-fleche-g" style={{
          fontFamily: 'var(--font-primary)',
          fontSize: 'clamp(1.3rem, 5vw, 1.8rem)',
          color: 'var(--color-text-focus)',
          opacity: flashSide === 'left' ? 1 : leftDone ? 0.35 : 0.85,
          transition: `color 150ms ease, opacity 400ms ${EASE.out}`,
          userSelect: 'none',
          display: 'flex',
        }}>
          <NavArrow direction="left" />
        </span>
      </div>
      <div style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        pointerEvents: 'none',
      }}>
        {/* Segment haut : s'arrête 1.4rem au-dessus du texte */}
        <div className="tut-a-trait-haut" style={{
          position: 'absolute',
          top: 0,
          left: `${BACK_ZONE_RATIO * 100}%`,
          transform: 'translateX(-50%)',
          width: '1px',
          height: 'calc(38% - 1.4rem)',
          background: 'color-mix(in srgb, var(--color-text-focus) 15%, transparent)',
        }} />
        {/* Segment bas : reprend 1.4rem sous la fin du texte (texte ~3rem de haut) */}
        <div className="tut-a-trait-bas" style={{
          position: 'absolute',
          top: 'calc(38% + 3rem + 1.4rem)',
          left: `${BACK_ZONE_RATIO * 100}%`,
          transform: 'translateX(-50%)',
          width: '1px',
          bottom: 0,
          background: 'color-mix(in srgb, var(--color-text-focus) 15%, transparent)',
        }} />
      </div>
      <div
        onClick={() => handleTap('right')}
        aria-label="Suivant"
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          backgroundColor: flashSide === 'right' ? 'color-mix(in srgb, var(--color-text-focus) 13%, transparent)' : 'transparent',
          transition: flashSide === 'right' ? 'background-color 80ms ease' : `background-color 400ms ${EASE.out}`,
        }}
      >
        <span className="tut-a-fleche-d" style={{
          fontFamily: 'var(--font-primary)',
          fontSize: 'clamp(1.3rem, 5vw, 1.8rem)',
          color: 'var(--color-text-focus)',
          opacity: flashSide === 'right' ? 1 : rightDone ? 0.35 : 0.85,
          transition: `color 150ms ease, opacity 400ms ${EASE.out}`,
          userSelect: 'none',
          display: 'flex',
        }}>
          <NavArrow direction="right" />
        </span>
      </div>
      {/* Texte d'instruction, au-dessus, ne capte pas le tap */}
      <div style={{
        position: 'fixed',
        top: '38%',
        left: '1.5rem',
        right: '1.5rem',
        textAlign: 'center',
        pointerEvents: 'none',
      }}>
        <p className="tut-a-consigne" style={{
          fontFamily: 'var(--font-primary)',
          fontSize: 'clamp(0.92rem, 3vw, 1.08rem)',
          color: 'var(--color-text-focus)',
          opacity: 0.8,
          lineHeight: 1.6,
          margin: 0,
          fontStyle: 'italic',
          transition: `opacity 400ms ${EASE.out}`,
        }}>
          {label}
        </p>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// ÉCRAN 2 — Casque obligatoire (test stéréo)
// ══════════════════════════════════════════════════════════════════════════
function ScreenHeadphones({ onUnlock, fadeOutRef }) {
  const audioRef = useRef(null)
  const [playing, setPlaying] = useState(false)

  const fadeOutAndStop = useCallback(() => {
    const audio = audioRef.current
    if (!audio || audio.paused) return
    // fondu fini avant le changement d'écran (1 s) : plus de coupure en plein fondu
    const duration = 900
    const steps = 30
    const interval = duration / steps
    let step = 0
    const startVol = audio.volume
    const timer = setInterval(() => {
      step++
      const t = step / steps
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      audio.volume = Math.max(0, startVol * (1 - eased))
      if (step >= steps) {
        clearInterval(timer)
        audio.pause()
        setPlaying(false)
      }
    }, interval)
  }, [])

  useEffect(() => {
    if (fadeOutRef) fadeOutRef.current = fadeOutAndStop
    return () => { if (fadeOutRef) fadeOutRef.current = null }
  }, [fadeOutRef, fadeOutAndStop])

  useEffect(() => {
    const audio = new Audio('/sounds/tutoriel-casque.mp3')
    audio.volume = 0.85
    audioRef.current = audio
    const t = setTimeout(() => {
      audio.play().then(() => setPlaying(true)).catch(() => {})
    }, 500)
    audio.addEventListener('ended', () => {
      setPlaying(false)
      onUnlock?.()
    })
    return () => {
      clearTimeout(t)
      audio.pause()
      audioRef.current = null
    }
  }, [])

  const replay = (e) => {
    e.stopPropagation()
    playClicSettings()
    const audio = audioRef.current
    if (!audio) return
    audio.volume = 0.85
    audio.currentTime = 0
    audio.play().then(() => setPlaying(true)).catch(() => {})
  }

  return (
    <div style={{
      position: 'fixed', inset: 0,
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '2rem',
      animation: `tut-rise 700ms ${EASE.out} both`,
    }}>
      <style>{`
        @keyframes hp-drift {
          0%   { transform: translateY(0px)    scale(1.000) rotate( 0.0deg); opacity: 0.85; filter: drop-shadow(0 0 0px rgba(255,255,255,0)); }
          8%   { transform: translateY(-2.5px) scale(1.008) rotate( 0.5deg); opacity: 0.90; filter: drop-shadow(0 0 4px rgba(255,255,255,0.18)); }
          17%  { transform: translateY(-5px)   scale(1.014) rotate( 1.1deg); opacity: 0.88; filter: drop-shadow(0 0 2px rgba(255,255,255,0.08)); }
          23%  { transform: translateY(-3px)   scale(1.010) rotate( 0.3deg); opacity: 0.92; filter: drop-shadow(0 0 7px rgba(255,255,255,0.25)); }
          31%  { transform: translateY(-6.5px) scale(1.018) rotate(-0.7deg); opacity: 0.86; filter: drop-shadow(0 0 3px rgba(255,255,255,0.10)); }
          40%  { transform: translateY(-2px)   scale(1.006) rotate( 0.9deg); opacity: 0.91; filter: drop-shadow(0 0 6px rgba(255,255,255,0.22)); }
          48%  { transform: translateY(-7px)   scale(1.020) rotate(-1.2deg); opacity: 0.87; filter: drop-shadow(0 0 2px rgba(255,255,255,0.07)); }
          55%  { transform: translateY(-4px)   scale(1.012) rotate( 0.4deg); opacity: 0.93; filter: drop-shadow(0 0 8px rgba(255,255,255,0.28)); }
          63%  { transform: translateY(-1.5px) scale(1.004) rotate(-0.3deg); opacity: 0.89; filter: drop-shadow(0 0 3px rgba(255,255,255,0.12)); }
          70%  { transform: translateY(-5.5px) scale(1.016) rotate( 0.8deg); opacity: 0.85; filter: drop-shadow(0 0 5px rgba(255,255,255,0.18)); }
          78%  { transform: translateY(-3.5px) scale(1.009) rotate(-0.6deg); opacity: 0.92; filter: drop-shadow(0 0 2px rgba(255,255,255,0.09)); }
          85%  { transform: translateY(-6px)   scale(1.017) rotate( 1.0deg); opacity: 0.88; filter: drop-shadow(0 0 6px rgba(255,255,255,0.20)); }
          92%  { transform: translateY(-2px)   scale(1.005) rotate( 0.2deg); opacity: 0.91; filter: drop-shadow(0 0 4px rgba(255,255,255,0.15)); }
          100% { transform: translateY(0px)    scale(1.000) rotate( 0.0deg); opacity: 0.85; filter: drop-shadow(0 0 0px rgba(255,255,255,0)); }
        }
      `}</style>
      <svg
        width="52" height="52"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--color-text-focus)"
        strokeWidth="1.3"
        style={{
          marginBottom: '2rem',
          animation: `hp-drift 5800ms cubic-bezier(0.37, 0, 0.63, 1) infinite`,
          willChange: 'transform, opacity, filter',
        }}
      >
        <path d="M3 14v-2a9 9 0 0 1 18 0v2" />
        <rect x="1" y="14" width="6" height="7" rx="2" />
        <rect x="17" y="14" width="6" height="7" rx="2" />
      </svg>
      <p style={{
        fontFamily: 'var(--font-primary)',
        fontSize: 'clamp(1.05rem, 4vw, 1.3rem)',
        color: 'var(--color-text-focus)',
        opacity: 0.92,
        lineHeight: 1.65,
        maxWidth: '24rem',
        margin: 0,
      }}>
        Mets un casque ou des écouteurs.
      </p>
      <p style={{
        fontFamily: 'var(--font-primary)',
        fontSize: 'clamp(0.85rem, 3vw, 0.98rem)',
        color: 'var(--color-text-focus)',
        opacity: 0.5,
        lineHeight: 1.6,
        maxWidth: '22rem',
        marginTop: '0.9rem',
        fontStyle: 'italic',
      }}>
        Le son fait partie de l'histoire — et il sera parfois très présent.
      </p>
      <button
        onClick={replay}
        style={{
          marginTop: '2.5rem',
          background: 'none',
          border: '1px solid color-mix(in srgb, var(--color-text-focus) 35%, transparent)',
          color: 'var(--color-text-focus)',
          fontFamily: 'var(--font-primary)',
          fontSize: '0.82rem',
          letterSpacing: '0.06em',
          padding: '0.6rem 1.6rem',
          borderRadius: '2px',
          cursor: 'pointer',
          opacity: playing ? 0.4 : 0.75,
          transition: `opacity 300ms ${EASE.out}`,
          pointerEvents: playing ? 'none' : 'auto',
        }}
      >
        {playing ? 'écoute…' : 'réécouter'}
      </button>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// ÉCRAN 3 — Roue crantée (spotlight sur le vrai ReaderSettings)
// ══════════════════════════════════════════════════════════════════════════
// Un élément du menu par étape (maquette validée le 20/11/2026, textes de Pierre).
// Toucher l'élément éclairé l'essaie pour de vrai ; toucher ailleurs passe au suivant,
// la zone de gauche (même règle que le lecteur) revient au précédent.
const SETTINGS_STEPS = [
  { key: 'theme',   text: 'Pour ton confort,\ntu peux utiliser deux modes\u00a0:\nsombre ou clair.' },
  { key: 'taille',  text: 'Ici, tu peux changer\nla taille des lettres.' },
  { key: 'polices', text: 'Essaie d’autres façons d’écrire\ngrâce aux typos pensées spécialement\npour les personnes dys.\nMais pas que\u00a0!' },
  { key: 'doux',    text: 'Trop secoué\u00a0?\nAvec ce mode,\ntu calmes les effets.' },
  { key: 'son',     text: 'Envie de silence\u00a0?\nCoupe la musique, les bruitages,\nou les deux.' },
  { key: 'prog',    text: 'Regarde sur le côté\u00a0:\nune fine barre te montre\noù tu en es dans l’histoire.' },
  { key: 'plein',   text: 'Le plein écran,\ntout simplement.' },
  { key: 'aller',   text: 'Si tu as envie de relire un passage,\nva au chapitre de ton choix.' },
]
// Faux chapitres pour essayer « Aller à » (le tutoriel n'a pas d'histoire)
const DEMO_CHAPTERS = [
  { index: 0,  type: 'chapter', text: 'Chapitre I' },
  { index: 11, type: 'chapter', text: 'Chapitre II' },
]
// Dépliant ouvert d'office selon l'élément présenté
const defaultFold = (key) => (key === 'son' || key === 'prog' || key === 'plein' ? 'immersion' : null)
// Même règle que le menu : pas de plein écran sur iPhone / iPad
const canFullscreen = () => !/iPad|iPhone|iPod/.test(navigator.userAgent) && document.fullscreenEnabled

function readReading() {
  const get = (k) => { try { return localStorage.getItem(k) } catch { return null } }
  return {
    dys1: get('ili_dys1') === 'true',
    dys2: get('ili_dys2') === 'true',
    emoji: get('ili_emoji') === 'true',
    showProgress: get('ili_show_progress') !== 'false',
  }
}

// Texte de l'étape « polices » : mêmes fonctions que le texte des histoires (renderMarkdown)
function policesLine(line, r) {
  if (r.emoji) return applyEmojiMode(line)
  if (r.dys1) return applyBionicReading(line)
  return line
}

function ScreenSettings({ onPrev, onNext }) {
  const [rects, setRects] = useState(null)
  const [stepIndex, setStepIndex] = useState(0)
  const [foldChoice, setFoldChoice] = useState(undefined) // undefined : dépliant prévu pour l'étape
  const [reading, setReading] = useState(readReading)

  // Suit les réglages touchés dans le menu (DYS, emoji, barre)
  useEffect(() => {
    const onSettings = (e) => {
      const d = e.detail
      if (d?.type === 'reading') setReading({ dys1: d.dys1, dys2: d.dys2, emoji: d.emojiMode, showProgress: d.showProgress })
    }
    window.addEventListener('ili:settings', onSettings)
    return () => window.removeEventListener('ili:settings', onSettings)
  }, [])

  const steps = canFullscreen() ? SETTINGS_STEPS : SETTINGS_STEPS.filter(st => st.key !== 'plein')
  const current = steps[stepIndex]

  // Étape « son » (09/12/2026) : une musique et une ambiance jouent pour essayer les
  // interrupteurs (utils/tutorialSoundDemo.js). Sons téléchargés à l'arrivée sur l'écran,
  // tout arrêté et libéré en le quittant ; son coupé si l'app passe en arrière-plan.
  const soundDemoRef = useRef(null)
  useEffect(() => {
    const demo = createTutorialSoundDemo()
    soundDemoRef.current = demo
    const stopMute = watchBackgroundMute()
    return () => {
      stopMute()
      demo.dispose()
      soundDemoRef.current = null
    }
  }, [])
  useEffect(() => {
    const demo = soundDemoRef.current
    if (!demo) return
    if (current.key === 'son') demo.enter()
    else demo.leave()
  }, [current.key])
  const fold = foldChoice !== undefined ? foldChoice : defaultFold(current.key)

  const go = (dir) => {
    const next = stepIndex + dir
    if (next < 0) { onPrev?.(); return }
    if (next >= steps.length) { onNext?.(); return }
    playClicSettings() // les sorties d'écran ont leur clic dans la page
    setStepIndex(next)
    setFoldChoice(undefined)
  }

  const handleClick = (e) => {
    e.stopPropagation() // la page ne gère pas cet écran
    if (e.target.closest('.rs-menu')) return // on essaie l'élément éclairé
    go(isBackTap(e.clientX, window.innerWidth) ? -1 : 1)
  }

  const handleSectionRects = useCallback((r) => setRects(r), [])
  const handleTutorialFold = useCallback((name) => {
    setFoldChoice(f => {
      const open = f !== undefined ? f : defaultFold(current.key)
      return open === name ? null : name
    })
  }, [current.key])

  const targetRect = rects?.[current.key] ?? null
  const w = window.innerWidth
  const h = window.innerHeight
  const hole = targetRect
    ? ` M${targetRect.left - 10},${targetRect.top - 8} H${targetRect.right + 10} V${targetRect.bottom + 8} H${targetRect.left - 10} Z`
    : ''

  // Effets appliqués au texte seulement quand ils parlent de lui
  const key = current.key
  const anyPolice = reading.dys1 || reading.dys2 || reading.emoji
  const textStyle = {
    fontFamily: key === 'polices' && reading.dys2 ? "'Lexend', sans-serif" : 'var(--font-primary)',
    // taille choisie gardée pour toutes les explications (en S, comme avant : ~14 px)
    fontSize: 'calc(var(--font-size-focus) * 0.72)',
    fontStyle: key === 'polices' && anyPolice ? 'normal' : 'italic',
  }
  const lines = current.text.split('\n')

  return (
    <div
      style={{ position: 'fixed', inset: 0 }}
      onClick={handleClick}
    >
      <style>{`
        @keyframes tut-agite {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          20% { transform: translate(-1.5px, 1px) rotate(-0.4deg); }
          40% { transform: translate(1.5px, -1px) rotate(0.4deg); }
          60% { transform: translate(-1px, -1px) rotate(0deg); }
          80% { transform: translate(1px, 1px) rotate(0.3deg); }
        }
      `}</style>
      <ReaderSettings
        forceOpen
        onSectionRects={handleSectionRects}
        tutorialFold={fold}
        onTutorialFold={handleTutorialFold}
        demoChapters={DEMO_CHAPTERS}
      />
      {/* ── Voile : tout est assombri sauf l'élément présenté (seul à répondre au toucher) ── */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 8000,
          background: 'rgba(0,0,0,0.55)',
          clipPath: `path(evenodd, 'M0,0 H${w} V${h} H0 Z${hole}')`,
          transition: `clip-path 600ms ${EASE.inOut}`,
        }}
      />
      {/* ── Halo de contour autour de l'élément présenté ── */}
      {targetRect && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            zIndex: 8001,
            left: targetRect.left - 10,
            top: targetRect.top - 8,
            width: targetRect.width + 20,
            height: targetRect.height + 16,
            borderRadius: '12px',
            border: '1.5px solid rgba(255,255,255,0.55)',
            boxShadow: '0 0 24px rgba(255,255,255,0.25)',
            pointerEvents: 'none',
            transition: `all 600ms ${EASE.inOut}`,
          }}
        />
      )}
      {/* ── Barre de progression : elle se remplit sur le côté gauche ── */}
      {key === 'prog' && reading.showProgress && <ProgressDemo />}
      {/* ── Texte d'explication : centré verticalement à gauche du menu ── */}
      {(() => {
        const menuWidth = 212 // 200px menu + 12px margin droite
        const rectMid = targetRect
          ? targetRect.top + targetRect.height / 2
          : window.innerHeight * 0.5
        return (
          <div style={{
            position: 'fixed',
            top: rectMid,
            left: '1.8rem',
            right: `${menuWidth + 16}px`,
            transform: 'translateY(-50%)',
            textAlign: 'center',
            zIndex: 8002,
            pointerEvents: 'none',
            transition: `top 600ms ${EASE.inOut}`,
          }}>
            <p
              key={stepIndex}
              style={{
                ...textStyle,
                color: '#fff',
                opacity: 0.9,
                lineHeight: 1.6,
                margin: 0,
                animation: `tut-rise 500ms ${EASE.out} both`,
                transition: 'font-size 200ms ease',
              }}
            >
              <span
                className={key === 'doux' ? 'ili-fx-agite' : undefined}
                style={key === 'doux' ? { display: 'inline-block', animation: 'tut-agite 0.5s linear infinite' } : undefined}
              >
                {lines.map((line, i) => (
                  <span key={i} style={{ display: 'block' }}>
                    {key === 'polices' ? policesLine(line, reading) : line}
                  </span>
                ))}
              </span>
            </p>
          </div>
        )
      })()}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// Démonstration de la barre de progression (étape « barre » des réglages) :
// la même animation que l'ancien écran « progression », pas à pas, comme en lisant
// segment par segment. Au-dessus du voile sombre : en clair dans les deux thèmes.
// ══════════════════════════════════════════════════════════════════════════
function ProgressDemo() {
  const [fill, setFill] = useState(0)
  const [arrowVisible, setArrowVisible] = useState(false)
  useEffect(() => {
    const steps = [
      { val: 20,  delay: 300  },
      { val: 45,  delay: 900  },
      { val: 65,  delay: 1600 },
      { val: 82,  delay: 2400 },
    ]
    const timers = steps.map(({ val, delay }) =>
      setTimeout(() => setFill(val), delay)
    )
    const t2 = setTimeout(() => setArrowVisible(true), 700)
    return () => { timers.forEach(clearTimeout); clearTimeout(t2) }
  }, [])
  return (
    <>
      <style>{`
        @keyframes arrow-breathe {
          0%, 100% { transform: translateX(0px); opacity: 0.55; }
          50%       { transform: translateX(5px); opacity: 0.9; }
        }
      `}</style>
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0, left: 0,
          width: '4px',
          height: '100vh',
          zIndex: 8001,
          pointerEvents: 'none',
          backgroundColor: 'rgba(255,255,255,0.12)',
        }}
      >
        <div style={{
          width: '100%',
          height: `${fill}%`,
          backgroundColor: 'rgba(255,255,255,0.6)',
          transition: `height 700ms ${EASE.inOut}`,
        }} />
      </div>
      <div aria-hidden="true" style={{
        position: 'fixed',
        left: '18px',
        top: '50%',
        transform: 'translateY(-50%)',
        zIndex: 8001,
        display: 'flex',
        opacity: arrowVisible ? 1 : 0,
        transition: `opacity 600ms ${EASE.out}`,
        pointerEvents: 'none',
      }}>
        <svg
          width="20" height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#fff"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            animation: arrowVisible ? `arrow-breathe 2000ms cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite` : 'none',
            willChange: 'transform',
          }}
        >
          <line x1="5" y1="12" x2="19" y2="12" />
          <polyline points="12 5 5 12 12 19" />
        </svg>
      </div>
    </>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// ÉCRAN 5 — Message de fin
// ══════════════════════════════════════════════════════════════════════════
function ScreenOutro() {
  return (
    <div style={{
      position: 'fixed', inset: 0,
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '2rem',
    }}>
      <p style={{
        fontFamily: 'var(--font-primary)',
        fontSize: 'clamp(1.15rem, 4.5vw, 1.5rem)',
        color: 'var(--color-text-focus)',
        opacity: 0.95,
        lineHeight: 1.75,
        maxWidth: '26rem',
        margin: 0,
        fontStyle: 'italic',
        animation: `tut-rise 900ms ${EASE.s} both`,
      }}>
        Laisse-toi plonger dans l'histoire,<br />et lis comme tu n'as jamais lu.
      </p>
      <p style={{
        fontFamily: 'var(--font-logo)',
        fontSize: '0.7rem',
        letterSpacing: '0.2em',
        textTransform: 'uppercase',
        color: 'var(--color-text-focus)',
        opacity: 0.4,
        marginTop: '2.2rem',
        animation: `tut-rise 900ms ${EASE.s} 300ms both`,
      }}>
        — L'équipe ILi
      </p>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ══════════════════════════════════════════════════════════════════════════
function TutorialPage() {
  const navigate = useNavigate()
  const location = useLocation()
  // Arrivée par l'icône animée de l'accueil : le premier écran se dessine (une seule fois)
  const [arrivee, setArrivee] = useState(() => Boolean(location.state?.fromIcon))
  // « Moins d'effets » (étape 7 bis) : l'arrivée est un simple fondu (les traits ne poussent pas, rien ne monte)
  const [arriveeDouce] = useState(() => loadMoinsEffets())
  const [screenIndex, setScreenIndex] = useState(0)
  const [transitioning, setTransitioning] = useState(false)
  const [canAdvance, setCanAdvance] = useState(false)
  const screen = SCREENS[screenIndex]

  // ── Délai minimum avant de pouvoir avancer (sauf écran 1, débloqué par l'interaction elle-même) ──
  useEffect(() => {
    setCanAdvance(false)
    if (screen === 'navigation') return // débloqué par les deux taps
    const delay = MIN_DELAY[screen] ?? 0
    if (delay >= 99999) return // désactivé (settings : débloqué par clic)
    const t = setTimeout(() => setCanAdvance(true), delay)
    return () => clearTimeout(t)
  }, [screen])

  // ── Auto-avance depuis l'écran navigation dès que les deux zones sont tapées ──
  useEffect(() => {
    if (screen === 'navigation' && canAdvance && !transitioning) {
      setTransitioning(true)
      setTimeout(() => {
        setScreenIndex(i => i + 1)
        setCanAdvance(false)
        setTransitioning(false)
        setArrivee(false)
      }, 350)
    }
  }, [canAdvance, screen, transitioning])

  const goNext = useCallback(() => {
    if (!canAdvance || transitioning) return
    playClicSettings()
    if (screenIndex >= SCREENS.length - 1) {
      navigate('/', { state: { fromTutorial: true } })
      return
    }
    if (screen === 'headphones' && headphonesFadeRef.current) {
      // Lance le fade audio, puis attend 1s avant de changer de page
      // (le composant reste monté pendant le fade)
      headphonesFadeRef.current()
      setTransitioning(true)
      setTimeout(() => WHOOSH.play(), 600) // le whoosh enchaîne vers l'écran suivant
      setTimeout(() => {
        setScreenIndex(i => i + 1)
        setCanAdvance(false)
        setTransitioning(false)
      }, 1000)
    } else {
      setTransitioning(true)
      setTimeout(() => {
        setScreenIndex(i => i + 1)
        setCanAdvance(false)
        setTransitioning(false)
      }, 350)
    }
  }, [canAdvance, transitioning, screenIndex, screen, navigate])

  // Sortie de l'écran réglages par son dernier élément (il gère lui-même ses touchers)
  const goNextFromSettings = useCallback(() => {
    if (transitioning) return
    playClicSettings()
    setTransitioning(true)
    setTimeout(() => {
      setScreenIndex(i => i + 1)
      setCanAdvance(false)
      setTransitioning(false)
    }, 350)
  }, [transitioning])

  const goPrev = useCallback(() => {
    if (transitioning) return
    if (screenIndex === 0) return // première page : on ignore
    playClicSettings()
    setTransitioning(true)
    setTimeout(() => {
      setScreenIndex(i => i - 1)
      setCanAdvance(false)
      setTransitioning(false)
    }, 350)
  }, [transitioning, screenIndex])

  const handleTap = useCallback((e) => {
    if (e.target.closest('button')) return
    if (e.target.closest('.rs-menu')) return
    const isLeft = e.clientX < window.innerWidth * 0.35
    if (screen === 'navigation') {
      // Sur la page navigation, seul le retour arrière est géré ici
      if (isLeft) goPrev()
      return
    }
    if (screen === 'settings') {
      if (isLeft) {
        goPrev()
      } else {
        goNext() // fonctionne uniquement si canAdvance est true (après dernier step)
      }
      return
    }
    if (isLeft) {
      goPrev()
    } else {
      goNext()
    }
  }, [screen, goNext, goPrev])

  const headphonesFadeRef = useRef(null)
  useEffect(() => { WHOOSH.prepare() }, [])
  const handleExit = () => { playClicSettings(); navigate('/') }
  const handleUnlockNavigation = useCallback((delay = 0) => {
    if (delay > 0) {
      setTimeout(() => setCanAdvance(true), delay)
    } else {
      setCanAdvance(true)
    }
  }, [])

  return (
    <>
      <style>{`
        @keyframes tut-rise {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        /* ── Arrivée par l'icône : les traits poussent, puis le reste monte (maquette v2) ── */
        @keyframes tut-a-trait { from { transform: translateX(-50%) scaleY(0); } }
        @keyframes tut-a-monte { from { opacity: 0; transform: translateY(14px); } }
        @keyframes tut-a-apparait { from { opacity: 0; } }
        .tut-arrivee .tut-a-trait-haut { transform-origin: top; animation: tut-a-trait 1000ms ${EASE.out} both; }
        .tut-arrivee .tut-a-trait-bas { transform-origin: bottom; animation: tut-a-trait 1000ms ${EASE.out} both; }
        .tut-arrivee .tut-a-points { animation: tut-a-apparait 800ms ${EASE.out} 50ms backwards; }
        .tut-arrivee .tut-a-consigne { animation: tut-a-monte 900ms ${EASE.out} 130ms backwards; }
        .tut-arrivee .tut-a-fleche-g { animation: tut-a-monte 900ms ${EASE.out} 210ms backwards; }
        .tut-arrivee .tut-a-fleche-d { animation: tut-a-monte 900ms ${EASE.out} 260ms backwards; }
        .tut-arrivee .tut-a-croix { animation: tut-a-apparait 800ms ${EASE.out} 340ms backwards; }
        .tut-arrivee[data-arrivee-douce] .tut-a-trait-haut, .tut-arrivee[data-arrivee-douce] .tut-a-trait-bas,
        .tut-arrivee[data-arrivee-douce] .tut-a-points, .tut-arrivee[data-arrivee-douce] .tut-a-consigne,
        .tut-arrivee[data-arrivee-douce] .tut-a-fleche-g, .tut-arrivee[data-arrivee-douce] .tut-a-fleche-d,
        .tut-arrivee[data-arrivee-douce] .tut-a-croix { animation: tut-a-apparait 700ms ease backwards; }
      `}</style>
      <div
        className={arrivee && screenIndex === 0 ? 'tut-arrivee' : undefined}
        data-arrivee-douce={arriveeDouce ? '' : undefined}
        onClick={handleTap}
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'var(--color-bg, #080809)',
          color: 'var(--color-text-focus, #fff)',
          fontFamily: 'var(--font-primary)',
          opacity: transitioning ? 0 : 1,
          filter: transitioning ? 'blur(10px)' : 'blur(0px)',
          transition: `opacity 350ms ${EASE.inOut}, filter 350ms ${EASE.inOut}`,
          cursor: screen === 'navigation' ? 'default' : 'pointer',
        }}
      >
        <ExitButton onExit={handleExit} />
        <ProgressDots count={SCREENS.length} current={screenIndex} />

        {screen === 'navigation' && <ScreenNavigation onUnlock={handleUnlockNavigation} />}
        {screen === 'headphones' && <ScreenHeadphones onUnlock={handleUnlockNavigation} fadeOutRef={headphonesFadeRef} />}
        {screen === 'settings'   && <ScreenSettings onPrev={goPrev} onNext={goNextFromSettings} />}
        {screen === 'outro'      && <ScreenOutro />}

        {screen !== 'navigation' && screen !== 'settings' && screen !== 'outro' && (
          <NextHint visible={canAdvance} label='continuer' />
        )}
      </div>
    </>
  )
}

export default TutorialPage