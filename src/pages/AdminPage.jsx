import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { flushSync } from 'react-dom'
import { segmentText } from '../utils/segmentAlgorithm'
import { Howl } from 'howler'
import UnifiedSegmentsTimeline from '../components/admin/UnifiedSegmentsTimeline'
import { INSPECTOR_WIDTH } from '../components/admin/SoundInspector'
import DraftManager from '../components/admin/DraftManager'
import StoryLoader from '../components/admin/StoryLoader'
import StoryPreviewModal from '../components/admin/StoryPreviewModal'
import StoryReader from '../components/StoryReader'
import StartScreen from '../components/StartScreen'
import AudioEngine from '../engine/AudioEngine'
import PublishPanel from '../components/admin/PublishPanel'
import DirectionStudio, { DirectionCard } from '../components/admin/DirectionStudio'
import OrchestrationPanel from '../components/admin/OrchestrationPanel'
import FormattingPanel from '../components/admin/FormattingPanel'
import GameModePanel from '../components/admin/GameModePanel'
import NewsletterPage from './NewsletterPage'
import AnalyticsDashboard from '../components/admin/AnalyticsDashboard'
import MenuManagerPage from '../components/admin/MenuManagerPage'
// ─────────────────────────────────────────────────────────────────────────────
// AUTO-GUÉRISON DES SOUNDTRACKS — fonction pure, réutilisée partout où des
// soundTracks entrent dans l'état (chargement de bibliothèque, chargement
// d'une histoire, restauration d'un snapshot). Un track n'est "cassé" que
// tant que son soundId n'a pas d'URL exploitable dans la bibliothèque au
// moment considéré — jamais de façon permanente : dès que l'URL existe
// (même découverte plus tard), il est automatiquement réparé.
// ─────────────────────────────────────────────────────────────────────────────
function healSoundTracksAgainstLibrary(tracks, soundLibrary) {
  if (!Array.isArray(tracks) || tracks.length === 0) return tracks
  const urlMap = {}
  soundLibrary.forEach(s => { if (s.id && s.url) urlMap[s.id] = s.url })
  let changed = false
  const healed = tracks.map(track => {
    const hasUrl = !!urlMap[track.soundId]
    if (hasUrl && (track.muted || track.broken)) {
      changed = true
      const { broken, ...rest } = track
      return { ...rest, muted: false }
    }
    if (!hasUrl && !track.broken) {
      changed = true
      return { ...track, muted: true, broken: true }
    }
    return track
  })
  return changed ? healed : tracks
}
// ── Composant SplitPreviewPane ────────────────────────────────────────────────
import { forwardRef, useImperativeHandle } from 'react'
import { reuseUnchanged } from '../utils/historyReuse'
import { loginErrorMessage } from '../utils/adminLogin.js'
import { newWorkBase, ensureWorksIndex, findWorkForSlug, rememberSlug } from '../utils/draftStore.js'

const SplitPreviewPane = forwardRef(function SplitPreviewPane({ storyData, soundLibrary = [], onClose, topOffset = 89, leftOffset = null }, ref) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isStarted, setIsStarted] = useState(false)
  const [isFinished, setIsFinished] = useState(false)
  const audioEngineRef = useRef(null)
  const ignoreUntilRef = useRef(0)

  const segments = storyData?.segments || []
  const lastIndex = Math.max(segments.length - 1, 0)

  // Réinitialiser quand les données changent (resync)
  const handleResync = () => {
    audioEngineRef.current?.stopAll()
    audioEngineRef.current = null
    setCurrentIndex(0)
    setIsStarted(false)
    setIsFinished(false)
  }

  useEffect(() => {
    return () => { audioEngineRef.current?.stopAll() }
  }, [])

  // Navigation
    const goNext = useCallback(() => {
    if (!isStarted || isFinished) return
    if (Date.now() < ignoreUntilRef.current) return
    setCurrentIndex(prev => {
      if (prev >= lastIndex) { setIsFinished(true); return prev }
      return prev + 1
    })
  }, [isStarted, isFinished, lastIndex])
  // Avance manuelle (clic, bouton →) — bloquée pendant une pause, contrairement
  // à l'avance automatique interne (déclenchée par le useEffect ci-dessous).
  const handleManualNext = useCallback(() => {
    if (segments[currentIndex]?.pause > 0) return
    goNext()
  }, [segments, currentIndex, goNext])
  // ── Auto-avance pour les segments "pause" — même comportement que le Player ──
  useEffect(() => {
    if (!isStarted || isFinished) return
    const seg = segments[currentIndex]
    if (!seg?.pause || seg.pause <= 0) return
    const t = setTimeout(() => { goNext() }, seg.pause)
    return () => clearTimeout(t)
  }, [currentIndex, isStarted, isFinished, segments, goNext])

  const goPrev = useCallback(() => {
    if (!isStarted) return
    if (Date.now() < ignoreUntilRef.current) return
    if (isFinished) { setIsFinished(false); return }
    setCurrentIndex(prev => Math.max(0, prev - 1))
  }, [isStarted, isFinished])

  // Sauter directement à un segment (démarre automatiquement si pas encore démarré)
  const pendingSegmentRef = useRef(null)
  const [isMuted, setIsMuted] = useState(false)
  const isMutedRef = useRef(false)
  const howlMapRef = useRef(null)
  // Recharge/complète la carte de sons Howl avec l'état actuel de l'histoire
  const syncHowlMap = useCallback(async () => {
    if (!howlMapRef.current) return
    const map = howlMapRef.current
    const usedIds = new Set((storyData?.soundTracks || []).map(t => t.soundId))
    const tasks = []
    usedIds.forEach(id => {
      const soundDef = soundLibrary.find(s => s.id === id)
      if (!soundDef?.url) return
      const existing = map.get(id)
      const existingSrc = existing ? (Array.isArray(existing._src) ? existing._src[0] : existing._src) : null
      if (existing && existingSrc === soundDef.url) return
      if (existing) { existing.stop(); existing.unload() }
      const howl = new Howl({ src: [soundDef.url], preload: true, loop: Boolean(soundDef.loop) })
      map.set(id, howl)
      tasks.push(new Promise(resolve => {
        howl.once('load', resolve)
        howl.once('loaderror', resolve)
        howl.load()
      }))
    })
    if (tasks.length > 0) await Promise.all(tasks)
  }, [storyData, soundLibrary])

  const goToSegment = useCallback(async (index) => {
    const clampedIdx = Math.max(0, Math.min(index, lastIndex))
    if (!isStarted) {
      pendingSegmentRef.current = clampedIdx
      return
    }
    await syncHowlMap()
    jumpToSegment(clampedIdx)
  }, [isStarted, lastIndex, syncHowlMap])
  // Exposer goToSegment via ref pour que AdminPage puisse l'appeler
  const goToSegmentRef = useRef(goToSegment)
  goToSegmentRef.current = goToSegment
  // Audio sur changement de segment
  useEffect(() => {
    if (!isStarted || !audioEngineRef.current) return
    console.log('[SplitPane] onSegmentChange index:', currentIndex)
    console.log('[SplitPane] soundTracks:', storyData?.soundTracks)
    audioEngineRef.current.onSegmentChange(currentIndex, storyData?.soundTracks || [], segments)
  }, [currentIndex, isStarted])
  useEffect(() => {
    if (isFinished) audioEngineRef.current?.stopAll(1500)
  }, [isFinished])
  // (nouveaux sons ajoutés, sons remplacés) avant un saut vers un segment.
  const jumpToSegment = (idx) => {
    if (!howlMapRef.current) return
    audioEngineRef.current?.stopAll()
    audioEngineRef.current = new AudioEngine(howlMapRef.current)
    audioEngineRef.current.setMasterVolume(isMutedRef.current ? 0 : (storyData?.masterVolume ?? 1.0))
    ignoreUntilRef.current = Date.now() + 600
    setCurrentIndex(idx)
    setIsStarted(true)
    setIsFinished(false)
    setTimeout(() => {
      audioEngineRef.current?.onSegmentChange(idx, storyData?.soundTracks || [], segments)
    }, 50)
  }

  // Démarrer
  const handleStart = (preloadedHowlMap) => {
    howlMapRef.current = preloadedHowlMap
    const startIdx = pendingSegmentRef.current ?? 0
    pendingSegmentRef.current = null
    jumpToSegment(startIdx)
  }

  const activeGameMode = segments[currentIndex]?.gameMode ?? null

  const handleScreenClick = (e) => {
    if (activeGameMode) return
    if (Date.now() < ignoreUntilRef.current) return
    if (e.target.closest('a, button, input, textarea, select, [role="button"]')) return
        if (isMuted) {
      setIsMuted(false)
      isMutedRef.current = false
      if (audioEngineRef.current) {
        audioEngineRef.current.setMasterVolume(storyData?.masterVolume ?? 1.0)
      }
    }
    handleManualNext()
  }

  const paneRef = useRef(null)

  useImperativeHandle(ref, () => ({
    goToSegment: (index) => goToSegmentRef.current(index),
  }))

  return (
    <div
      ref={paneRef}
      style={{
        width: '380px',
        flexShrink: 0,
        borderLeft: '1px solid #e0e0e0',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--color-bg, #fff)',
        position: 'fixed',
        top: `${topOffset}px`,
        ...(leftOffset !== null
          ? { left: `${leftOffset}px`, right: 'auto' }
          : { right: '0' }),
        height: `calc(100vh - ${topOffset}px)`,
        overflow: 'hidden',
        zIndex: 150,
        boxShadow: '-4px 0 20px rgba(0,0,0,0.12)',
      }}
    >
      {/* Header du panneau */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        padding: '8px 10px',
        backgroundColor: '#1a1a2e',
        color: '#fff',
        flexShrink: 0,
        borderBottom: '1px solid rgba(255,255,255,0.08)',
      }}>
        {/* Titre */}
        <span style={{
          fontSize: '0.72rem',
          fontWeight: 600,
          color: 'rgba(255,255,255,0.6)',
          flex: 1,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {storyData?.title || 'Aperçu'}
        </span>
        {/* Compteur segment */}
        {isStarted && (
          <span style={{
            fontSize: '0.7rem',
            color: 'rgba(255,255,255,0.45)',
            flexShrink: 0,
          }}>
            {isFinished ? '✓ Fin' : `${currentIndex + 1} / ${segments.length}`}
          </span>
        )}
        {/* Navigation ← → */}
        <button
          onClick={goPrev}
          disabled={!isStarted}
          title="Segment précédent (←)"
          style={{
            background: 'none', border: '1px solid rgba(255,255,255,0.15)',
            borderRadius: '4px', cursor: isStarted ? 'pointer' : 'not-allowed',
            color: isStarted ? '#fff' : 'rgba(255,255,255,0.25)',
            fontSize: '0.75rem', padding: '2px 7px', lineHeight: 1,
            transition: 'background 0.1s',
          }}
          onMouseEnter={e => { if (isStarted) e.currentTarget.style.background = 'rgba(255,255,255,0.1)' }}
          onMouseLeave={e => e.currentTarget.style.background = 'none'}
        >←</button>
        <button
          onClick={handleManualNext}
          disabled={!isStarted || isFinished}
          title="Segment suivant (→)"
          style={{
            background: 'none', border: '1px solid rgba(255,255,255,0.15)',
            borderRadius: '4px', cursor: (isStarted && !isFinished) ? 'pointer' : 'not-allowed',
            color: (isStarted && !isFinished) ? '#fff' : 'rgba(255,255,255,0.25)',
            fontSize: '0.75rem', padding: '2px 7px', lineHeight: 1,
            transition: 'background 0.1s',
          }}
          onMouseEnter={e => { if (isStarted && !isFinished) e.currentTarget.style.background = 'rgba(255,255,255,0.1)' }}
          onMouseLeave={e => e.currentTarget.style.background = 'none'}
        >→</button>
        {/* Mute */}
        <button
          onClick={() => {
            const next = !isMuted
            setIsMuted(next)
            isMutedRef.current = next
            if (audioEngineRef.current) {
              audioEngineRef.current.setMasterVolume(next ? 0 : (storyData?.masterVolume ?? 1.0))
            }
          }}
          title={isMuted ? 'Réactiver le son' : 'Couper le son'}
          style={{
            background: isMuted ? 'rgba(255,100,100,0.2)' : 'none',
            border: '1px solid rgba(255,255,255,0.15)',
            borderRadius: '4px', cursor: 'pointer',
            color: isMuted ? '#ff6b6b' : 'rgba(255,255,255,0.6)',
            fontSize: '0.72rem', padding: '2px 7px', lineHeight: 1,
            transition: 'all 0.1s',
          }}
        >{isMuted ? '🔇' : '🔊'}</button>
        {/* Resync */}
        <button
          onClick={handleResync}
          title="Resynchroniser depuis le début"
          style={{
            background: 'none', border: '1px solid rgba(255,255,255,0.15)',
            borderRadius: '4px', cursor: 'pointer',
            color: 'rgba(255,255,255,0.6)',
            fontSize: '0.72rem', padding: '2px 7px', lineHeight: 1,
            transition: 'background 0.1s',
          }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'}
          onMouseLeave={e => e.currentTarget.style.background = 'none'}
        >⟳</button>
        {/* Fermer le split */}
        <button
          onClick={onClose}
          title="Fermer le panneau aperçu"
          style={{
            background: 'none', border: 'none',
            cursor: 'pointer', color: 'rgba(255,255,255,0.45)',
            fontSize: '0.9rem', padding: '2px 4px', lineHeight: 1,
            transition: 'color 0.1s',
          }}
          onMouseEnter={e => e.currentTarget.style.color = '#fff'}
          onMouseLeave={e => e.currentTarget.style.color = 'rgba(255,255,255,0.45)'}
        >✕</button>
      </div>
      {/* Contenu du lecteur */}
      <div
        style={{
          flex: 1,
          overflow: 'hidden',
          position: 'relative',
          backgroundColor: 'var(--color-bg, #fff)',
          // Effets cantonnés au panneau (30/11/2026, demande de Pierre) : les éléments
          // « fixes » du lecteur (ambiances, flash, barre de progression) se placent
          // dans ce panneau au lieu de couvrir tout l'écran de l'admin.
          contain: 'paint',
        }}
        onClick={handleScreenClick}
      >
        {!isStarted && (
          <StartScreen
            title={storyData?.title || ''}
            author={storyData?.author || ''}
            soundsToPreload={(() => {
              const usedIds = new Set((storyData?.soundTracks || []).map(t => t.soundId))
              const sounds = soundLibrary
                .filter(s => usedIds.has(s.id) && s.url)
                .map(s => ({ id: s.id, url: s.url, loop: s.loop || false }))
              console.log('[SplitPane] soundsToPreload:', sounds)
              console.log('[SplitPane] soundLibrary total:', soundLibrary.length)
              console.log('[SplitPane] usedIds:', [...usedIds])
              return sounds
            })()}
            onStart={handleStart}
          />
        )}
        {isStarted && !isFinished && (
          <StoryReader
            key={`split-reader-${storyData?.id || 'draft'}`}
            storyData={storyData}
            currentIndex={currentIndex}
            viewportHeight={window.innerHeight}
            _debugLabel="split"
            vfxFramed
          />
        )}
        {isFinished && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            gap: '16px',
            color: '#666',
          }}>
            <span style={{ fontSize: '2rem' }}>✓</span>
            <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>Fin de l'histoire</span>
            <button
              onClick={handleResync}
              style={{
                padding: '8px 20px',
                backgroundColor: '#1a1a2e',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '0.85rem',
              }}
            >↩ Recommencer</button>
          </div>
        )}
      </div>
    </div>
  )
})

// ── Hook mobile ──────────────────────────────────────────────────────────────
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  return isMobile
}

// ── Composant carte segment pour mobile ───────────────────────────────────────
function MobileSoundPopup({ track, trackIndex, segments, soundTracks, onClose, onUpdate }) {
  const startIdx = segments.findIndex(s => s.id === track.startSegmentId || s._id === track.startSegmentId)
  const endIdx   = segments.findIndex(s => s.id === track.endSegmentId   || s._id === track.endSegmentId)
  const [local, setLocal] = useState({ ...track })

  const update = (field, value) => {
    const updated = { ...local, [field]: value }
    setLocal(updated)
    onUpdate(updated)
  }

  const Row = ({ label, children }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
      <span style={{ color: '#555', fontSize: '0.78rem', minWidth: '64px' }}>{label}</span>
      {children}
    </div>
  )

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.55)',
        zIndex: 2000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          backgroundColor: '#fff', borderRadius: '16px 16px 0 0',
          padding: '20px 16px 32px', width: '100%', maxWidth: '480px',
          boxShadow: '0 -4px 24px rgba(0,0,0,0.18)',
        }}
      >
        {/* Handle */}
        <div style={{ width: '36px', height: '4px', backgroundColor: '#ddd', borderRadius: '2px', margin: '0 auto 16px' }} />

        {/* Titre */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#17a2b8' }}>
              🔊 {local.soundId}
            </div>
            <div style={{ fontSize: '0.7rem', color: '#999', marginTop: '2px' }}>
              Seg. {startIdx + 1} → {endIdx >= 0 ? endIdx + 1 : startIdx + 1}
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#999' }}>✕</button>
        </div>

        {/* Volume */}
        <Row label="Volume">
          <input type="range" min="0" max="1" step="0.05"
            value={local.volume ?? 0.5}
            onChange={e => update('volume', parseFloat(e.target.value))}
            style={{ flex: 1, accentColor: '#17a2b8' }}
          />
          <span style={{ fontSize: '0.78rem', color: '#555', minWidth: '34px', textAlign: 'right' }}>
            {Math.round((local.volume ?? 0.5) * 100)}%
          </span>
        </Row>

        {/* Fade in */}
        <Row label="Fade in">
          <input type="range" min="0" max="3000" step="100"
            value={local.fadeIn ?? 0}
            onChange={e => update('fadeIn', parseInt(e.target.value))}
            style={{ flex: 1, accentColor: '#17a2b8' }}
          />
          <span style={{ fontSize: '0.78rem', color: '#555', minWidth: '34px', textAlign: 'right' }}>
            {((local.fadeIn ?? 0) / 1000).toFixed(1)}s
          </span>
        </Row>

        {/* Fade out */}
        <Row label="Fade out">
          <input type="range" min="0" max="3000" step="100"
            value={local.fadeOut ?? 0}
            onChange={e => update('fadeOut', parseInt(e.target.value))}
            style={{ flex: 1, accentColor: '#17a2b8' }}
          />
          <span style={{ fontSize: '0.78rem', color: '#555', minWidth: '34px', textAlign: 'right' }}>
            {((local.fadeOut ?? 0) / 1000).toFixed(1)}s
          </span>
        </Row>

        {/* Délai */}
        <Row label="Délai">
          <input type="range" min="0" max="5000" step="100"
            value={local.delay ?? 0}
            onChange={e => update('delay', parseInt(e.target.value))}
            style={{ flex: 1, accentColor: '#17a2b8' }}
          />
          <span style={{ fontSize: '0.78rem', color: '#555', minWidth: '34px', textAlign: 'right' }}>
            {((local.delay ?? 0) / 1000).toFixed(1)}s
          </span>
        </Row>

        {/* Étendue */}
        <Row label="Étendue">
          <button
            onClick={() => {
              if (endIdx <= startIdx) return
              const newEnd = segments[endIdx - 1]
              if (newEnd) update('endSegmentId', newEnd.id || newEnd._id)
            }}
            style={{ padding: '4px 12px', fontSize: '0.85rem', backgroundColor: '#f0f0f0', border: '1px solid #ddd', borderRadius: '4px', cursor: 'pointer' }}
          >−</button>
          <span style={{ flex: 1, textAlign: 'center', fontSize: '0.82rem', color: '#333' }}>
            Seg. {startIdx + 1} → {endIdx >= 0 ? endIdx + 1 : startIdx + 1}
          </span>
          <button
            onClick={() => {
              if (endIdx + 1 >= segments.length) return
              const newEnd = segments[endIdx + 1]
              if (newEnd) update('endSegmentId', newEnd.id || newEnd._id)
            }}
            style={{ padding: '4px 12px', fontSize: '0.85rem', backgroundColor: '#f0f0f0', border: '1px solid #ddd', borderRadius: '4px', cursor: 'pointer' }}
          >＋</button>
        </Row>

        <button
          onClick={onClose}
          style={{
            width: '100%', padding: '12px', marginTop: '8px',
            backgroundColor: '#17a2b8', color: '#fff',
            border: 'none', borderRadius: '8px', fontSize: '0.9rem',
            fontWeight: 600, cursor: 'pointer',
          }}
        >Fermer</button>
      </div>
    </div>
  )
}

function MobileSegmentCard({
  segment, index, segments, setSegments,
  soundTracks, setSoundTracks, vfxTracks, saveToHistory,
  collapsedChapters, onToggleChapter,
  onToggleIsLeader, onToggleIsChapter, onGameMode,
  isHidden,
}) {
  const [mobileEditing, setMobileEditing] = useState(false)
  const [openSoundIdx, setOpenSoundIdx]   = useState(null)
  const text = typeof segment === 'string' ? segment : (segment?.text || '')
  const [mobileText, setMobileText] = useState(text)

  useEffect(() => {
    if (!mobileEditing) setMobileText(typeof segment === 'string' ? segment : (segment?.text || ''))
  }, [segment, mobileEditing])

  const isChapter   = segment?.isChapter === true
  const isLeader    = segment?.isLeader === true
  const isCollapsed = collapsedChapters?.has(index)
  const hasGame     = !!segment?.gameMode

  const myTracks = soundTracks.filter(t => {
    const si = segments.findIndex(s => s.id === t.startSegmentId || s._id === t.startSegmentId)
    return si === index
  })

  const borderColor = isChapter ? '#8B5CF6' : isLeader ? '#F97316' : '#e0e0e0'
  const bgColor     = isChapter ? '#f5f3ff' : isLeader ? '#fff7ed' : (index % 2 === 0 ? '#fff' : '#fafafa')

  if (isHidden) return null

  const handleSoundUpdate = (updatedTrack) => {
    const updated = soundTracks.map(t => t.id === updatedTrack.id ? updatedTrack : t)
    setSoundTracks(updated)
    saveToHistory(segments, updated, vfxTracks)
  }

  return (
    <>
      <div style={{
        border: `1px solid ${borderColor}`,
        borderLeft: `3px solid ${borderColor}`,
        borderRadius: '8px',
        backgroundColor: bgColor,
        overflow: 'hidden',
        marginBottom: '2px',
      }}>
        {/* ── Barre supérieure ── */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '4px',
          padding: '5px 8px',
          borderBottom: '1px solid #f0f0f0',
          backgroundColor: isChapter ? '#ede9fe' : isLeader ? '#ffedd5' : '#f8f9fa',
          minHeight: '36px', flexWrap: 'wrap',
        }}>

          {/* Numéro — cliquable si chapitre pour collapse */}
          <span
            onClick={isChapter ? () => onToggleChapter(index) : undefined}
            style={{
              fontSize: '0.68rem', fontWeight: 700,
              color: isChapter ? '#8B5CF6' : '#999',
              minWidth: '22px', cursor: isChapter ? 'pointer' : 'default',
              userSelect: 'none', display: 'flex', alignItems: 'center', gap: '2px',
            }}
          >
            {isChapter && (
              <span style={{
                fontSize: '0.5rem', display: 'inline-block',
                transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s ease',
              }}>▼</span>
            )}
            {index + 1}
          </span>

          {/* ★ toggle chapitre */}
          <button
            onClick={() => onToggleIsChapter(index)}
            title={isChapter ? 'Retirer le statut chapitre' : 'Marquer comme chapitre'}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              fontSize: '0.82rem', padding: '2px 3px',
              color: isChapter ? '#8B5CF6' : 'rgba(0,0,0,0.22)',
              lineHeight: 1,
            }}
          >{isChapter ? '★' : '☆'}</button>

          {/* ◆ toggle leader */}
          <button
            onClick={() => onToggleIsLeader(index)}
            title={isLeader ? 'Retirer le statut leader' : 'Marquer comme leader'}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              fontSize: '0.75rem', padding: '2px 3px',
              color: isLeader ? '#F97316' : 'rgba(0,0,0,0.22)',
              lineHeight: 1,
            }}
          >{isLeader ? '◆' : '◇'}</button>

          {/* Badges sons / vfx / game — cliquables */}
          {myTracks.map((track, ti) => (
            <button
              key={track.id}
              onClick={() => setOpenSoundIdx(ti)}
              style={{
                fontSize: '0.6rem', backgroundColor: 'rgba(23,162,184,0.12)',
                color: '#17a2b8', borderRadius: '3px', padding: '2px 6px',
                border: '1px solid rgba(23,162,184,0.25)', cursor: 'pointer',
                fontWeight: 600, lineHeight: 1,
              }}
            >🔊 {ti + 1}</button>
          ))}

          {segment?.gameMode && (
            <button
              onClick={() => onGameMode(index)}
              style={{
                fontSize: '0.6rem', backgroundColor: 'rgba(167,139,250,0.12)',
                color: '#7C3AED', borderRadius: '3px', padding: '2px 6px',
                border: '1px solid rgba(167,139,250,0.25)', cursor: 'pointer',
                fontWeight: 600, lineHeight: 1,
              }}
            >🎮</button>
          )}

          <div style={{ flex: 1 }} />

          {/* Bouton gamification (ajout) */}
          {!hasGame && (
            <button
              onClick={() => onGameMode(index)}
              title="Ajouter une gamification"
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: '0.72rem', padding: '2px 3px',
                color: 'rgba(0,0,0,0.2)', lineHeight: 1,
              }}
            >🎮</button>
          )}

          {/* Éditer */}
          <button
            onClick={() => { setMobileText(text); setMobileEditing(true) }}
            style={{
              padding: '3px 8px', fontSize: '0.7rem',
              backgroundColor: '#007bff', color: '#fff',
              border: 'none', borderRadius: '4px', cursor: 'pointer',
            }}
          >✏️</button>

          {/* Ajouter après */}
          <button
            onClick={() => {
              const updated = [...segments]
              updated.splice(index + 1, 0, { text: '', id: `seg_${Date.now()}` })
              setSegments(updated)
              saveToHistory(updated, soundTracks, vfxTracks)
            }}
            style={{
              padding: '3px 7px', fontSize: '0.7rem',
              backgroundColor: '#28a745', color: '#fff',
              border: 'none', borderRadius: '4px', cursor: 'pointer',
            }}
          >＋</button>

          {/* Supprimer */}
          <button
            onClick={() => {
              const updated = [...segments]
              updated.splice(index, 1)
              setSegments(updated)
              saveToHistory(updated, soundTracks, vfxTracks)
            }}
            style={{
              padding: '3px 7px', fontSize: '0.7rem',
              backgroundColor: 'rgba(220,53,69,0.1)', color: '#dc3545',
              border: '1px solid rgba(220,53,69,0.2)', borderRadius: '4px', cursor: 'pointer',
            }}
          >✕</button>
        </div>

        {/* ── Corps texte ── */}
        <div style={{ padding: '6px 10px' }}>
          {mobileEditing ? (
            <div>
              <textarea
                autoFocus value={mobileText}
                onChange={e => setMobileText(e.target.value)}
                style={{
                  width: '100%', minHeight: '72px', padding: '6px',
                  fontSize: '0.85rem', border: '1px solid #2196F3',
                  borderRadius: '4px', resize: 'vertical',
                  boxSizing: 'border-box', fontFamily: 'inherit', lineHeight: '1.4',
                }}
              />
              <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                <button
                  onClick={() => {
                    const updated = [...segments]
                    updated[index] = typeof segments[index] === 'string'
                      ? mobileText : { ...segments[index], text: mobileText }
                    setSegments(updated)
                    saveToHistory(updated, soundTracks, vfxTracks)
                    setMobileEditing(false)
                  }}
                  style={{
                    flex: 1, padding: '6px', fontSize: '0.8rem',
                    backgroundColor: '#28a745', color: '#fff',
                    border: 'none', borderRadius: '4px', cursor: 'pointer',
                  }}
                >✓ Valider</button>
                <button
                  onClick={() => setMobileEditing(false)}
                  style={{
                    padding: '6px 12px', fontSize: '0.8rem',
                    backgroundColor: '#f8f9fa', color: '#555',
                    border: '1px solid #ddd', borderRadius: '4px', cursor: 'pointer',
                  }}
                >Annuler</button>
              </div>
            </div>
          ) : (
            <p style={{
              margin: 0, fontSize: '0.82rem', lineHeight: '1.4',
              color: text ? '#333' : '#bbb', fontStyle: text ? 'normal' : 'italic',
              whiteSpace: 'pre-wrap', wordBreak: 'break-word',
            }}>
              {text || 'Segment vide…'}
            </p>
          )}
        </div>
      </div>

      {/* ── Popup son ── */}
      {openSoundIdx !== null && myTracks[openSoundIdx] && (
        <MobileSoundPopup
          track={myTracks[openSoundIdx]}
          trackIndex={openSoundIdx}
          segments={segments}
          soundTracks={soundTracks}
          onClose={() => setOpenSoundIdx(null)}
          onUpdate={handleSoundUpdate}
        />
      )}
    </>
  )
}

function SeuilEditor({ seuil = [], onChange }) {
  const addQuestion = () => onChange([
    ...seuil,
    { cle: `q${Date.now()}`, texte: '', type: 'texte', placeholder: '', options: [] }
  ])
  const update = (i, patch) => {
    const next = seuil.map((q, idx) => idx === i ? { ...q, ...patch } : q)
    onChange(next)
  }
  const remove = (i) => onChange(seuil.filter((_, idx) => idx !== i))

  return (
    <div style={{
      border: '1px solid rgba(139,92,246,0.2)',
      borderRadius: '8px',
      padding: '1rem',
      backgroundColor: 'rgba(139,92,246,0.03)',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.75rem',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#7C3AED' }}>
          ✦ Seuil — questions avant lecture
          <span style={{ fontWeight: 400, color: '#aaa', marginLeft: '0.5rem' }}>
            ({seuil.length} question{seuil.length > 1 ? 's' : ''})
          </span>
        </span>
        <button
          type="button"
          onClick={addQuestion}
          style={{
            fontSize: '0.72rem', padding: '0.25rem 0.65rem',
            border: '1px solid rgba(139,92,246,0.35)',
            borderRadius: '6px', background: 'none',
            color: '#7C3AED', cursor: 'pointer',
          }}
        >
          + Ajouter
        </button>
      </div>

      {seuil.length === 0 && (
        <p style={{ fontSize: '0.75rem', color: '#bbb', fontStyle: 'italic', margin: 0 }}>
          Aucune question — la lecture démarre directement.
        </p>
      )}

      {seuil.map((q, i) => (
        <div key={i} style={{
          padding: '0.75rem',
          border: '1px solid #eee',
          borderRadius: '6px',
          backgroundColor: '#fff',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <input
                type="text"
                placeholder="Question posée au lecteur (ex : Avant d'entrer, dis-moi ton prénom.)"
                value={q.texte}
                onChange={e => update(i, { texte: e.target.value })}
                style={{ padding: '0.45rem 0.65rem', fontSize: '0.82rem', border: '1px solid #ddd', borderRadius: '5px', width: '100%', boxSizing: 'border-box' }}
              />
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  type="text"
                  placeholder="Clé mémoire (ex : prenom)"
                  value={q.cle}
                  onChange={e => update(i, { cle: e.target.value.replace(/\s/g, '_') })}
                  style={{ padding: '0.35rem 0.55rem', fontSize: '0.75rem', border: '1px solid #ddd', borderRadius: '5px', width: '120px', fontFamily: 'monospace' }}
                />
                <select
                  value={q.type || 'texte'}
                  onChange={e => update(i, { type: e.target.value })}
                  style={{ padding: '0.35rem 0.5rem', fontSize: '0.75rem', border: '1px solid #ddd', borderRadius: '5px' }}
                >
                  <option value="texte">Texte libre</option>
                  <option value="choix">Choix</option>
                </select>
                {q.type === 'texte' && (
                  <input
                    type="text"
                    placeholder="Placeholder (ex : ton prénom…)"
                    value={q.placeholder || ''}
                    onChange={e => update(i, { placeholder: e.target.value })}
                    style={{ padding: '0.35rem 0.55rem', fontSize: '0.75rem', border: '1px solid #ddd', borderRadius: '5px', flex: 1 }}
                  />
                )}
              </div>
              {q.type === 'choix' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  {(q.options || []).map((opt, oi) => (
                    <div key={oi} style={{ display: 'flex', gap: '0.4rem' }}>
                      <input
                        type="text"
                        placeholder={`Option ${oi + 1}`}
                        value={opt}
                        onChange={e => {
                          const next = [...(q.options || [])]
                          next[oi] = e.target.value
                          update(i, { options: next })
                        }}
                        style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem', border: '1px solid #ddd', borderRadius: '5px', flex: 1 }}
                      />
                      <button
                        type="button"
                        onClick={() => update(i, { options: (q.options || []).filter((_, j) => j !== oi) })}
                        style={{ border: 'none', background: 'none', color: '#dc3545', cursor: 'pointer', fontSize: '0.8rem' }}
                      >✕</button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => update(i, { options: [...(q.options || []), ''] })}
                    style={{ fontSize: '0.7rem', color: '#888', border: '1px dashed #ddd', borderRadius: '5px', padding: '0.25rem', background: 'none', cursor: 'pointer' }}
                  >+ option</button>
                </div>
              )}
              {/* Aperçu clé mémoire */}
              {q.cle && (
                <span style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#7C3AED', opacity: 0.7 }}>
                  → réutilisable via <code>{`</lire:${q.cle}|défaut/>`}</code> ou <code>{`{{journal:${q.cle}}}`}</code>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => remove(i)}
              style={{ border: 'none', background: 'none', color: '#dc3545', cursor: 'pointer', fontSize: '1rem', padding: '0.2rem', flexShrink: 0 }}
            >✕</button>
          </div>
        </div>
      ))}
    </div>
  )
}

// Référence stable réutilisée quand aucun seuil n'est défini —
// évite de recréer un [] différent à chaque render (ce qui casserait
// la mémoïsation de currentSeuil / seuilKeys plus bas).
const EMPTY_SEUIL = []
function AdminPage() {
  const isMobile = useIsMobile()
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [adminTab, setAdminTab] = useState('stories') // 'stories' | 'newsletter'
  
  // États pour la section "Créer une nouvelle histoire"
  const [storyTitle, setStoryTitle] = useState('')
  const [storyAuthor, setStoryAuthor] = useState('')
  const [storySlug, setStorySlug] = useState('')
  const [storyBookUrl, setStoryBookUrl] = useState('')
  const [storyMasterVolume, setStoryMasterVolume] = useState(1.0)
  const [storyExtraMeta, setStoryExtraMeta] = useState({}) // seuil, direction artistique
  const [isDirectionOpen, setIsDirectionOpen] = useState(false)
  const copyFormattingRef = useRef(null)
  const copySoundsRef = useRef(null)
  const [storyMood, setStoryMood] = useState('')
  const [storyGenre, setStoryGenre] = useState('')
  const [storyDescription, setStoryDescription] = useState('')
  const [storyText, setStoryText] = useState('')
  // Voyant de sauvegarde (lot sérénité) : l'histoire affichée vient-elle de la liste publiée ?
  const [openedFromPublished, setOpenedFromPublished] = useState(false)
  // Lot sérénité, étape 4 : base de rangement fixe du travail en cours (brouillon,
  // versions), et compteur d'ouvertures (chaque ouverture fait réexaminer le brouillon).
  const [workBase, setWorkBase] = useState(() => newWorkBase())
  const [openNonce, setOpenNonce] = useState(0)
  // Étape 5 : DraftManager y range flush(), qui sauvegarde le travail en cours.
  const draftApiRef = useRef(null)
  // Avant de changer de travail : sauvegarder celui en cours. Il reste ensuite dans
  // Versions › Autres travaux. On ne demande confirmation que si la sauvegarde échoue.
  const leaveCurrentWork = () => {
    const ok = draftApiRef.current?.flush ? draftApiRef.current.flush() : true
    return ok || window.confirm(
      "Le travail en cours n'a pas pu être sauvegardé (stockage plein).\n\n" +
      'Continuer quand même ? Les modifications non sauvegardées seraient perdues.'
    )
  }
  const [granularity, setGranularity] = useState(5)
  const [isCutting, setIsCutting] = useState(false)
  const [segments, setSegments] = useState([])
  const [cutError, setCutError] = useState('')
  
  // Historique pour undo/redo
  const [history, setHistory] = useState([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const historyRef = useRef([])
  const historyIndexRef = useRef(-1)
  const MAX_HISTORY = 50
  // Empêche la ré-capture d'un snapshot juste après un undo/redo
  const skipNextHistorySnapshotRef = useRef(false)
  // Toujours à jour, pour que le raccourci clavier ne soit jamais "périmé"
  const undoRedoRefs = useRef({ undo: () => {}, redo: () => {} })

  // SoundTracks - nouveau modèle de données pour la timeline audio
  const [soundTracks, setSoundTracks] = useState([])
  const [vfxTracks, setVfxTracks] = useState([])

  // ── Mode série ────────────────────────────────────────────────────────────
  const [isSerial, setIsSerial] = useState(false)
  const [parts, setParts] = useState([])
  const [activePartIndex, setActivePartIndex] = useState(0)

  // Getters transparents : en mode série, les composants enfants
  // lisent/écrivent dans la partie active ; en mode simple, comportement inchangé.
  const activeSegments    = isSerial ? (parts[activePartIndex]?.segments    ?? []) : segments
  const activeSoundTracks = isSerial ? (parts[activePartIndex]?.soundTracks ?? []) : soundTracks
  const activeVfxTracks   = isSerial ? (parts[activePartIndex]?.vfxTracks   ?? []) : vfxTracks

  const setActiveSegments = (valOrFn) => {
    if (!isSerial) {
      setSegments(valOrFn)
      return
    }
    setParts(prev => {
      const next = [...prev]
      const cur  = next[activePartIndex] ?? {}
      next[activePartIndex] = {
        ...cur,
        segments: typeof valOrFn === 'function' ? valOrFn(cur.segments ?? []) : valOrFn,
      }
      return next
    })
  }

  const setActiveSoundTracks = (valOrFn) => {
    if (!isSerial) {
      setSoundTracks(valOrFn)
      return
    }
    setParts(prev => {
      const next = [...prev]
      const cur  = next[activePartIndex] ?? {}
      next[activePartIndex] = {
        ...cur,
        soundTracks: typeof valOrFn === 'function' ? valOrFn(cur.soundTracks ?? []) : valOrFn,
      }
      return next
    })
  }

  const setActiveVfxTracks = (valOrFn) => {
    if (!isSerial) {
      setVfxTracks(valOrFn)
      return
    }
    setParts(prev => {
      const next = [...prev]
      const cur  = next[activePartIndex] ?? {}
      next[activePartIndex] = {
        ...cur,
        vfxTracks: typeof valOrFn === 'function' ? valOrFn(cur.vfxTracks ?? []) : valOrFn,
      }
      return next
    })
  }

  // Helpers pour créer une nouvelle partie vide
  const makeNewPart = (index) => ({
    id:          `part_${Date.now()}_${index}`,
    title:       `Partie ${index + 1}`,
    subtitle:    '',
    description: '',
    published:   false,
    segments:    [],
    soundTracks: [],
    vfxTracks:   [],
  })

  // Bibliothèque sonore
  const [soundLibrary, setSoundLibrary] = useState([])
  // true une fois le premier chargement (local + Supabase) terminé — sert à
  // empêcher l'orchestration de diagnostiquer des sons comme "manquants" à
  // tort simplement parce que la bibliothèque n'a pas fini de charger.
  const [soundLibraryReady, setSoundLibraryReady] = useState(false)
  const [soundSearch, setSoundSearch] = useState('')
  const [activeFilters, setActiveFilters] = useState({
    categories: [],
    mood: [],
    intensity: []
  })
  const [playingSound, setPlayingSound] = useState(null)
  const [showSoundPicker, setShowSoundPicker] = useState(null) // index du segment ou null

  // Options de filtres
  const FILTER_CATEGORIES = ['Ambiance', 'Musique', 'SFX', 'Dialogue']
  const FILTER_MOOD = ['Calme', 'Tension', 'Mélancolie', 'Joie', 'Mystère', 'Action']
  const FILTER_INTENSITY = ['Douce', 'Moyenne', 'Forte']

  // État pour l'aperçu
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const [previewStartIndex, setPreviewStartIndex] = useState(null)
  // État pour le split view (aperçu latéral)
  const [isSplitView, setIsSplitView] = useState(false)
  const splitPaneRef = useRef(null)

  // (AudioEngine est importé directement dans SplitPreviewPane)

  // Charger la bibliothèque sonore : JSON local + enrichissement Supabase
  useEffect(() => {
    const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
    const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

    // 1. Charger le JSON local (toute la bibliothèque)
    const localPromise = fetch('/sounds/sounds-index.json')
      .then(res => res.json())
      .catch(() => [])

    // 2. Charger les sons uploadés sur Supabase (pour récupérer leurs URLs)
    const supabasePromise = fetch(`${SUPABASE_URL}/rest/v1/sounds?select=*&order=label.asc`, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      }
    })
      .then(res => res.json())
      .catch(() => [])

    // 3. Charger les mots-clés SoundQ (données curées, pré-générées par
    // scripts/import-soundq-keywords.cjs — voir ce script pour la source)
    const soundQPromise = fetch('/sounds/soundq-keywords.json')
      .then(res => res.json())
      .catch(() => ({}))
    // 4. Fusionner : le JSON local est la base, Supabase enrichit avec l'URL,
    // SoundQ enrichit avec des mots-clés de recherche curés
    Promise.all([localPromise, supabasePromise, soundQPromise]).then(([localSounds, supabaseRows, soundQMap]) => {
      const urlMap = {}
      const supabaseFullMap = {}
      if (Array.isArray(supabaseRows)) {
        supabaseRows.forEach(r => {
          if (r.id && r.url) urlMap[r.id] = r.url
          if (r.id) supabaseFullMap[r.id] = r
        })
      }
      const localArray = Array.isArray(localSounds) ? localSounds : []
      const localIds = new Set(localArray.map(s => s.id))
      // Sons du JSON local enrichis avec l'URL Supabase
      const merged = localArray.map(sound => ({
        ...sound,
        url: urlMap[sound.id] || null,
      }))
      // Sons uploadés sur Supabase mais absents du JSON local (imports manuels)
      const supabaseOnly = supabaseRows
        .filter(r => r.id && r.url && !localIds.has(r.id))
        .map(r => ({
          id: r.id,
          label: r.label || r.id,
          url: r.url,
          filename: r.filename || null,
          tags: r.tags || [],
          categories: r.categories || [],
          boomCategory: r.boom_category || null,
          boomSubcategory: r.boom_subcategory || null,
          duration: r.duration || 0,
          loop: r.loop || false,
          mood: r.mood || [],
          description: r.description || null,
          searchString: r.search_string || null,
        }))
      const all = [...merged, ...supabaseOnly]
      // Enrichissement SoundQ — même normalisation de nom de fichier que
      // scripts/import-soundq-keywords.cjs, pour rester cohérent avec les
      // clés générées côté script.
      const normalizeForSoundQ = (str) => {
        if (!str) return ''
        return str
          .replace(/\.[^.]+$/, '')
          .replace(/[_\-]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase()
      }
      const enriched = (soundQMap && typeof soundQMap === 'object')
        ? all.map(sound => {
            const candidates = [sound.filename, sound.id, sound.label]
              .filter(Boolean)
              .map(normalizeForSoundQ)
            const entry = candidates.map(c => soundQMap[c]).find(Boolean)
            if (!entry) return sound
            return { ...sound, soundQKeywords: entry }
          })
        : all
      setSoundLibrary(enriched)
      setSoundLibraryReady(true)
    })
  }, [])
  // ── Auto-guérison continue ───────────────────────────────────────────────
  // Se déclenche à chaque changement de soundLibrary (premier chargement,
  // mais aussi tout enrichissement ultérieur). Corrige les soundTracks
  // courants en mode simple ET en mode série — l'ancien code ne corrigeait
  // que le mode simple, et seulement au montage, d'où les blocs restés
  // "broken" une fois une histoire rechargée après coup.
  useEffect(() => {
    if (soundLibrary.length === 0) return
    setSoundTracks(prev => healSoundTracksAgainstLibrary(prev, soundLibrary))
    setParts(prev => {
      if (!prev || prev.length === 0) return prev
      let anyChanged = false
      const next = prev.map(part => {
        const healed = healSoundTracksAgainstLibrary(part.soundTracks || [], soundLibrary)
        if (healed !== part.soundTracks) anyChanged = true
        return healed === part.soundTracks ? part : { ...part, soundTracks: healed }
      })
      return anyChanged ? next : prev
    })
  }, [soundLibrary])

  // Sons filtrés (mémoïsé)
  const filteredSounds = useMemo(() => {
    return soundLibrary.filter(sound => {
      // Filtre recherche texte
      if (soundSearch.trim()) {
        const search = soundSearch.toLowerCase().trim()
        const matchLabel = sound.label.toLowerCase().includes(search)
        const matchTags = (sound.tags || []).some(t => t.toLowerCase().includes(search))
        const matchMood = (sound.mood || []).some(m => m.toLowerCase().includes(search))
        if (!matchLabel && !matchTags && !matchMood) return false
      }

      // Filtres catégories (ET logique)
      if (activeFilters.categories.length > 0) {
        const soundCats = sound.categories || []
        if (!activeFilters.categories.some(c => soundCats.includes(c))) return false
      }

      // Filtres mood (ET logique)
      if (activeFilters.mood.length > 0) {
        const soundMoods = sound.mood || []
        if (!activeFilters.mood.some(m => soundMoods.includes(m))) return false
      }

      // Filtres intensité (ET logique)
      if (activeFilters.intensity.length > 0) {
        if (!activeFilters.intensity.includes(sound.intensity)) return false
      }

      return true
    })
  }, [soundLibrary, soundSearch, activeFilters])

  // Toggle un filtre
  const toggleFilter = (type, value) => {
    setActiveFilters(prev => ({
      ...prev,
      [type]: prev[type].includes(value)
        ? prev[type].filter(v => v !== value)
        : [...prev[type], value]
    }))
  }

  // Écouter un extrait de 3 secondes
  const playSoundPreview = (sound) => {
    // Arrêter le son en cours
    if (playingSound) {
      playingSound.stop()
      playingSound.unload()
    }

    const howl = new Howl({
      src: [`/sounds/${sound.filename}`],
      volume: 0.5,
      onloaderror: () => {
        setPlayingSound(null)
      }
    })

    howl.play()
    setPlayingSound(howl)

    // Arrêter après 3 secondes
    setTimeout(() => {
      if (howl.playing()) {
        howl.stop()
        howl.unload()
      }
      setPlayingSound(null)
    }, 3000)
  }

  // Ajouter un son à un segment
  const addSoundToSegment = (segmentIndex, sound) => {
    setSegments(prevSegments => {
      const newSegments = [...prevSegments]
      const segment = newSegments[segmentIndex]
      const newEvent = {
        soundId: sound.id,
        action: 'play',
        volume: 0.5,
        loop: sound.loop || false,
        delay: 0,
        duration: 0
      }
      // Mise à jour immuable (pas de mutation du segment existant)
      newSegments[segmentIndex] = {
        ...segment,
        audioEvents: [...(segment.audioEvents || []), newEvent],
      }
      return newSegments
    })
    setShowSoundPicker(null)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      })
      if (response.ok) {
        setIsAuthenticated(true)
        // Stocker le mot de passe en sessionStorage pour la publication automatique
        sessionStorage.setItem('ili_admin_password', password)
      } else {
        setError(loginErrorMessage(response.status))
      }
    } catch (err) {
      setError('Erreur de connexion — réessaie')
    }
  }

  const handleLogout = () => {
    setIsAuthenticated(false)
    setPassword('')
    setError('')
  }

  // Raccourcis clavier pour undo/redo — écouteur unique, jamais périmé
  // (délègue à undoRedoRefs, toujours synchronisé, cf. plus bas).
  // On ignore aussi le raccourci si on est en train de taper du texte,
  // pour ne pas percuter l'undo natif du navigateur dans un champ.
  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key?.toLowerCase() ?? ''
      const active = document.activeElement
      const isTyping = active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')
      if (isTyping) return
      if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undoRedoRefs.current.undo()
      }
      if ((e.ctrlKey || e.metaKey) && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault()
        undoRedoRefs.current.redo()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // ─────────────────────────────────────────────────────────────────────────
  // HISTORIQUE UNDO/REDO — capture automatique.
  // On observe l'état réellement affiché (toujours correct, y compris en
  // mode Série) et on capture un snapshot, avec un léger anti-rebond,
  // uniquement quand il change pour de vrai.
  // ─────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (skipNextHistorySnapshotRef.current) {
      skipNextHistorySnapshotRef.current = false
      return
    }
    const timer = setTimeout(() => {
      const snapshot = {
        segments:    JSON.parse(JSON.stringify(activeSegments)),
        soundTracks: JSON.parse(JSON.stringify(activeSoundTracks)),
        vfxTracks:   JSON.parse(JSON.stringify(activeVfxTracks)),
      }
      const trimmed = historyRef.current.slice(0, historyIndexRef.current + 1)
      trimmed.push(snapshot)
      if (trimmed.length > MAX_HISTORY) trimmed.shift()
      historyRef.current = trimmed
      historyIndexRef.current = trimmed.length - 1
      setHistory(trimmed)
      setHistoryIndex(trimmed.length - 1)
    }, 300)
    return () => clearTimeout(timer)
  }, [activeSegments, activeSoundTracks, activeVfxTracks])
  // Conservé pour compatibilité avec les appels existants dans les composants
  // enfants (Timeline, OrchestrationPanel, GameModePanel…) : ne fait plus
  // rien, la capture automatique ci-dessus s'en charge seule, correctement.
  const saveToHistory = () => {}

  const handleSegmentChange = (index, newText) => {
    setActiveSegments(prevSegments => {
      const newSegments = [...prevSegments];
      newSegments[index] = newText;
      saveToHistory(newSegments)
      return newSegments;
    });
  };
  const handleAddSegment = (index) => {
    setActiveSegments(prevSegments => {
      const newSegments = [...prevSegments];
      newSegments.splice(index + 1, 0, '');
      saveToHistory(newSegments)
      return newSegments;
    });
  };
  const handleCutSegment = (index, cursorPosition) => {
    if (cursorPosition === undefined || cursorPosition === null) {
      alert("Veuillez positionner le curseur pour couper le segment.");
      return;
    }
    const segmentToCut = typeof activeSegments[index] === 'string'
      ? activeSegments[index]
      : (activeSegments[index]?.text || '')
    if (cursorPosition === 0 || cursorPosition >= segmentToCut.length) {
      alert("La position de coupe doit être à l'intérieur du texte du segment.");
      return;
    }

    setActiveSegments(prevSegments => {
      const newSegments = [...prevSegments];
      const original = prevSegments[index]
      const part1 = typeof original === 'string'
        ? original.substring(0, cursorPosition)
        : { ...original, text: original.text.substring(0, cursorPosition), id: `seg_${Date.now()}_a`, breakAt: null }
      const part2 = typeof original === 'string'
        ? original.substring(cursorPosition)
        : { ...original, text: original.text.substring(cursorPosition), id: `seg_${Date.now()}_b`, breakAt: null, audioEvents: [] }
      newSegments.splice(index, 1, part1, part2);
      saveToHistory(newSegments)
      return newSegments;
    });
  };

  const handleMergeSegments = (index) => {
    if (index >= activeSegments.length - 1) return; 
    if (window.confirm("Êtes-vous sûr de vouloir fusionner ce segment avec le suivant ?")) {
      setActiveSegments(prevSegments => {
        const newSegments = [...prevSegments];
        const mergedSegment = newSegments[index] + ' ' + newSegments[index + 1];
        newSegments.splice(index, 2, mergedSegment);
        saveToHistory(newSegments)
        return newSegments;
      });
    }
  };

  const handleDeleteSegment = (index) => {
    if ((activeSegments[index]?.text ?? activeSegments[index] ?? '').toString().trim() !== '' && !window.confirm("Le segment n'est pas vide. Êtes-vous sûr de vouloir le supprimer ?")) {
      return;
    }
    setActiveSegments(prevSegments => {
      const newSegments = [...prevSegments];
      newSegments.splice(index, 1);
      saveToHistory(newSegments)
      return newSegments;
    });
  };

  // Fonctions undo/redo — lisent l'historique via des refs toujours à jour
  // (jamais périmées, même juste après un changement de partie en mode Série)
  // Fluidité (17/11/2026) : on garde les segments, blocs et effets affichés qui sont identiques
  // à ceux de l'historique (utils/historyReuse.js), pour ne redessiner que ce qui change.
  // Renvoie false si rien ne change (l'état affiché est déjà celui de l'historique).
  const applyHistorySnapshot = (snapshot) => {
    const nextSegments    = reuseUnchanged(snapshot.segments, activeSegments)
    const nextSoundTracks = reuseUnchanged(snapshot.soundTracks, activeSoundTracks)
    const nextVfxTracks   = reuseUnchanged(snapshot.vfxTracks, activeVfxTracks)
    if (isSerial) {
      setActiveSegments(nextSegments)
      setActiveSoundTracks(nextSoundTracks)
      setActiveVfxTracks(nextVfxTracks)
    } else {
      setSegments(nextSegments)
      setSoundTracks(nextSoundTracks)
      setVfxTracks(nextVfxTracks)
    }
    return nextSegments !== activeSegments || nextSoundTracks !== activeSoundTracks || nextVfxTracks !== activeVfxTracks
  }
  // La dernière modification n'entre dans l'historique que 300 ms après coup (capture ci-dessus).
  // Un Cmd+Z plus rapide ne faisait alors rien, ou défaisait la modification d'AVANT (17/11/2026).
  // On regarde donc si l'état affiché est en avance sur l'historique, et si oui on le capture d'abord.
  const isAheadOfHistory = () => {
    const saved = historyRef.current[historyIndexRef.current]
    if (!saved) return false
    return reuseUnchanged(saved.segments, activeSegments) !== activeSegments
      || reuseUnchanged(saved.soundTracks, activeSoundTracks) !== activeSoundTracks
      || reuseUnchanged(saved.vfxTracks, activeVfxTracks) !== activeVfxTracks
  }
  const captureNow = () => {
    const snapshot = {
      segments:    JSON.parse(JSON.stringify(activeSegments)),
      soundTracks: JSON.parse(JSON.stringify(activeSoundTracks)),
      vfxTracks:   JSON.parse(JSON.stringify(activeVfxTracks)),
    }
    const trimmed = historyRef.current.slice(0, historyIndexRef.current + 1)
    trimmed.push(snapshot)
    if (trimmed.length > MAX_HISTORY) trimmed.shift()
    historyRef.current = trimmed
    historyIndexRef.current = trimmed.length - 1
    setHistory(trimmed)
    setHistoryIndex(trimmed.length - 1)
  }
  const handleUndo = () => {
    if (isAheadOfHistory()) captureNow()
    if (historyIndexRef.current <= 0) return
    const newIndex = historyIndexRef.current - 1
    const snapshot = historyRef.current[newIndex]
    skipNextHistorySnapshotRef.current = true
    historyIndexRef.current = newIndex
    setHistoryIndex(newIndex)
    // Rien n'a changé : aucune capture ne va se déclencher, il ne faut donc pas en sauter une.
    if (!applyHistorySnapshot(snapshot)) skipNextHistorySnapshotRef.current = false
  }
  const handleRedo = () => {
    // Une modification pas encore capturée : il n'y a rien à rétablir (la capture effacera la suite).
    if (isAheadOfHistory()) return
    if (historyIndexRef.current >= historyRef.current.length - 1) return
    const newIndex = historyIndexRef.current + 1
    const snapshot = historyRef.current[newIndex]
    skipNextHistorySnapshotRef.current = true
    historyIndexRef.current = newIndex
    setHistoryIndex(newIndex)
    if (!applyHistorySnapshot(snapshot)) skipNextHistorySnapshotRef.current = false
  }
  undoRedoRefs.current.undo = handleUndo
  undoRedoRefs.current.redo = handleRedo

  const handleCutText = () => {
    setCutError('');
    setIsCutting(true);
    try {
      const result = segmentText(storyText, granularity);
      if (result.length === 0) {
        setCutError("Aucun segment n'a été généré. Vérifiez votre texte.");
      } else {
        const prevSegs    = isSerial ? (parts[activePartIndex]?.segments ?? []) : segments
        const newSegments = prevSegs.length > 0 ? [...prevSegs, ...result] : result
        setActiveSegments(newSegments)
        setStoryText('')
        saveToHistory(newSegments, activeSoundTracks, activeVfxTracks)
      }
    } catch (err) {
      console.error("Erreur lors du découpage:", err);
      setCutError(err.message || "Une erreur inattendue est survenue lors du découpage.");
    } finally {
      setIsCutting(false);
    }
  };

  // Restaurer un snapshot (depuis DraftManager ou StoryLoader)
  // Ouvrir un autre travail de ce navigateur (Versions › Autres travaux, ou « Reprendre »).
  const handleOpenWork = (base, snapshot) => {
    setWorkBase(base)
    setOpenNonce(n => n + 1)
    handleRestoreSnapshot(snapshot)
  }
  const handleRestoreSnapshot = (snapshot) => {
    setOpenedFromPublished(false)
    console.log('[restore] snapshot reçu :', JSON.stringify(snapshot, null, 2))
    // On repart d'un historique propre : sinon un Ctrl+Z après restauration
    // pouvait ramener des segments d'une histoire précédemment en cours d'édition.
    setHistory([])
    setHistoryIndex(-1)
    historyRef.current = []
    historyIndexRef.current = -1
    // flushSync force React à flusher chaque bloc de setters immédiatement,
    // sans batching — garantit que le reset est terminé avant la restauration
    flushSync(() => {
      setStoryTitle(snapshot.title || '')
      setStoryAuthor(snapshot.author || '')
      setStorySlug(snapshot.slug || '')
      setStoryBookUrl(snapshot.bookUrl || '')
      setStoryMasterVolume(snapshot.masterVolume ?? 1.0)
      if (typeof snapshot.pastedText === 'string') setStoryText(snapshot.pastedText)
      setStoryMood(snapshot.mood || '')
      setStoryGenre(snapshot.genre || '')
      setStoryDescription(snapshot.description || '')
      setStoryExtraMeta({ seuil: snapshot.seuil ?? [], direction: snapshot.direction ?? null })
      setSegments([])
      setSoundTracks([])
      setVfxTracks([])
      setParts([])
      setIsSerial(false)
      setActivePartIndex(0)
    })

    if (snapshot.isSerial && Array.isArray(snapshot.parts) && snapshot.parts.length > 0) {
      flushSync(() => {
        setIsSerial(true)
        setParts(snapshot.parts)
        setActivePartIndex(0)
      })
    } else {
      flushSync(() => {
        setSegments(snapshot.segments || [])
        setSoundTracks(snapshot.soundTracks || [])
        setVfxTracks(snapshot.vfxTracks || [])
      })
    }

    window.scrollTo({ top: 400, behavior: 'smooth' })
  }

  // Charger une histoire depuis StoryLoader
  const handleLoadStory = (storyData) => {
    if (!leaveCurrentWork()) return
    setOpenedFromPublished(true)
    // Le travail déjà passé par ce slug (même renommé depuis), sinon un nouveau.
    const loadedSlug = storyData.id || storyData.slug || ''
    let base
    try { base = findWorkForSlug(ensureWorksIndex(localStorage), loadedSlug) } catch { /* stockage illisible */ }
    base = base || newWorkBase()
    try { rememberSlug(localStorage, base, loadedSlug) } catch { /* stockage plein : retrouvé par la liste */ }
    setWorkBase(base)
    setOpenNonce(n => n + 1)
    // Idem : un historique d'une autre histoire ne doit jamais survivre au chargement.
    setHistory([])
    setHistoryIndex(-1)
    historyRef.current = []
    historyIndexRef.current = -1
    setStoryTitle(storyData.title || '')
    setStoryAuthor(storyData.author || '')
    setStorySlug(storyData.id || storyData.slug || '')
    setStoryBookUrl(storyData.bookUrl || '')
    setStoryMood(storyData.mood || '')
    setStoryGenre(storyData.genre || '')
    setStoryDescription(storyData.description || '')

    // ── Mode série ──
    if (storyData.type === 'serial' && Array.isArray(storyData.parts)) {
      setIsSerial(true)
      setParts(storyData.parts.map((p, i) => ({
        ...makeNewPart(i),
        ...p,
        segments:    (p.segments    || []).map((seg, si) => ({
          ...seg, id: seg.id ?? `seg_${si}`, text: seg.text || '', audioEvents: seg.audioEvents || []
        })),
        // Re-vérifié contre la bibliothèque actuelle — un bloc marqué broken
        // dans le JSON n'est plus une fatalité si le son est disponible maintenant.
        soundTracks: healSoundTracksAgainstLibrary(p.soundTracks || [], soundLibrary),
        vfxTracks:   p.vfxTracks   || [],
      })))
      setActivePartIndex(0)
      setSegments([])
      setSoundTracks([])
      setVfxTracks([])
      alert('Histoire série chargée dans l\'éditeur.')
      window.scrollTo({ top: 400, behavior: 'smooth' })
      return
    }

    // ── Mode simple (comportement original) ──
    setIsSerial(false)
    setParts([])
    setActivePartIndex(0)
    setStoryMasterVolume(storyData.masterVolume ?? 1.0)
    // flushSync garantit que le seuil est appliqué avant le reste
    flushSync(() => {
      setStoryExtraMeta({ seuil: storyData.seuil ?? [] })
    })
    // Normaliser les segments
    const loadedSegments = (storyData.segments || []).map((seg, i) => ({
      ...seg,
      id: seg.id ?? `seg_${i}`,
      text: seg.text || '',
      audioEvents: seg.audioEvents || []
    }))
    setSegments(loadedSegments)

    // Reconstruire soundTracks depuis sounds[] + audioEvents[]
    // si soundTracks n'existe pas dans le JSON (cas JSON publié)
    if (storyData.soundTracks && storyData.soundTracks.length > 0) {
      // Re-vérifié contre la bibliothèque actuelle avant d'appliquer —
      // corrige immédiatement tout bloc marqué broken à tort dans le JSON.
      setSoundTracks(healSoundTracksAgainstLibrary(storyData.soundTracks, soundLibrary))
    } else {
      const reconstructed = []
      const soundsMap = {}
      ;(storyData.sounds || []).forEach(s => { soundsMap[s.id] = s })

      // Parcourir les audioEvents de chaque segment pour reconstruire les blocs
      const openTracks = {} // soundId -> track en cours

      loadedSegments.forEach((seg, segIdx) => {
        ;(seg.audioEvents || []).forEach(ev => {
          if (ev.action === 'play' || ev.action === 'fadeIn') {
            // Début d'un bloc son
            openTracks[ev.soundId] = {
              id: `track_${Date.now()}_${Math.random().toString(36).slice(2)}`,
              soundId: ev.soundId,
              startSegmentId: seg.id,
              endSegmentId: seg.id, // sera mis à jour si on trouve un stop/fadeOut
              volume: ev.volume ?? 0.5,
              loop: ev.loop || soundsMap[ev.soundId]?.loop || false,
              delay: ev.delay || 0,
              fadeIn: ev.action === 'fadeIn' ? (ev.duration || 0) : 0,
              fadeOut: 0,
              muted: false,
              column: 0
            }
                  // APRÈS
          } else if (ev.action === 'fadeOut') {
            // fadeOut est sur le segment de fin lui-même
            if (openTracks[ev.soundId]) {
              openTracks[ev.soundId].endSegmentId = seg.id
              openTracks[ev.soundId].fadeOut = ev.duration || 0
              reconstructed.push(openTracks[ev.soundId])
              delete openTracks[ev.soundId]
            }
          }
          // Plus de cas 'stop' — un stop dans un vieux JSON est ignoré proprement
        })
      })

      // Sons sans événement de fin explicite : fermer au dernier segment
      Object.values(openTracks).forEach(track => {
        const lastSeg = loadedSegments[loadedSegments.length - 1]
        track.endSegmentId = lastSeg?.id ?? track.startSegmentId
        reconstructed.push(track)
      })

      setSoundTracks(reconstructed)
    }

    // Restaurer les vfxTracks
    setVfxTracks(storyData.vfxTracks || [])
    // Afficher une confirmation
    alert('Histoire chargée dans l\'éditeur.\n\nLes modifications non sauvegardées ont été remplacées.')
    
    // Scroll vers l'éditeur de segments
    window.scrollTo({ top: 400, behavior: 'smooth' })
  }

  // Ouvrir l'aperçu depuis StoryLoader
  const handlePreviewStory = (storyData) => {
  const usedSoundIds = new Set(
    (storyData.soundTracks || []).map(t => t.soundId)
  )
  const sounds = soundLibrary.filter(s => usedSoundIds.has(s.id))

  setPreviewStoryData({ ...storyData, sounds })
  setPreviewStartIndex(null)
  setIsPreviewOpen(true)
}
  // Restaurer une ancienne version publiée : republie son contenu tel quel
  // (nouveau commit GitHub — la version actuelle n'est jamais perdue, elle
  // reste elle-même consultable dans l'historique juste après) puis
  // synchronise l'éditeur avec le contenu restauré.
  const handleRestoreVersion = async (storyData) => {
    const adminPassword = sessionStorage.getItem('ili_admin_password')
    if (!adminPassword) {
      alert('Session expirée — reconnecte-toi à l\'admin.')
      return
    }
    const response = await fetch('/api/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        password: adminPassword,
        slug: storyData.id || storySlug,
        storyData
      })
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Erreur inconnue lors de la restauration')
    handleLoadStory(storyData)
    alert('Version restaurée et republiée avec succès.')
  }
  // Ouvrir l'aperçu directement depuis un segment de l'éditeur en cours
  const handlePreviewFromSegment = (index) => {
    if (isSplitView) {
      // En split view : synchroniser directement vers le bon segment
      splitPaneRef.current?.goToSegment(index)
    } else {
      setPreviewStoryData(null)
      setPreviewStartIndex(index)
      setIsPreviewOpen(true)
    }
  }
  // Données pour l'aperçu
  const [previewStoryData, setPreviewStoryData] = useState(null)
  const refTop = useRef(null)
  const refTimeline = useRef(null)
  const refOrchestration = useRef(null)
  const [stickyHeight, setStickyHeight] = useState(89)
  // Inspecteur de segment ouvert (étape 2a) : on lui réserve la place à droite.
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const timelineContainerRef = useRef(null)
  const [timelineRect, setTimelineRect] = useState({ left: 0, right: 0 })
  useEffect(() => {
    let rafId = null
    const updateStickyHeight = () => {
      const tabBar = document.querySelector('[data-sticky="tabbar"]')
      const draftBar = document.querySelector('[data-sticky="draftbar"]')
      const draftBanner = document.querySelector('[data-sticky="draftbanner"]')
      const h = (tabBar?.offsetHeight || 45) + (draftBar?.offsetHeight || 44) + (draftBanner?.offsetHeight || 0)
      // Ne déclenche un re-render QUE si la hauteur a réellement changé —
      // condition indispensable pour ne pas retriggerer le MutationObserver
      // en boucle avec des mises à jour inutiles.
      setStickyHeight(prev => (prev === h ? prev : h))
    }
    // Regrouper les appels avec requestAnimationFrame : si le MutationObserver
    // se déclenche plusieurs fois dans la même frame (ex: undo/redo qui
    // modifie beaucoup d'éléments d'un coup), on ne mesure qu'une seule fois.
    const scheduleUpdate = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(() => {
        rafId = null
        updateStickyHeight()
      })
    }
    scheduleUpdate()
    window.addEventListener('resize', scheduleUpdate)
    // On ne surveille plus que les 3 barres sticky elles-mêmes (et leurs
    // enfants directs), plus jamais tout le <body> — on n'a besoin de savoir
    // que si LEUR hauteur a pu changer, pas de tout changement DOM de la page.
    const targets = ['[data-sticky="tabbar"]', '[data-sticky="draftbar"]', '[data-sticky="draftbanner"]']
      .map(sel => document.querySelector(sel))
      .filter(Boolean)
    const observer = new MutationObserver(scheduleUpdate)
    targets.forEach(el => {
      observer.observe(el, { childList: true, subtree: true, attributes: true })
    })
    return () => {
      window.removeEventListener('resize', scheduleUpdate)
      if (rafId !== null) cancelAnimationFrame(rafId)
      observer.disconnect()
    }
  }, [])
  useEffect(() => {
    const updateTimelineRect = () => {
      if (timelineContainerRef.current) {
        const rect = timelineContainerRef.current.getBoundingClientRect()
        setTimelineRect({ left: rect.left, right: rect.right })
      }
    }
    updateTimelineRect()
    window.addEventListener('resize', updateTimelineRect)
    window.addEventListener('scroll', updateTimelineRect, true)
    return () => {
      window.removeEventListener('resize', updateTimelineRect)
      window.removeEventListener('scroll', updateTimelineRect, true)
    }
  }, [activeSegments.length, isSplitView])

  // États partagés mobile/desktop pour chapitres + gameMode
  const [collapsedChapters, setCollapsedChapters] = useState(new Set())
  const [gameModePanel, setGameModePanel] = useState(null)

  const hiddenSegments = useMemo(() => {
    const hidden = new Set()
    let currentChapterCollapsed = false
    for (let i = 0; i < activeSegments.length; i++) {
      if (activeSegments[i]?.isChapter === true) {
        currentChapterCollapsed = collapsedChapters.has(i)
      } else if (currentChapterCollapsed) {
        hidden.add(i)
      }
    }
    return hidden
  }, [activeSegments, collapsedChapters])
  // Référence stable pour seuilKeys — évite de recréer un nouveau tableau
  // (et donc de casser la mémoïsation de CHAQUE segment de la timeline)
  // à chaque frappe dans un champ texte, où qu'il soit dans la page.
  const currentSeuil = isSerial
    ? (parts[activePartIndex]?.seuil ?? EMPTY_SEUIL)
    : (storyExtraMeta.seuil ?? EMPTY_SEUIL)
  const seuilKeys = useMemo(
    () => currentSeuil.map(q => q.cle).filter(Boolean),
    [currentSeuil]
  )

  const handleToggleChapter = useCallback((index) => {
    setCollapsedChapters(prev => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }, [])

  const handleToggleIsChapter = useCallback((index) => {
    const segment = activeSegments[index]
    if (!segment) return
    const wasChapter = segment?.isChapter === true
    const updated = [...activeSegments]
    if (!wasChapter) {
      updated[index] = typeof segment === 'string'
        ? { text: segment, isChapter: true, isLeader: true }
        : { ...segment, isChapter: true, isLeader: true }
      if (index + 1 < segments.length) {
        const next = segments[index + 1]
        updated[index + 1] = typeof next === 'string'
          ? { text: next, isLeader: true }
          : { ...next, isLeader: true }
      }
    } else {
      updated[index] = typeof segment === 'string'
        ? { text: segment, isChapter: false }
        : { ...segment, isChapter: false }
      setCollapsedChapters(prev => {
        const next = new Set(prev)
        next.delete(index)
        return next
      })
    }
    setActiveSegments(updated)
    saveToHistory(updated, activeSoundTracks, activeVfxTracks)
  }, [activeSegments, activeSoundTracks, activeVfxTracks, isSerial, activePartIndex])
  
  const handleToggleIsLeader = useCallback((index) => {
    const segment = activeSegments[index]
    if (!segment) return
    const updated = [...activeSegments]
    updated[index] = typeof segment === 'string'
      ? { text: segment, isLeader: true }
      : { ...segment, isLeader: !segment.isLeader }
    setActiveSegments(updated)
    saveToHistory(updated, activeSoundTracks, activeVfxTracks)
  }, [activeSegments, activeSoundTracks, activeVfxTracks, isSerial, activePartIndex])
  
  // Construire les données pour l'aperçu en temps réel
  const getCurrentStoryData = () => {
    if (isSerial) {
      const activePart = parts[activePartIndex] ?? {}
      const usedSoundIds = new Set((activePart.soundTracks || []).map(t => t.soundId))
      const sounds = soundLibrary
        .filter(s => usedSoundIds.has(s.id))
        .map(s => ({
          id: s.id,
          url: s.url || (s.filename ? `/sounds/${s.filename}` : `/sounds/${s.id}.mp3`),
          loop: s.loop || false,
        }))
      return {
        title:       storyTitle  || 'Sans titre',
        author:      storyAuthor || 'Anonyme',
        mood:        storyMood        || '',
        genre:       storyGenre       || '',
        description: storyDescription || '',
        masterVolume: activePart.masterVolume ?? 1.0,
        segments:    activePart.segments    || [],
        soundTracks: activePart.soundTracks || [],
        vfxTracks:   activePart.vfxTracks   || [],
        sounds,
      }
    }
    const usedSoundIds = new Set(
      soundTracks.map(t => t.soundId)
    )
    const sounds = soundLibrary
      .filter(s => usedSoundIds.has(s.id))
      .map(s => ({
        id: s.id,
        url: s.url || (s.filename ? `/sounds/${s.filename}` : `/sounds/${s.id}.mp3`),
        loop: s.loop || false,
      }))
    return {
      title:        storyTitle  || 'Sans titre',
      author:       storyAuthor || 'Anonyme',
      mood:         storyMood        || '',
      genre:        storyGenre       || '',
      description:  storyDescription || '',
      masterVolume: storyMasterVolume,
      ...(storyExtraMeta.seuil?.length > 0 && { seuil: storyExtraMeta.seuil }),
      segments: segments.map((seg) => ({
        ...seg,
        text:        typeof seg === 'string' ? seg : seg.text || '',
        audioEvents: seg.audioEvents || [],
      })),
      soundTracks,
      vfxTracks,
      sounds,
    }
  }

  // Réinitialiser pour une nouvelle histoire
  const handleNewStory = () => {
    if (!leaveCurrentWork()) return
    setOpenedFromPublished(false)
    setWorkBase(newWorkBase())
    setOpenNonce(n => n + 1)
    setStoryTitle('')
    setStoryAuthor('')
    setStorySlug('')
    setStoryBookUrl('')
    setStoryMasterVolume(1.0)
    setStoryMood('')
    setStoryGenre('')
    setStoryDescription('')
    setStoryText('')
    setStoryExtraMeta({})
    setSegments([])
    setSoundTracks([])
    setVfxTracks([])
    setIsSerial(false)
    setParts([])
    setActivePartIndex(0)
    setHistory([])
    setHistoryIndex(-1)
    historyRef.current = []
    historyIndexRef.current = -1
    setCutError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Sauvegarder le brouillon (pour PublishPanel)
  const handleSaveDraft = () => {
    // Déclenche une sauvegarde manuelle via le DraftManager
    // On utilise un événement personnalisé pour communiquer avec DraftManager
    window.dispatchEvent(new CustomEvent('ili-save-draft'))
  }

  const SegmentCard = ({ index, segment, segments, setSegments, handleSegmentChange, handleAddSegment, handleCutSegment, handleMergeSegments, handleDeleteSegment, onAddSound }) => {
    const textareaRef = useRef(null);
    const [showCutModal, setShowCutModal] = useState(false);
    const [cutPosition, setCutPosition] = useState(null);

    useEffect(() => {
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
        textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
      }
    }, [segment]);

    const handleTextareaChange = (e) => {
      handleSegmentChange(index, e.target.value);
    };

    const handleCutClick = () => {
      setCutPosition(textareaRef.current.selectionStart);
      setShowCutModal(true);
    };

    const confirmCut = () => {
      handleCutSegment(index, cutPosition);
      setShowCutModal(false);
    };

    return (
      <div style={{
        border: '1px solid #ddd',
        borderRadius: '8px',
        padding: '1rem',
        marginBottom: '1rem',
        backgroundColor: '#fff',
        boxShadow: '0 2px 4px rgba(0,0,0,0.03)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
          <h4 style={{ margin: '0', fontSize: '1.2rem', color: '#555' }}>Segment {index + 1}</h4>
          <button
            onClick={() => handleDeleteSegment(index)}
            style={{
              background: 'none',
              border: 'none',
              color: '#dc3545',
              cursor: 'pointer',
              fontSize: '1.5rem'
            }}
            title="Supprimer"
          >
            ✕
          </button>
        </div>
        <textarea
          ref={textareaRef}
          value={typeof segment === 'string' ? segment : segment.text || ''}
          onChange={handleTextareaChange}
          style={{
            width: '100%',
            padding: '0.5rem',
            fontSize: '1rem',
            border: '1px solid #eee',
            borderRadius: '4px',
            minHeight: '60px',
            overflowY: 'hidden',
            resize: 'none',
            whiteSpace: 'pre-wrap',
            lineHeight: '1.5'
          }}
        />
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
          <button
            onClick={handleCutClick}
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: '#007bff',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
          >
            ✂ Couper ici
          </button>
          {index < segments.length - 1 && (
            <button
              onClick={() => handleMergeSegments(index)}
              style={{
                padding: '0.5rem 1rem',
                backgroundColor: '#ffc107',
                color: '#333',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              ⊕ Fusionner ↓
            </button>
          )}
        </div>
        {showCutModal && (
          <div style={{ marginTop: '0.5rem', padding: '0.5rem', border: '1px dashed #ccc', borderRadius: '4px' }}>
            <p>Couper le segment à la position du curseur ({cutPosition}) ?</p>
            <button onClick={confirmCut} style={{ marginRight: '0.5rem' }}>Confirmer</button>
            <button onClick={() => setShowCutModal(false)}>Annuler</button>
          </div>
        )}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
          <div style={{ flex: 1 }}></div>
          <button
            onClick={() => onAddSound(index)}
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: '#17a2b8',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
          >
            + Son
          </button>
          <button
            onClick={() => handleAddSegment(index)}
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: '#6c757d',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
          >
            + Ajouter un segment
          </button>
        </div>
        
        {/* Afficher les audioEvents du segment */}
        {segment.audioEvents && segment.audioEvents.length > 0 && (
          <div style={{ marginTop: '0.75rem', padding: '0.5rem', backgroundColor: '#f8f9fa', borderRadius: '4px', fontSize: '0.875rem' }}>
            <strong>Sons associés :</strong>
            <ul style={{ margin: '0.25rem 0 0 1rem', padding: 0 }}>
              {segment.audioEvents.map((ae, i) => (
                <li key={i}>
                  {ae.soundId} - {ae.action} (vol: {ae.volume}, loop: {ae.loop ? 'oui' : 'non'})
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  };

  if (!isAuthenticated) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        padding: '2rem'
      }}>
        <h1 style={{ marginBottom: '2rem' }}>Administration ILi</h1>
        <form onSubmit={handleSubmit} style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          width: '100%',
          maxWidth: '300px'
        }}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mot de passe"
            style={{
              padding: '0.75rem',
              fontSize: '1rem',
              border: '1px solid #ccc',
              borderRadius: '4px'
            }}
          />
          {error && (
            <p style={{
              color: 'red',
              margin: '0',
              fontSize: '0.875rem'
            }}>
              {error}
            </p>
          )}
          <button
            type="submit"
            style={{
              padding: '0.75rem',
              fontSize: '1rem',
              backgroundColor: '#007bff',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
          >
            Entrer
          </button>
        </form>
      </div>
    )
  }

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      minHeight: '100vh'
    }}>
      {/* Onglets admin */}
      <div data-sticky="tabbar" style={{ display: 'flex', borderBottom: '1px solid #eee', backgroundColor: '#fff', position: 'sticky', top: 0, zIndex: 100 }}>
        <button
          onClick={() => setAdminTab('stories')}
          style={{
            padding: '0.85rem 1.5rem', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: '0.9rem', fontWeight: adminTab === 'stories' ? 700 : 400,
            color: adminTab === 'stories' ? '#1a1a1a' : '#999',
            borderBottom: adminTab === 'stories' ? '2px solid #1a1a1a' : '2px solid transparent',
          }}
        >Histoires</button>
        <button
          onClick={() => setAdminTab('newsletter')}
          style={{
            padding: '0.85rem 1.5rem', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: '0.9rem', fontWeight: adminTab === 'newsletter' ? 700 : 400,
            color: adminTab === 'newsletter' ? '#1a1a1a' : '#999',
            borderBottom: adminTab === 'newsletter' ? '2px solid #1a1a1a' : '2px solid transparent',
          }}
        >Newsletter</button>
        <button
          onClick={() => setAdminTab('analytics')}
          style={{
            padding: '0.85rem 1.5rem', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: '0.9rem', fontWeight: adminTab === 'analytics' ? 700 : 400,
            color: adminTab === 'analytics' ? '#1a1a1a' : '#999',
            borderBottom: adminTab === 'analytics' ? '2px solid #1a1a1a' : '2px solid transparent',
          }}
        >Analytics</button>
        <button
          onClick={() => setAdminTab('menu')}
          style={{
            padding: '0.85rem 1.5rem', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: '0.9rem', fontWeight: adminTab === 'menu' ? 700 : 400,
            color: adminTab === 'menu' ? '#1a1a1a' : '#999',
            borderBottom: adminTab === 'menu' ? '2px solid #1a1a1a' : '2px solid transparent',
          }}
        >Menu</button>
      </div>

      {/* Contenu selon l'onglet actif */}
      {adminTab === 'newsletter' && (
        <NewsletterPage password={password} />
      )}
      {adminTab === 'analytics' && (
        <AnalyticsDashboard />
      )}
      {adminTab === 'menu' && (
        <MenuManagerPage password={password} />
      )}

      {adminTab === 'stories' && <>
      {/* 1. DraftManager (barre de statut sticky) */}
      <DraftManager
        title={storyTitle}
        author={storyAuthor}
        slug={storySlug}
        bookUrl={storyBookUrl}
        mood={storyMood}
        genre={storyGenre}
        description={storyDescription}
        segments={isSerial ? [] : segments}
        soundTracks={isSerial ? [] : soundTracks}
        vfxTracks={isSerial ? [] : vfxTracks}
        seuil={isSerial ? [] : (storyExtraMeta.seuil ?? [])}
        direction={storyExtraMeta.direction ?? null}
        isSerial={isSerial}
        parts={isSerial ? parts : []}
        masterVolume={storyMasterVolume}
        pastedText={storyText}
        openedFromPublished={openedFromPublished}
        workBase={workBase}
        openNonce={openNonce}
        onOpenWork={handleOpenWork}
        apiRef={draftApiRef}
        onRestore={handleRestoreSnapshot}
        isSplitView={isSplitView}
        onToggleSplit={() => setIsSplitView(v => !v)}
        onOpenPreview={() => { setPreviewStartIndex(null); setIsPreviewOpen(true) }}
      />

      {/* Contenu principal */}
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: isMobile ? '0.75rem' : '2rem',
        paddingBottom: isMobile ? '3rem' : '4rem',
        paddingRight: inspectorOpen && !isMobile ? `calc(${INSPECTOR_WIDTH}px + 1rem)` : (isMobile ? '0.75rem' : '2rem'),
        flex: 1,
      }}>
        <div style={{ 
          width: '100%', 
          // Histoire ouverte sur ordinateur (hors Split) : plus large, pour la timeline et sa zone Musique (09/12/2026)
          maxWidth: !isMobile && !isSplitView && activeSegments.length > 0 ? '1200px' : '800px',
        }}>
{/* Nouvelle histoire */}
          {/* Lot sérénité, étape 5 : le « Nouvelle histoire » du haut a été retiré ;
              il reste celui du panneau de publication, avec sa fenêtre de choix. */}
          {/* 2. StoryLoader (section collapsible) */}
          <StoryLoader
            onLoadStory={handleLoadStory}
            onPreviewStory={handlePreviewStory}
          />

          {/* 3. Section "Créer / Éditer" */}
          <div
            ref={refTop}
            style={{
              padding: isMobile ? '1rem' : '2rem',
              border: '1px solid #eee',
            borderRadius: '8px',
            boxShadow: '0 4px 8px rgba(0,0,0,0.05)',
            backgroundColor: '#fff',
            marginBottom: '2rem'
          }}>
            <h2 style={{ marginBottom: '1.5rem', fontSize: '1.75rem', color: '#333' }}>
              Créer / Éditer une histoire
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <input
                type="text"
                placeholder="Titre de l'histoire"
                value={storyTitle}
                onChange={(e) => {
                  const newTitle = e.target.value
                  setStoryTitle(newTitle)
                  const toSlug = (str) => str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ /g, '-').replace(/[^a-z0-9-]/g, '')
                  setStorySlug([storyAuthor, newTitle].filter(Boolean).map(toSlug).join('-'))
                }}
                style={{ padding: '0.75rem', fontSize: '1rem', border: '1px solid #ccc', borderRadius: '4px' }}
              />
              <input
                type="text"
                placeholder="Auteur de l'histoire"
                value={storyAuthor}
                onChange={(e) => {
                  const newAuthor = e.target.value
                  setStoryAuthor(newAuthor)
                  const toSlug = (str) => str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ /g, '-').replace(/[^a-z0-9-]/g, '')
                  setStorySlug([newAuthor, storyTitle].filter(Boolean).map(toSlug).join('-'))
                }}
                style={{ padding: '0.75rem', fontSize: '1rem', border: '1px solid #ccc', borderRadius: '4px' }}
              />
              {/* Humeur */}
              <input
                type="text"
                placeholder="Humeur (ex : Mélancolie, Tension, Mystère…)"
                value={storyMood}
                onChange={(e) => setStoryMood(e.target.value)}
                style={{ padding: '0.75rem', fontSize: '1rem', border: '1px solid #ccc', borderRadius: '4px' }}
              />
              {/* Genre */}
              <input
                type="text"
                placeholder="Genre (ex : Nouvelle, Roman, Poésie…)"
                value={storyGenre}
                onChange={(e) => setStoryGenre(e.target.value)}
                style={{ padding: '0.75rem', fontSize: '1rem', border: '1px solid #ccc', borderRadius: '4px' }}
              />
              {/* Description */}
              <textarea
                placeholder="Description (2-3 lignes — accroche pour le lecteur)"
                value={storyDescription}
                onChange={(e) => setStoryDescription(e.target.value)}
                rows={3}
                style={{ padding: '0.75rem', fontSize: '1rem', border: '1px solid #ccc', borderRadius: '4px', resize: 'vertical', fontFamily: 'inherit' }}
              />

              {/* ── Master Volume (mode simple) ── */}
              {!isSerial && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: '0.75rem',
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8f9fa',
                  border: '1px solid #e0e0e0',
                  borderRadius: '8px',
                }}>
                  <span style={{ fontSize: '0.82rem', color: '#555', whiteSpace: 'nowrap', minWidth: '110px' }}>
                    🔊 Volume master
                  </span>
                  <input
                    type="range" min="0.3" max="1.5" step="0.05"
                    value={storyMasterVolume}
                    onChange={e => setStoryMasterVolume(parseFloat(e.target.value))}
                    style={{ flex: 1, accentColor: '#17a2b8' }}
                  />
                  <span style={{
                    fontSize: '0.82rem', fontWeight: 600, color: '#17a2b8',
                    minWidth: '38px', textAlign: 'right',
                  }}>
                    {Math.round(storyMasterVolume * 100)}%
                  </span>
                  {storyMasterVolume !== 1.0 && (
                    <button
                      type="button"
                      onClick={() => setStoryMasterVolume(1.0)}
                      title="Réinitialiser à 100%"
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        fontSize: '0.72rem', color: '#aaa', padding: '0 4px',
                      }}
                    >↺</button>
                  )}
                </div>
              )}
              {/* ── Toggle Histoire simple / Série ── */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: '0.75rem',
                padding: '0.75rem 1rem',
                backgroundColor: isSerial ? 'rgba(139,92,246,0.06)' : '#f8f9fa',
                border: `1px solid ${isSerial ? 'rgba(139,92,246,0.25)' : '#e0e0e0'}`,
                borderRadius: '8px',
              }}>
                <button
                  type="button"
                  onClick={() => {
                    const next = !isSerial
                    setIsSerial(next)
                    if (next && parts.length === 0) {
                      // Migrer les segments/soundTracks/vfxTracks existants dans la partie 1
                      setParts([{
                        ...makeNewPart(0),
                        segments:    segments,
                        soundTracks: soundTracks,
                        vfxTracks:   vfxTracks,
                      }])
                    }
                    if (!next) {
                      // Migrer la partie 0 vers les states simples
                      const p0 = parts[0]
                      if (p0) {
                        setSegments(p0.segments    || [])
                        setSoundTracks(p0.soundTracks || [])
                        setVfxTracks(p0.vfxTracks   || [])
                      }
                      setParts([])
                      setActivePartIndex(0)
                    }
                  }}
                  style={{
                    position: 'relative', width: '42px', height: '24px', padding: 0,
                    backgroundColor: isSerial ? '#8B5CF6' : '#ccc',
                    border: 'none', borderRadius: '12px', cursor: 'pointer',
                    transition: 'background-color 0.2s', flexShrink: 0,
                  }}
                >
                  <span style={{
                    position: 'absolute', top: '3px',
                    left: isSerial ? '21px' : '3px',
                    width: '18px', height: '18px',
                    backgroundColor: '#fff', borderRadius: '50%',
                    transition: 'left 0.2s', display: 'block',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  }} />
                </button>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: isSerial ? '#7C3AED' : '#555' }}>
                    {isSerial ? 'Série (multi-parties)' : 'Histoire simple'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#999', marginTop: '1px' }}>
                    {isSerial
                      ? 'Chaque partie a ses propres segments, audio et VFX.'
                      : 'Une seule timeline — comportement actuel.'}
                  </div>
                </div>
              </div>

              <input
                type="text"
                placeholder="ID / Slug (ex: la-parure)"
                value={storySlug}
                onChange={(e) => setStorySlug(e.target.value.toLowerCase().replace(/ /g, '-').replace(/[^a-z0-9-]/g, ''))}
                style={{ padding: '0.75rem', fontSize: '1rem', border: '1px solid #ccc', borderRadius: '4px' }}
              />
              <div style={{ position: 'relative' }}>
                {/* ── Seuil — questions avant lecture ── */}
              <SeuilEditor
                seuil={isSerial
                  ? (parts[activePartIndex]?.seuil ?? [])
                  : (storyExtraMeta.seuil ?? [])}
                onChange={(newSeuil) => {
                  if (isSerial) {
                    setParts(prev => {
                      const next = [...prev]
                      next[activePartIndex] = { ...next[activePartIndex], seuil: newSeuil }
                      return next
                    })
                  } else {
                    setStoryExtraMeta(prev => ({ ...prev, seuil: newSeuil }))
                  }
                }}
              />
              <input
                type="url"
                placeholder="URL librairie (ex: https://www.librairiesindependantes.com/product/...)"
                  value={storyBookUrl}
                  onChange={(e) => setStoryBookUrl(e.target.value)}
                  style={{ padding: '0.75rem', fontSize: '1rem', border: '1px solid #ccc', borderRadius: '4px', width: '100%', boxSizing: 'border-box' }}
                />
                {!storyBookUrl && (
                  <a
                    href="https://www.librairiesindependantes.com"
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: 'block', marginTop: '0.3rem', fontSize: '0.78rem', color: '#888', textDecoration: 'underline' }}
                  >
                    Trouver l'URL sur librairiesindependantes.com →
                  </a>
                )}
              </div>
              {/* ── Onglets de parties (mode série uniquement) ── */}
              {isSerial && (
                <div style={{ marginTop: '0.5rem' }}>
                  {/* Barre d'onglets */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: '4px',
                    borderBottom: '2px solid #e0e0e0', paddingBottom: '0',
                    overflowX: 'auto', flexWrap: 'nowrap',
                  }}>
                    {parts.map((part, pi) => (
                      <div key={part.id} style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => setActivePartIndex(pi)}
                          style={{
                            padding: '7px 14px', fontSize: '0.82rem', border: 'none',
                            borderBottom: pi === activePartIndex ? '2px solid #8B5CF6' : '2px solid transparent',
                            marginBottom: '-2px',
                            backgroundColor: pi === activePartIndex ? 'rgba(139,92,246,0.08)' : 'transparent',
                            color: pi === activePartIndex ? '#7C3AED' : '#666',
                            fontWeight: pi === activePartIndex ? 700 : 400,
                            cursor: 'pointer', borderRadius: '4px 4px 0 0',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {part.title || `Partie ${pi + 1}`}
                        </button>
                        {parts.length > 1 && (
                          <button
                            type="button"
                            title="Supprimer cette partie"
                            onClick={() => {
                              if (!window.confirm(`Supprimer "${part.title || `Partie ${pi + 1}`}" ? Cette action est irréversible.`)) return
                              const next = parts.filter((_, i) => i !== pi)
                              setParts(next)
                              setActivePartIndex(Math.min(activePartIndex, next.length - 1))
                            }}
                            style={{
                              background: 'none', border: 'none', cursor: 'pointer',
                              fontSize: '0.7rem', color: '#ccc', padding: '0 2px 0 0',
                              lineHeight: 1, marginBottom: '-2px',
                            }}
                          >✕</button>
                        )}
                      </div>
                    ))}
                    {/* Bouton ＋ Partie */}
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...parts, makeNewPart(parts.length)]
                        setParts(next)
                        setActivePartIndex(next.length - 1)
                      }}
                      style={{
                        padding: '6px 10px', fontSize: '0.82rem',
                        backgroundColor: 'transparent', border: '1px dashed #ccc',
                        borderRadius: '4px', cursor: 'pointer', color: '#999',
                        whiteSpace: 'nowrap', flexShrink: 0, marginLeft: '4px',
                      }}
                    >＋ Partie</button>
                  </div>

                  {/* Contenu de la partie active */}
                  {parts[activePartIndex] && (
                    <div style={{
                      border: '1px solid #e0e0e0', borderTop: 'none',
                      borderRadius: '0 0 8px 8px', padding: '1rem',
                      backgroundColor: 'rgba(139,92,246,0.03)',
                      display: 'flex', flexDirection: 'column', gap: '0.75rem',
                    }}>
                      <input
                        type="text"
                        placeholder="Titre de la partie (ex : Partie I)"
                        value={parts[activePartIndex].title}
                        onChange={(e) => setParts(prev => {
                          const next = [...prev]
                          next[activePartIndex] = { ...next[activePartIndex], title: e.target.value }
                          return next
                        })}
                        style={{ padding: '0.6rem', fontSize: '0.9rem', border: '1px solid #ddd', borderRadius: '4px' }}
                      />
                      <input
                        type="text"
                        placeholder="Sous-titre (ex : L'atelier du peintre)"
                        value={parts[activePartIndex].subtitle}
                        onChange={(e) => setParts(prev => {
                          const next = [...prev]
                          next[activePartIndex] = { ...next[activePartIndex], subtitle: e.target.value }
                          return next
                        })}
                        style={{ padding: '0.6rem', fontSize: '0.9rem', border: '1px solid #ddd', borderRadius: '4px' }}
                      />
                      <textarea
                        placeholder="Description de la partie (facultatif)"
                        value={parts[activePartIndex].description}
                        onChange={(e) => setParts(prev => {
                          const next = [...prev]
                          next[activePartIndex] = { ...next[activePartIndex], description: e.target.value }
                          return next
                        })}
                        rows={2}
                        style={{ padding: '0.6rem', fontSize: '0.9rem', border: '1px solid #ddd', borderRadius: '4px', resize: 'vertical', fontFamily: 'inherit' }}
                      />
                      {/* ── Master Volume (par partie) ── */}
                      <div style={{
                        display: 'flex', alignItems: 'center', gap: '0.75rem',
                        padding: '0.6rem 0.75rem',
                        backgroundColor: '#fff',
                        border: '1px solid #ddd',
                        borderRadius: '6px',
                      }}>
                        <span style={{ fontSize: '0.78rem', color: '#555', whiteSpace: 'nowrap', minWidth: '100px' }}>
                          🔊 Volume master
                        </span>
                        <input
                          type="range" min="0.3" max="1.5" step="0.05"
                          value={parts[activePartIndex].masterVolume ?? 1.0}
                          onChange={e => setParts(prev => {
                            const next = [...prev]
                            next[activePartIndex] = { ...next[activePartIndex], masterVolume: parseFloat(e.target.value) }
                            return next
                          })}
                          style={{ flex: 1, accentColor: '#8B5CF6' }}
                        />
                        <span style={{
                          fontSize: '0.78rem', fontWeight: 600, color: '#8B5CF6',
                          minWidth: '38px', textAlign: 'right',
                        }}>
                          {Math.round((parts[activePartIndex].masterVolume ?? 1.0) * 100)}%
                        </span>
                        {(parts[activePartIndex].masterVolume ?? 1.0) !== 1.0 && (
                          <button
                            type="button"
                            onClick={() => setParts(prev => {
                              const next = [...prev]
                              next[activePartIndex] = { ...next[activePartIndex], masterVolume: 1.0 }
                              return next
                            })}
                            title="Réinitialiser à 100%"
                            style={{
                              background: 'none', border: 'none', cursor: 'pointer',
                              fontSize: '0.72rem', color: '#aaa', padding: '0 4px',
                            }}
                          >↺</button>
                        )}
                      </div>
                      {/* Sélecteur 3 états : Brouillon / Publiée / Choix multiple */}
                      {(() => {
                        const part = parts[activePartIndex]
                        const vis = part.visibility || (part.published ? 'published' : 'draft')
                        const setVis = (v) => setParts(prev => {
                          const next = [...prev]
                          next[activePartIndex] = {
                            ...next[activePartIndex],
                            visibility: v,
                            published: v !== 'draft',
                          }
                          return next
                        })
                        const opts = [
                          { key: 'draft',     label: 'Brouillon',       color: '#92654a', desc: 'Inaccessible aux lecteurs' },
                          { key: 'published', label: 'Publiée',          color: '#28a745', desc: 'Visible dans la liste' },
                          { key: 'choice',    label: 'Choix multiple',   color: '#a78bfa', desc: 'Accessible via bifurcation, cachée dans la liste' },
                        ]
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'rgba(0,0,0,0.45)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                              Visibilité
                            </span>
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                              {opts.map(o => (
                                <button
                                  key={o.key}
                                  type="button"
                                  onClick={() => setVis(o.key)}
                                  style={{
                                    flex: 1,
                                    padding: '0.45rem 0.3rem',
                                    fontSize: '0.75rem',
                                    fontWeight: vis === o.key ? 700 : 400,
                                    backgroundColor: vis === o.key ? o.color + '1a' : '#f8f9fa',
                                    color: vis === o.key ? o.color : '#888',
                                    border: `1.5px solid ${vis === o.key ? o.color + '66' : '#e0e0e0'}`,
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    transition: 'all 0.15s ease',
                                    lineHeight: 1.2,
                                  }}
                                >{o.label}</button>
                              ))}
                            </div>
                            <span style={{ fontSize: '0.7rem', color: '#aaa' }}>
                              {opts.find(o => o.key === vis)?.desc}
                            </span>
                          </div>
                        )
                      })()}
                    </div>
                  )}
                </div>
              )}

              <textarea
                placeholder="Colle ton texte ici (10 lignes minimum)"
                value={storyText}
                onChange={(e) => setStoryText(e.target.value)}
                rows="10"
                style={{ padding: '0.75rem', fontSize: '1rem', border: '1px solid #ccc', borderRadius: '4px', minHeight: '200px' }}
              ></textarea>

              <div style={{ marginTop: '0.5rem' }}>
                <label htmlFor="granularity-slider" style={{ display: 'block', marginBottom: '0.5rem' }}>
                  Granularité : {granularity}/10
                </label>
                {isMobile ? (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888' }}>Courts ①</span>
                      <span style={{ fontSize: '0.7rem', color: '#888' }}>Larges ⑩</span>
                    </div>
                    <input
                      type="range"
                      id="granularity-slider"
                      min="1"
                      max="10"
                      value={granularity}
                      onChange={(e) => setGranularity(Number(e.target.value))}
                      style={{ width: '100%', accentColor: '#28a745' }}
                    />
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <span style={{ fontSize: '0.75rem', color: '#555', whiteSpace: 'nowrap' }}>1 = segments très courts et percutants</span>
                    <input
                      type="range"
                      id="granularity-slider"
                      min="1"
                      max="10"
                      value={granularity}
                      onChange={(e) => setGranularity(Number(e.target.value))}
                      style={{ flex: 1 }}
                    />
                    <span style={{ fontSize: '0.75rem', color: '#555', whiteSpace: 'nowrap' }}>10 = segments larges et respirés</span>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '0.5rem', marginTop: '1rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', flex: 1 }}>
                  <button
                    onClick={handleCutText}
                    disabled={isCutting || !storyText.trim()}
                    style={{
                      padding: '0.75rem 1.5rem',
                      fontSize: '1rem',
                      backgroundColor: storyText.trim() && !isCutting ? '#28a745' : '#ccc',
                      color: 'white',
                      border: 'none',
                      borderRadius: '4px',
                      cursor: storyText.trim() && !isCutting ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {isCutting ? "Découpage en cours..." : "Découper le texte"}
                  </button>
                  {segments.length > 0 && (
                    <button
                      onClick={() => {
                        // Injecte un faux keyup pour forcer la désactivation du mode découpe
                        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Meta', bubbles: true }))
                        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', bubbles: true }))
                      }}
                      title="Forcer la désactivation du mode découpe si bloqué"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.2rem 0.6rem',
                        fontSize: '0.72rem',
                        backgroundColor: 'transparent',
                        color: '#bbb',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        alignSelf: 'flex-start',
                        opacity: 0.7,
                        transition: 'opacity 0.15s ease',
                      }}
                      onMouseEnter={e => e.currentTarget.style.opacity = '1'}
                      onMouseLeave={e => e.currentTarget.style.opacity = '0.7'}
                    >
                      <span style={{ fontSize: '0.85rem' }}>✂</span>
                      <span>réinitialiser mode découpe</span>
                    </button>
                  )}
                </div>
                
                
              </div>
              {cutError && (
                <p style={{ color: 'red', margin: '0.5rem 0 0 0', fontSize: '0.875rem' }}>
                  Erreur: {cutError}
                </p>
              )}

              {activeSegments.length > 0 && (
                <>
                  {/* Timeline Audio unifiée avec éditeur de segments */}
                  <div
                    ref={refTimeline}
                    style={{ 
                      marginTop: '2rem', 
                      borderTop: '1px solid #eee', 
                      paddingTop: '1.5rem',
                      scrollMarginTop: `${stickyHeight + 12}px`,
                    }}
                  >
                    {isMobile ? (
                      /* ── Vue mobile : liste simple des segments ── */
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
                        {/* Conteneur scrollable */}
                        <div style={{
                          height: '60vh',
                          overflowY: 'auto',
                          border: '1px solid #e0e0e0',
                          borderRadius: '8px',
                          padding: '6px',
                          backgroundColor: '#f8f9fa',
                        }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#555' }}>
                            Segments ({activeSegments.length})
                          </span>
                          <span style={{ fontSize: '0.72rem', color: '#aaa' }}>
                            Double-tap pour éditer
                          </span>
                        </div>
                        {activeSegments.map((segment, index) => (
                          <MobileSegmentCard
                            key={segment?.id || index}
                            segment={segment}
                            index={index}
                            segments={activeSegments}
                            setSegments={setActiveSegments}
                            soundTracks={activeSoundTracks}
                            setSoundTracks={setActiveSoundTracks}
                            vfxTracks={activeVfxTracks}
                            saveToHistory={saveToHistory}
                            collapsedChapters={collapsedChapters}
                            onToggleChapter={handleToggleChapter}
                            onToggleIsLeader={handleToggleIsLeader}
                            onToggleIsChapter={handleToggleIsChapter}
                            onGameMode={(idx) => setGameModePanel(idx)}
                            isHidden={hiddenSegments.has(index)}
                          />
                        ))}
                               
                        </div>{/* fin conteneur scrollable */}
                        {/* Note d'information */}
                        <div style={{
                          marginTop: '0.5rem',
                          padding: '0.75rem',
                          backgroundColor: '#fff8e1',
                          border: '1px solid #ffe082',
                          borderRadius: '6px',
                          fontSize: '0.78rem',
                          color: '#795548',
                          lineHeight: 1.4
                        }}>
                          💡 La timeline audio et les effets VFX sont disponibles sur ordinateur uniquement.
                        </div>
                      </div>
                    ) : (
                      <div
                        ref={timelineContainerRef}
                        style={{
                          height: '850px',
                          marginBottom: '2rem',
                          transition: 'opacity 0.2s ease',
                        }}>
                        <UnifiedSegmentsTimeline
                          segments={activeSegments}
                          soundTracks={activeSoundTracks}
                          timelineLeft={timelineRect.left}
                          parts={isSerial ? parts : []}
                          soundLibrary={soundLibrary}
                          vfxTracks={activeVfxTracks}
                          onSegmentsChange={setActiveSegments}
                          onSoundTracksChange={setActiveSoundTracks}
                          onVfxTracksChange={setActiveVfxTracks}
                          onSaveToHistory={() => saveToHistory(segments, soundTracks, vfxTracks)}
                          adminPassword={password}
                          onPreviewFromSegment={handlePreviewFromSegment}
                          splitViewOffset={isSplitView ? 400 : 0}
                          inspectorTopOffset={stickyHeight}
                          onInspectorChange={setInspectorOpen}
                          masterVolume={isSerial ? (parts[activePartIndex]?.masterVolume ?? 1.0) : storyMasterVolume}
                          onMasterVolumeChange={isSerial
                            ? (v) => setParts(prev => { const next = [...prev]; next[activePartIndex] = { ...next[activePartIndex], masterVolume: v }; return next })
                            : setStoryMasterVolume
                          }
                          seuilKeys={seuilKeys}
                          onSoundsImported={(updatedSounds) => {
                            if (Array.isArray(updatedSounds) && updatedSounds.length > 0) {
                              const urlMap = {}
                              const deletedIds = new Set()
                              updatedSounds.forEach(s => {
                                if (s.id && s.url) urlMap[s.id] = s.url
                                if (s.id && s.url === null) deletedIds.add(s.id)
                              })
                              setSoundLibrary(prev => {
                                const knownIds = new Set(prev.map(s => s.id))
                                // Mettre à jour les sons déjà connus (URL ajoutée/supprimée)
                                const updated = prev.map(sound => {
                                  if (urlMap[sound.id]) return { ...sound, url: urlMap[sound.id] }
                                  if (deletedIds.has(sound.id)) return { ...sound, url: null }
                                  return sound
                                })
                                // Ajouter les sons tout nouveaux (importés via SoundImporter,
                                // absents du JSON local ET de la soundLibrary en mémoire)
                                const newSounds = updatedSounds.filter(s => s.id && !knownIds.has(s.id))
                                return [...updated, ...newSounds]
                              })
                              setSoundTracks(prev => {
                                const patched = prev.map(track => {
                                  if (!urlMap[track.soundId]) return track
                                  const { broken, ...rest } = track
                                  return { ...rest, muted: false }
                                })
                                const seen = new Map()
                                const deduped = []
                                for (const t of patched) {
                                  if (!t.broken) {
                                    seen.set(`${t.soundId}|${t.startSegmentId}`, true)
                                  }
                                }
                                for (const t of patched) {
                                  if (t.broken && seen.has(`${t.soundId}|${t.startSegmentId}`)) {
                                    continue
                                  }
                                  deduped.push(t)
                                }
                                return deduped
                              })
                            }
                          }}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Direction artistique : ce que l'auteur indique avant les deux prompts */}
          {activeSegments.length > 0 && (
            <DirectionCard direction={storyExtraMeta.direction} segments={activeSegments} onOpen={() => setIsDirectionOpen(true)} />
          )}
          {/* 4. FormattingPanel — avant l'orchestration, comme décidé */}
          {activeSegments.length > 0 && (
            <FormattingPanel
              segments={activeSegments}
              onSegmentsChange={setActiveSegments}
              onSaveToHistory={() => saveToHistory(segments, soundTracks, vfxTracks)}
              workInfo={{ genre: storyGenre, mood: storyMood }}
              direction={storyExtraMeta.direction}
              exportRef={copyFormattingRef}
              vfxTracks={activeVfxTracks}
              onVfxTracksChange={setActiveVfxTracks}
            />
          )}
          {/* 5. OrchestrationPanel */}
          <div ref={refOrchestration} style={{ scrollMarginTop: `${stickyHeight + 12}px` }} />
          {activeSegments.length > 0 && (
            <OrchestrationPanel
              segments={activeSegments}
              soundLibrary={soundLibrary}
              soundLibraryReady={soundLibraryReady}
              workInfo={{ genre: storyGenre, mood: storyMood }}
              vfxTracks={activeVfxTracks}
              direction={storyExtraMeta.direction}
              exportRef={copySoundsRef}
              soundTracks={activeSoundTracks}
              onSoundTracksChange={setActiveSoundTracks}
              onSegmentsChange={setActiveSegments}
              onSaveToHistory={() => saveToHistory(segments, soundTracks, vfxTracks)}
            />
          )}

          {/* 5. PublishPanel */}
          <PublishPanel
            title={storyTitle}
            author={storyAuthor}
            slug={storySlug}
            bookUrl={storyBookUrl}
            mood={storyMood}
            genre={storyGenre}
            description={storyDescription}
            masterVolume={isSerial ? 1.0 : storyMasterVolume}
            segments={isSerial ? [] : segments}
            soundTracks={isSerial ? [] : soundTracks}
            vfxTracks={isSerial ? [] : vfxTracks}
            isSerial={isSerial}
            parts={isSerial ? parts : []}
            seuil={isSerial ? [] : (storyExtraMeta.seuil ?? [])}
            soundLibrary={soundLibrary}
            onNewStory={handleNewStory}
            onSaveDraft={handleSaveDraft}
            onPreviewVersion={handlePreviewStory}
            onRestoreVersion={handleRestoreVersion}
          />
        </div>
      </div>
      {/* SplitPreviewPane — panneau aperçu latéral */}
      {isSplitView && activeSegments.length > 0 && adminTab === 'stories' && (
        <SplitPreviewPane
          ref={splitPaneRef}
          storyData={getCurrentStoryData()}
          soundLibrary={soundLibrary}
          onClose={() => setIsSplitView(false)}
          topOffset={stickyHeight}
          leftOffset={timelineRect.right > 0 ? timelineRect.right + 10 : null}
        />
      )}
      {/* Modal SoundPicker */}
      {showSoundPicker !== null && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }} onClick={() => setShowSoundPicker(null)}>
          <div style={{
            backgroundColor: '#fff',
            borderRadius: '8px',
            padding: '2rem',
            maxWidth: '700px',
            width: '90%',
            maxHeight: '80vh',
            overflow: 'auto'
          }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0 }}>Sélectionner un son</h3>
              <button
                onClick={() => setShowSoundPicker(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '1.5rem',
                  cursor: 'pointer',
                  color: '#666'
                }}
              >
                ✕
              </button>
            </div>

            {/* Champ de recherche */}
            <input
              type="text"
              placeholder="Rechercher (label, tags, mood)..."
              value={soundSearch}
              onChange={(e) => setSoundSearch(e.target.value)}
              style={{
                width: '100%',
                padding: '0.75rem',
                fontSize: '1rem',
                border: '1px solid #ccc',
                borderRadius: '4px',
                marginBottom: '1rem'
              }}
            />

            {/* Filtres rapides */}
            <div style={{ marginBottom: '1rem' }}>
              <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.875rem', color: '#666' }}>Catégories :</p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                {FILTER_CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    onClick={() => toggleFilter('categories', cat)}
                    style={{
                      padding: '0.25rem 0.75rem',
                      fontSize: '0.75rem',
                      backgroundColor: activeFilters.categories.includes(cat) ? '#007bff' : '#e9ecef',
                      color: activeFilters.categories.includes(cat) ? '#fff' : '#333',
                      border: 'none',
                      borderRadius: '999px',
                      cursor: 'pointer'
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.875rem', color: '#666' }}>Mood :</p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                {FILTER_MOOD.map(mood => (
                  <button
                    key={mood}
                    onClick={() => toggleFilter('mood', mood)}
                    style={{
                      padding: '0.25rem 0.75rem',
                      fontSize: '0.75rem',
                      backgroundColor: activeFilters.mood.includes(mood) ? '#28a745' : '#e9ecef',
                      color: activeFilters.mood.includes(mood) ? '#fff' : '#333',
                      border: 'none',
                      borderRadius: '999px',
                      cursor: 'pointer'
                    }}
                  >
                    {mood}
                  </button>
                ))}
              </div>

              <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.875rem', color: '#666' }}>Intensité :</p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {FILTER_INTENSITY.map(int => (
                  <button
                    key={int}
                    onClick={() => toggleFilter('intensity', int)}
                    style={{
                      padding: '0.25rem 0.75rem',
                      fontSize: '0.75rem',
                      backgroundColor: activeFilters.intensity.includes(int) ? '#dc3545' : '#e9ecef',
                      color: activeFilters.intensity.includes(int) ? '#fff' : '#333',
                      border: 'none',
                      borderRadius: '999px',
                      cursor: 'pointer'
                    }}
                  >
                    {int}
                  </button>
                ))}
              </div>
            </div>

            {/* Liste des sons filtrés */}
            <div style={{ borderTop: '1px solid #eee', paddingTop: '1rem' }}>
              <p style={{ fontSize: '0.875rem', color: '#666', marginBottom: '0.5rem' }}>
                {filteredSounds.length} son(s) trouvé(s)
              </p>
              
              {filteredSounds.length === 0 ? (
                <p style={{ textAlign: 'center', color: '#999', padding: '2rem' }}>Aucun son ne correspond aux filtres</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {filteredSounds.slice(0, 20).map(sound => (
                    <div
                      key={sound.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.5rem',
                        border: '1px solid #eee',
                        borderRadius: '4px',
                        backgroundColor: '#fafafa'
                      }}
                    >
                      <button
                        onClick={() => playSoundPreview(sound)}
                        style={{
                          padding: '0.25rem 0.5rem',
                          fontSize: '0.75rem',
                          backgroundColor: '#28a745',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        ▶ 3s
                      </button>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 'bold', fontSize: '0.875rem' }}>{sound.label}</div>
                        <div style={{ fontSize: '0.75rem', color: '#666' }}>
                          {sound.id} {sound.loop && '🔁'}
                          {sound.tags && sound.tags.length > 0 && (
                            <span> — {sound.tags.slice(0, 3).join(', ')}</span>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => addSoundToSegment(showSoundPicker, sound)}
                        style={{
                          padding: '0.25rem 0.75rem',
                          fontSize: '0.75rem',
                          backgroundColor: '#17a2b8',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer'
                        }}
                      >
                        + Ajouter
                      </button>
                    </div>
                  ))}
                  {filteredSounds.length > 20 && (
                    <p style={{ textAlign: 'center', color: '#999', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                      ... et {filteredSounds.length - 20} autres sons
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* GameModePanel mobile */}
      {gameModePanel !== null && (
        <GameModePanel
          segment={activeSegments[gameModePanel]}
          segmentIndex={gameModePanel}
          parts={isSerial ? parts : []}
          soundLibrary={soundLibrary}
          soundTracks={activeSoundTracks}
          onSoundTracksChange={setActiveSoundTracks}
          onSaveToHistory={() => saveToHistory(activeSegments, activeSoundTracks, activeVfxTracks)}
          onSave={(idx, gameMode) => {
            const updated = [...activeSegments]
            updated[idx] = { ...updated[idx], gameMode }
            setActiveSegments(updated)
            saveToHistory(updated, activeSoundTracks, activeVfxTracks)
            setGameModePanel(null)
          }}
          onDelete={(idx) => {
            const updated = [...activeSegments]
            const { gameMode, ...rest } = updated[idx]
            updated[idx] = rest
            setActiveSegments(updated)
            saveToHistory(updated, activeSoundTracks, activeVfxTracks)
            setGameModePanel(null)
          }}
          onClose={() => setGameModePanel(null)}
        />
      )}

      {/* StoryPreviewModal */}
      <StoryPreviewModal
        isOpen={isPreviewOpen}
        storyData={previewStoryData || getCurrentStoryData()}
        startSegmentIndex={previewStartIndex}
        onClose={() => { setIsPreviewOpen(false); setPreviewStartIndex(null); setPreviewStoryData(null) }}
      />

      </> /* fin onglet stories */}
      {isDirectionOpen && activeSegments.length > 0 && (
        <DirectionStudio
          direction={storyExtraMeta.direction}
          onDirectionChange={(direction) => setStoryExtraMeta(prev => ({ ...prev, direction }))}
          segments={activeSegments}
          soundTracks={activeSoundTracks}
          vfxTracks={activeVfxTracks}
          onSegmentsChange={setActiveSegments}
          onSoundTracksChange={setActiveSoundTracks}
          onVfxTracksChange={setActiveVfxTracks}
          onCopyFormatting={() => copyFormattingRef.current?.()}
          onCopySounds={() => copySoundsRef.current?.()}
          onClose={() => setIsDirectionOpen(false)}
        />
      )}
      {/* ── Panneau latéral flottant (ancres + undo/redo) ── */}
      {adminTab === 'stories' && activeSegments.length > 0 && (
        <div style={{
          position: 'fixed',
          right: '1rem',
          top: '50%',
          transform: 'translateY(-50%)',
          zIndex: 500,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          backgroundColor: 'rgba(18,18,18,0.92)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '12px',
          overflow: 'hidden',
          boxShadow: '0 4px 20px rgba(0,0,0,0.35)',
          minWidth: '110px',
        }}>
          {/* ── Ancres ── */}
          {[
            { ref: refTop,          label: 'Haut',        icon: '⬆' },
            { ref: refTimeline,     label: 'Timeline',    icon: '▦'  },
            { go: () => setIsDirectionOpen(true), label: 'Direction', icon: '🎨' },
            { ref: refOrchestration,label: 'Publication', icon: '🎼' },
          ].map(({ ref, go, label, icon }, i, arr) => (
            <button
              key={label}
              onClick={go || (() => ref.current?.scrollIntoView({ behavior: 'instant', block: 'start' }))}
              title={label}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.55rem 0.85rem',
                backgroundColor: 'transparent',
                color: 'rgba(255,255,255,0.78)',
                border: 'none',
                borderBottom: i < arr.length - 1 ? '1px solid rgba(255,255,255,0.07)' : 'none',
                cursor: 'pointer',
                fontSize: '0.72rem',
                fontWeight: 500,
                whiteSpace: 'nowrap',
                textAlign: 'left',
                transition: 'background 0.12s',
              }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.08)'}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <span style={{ fontSize: '0.8rem' }}>{icon}</span>
              <span>{label}</span>
            </button>
          ))}

          {/* ── Séparateur ── */}
          <div style={{ height: '1px', backgroundColor: 'rgba(255,255,255,0.12)', margin: '0' }} />

          {/* ── Undo / Redo ── */}
          {[
            { label: '↩', title: 'Annuler (⌘Z)',        onClick: handleUndo, enabled: historyIndex > 0 },
            { label: '↪', title: 'Rétablir (⌘⇧Z)',      onClick: handleRedo, enabled: historyIndex < history.length - 1 },
          ].map(({ label, title, onClick, enabled }) => (
            <button
              key={title}
              onClick={onClick}
              disabled={!enabled}
              title={title}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0.5rem',
                backgroundColor: 'transparent',
                color: enabled ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.2)',
                border: 'none',
                cursor: enabled ? 'pointer' : 'not-allowed',
                fontSize: '1rem',
                transition: 'background 0.12s',
              }}
              onMouseEnter={e => { if (enabled) e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.08)' }}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Bouton de déconnexion */}
      <button
        onClick={handleLogout}
        style={{
          padding: '0.75rem 1.5rem',
          fontSize: '1rem',
          backgroundColor: '#6c757d',
          color: 'white',
          border: 'none',
          borderRadius: '4px',
          cursor: 'pointer',
          margin: '1rem 2rem',
          alignSelf: 'flex-end',
          maxWidth: '800px',
          width: 'fit-content'
        }}
      >
        Se déconnecter
      </button>
    </div>
  )
}

export default AdminPage