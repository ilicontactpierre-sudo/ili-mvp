import { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback } from 'react'
import './StoryReader.css'
import { renderMarkdown } from '../utils/renderMarkdown'
import { applyEmojiMode } from '../utils/emojiDict.jsx'
import { getVfxClass } from './admin/constants'
import hapticEngine from '../engine/HapticEngine'
import VfxOverlay from './VfxOverlay'
import GlitchLayer from './vfx/GlitchLayer'
import { NarrativeMemoryContext } from '../utils/inlineFunctions'
import { useIsLightTheme } from '../utils/theme.js'
import { isMoinsEffets } from '../utils/moinsEffets.js'
import { getActiveAmbiances } from '../utils/ambianceTracks.js'
import { displayScale, parseTranslateY, settledRect } from './vfx/frame.js'

// Calque derrière le texte (étape 1 des effets) : plein lecteur, ne capte aucun toucher.
const VFX_BACKDROP_STYLE = { position: 'absolute', inset: 0, pointerEvents: 'none' }

// ── Flash plein écran ──
const FLASH_SPEED = { lent: 2000, moyen: 1000, rapide: 400 }

// ── Courbes bézier pour les transitions de segment pause ──
const TRANSITION_EASINGS = {
  'ease-in-out': 'cubic-bezier(0.4, 0, 0.2, 1)',
  'ease-in':     'cubic-bezier(0.4, 0, 1, 1)',
  'ease-out':    'cubic-bezier(0, 0, 0.2, 1)',
  's-curve':     'cubic-bezier(0.87, 0, 0.13, 1)',
  'spring':      'cubic-bezier(0.34, 1.56, 0.64, 1)',
}

function getFlashColor(color, isDark) {
  // Si la couleur est blanche et qu'on est en mode clair → on remplace par noir
  const isWhite = color && color.toLowerCase().includes('255, 255, 255')
  if (isWhite && !isDark) return 'rgba(0, 0, 0, 0.12)'
  return color
}

// ── Typewriter : délais par mode ──
const TW_DELAY = { lent: 80, normal: 45, rapide: 20 }

// ── Erased : ratio de lettres effacées par mode ──
const ERASED_RATIO = { faible: 0.2, normal: 0.4, intense: 0.65 }
// ── Dialogue : détection auto + override manuel ──
const DIALOGUE_START_RE = /^[—-]\s?\S/
const DIALOGUE_SENTENCE_END_RE = /[.!?…]["'»)]?\s*$/
function computeDialogueFlags(segs) {
  const results = []
  let prevOpen = false
  let prevWasDialogue = false
  let groupCounter = -1
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i]
    const t = (seg?.text || '').trim()
    const override = seg?.dialogueOverride
    let isDialogue = false
    let connectsUp = false
    if (override === 'off') {
      isDialogue = false
    } else if (override === 'start') {
      isDialogue = true
      connectsUp = false
    } else if (override === 'continue') {
      isDialogue = true
      connectsUp = prevWasDialogue
    } else {
      const startsDash = DIALOGUE_START_RE.test(t)
      if (startsDash) {
        isDialogue = true
        connectsUp = false
      } else if (prevOpen) {
        isDialogue = true
        connectsUp = true
      }
    }
    const endsClosed = isDialogue && DIALOGUE_SENTENCE_END_RE.test(t)
    // Un nouveau bloc de dialogue démarre quand ce n'est pas une continuité
    if (isDialogue && !connectsUp) groupCounter++
    const groupId = isDialogue ? groupCounter : null
    results.push({ show: isDialogue, connectsUp, groupId })
    prevOpen = isDialogue && !endsClosed
    prevWasDialogue = isDialogue
  }
  return results.map((r, i) => ({
    ...r,
    connectsDown: i + 1 < results.length ? results[i + 1].connectsUp : false,
  }))
}

// ── Static : groupes de caractères par largeur visuelle similaire ──
const STATIC_CHAR_GROUPS = {
  narrow:  Array.from('ilI1j!|.:,;'),
  medium:  Array.from('acemnorsuvxz023456789'),
  wide:    Array.from('ABCDEFGHJKLMNOPQRSTUVXYZ&%'),
}
// Choisit un caractère de remplacement de largeur similaire à l'original
function getSimilarChar(original) {
  const narrow = 'ilI1j!|.:,;'
  const wide   = 'ABCDEFGHJKLMNOPQRSTUVXYZ&%'
  if (narrow.includes(original)) {
    const g = STATIC_CHAR_GROUPS.narrow
    return g[Math.floor(Math.random() * g.length)]
  } else if (wide.includes(original)) {
    const g = STATIC_CHAR_GROUPS.wide
    return g[Math.floor(Math.random() * g.length)]
  } else {
    const g = STATIC_CHAR_GROUPS.medium
    return g[Math.floor(Math.random() * g.length)]
  }
}
const STATIC_INTERVALS = { } // stocke les intervals actifs par segment

function renderStatic(text, containerId) {
  // Nettoyer l'interval précédent si existe
  if (STATIC_INTERVALS[containerId]) {
    clearInterval(STATIC_INTERVALS[containerId])
    delete STATIC_INTERVALS[containerId]
  }
  // Rendre chaque lettre dans un span avec data-original
  return Array.from(text).map((char, i) => (
    <span
      key={i}
      className="vfx-static-letter"
      data-original={char}
      data-index={i}
    >
      {char}
    </span>
  ))
}

function renderErased(text, mode) {
  const ratio = ERASED_RATIO[mode] ?? 0.4
  const letters = Array.from(text)
  // Seed pseudo-aléatoire basé sur le texte pour que ce soit stable entre renders
  let seed = text.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) & 0xffffffff
    return (seed >>> 0) / 0xffffffff
  }
  return letters.map((char, i) => {
    const isSpace = char === ' '
    const hide = !isSpace && rand() < ratio
    return hide
      ? <span key={i} className="vfx-er-hidden">{char}</span>
      : <span key={i}>{char}</span>
  })
}

function renderTypewriter(text, mode) {
  const delay = TW_DELAY[mode] ?? 45
  const letters = Array.from(text)
  const lastDelay = (letters.length - 1) * delay
  return [
    ...letters.map((char, i) => (
      <span
        key={i}
        className="vfx-tw-letter"
        style={{ animationDelay: `${i * delay}ms` }}
      >
        {char}
      </span>
    )),
    <span
      key="cursor"
      className="vfx-tw-cursor"
      style={{ animationDelay: `${lastDelay}ms` }}
    >
      ▋
    </span>
  ]
}
// ── Bionic Reading : met en gras les N premières lettres de chaque mot ──
function applyBionicReading(text) {
  if (!text) return null
  // Découpe sur les espaces en préservant les séparateurs
  const tokens = text.split(/(\s+)/)
  return tokens.map((token, i) => {
    // Les espaces et tokens vides passent tels quels
    if (/^\s*$/.test(token)) return token
    // Ponctuation seule : pas de mise en gras
    if (/^[^\wÀ-ÿ]+$/.test(token)) return token
    const len = token.length
    let boldCount
    if (len <= 3)       boldCount = 1
    else if (len <= 6)  boldCount = 2
    else if (len <= 9)  boldCount = 3
    else                boldCount = Math.round(len * 0.45)
    const boldPart  = token.slice(0, boldCount)
    const normalPart = token.slice(boldCount)
    return (
      <span key={i}>
        <strong style={{ fontWeight: 800 }}>{boldPart}</strong>
        <span style={{ fontWeight: 400, opacity: 0.82 }}>{normalPart}</span>
      </span>
    )
  })
}

// vfxFramed : lecteur dans le panneau partagé de l'admin (effets cantonnés au panneau).
function StoryReader({ storyId, storyData, currentIndex = 0, jumpPhase = 'idle', viewportHeight, vfxFramed = false }) {
  const segments = storyData ? (storyData.segments || []) : []
  const [loadedStory, setLoadedStory] = useState(null)

  // ── Mémoire narrative (sessionStorage isolé par histoire) ──────────────────
  // Chaque histoire a son propre namespace : ili_mem_{storyId}_{clé}
  // Réinitialisé à chaque nouvelle lecture (nouveau mount du composant).
  const storyId_ = storyId || storyData?.id || 'default'
  const memoryRef = useRef({})
  const narrativeMemory = useMemo(() => ({
    read: (key, def) => {
      // 1. Chercher dans le state en mémoire (le plus à jour)
      if (memoryRef.current[key] !== undefined) return memoryRef.current[key]
      // 2. Fallback sessionStorage (survit aux re-renders)
      try {
        const val = sessionStorage.getItem(`ili_mem_${storyId_}_${key}`)
        if (val !== null) return val
      } catch {}
      return def
    },
    write: (key, val) => {
      memoryRef.current[key] = val
      try { sessionStorage.setItem(`ili_mem_${storyId_}_${key}`, val) } catch {}
    },
  }), [storyId_])
  // ── Progression verticale ──
  const [showProgress, setShowProgress] = useState(() => {
    try { return localStorage.getItem('ili_show_progress') !== 'false' } catch { return true }
  })
  const [themeKey, setThemeKey] = useState(0)
  // Barre de progression : couleur du texte du thème (elle était blanche, donc invisible en thème clair)
  const isLightTheme = useIsLightTheme()
  // ── Lire les options DYS depuis window (mis à jour par ReaderSettings) ──
  const [dys1, setDys1] = useState(() => {
    try { return localStorage.getItem('ili_dys1') === 'true' } catch { return false }
  })
  const [dys2, setDys2] = useState(() => {
    try { return localStorage.getItem('ili_dys2') === 'true' } catch { return false }
  })
  const [emojiMode, setEmojiMode] = useState(() => {
    try { return localStorage.getItem('ili_emoji') === 'true' } catch { return false }
  })

  // ── Écouter les changements de settings en temps réel ─────────────────────
// ReaderSettings émet 'ili:settings' à chaque changement — propagation immédiate.
useEffect(() => {
  const handler = (e) => {
    const { type, dys1: d1, dys2: d2, emojiMode: em, showProgress: sp } = e.detail ?? {}
    if (type === 'reading') {
      if (d1 !== undefined) setDys1(d1)
      if (d2 !== undefined) setDys2(d2)
      if (em !== undefined) setEmojiMode(em)
      if (sp !== undefined) setShowProgress(sp)
    }
    if (type === 'theme') {
      setThemeKey(k => k + 1)
    }
  }
  window.addEventListener('ili:settings', handler)
  return () => window.removeEventListener('ili:settings', handler)
}, [])

  // Écouter les changements de DYS + progression en temps réel (via polling léger)
  const rawSegments = storyData ? segments : loadedStory ? loadedStory.segments || [] : segments

  const normalizeSegment = (segment, index) => {
    if (segment && typeof segment.text === 'string') return segment
    if (segment && typeof segment === 'object') {
      const numericKeys = Object.keys(segment).filter((key) => String(Number(key)) === key)
      if (numericKeys.length) {
        const text = numericKeys.sort((a, b) => Number(a) - Number(b)).map((key) => segment[key]).join('')
        return { id: segment.id ?? index, text, audioEvents: segment.audioEvents || [], ...segment }
      }
    }
    return { id: segment?.id ?? index, text: '', audioEvents: segment?.audioEvents || [], ...segment }
  }

  const finalSegments = useMemo(
    () => rawSegments.map(normalizeSegment),
    [rawSegments]
  )
  const dialogueFlags = useMemo(
    () => computeDialogueFlags(finalSegments),
    [finalSegments]
  )
  // ── Opacité du trait de dialogue : plein pour le segment focus,
  // dégradé pour le reste du même bloc de dialogue, très estompé sinon.
  const dialogueBarOpacity = useMemo(() => {
    const focused = dialogueFlags[currentIndex]
    const focusedGroupId = focused?.show ? focused.groupId : null
    return finalSegments.map((_, i) => {
      const flag = dialogueFlags[i]
      if (!flag?.show) return null
      if (focusedGroupId !== null && flag.groupId === focusedGroupId) {
        const dist = Math.abs(i - currentIndex)
        if (dist === 0) return 1
        if (dist === 1) return 1
        if (dist === 2) return 0.75
        return 0.5
      }
      // Dialogue différent du bloc actif : très estompé,
      // sauf le tout prochain segment qui reçoit un léger indice visuel.
      if (i === currentIndex + 1) return 0.3
      return 0.10
    })
  }, [dialogueFlags, currentIndex, finalSegments])

  // ── Quel chapitre est pertinent pour l'affichage ? ──
  // "focused" : le segment actif est lui-même un chapitre
  // "sticky"  : le segment actif est exactement chapterIndex + 1
  // "gone"    : chapterIndex + 2 ou au-delà → on n'affiche plus rien
  let chapterSegment = null
  let chapterMode = 'gone' // 'focused' | 'sticky' | 'gone'

  if (finalSegments[currentIndex]?.isChapter) {
    chapterSegment = finalSegments[currentIndex]
    chapterMode = 'focused'
  } else if (finalSegments[currentIndex - 1]?.isChapter) {
    chapterSegment = finalSegments[currentIndex - 1]
    chapterMode = 'sticky'
  }

    // ── Calcul des segments cachés ──
  const hiddenFromView = new Set()
  const currentIsPause = finalSegments[currentIndex]?.pause > 0
  // Pause active → écran vide, rien d'autre ne doit être visible (ni les
  // segments précédents ni les suivants, contrairement au comportement normal)
  if (currentIsPause) {
    for (let i = 0; i < finalSegments.length; i++) {
      if (i !== currentIndex) hiddenFromView.add(i)
    }
  } else if (chapterMode === 'focused') {
    for (let i = 0; i < finalSegments.length; i++) {
      if (i !== currentIndex) hiddenFromView.add(i)
    }
  } else {
    let currentLeaderIndex = -1
    for (let i = currentIndex; i >= 0; i--) {
      if (finalSegments[i]?.isLeader) { currentLeaderIndex = i; break }
    }
    if (currentLeaderIndex > 0) {
      for (let i = 0; i < currentLeaderIndex; i++) hiddenFromView.add(i)
    }
    // Trouver le finisher de la séquence courante (le segment juste avant le prochain Leader)
    // Il faut masquer tout ce qui est après ce finisher, quel que soit le segment actif
    let sequenceFinisherIndex = -1
    for (let i = currentLeaderIndex !== -1 ? currentLeaderIndex : 0; i < finalSegments.length - 1; i++) {
      if (finalSegments[i + 1]?.isLeader === true) {
        sequenceFinisherIndex = i
        break
      }
    }
    if (sequenceFinisherIndex !== -1) {
      for (let i = sequenceFinisherIndex + 1; i < finalSegments.length; i++) hiddenFromView.add(i)
    }
  }

  // ── Haptique ──
  useEffect(() => {
    if (!storyData?.vfxTracks) { hapticEngine.stop(); return }
    const activeHapticPattern = storyData.vfxTracks
      .filter(t => t.hapticPattern)
      .find(t => {
        const segs = storyData.segments || []
        const si = segs.findIndex(s => s.id === t.startSegmentId || s._id === t.startSegmentId)
        const ei = segs.findIndex(s => s.id === t.endSegmentId   || s._id === t.endSegmentId)
        const end = ei !== -1 ? ei : si
        return si <= currentIndex && currentIndex <= end
      })
    if (activeHapticPattern) hapticEngine.play(activeHapticPattern.hapticPattern)
    else hapticEngine.stop()
    return () => { hapticEngine.stop() }
  }, [currentIndex, storyData])

  const segmentRefs = useRef([])
  const trackRef = useRef(null)
  const chapterFloatRef = useRef(null)
  const introAppliedRef = useRef(false)
  const prevChapterModeRef = useRef(null)
  useEffect(() => {
    const prev = prevChapterModeRef.current
    prevChapterModeRef.current = chapterMode
    if (prev === 'focused' && chapterMode === 'sticky') {
      if (chapterFloatRef.current) {
        chapterFloatRef.current.classList.remove('story-reader__chapter-float--intro')
      }
      // Masquer immédiatement via CSS variable (pas de flash possible)
      if (trackRef.current) {
        trackRef.current.style.setProperty('--track-opacity', '0')
        trackRef.current.style.setProperty('transition', 'none')
        setTimeout(() => {
          if (trackRef.current) {
            trackRef.current.style.removeProperty('transition')
            trackRef.current.style.setProperty('--track-opacity', '1')
          }
        }, 300)
      }
    }
  }, [chapterMode])

  useEffect(() => {
    if (introAppliedRef.current || finalSegments.length === 0) return
    introAppliedRef.current = true
    const isChapterFirst = finalSegments[0]?.isChapter === true
    if (isChapterFirst && chapterFloatRef.current) {
      chapterFloatRef.current.classList.add('story-reader__chapter-float--intro')
    } else if (!isChapterFirst && trackRef.current) {
      trackRef.current.classList.add('story-reader__track--intro')
    }
  }, [finalSegments])
  const [translateY, setTranslateY] = useState(0)
  const prevIndexRef = useRef(currentIndex)

  // ── Static : animation des lettres parasitées ──
  const staticIntervalRef = useRef(null)

  useEffect(() => {
    // Nettoyer l'interval précédent
    if (staticIntervalRef.current) {
      clearInterval(staticIntervalRef.current)
      staticIntervalRef.current = null
    }

    const staticTrack = storyData?.vfxTracks?.find(t => {
      if (t.type !== 'static') return false
      const segs = storyData.segments || []
      const si = segs.findIndex(s => s.id === t.startSegmentId || s._id === t.startSegmentId)
      const ei = segs.findIndex(s => s.id === t.endSegmentId   || s._id === t.endSegmentId)
      const te = ei !== -1 ? ei : si
      return si <= currentIndex && currentIndex <= te
    })

    if (!staticTrack) return

    // Fréquence d'animation selon mode (ms entre chaque perturbation)
    const TICK = 80

    staticIntervalRef.current = setInterval(() => {
      if (isMoinsEffets()) return // « Moins d'effets » : pas de parasites
      const focusedNode = segmentRefs.current[currentIndex]
      if (!focusedNode) return
      const letters = focusedNode.querySelectorAll('.vfx-static-letter')
      if (!letters.length) return

      const count = letters.length

      // Nombre de lettres à perturber simultanément — très réduit
      const nbGlitch  = 1
      const nbFlicker = 1

      // ── Glitch : remplacer temporairement par un caractère aléatoire ──
      for (let i = 0; i < nbGlitch; i++) {
        const idx = Math.floor(Math.random() * count)
        const span = letters[idx]
        const original = span.dataset.original
        if (!original || original === ' ' || original === '\n') continue

        const replacement = getSimilarChar(original)
        span.textContent = replacement
        span.style.opacity = '0.7'

        // Restaurer après un délai très court
        setTimeout(() => {
          if (span) {
            span.textContent = original
            span.style.opacity = ''
          }
        }, 40 + Math.random() * 80)
      }

      // ── Flicker : faire clignoter brièvement une lettre ──
      for (let i = 0; i < nbFlicker; i++) {
        const idx = Math.floor(Math.random() * count)
        const span = letters[idx]
        const original = span.dataset.original
        if (!original || original === ' ') continue

        span.style.opacity = '0'
        setTimeout(() => {
          if (span) span.style.opacity = ''
        }, 30 + Math.random() * 60)
      }

    }, TICK)

    return () => {
      if (staticIntervalRef.current) {
        clearInterval(staticIntervalRef.current)
        staticIntervalRef.current = null
      }
      // Restaurer toutes les lettres au nettoyage
      const focusedNode = segmentRefs.current[currentIndex]
      if (focusedNode) {
        focusedNode.querySelectorAll('.vfx-static-letter').forEach(span => {
          span.textContent = span.dataset.original || span.textContent
          span.style.opacity = ''
        })
      }
    }
  }, [currentIndex, storyData])

  // ── Ambiances actives (fog, rain, snow, etc.) ──
  // Toutes sont calculées (utils/ambianceTracks.js) ; une seule est jouée, la
  // première, comme avant (deux ambiances à la fois : décision encore ouverte).
  const activeAmbiances = getActiveAmbiances(storyData, currentIndex)
  const activeAmbianceTrack = activeAmbiances[0] ?? null

  // ── Effets : calque derrière le texte, et cadre du texte lu (étape 1, 30/11/2026) ──
  // Le calque arrière est une zone vide au début de <main> : ce qui s'y peint passe
  // sous le texte (le lecteur est transparent). Le cadre est celui du texte lu à sa
  // place FINALE : le défilement en cours (transition du fil) est rattrapé.
  const [vfxBackdropHost, setVfxBackdropHost] = useState(null)
  const getVfxFocusRect = useCallback(() => {
    if (chapterMode === 'focused') {
      const el = chapterFloatRef.current?.querySelector('.story-reader__chapter-float-text')
      const r = el?.getBoundingClientRect()
      return r && r.width && r.height ? r : null
    }
    const inner = segmentRefs.current[currentIndex]?.querySelector('.story-reader__segment-inner')
    const track = trackRef.current
    if (!inner || !track) return null
    const r = inner.getBoundingClientRect()
    if (!r.width || !r.height) return null
    const currentY = parseTranslateY(getComputedStyle(track).transform)
    return settledRect(r, currentY, translateY, displayScale(r.width, inner.offsetWidth))
  }, [chapterMode, currentIndex, translateY])
  // Étape 3 (brouillard) : le même cadre, à sa position ACTUELLE (pendant le défilement).
  const getVfxFocusLiveRect = useCallback(() => {
    const el = chapterMode === 'focused'
      ? chapterFloatRef.current?.querySelector('.story-reader__chapter-float-text')
      : segmentRefs.current[currentIndex]?.querySelector('.story-reader__segment-inner')
    const r = el?.getBoundingClientRect()
    return r && r.width && r.height ? r : null
  }, [chapterMode, currentIndex])
  // Étape 4 (sous-marin) : l'élément du texte lu (la phrase qui ondule).
  const getVfxFocusElement = useCallback(() => (
    chapterMode === 'focused'
      ? chapterFloatRef.current?.querySelector('.story-reader__chapter-float-text') ?? null
      : segmentRefs.current[currentIndex]?.querySelector('.story-reader__segment-inner') ?? null
  ), [chapterMode, currentIndex])
  const vfxFocusSegment = finalSegments[currentIndex]
  const vfxFocus = useMemo(() => ({
    index: currentIndex,
    segmentId: vfxFocusSegment?.id ?? null,
    textLength: vfxFocusSegment?.text?.length ?? 0,
    getRect: getVfxFocusRect,
    getLiveRect: getVfxFocusLiveRect,
    getElement: getVfxFocusElement,
  }), [currentIndex, vfxFocusSegment, getVfxFocusRect, getVfxFocusLiveRect, getVfxFocusElement])

  // ── Overlay flash plein écran + transitions de segment pause ──
  const flashOverlayRef = useRef(null)
  useEffect(() => {
    const overlay = flashOverlayRef.current
    if (!overlay) return
    // Priorité 1 : transition de segment pause
    const currentSeg = finalSegments[currentIndex]
    if (currentSeg?.pause && currentSeg?.transition) {
      const tr = currentSeg.transition
      const color = tr.color ?? '#000000'
      const easing = TRANSITION_EASINGS[tr.easing] ?? TRANSITION_EASINGS['ease-in-out']
      const fadeIn  = tr.fadeInDuration  ?? 400
      const hold    = tr.holdDuration    ?? 0
      const fadeOut = tr.fadeOutDuration ?? 400
      overlay.style.display = 'block'
      overlay.style.backgroundColor = color
      overlay.style.opacity = '0'
      let t1, t2
      requestAnimationFrame(() => {
        overlay.style.transition = `opacity ${fadeIn}ms ${easing}`
        overlay.style.opacity = tr.type === 'veil' ? '0.55' : '1'
        t1 = setTimeout(() => {
          overlay.style.transition = `opacity ${fadeOut}ms ${easing}`
          overlay.style.opacity = '0'
          t2 = setTimeout(() => {
            if (overlay.style.opacity === '0') overlay.style.display = 'none'
          }, fadeOut + 50)
        }, fadeIn + hold)
      })
      return () => { clearTimeout(t1); clearTimeout(t2) }
    }

    // Priorité 2 : flash VFX track
    const flashTrack = storyData?.vfxTracks?.find(t => {
      if (t.type !== 'flash') return false
      const segs = storyData.segments || []
      const si = segs.findIndex(s => s.id === t.startSegmentId || s._id === t.startSegmentId)
      const ei = segs.findIndex(s => s.id === t.endSegmentId   || s._id === t.endSegmentId)
      const te = ei !== -1 ? ei : si
      return si <= currentIndex && currentIndex <= te
    })
    if (flashTrack) {
      const isDark = (() => {
        try { return JSON.parse(localStorage.getItem('ili_theme') || '{}').isDark !== false } catch { return true }
      })()
      const color = getFlashColor(flashTrack.color, isDark)
      const duration = FLASH_SPEED[flashTrack.mode] ?? 1000
      overlay.classList.add('vfx-flash-overlay') // active l'animation CSS en boucle, seulement pour ce cas
      overlay.style.setProperty('--flash-color', color)
      overlay.style.setProperty('--flash-duration', `${duration}ms`)
      overlay.style.transition = 'opacity 400ms ease-in'
      overlay.style.opacity = '1'
      overlay.style.display = 'block'
    } else {
      overlay.classList.remove('vfx-flash-overlay') // désactive l'animation CSS en boucle dès qu'on n'en a plus besoin
      overlay.style.transition = 'opacity 900ms ease-out'
      overlay.style.opacity = '0'
      setTimeout(() => {
        if (overlay.style.opacity === '0') overlay.style.display = 'none'
      }, 900)
    }
  }, [currentIndex, storyData, finalSegments])
  
      // Hauteur réservée pour le spacer (sticky ou focused → même hauteur)
  const STICKY_HEIGHT = 56 // px — doit correspondre au padding du sticky dans le CSS

  useLayoutEffect(() => {
    function computeTranslate() {
      if (chapterMode === 'focused') { setTranslateY(0); return }

      const focusedNode = segmentRefs.current[currentIndex]
      if (!focusedNode) return

      const vh = viewportHeight || window.innerHeight
      const reservedH = chapterMode !== 'gone' ? STICKY_HEIGHT : 0
      const availableH = vh - reservedH
      const PADDING = 32

      // ── Trouver leader et finisher de la séquence courante ──
      let leaderIndex = -1
      for (let i = currentIndex; i >= 0; i--) {
        if (finalSegments[i]?.isLeader) { leaderIndex = i; break }
      }
      let finisherIndex = finalSegments.length - 1
      if (leaderIndex !== -1) {
        for (let i = leaderIndex + 1; i < finalSegments.length; i++) {
          if (finalSegments[i]?.isLeader) { finisherIndex = i - 1; break }
        }
      }

      // ── t : progression normalisée dans la séquence (0=leader, 1=finisher) ──
      const sequenceLength = leaderIndex !== -1 ? finisherIndex - leaderIndex : 0
      const t = (leaderIndex !== -1 && sequenceLength > 0)
        ? Math.max(0, Math.min(1, (currentIndex - leaderIndex) / sequenceLength))
        : 0

      // ── Ancre cible dans l'écran : varie linéairement de haut-centre à bas-centre ──
      // t=0 (leader)   → ancre à 22% de l'écran disponible
      // t=0.5 (milieu) → ancre à 38% (centre-haut)
      // t=1 (finisher) → ancre à 62%
      // Séquence d'1 seul segment : toujours à 30%
      let targetFraction
      if (leaderIndex === -1 || sequenceLength === 0) {
        targetFraction = 0.25
      } else {
        // Ease-in-out douce
        const eased = t < 0.5
          ? 2 * t * t
          : 1 - Math.pow(-2 * t + 2, 2) / 2
        // Leader à 14%, centre à ~30%, finisher à 48%
        targetFraction = 0.14 + eased * 0.34
      }

      const targetY = reservedH + availableH * targetFraction

      // ── Calcul du translateY en coordonnées DOM (pas d'écran) ──
      // On travaille avec offsetTop depuis le haut du track, ce qui est stable
      // indépendamment de l'état de la transition CSS en cours.
      // L'offsetTop du leaderNode sert d'origine locale pour neutraliser
      // les segments masqués qui précèdent la séquence.
      // ── translateY = position cible - position naturelle du point d'ancrage ──
      // Position naturelle = offsetTop du segment dans le track (DOM pur, sans transform)
      // + fraction de sa hauteur pour le point d'ancrage dans le segment
      const anchorOffsetInSegment = focusedNode.offsetHeight * 0.35
      const focusedNaturalY = focusedNode.offsetTop + anchorOffsetInSegment

      // targetY est exprimé en coordonnées écran (depuis le haut du viewport).
      // focusedNaturalY est en coordonnées DOM (depuis le haut du track, sans transform).
      // Le track commence à y=reservedH dans le viewport quand translateY=0.
      // Donc : screenY_du_point = reservedH + focusedNaturalY + translateY
      // On veut : reservedH + focusedNaturalY + translateY = targetY
      // Donc : translateY = targetY - reservedH - focusedNaturalY
      let nextTranslateY = targetY - reservedH - focusedNaturalY

      // ── Clamp : le segment focusé reste dans la zone lisible ──
      const minTranslateY = reservedH + PADDING - focusedNode.offsetTop
      const maxTranslateY = vh - PADDING - focusedNode.offsetTop - focusedNode.offsetHeight
      if (minTranslateY <= maxTranslateY) {
        nextTranslateY = Math.max(minTranslateY, Math.min(maxTranslateY, nextTranslateY))
      }

      setTranslateY(nextTranslateY)
    }

    const rafId = requestAnimationFrame(computeTranslate)
    window.addEventListener('resize', computeTranslate)
    const observer = new MutationObserver(() => {
      requestAnimationFrame(computeTranslate)
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    })
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', computeTranslate)
      observer.disconnect()
    }
  }, [finalSegments, currentIndex, chapterMode, viewportHeight])

    return (
    <NarrativeMemoryContext.Provider value={narrativeMemory}>
    <>
    <VfxOverlay
      activeType={activeAmbianceTrack?.type ?? null}
      activeMode={activeAmbianceTrack?.mode ?? null}
      isDark={true}
      focus={vfxFocus}
      backdropHost={vfxBackdropHost}
      ambiances={activeAmbiances}
      framed={vfxFramed}
    />
    {showProgress && finalSegments.length > 0 && (
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '4px',
          height: '100vh',
          zIndex: 200,
          pointerEvents: 'none',
          backgroundColor: 'color-mix(in srgb, var(--color-text-focus) 7%, transparent)',
        }}
      >
        {(() => {
          // Exclure les segments pause du calcul de progression
          const visibleSegments = finalSegments.filter(s => !s.pause)
          const visibleIndex = finalSegments
            .slice(0, currentIndex + 1)
            .filter(s => !s.pause).length - 1
          const progress = visibleSegments.length > 1
            ? Math.max(0.5, (visibleIndex / (visibleSegments.length - 1)) * 100)
            : 100
          return (
            <div
              style={{
                width: '100%',
                minHeight: '6px',
                height: `${progress}%`,
                backgroundColor: `color-mix(in srgb, var(--color-text-focus) ${isLightTheme ? 30 : 22}%, transparent)`,
                transition: 'height 400ms cubic-bezier(0.1, 0.0, 0.1, 1.0)',
              }}
            />
          )
        })()}
      </div>
    )}
    <div
        ref={flashOverlayRef}
        style={{
          display: 'none',
          position: 'fixed',
          inset: 0,
          zIndex: 9600,
          pointerEvents: 'none',
          backgroundColor: 'transparent',
        }}
      />

    <main
      className="story-reader"
      aria-live="polite"
      onWheel={(e) => {
        // Laisser passer le scroll si la cible est le segment focusé
        const focused = e.currentTarget.querySelector('.story-reader__segment--focus')
        if (focused && focused.contains(e.target)) return
        e.stopPropagation()
        e.preventDefault()
      }}
      onTouchMove={(e) => {
        const focused = e.currentTarget.querySelector('.story-reader__segment--focus')
        if (focused && focused.contains(e.target)) return
        e.stopPropagation()
      }}
      style={{
        filter: jumpPhase === 'out' ? 'blur(12px)' : 'blur(0px)',
        opacity: jumpPhase === 'out' ? 0 : 1,
        transition: jumpPhase === 'out'
          ? 'filter 200ms ease-in, opacity 300ms ease-in 200ms'
          : jumpPhase === 'in'
            ? 'opacity 350ms ease-out, filter 700ms ease-out 200ms'
            : 'none',
        fontFamily: dys2 ? "'Lexend', sans-serif" : undefined,
      }}
    >
      {/* ── CALQUE DES EFFETS DERRIÈRE LE TEXTE (vide tant qu'aucun effet ne s'y peint) ── */}
      <div ref={setVfxBackdropHost} className="vfx-backdrop" aria-hidden="true" style={VFX_BACKDROP_STYLE} />

      {/*
        ── CHAPITRE FLOTTANT ──
        Élément unique, position absolute, deux états CSS :
        - data-mode="focused" → centré, grand
        - data-mode="sticky"  → en haut, petit, avec trait
        La transition CSS anime le déplacement entre les deux états.
        Absent uniquement quand chapterMode === 'gone'.
      */}
      {chapterSegment && (
        <div
          ref={chapterFloatRef}
          className="story-reader__chapter-float"
          data-mode={chapterMode}
          key={chapterSegment.id}
        >
          <span className="story-reader__chapter-float-text">
            {renderMarkdown(chapterSegment.text, chapterSegment, dys1, {
              isFocused: chapterMode === 'focused',
              keyPrefix: `chapter_${chapterSegment.id}_`,
              emojiMode,
            })}
          </span>
          <div className="story-reader__chapter-float-line" />
        </div>
      )}

      {/*
        ── SPACER ──
        Réserve la hauteur du sticky en permanence tant qu'un chapitre
        est visible (focused ou sticky). Évite le saut d'ancrage au
        passage sticky → gone.
        Quand focused : le spacer est là mais le track est invisible.
        Quand sticky  : le spacer pousse le track sous le chapitre flottant.
        Quand gone    : le spacer disparaît progressivement.
      */}
      <div
        className="story-reader__chapter-spacer"
        data-mode={chapterMode}
      />

      {/* ── TRACK ── */}
      <div
        ref={trackRef}
        className={[
          'story-reader__track',
          chapterMode === 'focused' ? 'story-reader__track--hidden' : '',
        ].join(' ')}
        style={{
          '--track-translate-y': `${translateY}px`,
          transition: jumpPhase !== 'idle' ? 'none' : undefined,
        }}
      >
        {finalSegments.map((segment, index) => {
          const isFocused = index === currentIndex
          const isHidden = hiddenFromView.has(index)
          // Lookup centralisé — évite la répétition du find pour chaque type VFX
          const getActiveTrack = (type) => {
            if (!isFocused || !storyData?.vfxTracks) return null
            return storyData.vfxTracks.find(t => {
              if (t.type !== type) return false
              const segs = storyData.segments || []
              const si = segs.findIndex(s => s.id === t.startSegmentId || s._id === t.startSegmentId)
              const ei = segs.findIndex(s => s.id === t.endSegmentId   || s._id === t.endSegmentId)
              const te = ei !== -1 ? ei : si
              return si <= index && index <= te
            }) ?? null
          }
          const twTrack     = getActiveTrack('typewriter')
          const staticTrack = getActiveTrack('static')
          const erasedTrack = getActiveTrack('erased')
          const flashTrack  = getActiveTrack('flash')
          // Glitch (étape 6 bis) : calque des copies dans le segment lu (vfx/GlitchLayer.jsx)
          const glitchTrack = getActiveTrack('glitch')

          return (
            <p
              key={segment.id}
              ref={(node) => { segmentRefs.current[index] = node }}
              className={[
                'story-reader__segment',
                (segment.isChapter && chapterMode === 'sticky') ? 'story-reader__segment--chapter-in-track' : '',
                segment.pause ? 'story-reader__segment--pause' : '',
                isFocused
                  ? 'story-reader__segment--focus'
                  : isHidden
                    ? ''
                    : Math.abs(index - currentIndex) === 1
                      ? 'story-reader__segment--blur-near'
                      : Math.abs(index - currentIndex) === 2
                        ? 'story-reader__segment--blur-mid'
                        : 'story-reader__segment--blur',
                isHidden ? 'story-reader__segment--hidden' : '',
                ...(() => {
                  if (!isFocused || !storyData?.vfxTracks) return []
                  return storyData.vfxTracks
                    .filter(t => {
                      const si = (storyData.segments || []).findIndex(s => s.id === t.startSegmentId || s._id === t.startSegmentId)
                      const ei = (storyData.segments || []).findIndex(s => s.id === t.endSegmentId   || s._id === t.endSegmentId)
                      const te = ei !== -1 ? ei : si
                      return si <= index && index <= te
                    })
                    .map(t => getVfxClass(t))
                    .filter(Boolean)
                })(),
                dialogueFlags[index]?.show ? 'story-reader__segment--dialogue' : '',
                dialogueFlags[index]?.connectsUp ? 'story-reader__segment--dialogue-up' : '',
                dialogueFlags[index]?.connectsDown ? 'story-reader__segment--dialogue-down' : '',
              ].join(' ')}
              style={{
                fontFamily: segment.fontFamily || 'inherit',
                ...(segment.isChapter ? { textAlign: 'center' } : {}),
                ...(isHidden ? { pointerEvents: 'none' } : {}),
                ...(isFocused ? { touchAction: 'pan-y' } : {}),
                ...(flashTrack ? { '--vfx-flash-color': flashTrack.color } : {}),
                ...(dialogueBarOpacity[index] != null ? { '--dialogue-bar-opacity': dialogueBarOpacity[index] } : {}),
              }}
            >
              <span className="story-reader__segment-inner">
              {(() => {
                if (twTrack) return renderTypewriter(segment.text, twTrack.mode)
                if (staticTrack) return renderStatic(segment.text, `seg_${index}`)
                if (erasedTrack) return renderErased(segment.text, erasedTrack.mode)
                if (segment.breakAt != null && segment.breakAt > 0 && segment.breakAt < segment.text?.length) {
                  return (
                    <>
                      {renderMarkdown(segment.text.slice(0, segment.breakAt).trim(), segment, dys1, { isFocused, keyPrefix: `s${index}a_`, emojiMode })}
                      <br /><br />
                      {renderMarkdown(segment.text.slice(segment.breakAt).trim(), segment, dys1, { isFocused, keyPrefix: `s${index}b_`, emojiMode })}
                    </>
                  )
                }
                // Un seul appel sur le texte complet : renderMarkdown reconnaît les tags
                // même s'ils contiennent un \n interne, et gère lui-même la conversion
                // des \n restants en <br/> — jamais de découpe naïve avant analyse.
                return renderMarkdown(segment.text, segment, dys1, { isFocused, keyPrefix: `s${index}_t${themeKey}_`, emojiMode })
              })()}
              </span>
              {glitchTrack && <GlitchLayer key={`glitch_${segment.id}`} mode={glitchTrack.mode} />}
            </p>
          )
        })}
      </div>
    </main>
   </>
    </NarrativeMemoryContext.Provider>
  )
}
export default StoryReader