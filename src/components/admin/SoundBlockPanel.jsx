import { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Howl } from 'howler'
import { SOUND_BLOCK_COLORS, getVolumeColor } from './constants'
import InlineWaveform from './InlineWaveform'
import SoundLibraryPicker from './SoundLibraryPicker'
import AudioEngine from '../../engine/AudioEngine'
import OrchestrationFicheCard from './OrchestrationFicheCard'
import { hasOrchestrationFiche } from '../../utils/ficheCard'
// ── Conversion gain linéaire (ce qu'utilise Howler) ↔ position perceptuelle ──
// L'oreille perçoit le volume de façon logarithmique, pas linéaire (c'est
// pourquoi les faders de consoles de mixage sont calibrés en dB). On mappe
// donc le gain sur une échelle dB entre -60dB (silence perçu) et 0dB (max),
// pour qu'un même écart de position "sonne" comme un même écart de volume,
// quel que soit l'endroit de l'échelle.
const MIN_DB = -60
const gainToPerceptual = (gain) => {
  const g = Math.max(0, Math.min(1, gain))
  if (g <= 0) return 0
  const db = Math.max(MIN_DB, 20 * Math.log10(g))
  return (db - MIN_DB) / (0 - MIN_DB)
}
const perceptualToGain = (perceptual) => {
  const p = Math.max(0, Math.min(1, perceptual))
  if (p <= 0) return 0
  const db = MIN_DB + p * (0 - MIN_DB)
  return Math.pow(10, db / 20)
}
function SoundBlockPanel({
  soundTrack, 
  sound, 
  segments,
  soundLibrary,
  adminPassword,
  onRealTimeUpdate,
  onClose,
  onDelete,
  onSoundReplace,
  onSoundsImported,
  // Inspecteur de segment (étape 2a, 13/12/2026) : le panneau est ancré dans
  // l'inspecteur. Chaque réglage s'applique en direct (onLiveChange) ; en le
  // repliant, on enregistre une étape d'historique (onCommit).
  onLiveChange,
  onCommit,
  onCollapse,
}) {
  const [editedTrack, setEditedTrack] = useState({ ...soundTrack })
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const isGhost = soundTrack.broken === true
  const [tab, setTab] = useState(isGhost ? 'find' : 'set')
  const [showSegPop, setShowSegPop] = useState(false)
  const [showSoundPicker, setShowSoundPicker] = useState(false)
  const [showSunoPrompt, setShowSunoPrompt] = useState(false)
  const [sunoCopyStatus, setSunoCopyStatus] = useState('idle')
  const [pickerInitialSearch, setPickerInitialSearch] = useState('')
  // Texte brut des champs segment début/fin — découplé du calcul d'index,
  // pour ne jamais écraser ce que l'utilisateur est en train de taper.
  const [startSegText, setStartSegText] = useState('')
  const [endSegText, setEndSegText] = useState('')
  const panelRef = useRef(null)
  // Enregistrement : état de départ, dernière version, bloc supprimé.
  const initialJsonRef = useRef(JSON.stringify(soundTrack))
  const latestRef = useRef(editedTrack)
  const deletedRef = useRef(false)
  const liveReadyRef = useRef(false)
  // Repère l'id du bloc dont l'état local (editedTrack) a été synchronisé en
  // dernier. Sert à ne resynchroniser QUE quand on change réellement de bloc
  // édité, jamais à chaque re-render du parent avec un objet soundTrack
  // recréé mais de contenu identique — sinon on écrase les modifications en
  // cours avant qu'elles ne soient sauvegardées.
  const syncedTrackIdRef = useRef(null)
  // Mémorise le volume + les points d'automation au début d'un geste sur le
  // slider Volume, pour calculer la proportion depuis cette base (et non
  // depuis l'étape précédente, ce qui évite les effets de plafonnement intermédiaire).
  const volumeDragBaseRef = useRef(null)
  // ── Aperçu sonore (lecture avec les réglages actuels) ──────────────────────
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false)
  const previewHowlRef = useRef(null)
  const previewEngineRef = useRef(null)
  const previewTimeoutRef = useRef(null)
  const color = (editedTrack.colorOverride && editedTrack.color)
    ? editedTrack.color
    : getVolumeColor(editedTrack.volume)
  const stopPreview = useCallback(() => {
    if (previewTimeoutRef.current) {
      clearTimeout(previewTimeoutRef.current)
      previewTimeoutRef.current = null
    }
    if (previewEngineRef.current) {
      previewEngineRef.current.stopAll(120)
      previewEngineRef.current = null
    }
    if (previewHowlRef.current) {
      previewHowlRef.current.unload()
      previewHowlRef.current = null
    }
    setIsPreviewPlaying(false)
  }, [])
  useEffect(() => {
    // Ne resynchroniser l'état local qu'au changement RÉEL de bloc édité
    // (nouvel id). Si le parent re-render avec un objet soundTrack recréé
    // mais qui concerne toujours le même bloc, on ignore : ça évite d'écraser
    // une modif en cours (volume, pan, gain importé, etc.) avant que
    // l'utilisateur ait pu cliquer sur "Fermer" pour la sauvegarder.
    if (syncedTrackIdRef.current === soundTrack.id) return
    console.warn('⚠️ RESYNC editedTrack — ancien id:', syncedTrackIdRef.current, '→ nouveau id:', soundTrack.id)
    syncedTrackIdRef.current = soundTrack.id
    stopPreview()
    setEditedTrack({ ...soundTrack })
    setShowDeleteConfirm(false)
    // Resynchroniser le texte affiché des champs segment début/fin
    const findIdx = (id) => {
      if (!id) return -1
      const idx = segments.findIndex(s => s.id === id || s._id === id)
      if (idx !== -1) return idx
      const match = id?.match(/^seg(?:ment)?_(\d+)$/)
      if (match) {
        const i = parseInt(match[1], 10)
        if (i >= 0 && i < segments.length) return i
      }
      return -1
    }
    const sIdx = findIdx(soundTrack.startSegmentId)
    const eIdx = findIdx(soundTrack.endSegmentId)
    setStartSegText(sIdx >= 0 ? String(sIdx + 1) : '')
    setEndSegText(eIdx >= 0 ? String(eIdx + 1) : (sIdx >= 0 ? String(sIdx + 1) : ''))
  }, [soundTrack, segments, stopPreview])
  // Arrêter l'aperçu si le panneau se ferme/démonte
  useEffect(() => {
    return () => stopPreview()
  }, [stopPreview])

  // Échap : replie le son (le picker de remplacement se ferme d'abord).
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return
      if (showSoundPicker) setShowSoundPicker(false)
      else if (showSegPop) setShowSegPop(false)
      else if (onCollapse) onCollapse()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCollapse, showSoundPicker, showSegPop])

  // Réglages appliqués en direct à la timeline (120 ms après le dernier geste).
  useEffect(() => {
    latestRef.current = editedTrack
    if (!liveReadyRef.current) { liveReadyRef.current = true; return undefined }
    if (!onLiveChange) return undefined
    const t = setTimeout(() => onLiveChange(editedTrack), 120)
    return () => clearTimeout(t)
  }, [editedTrack, onLiveChange])

  // En repliant (ou en passant à un autre son) : une étape d'historique, si quelque chose a changé.
  useEffect(() => () => {
    if (deletedRef.current || !onCommit) return
    if (JSON.stringify(latestRef.current) !== initialJsonRef.current) onCommit(latestRef.current)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handlePatch = useCallback((patch) => {
    setEditedTrack(prev => ({ ...prev, ...patch }))
  }, [])
  const handleChange = useCallback((field, value) => {
    setEditedTrack(prev => ({
      ...prev,
      [field]: value
    }))
  }, [])
  // Volume global du bloc modifié depuis le slider : on fait évoluer les
  // points d'automation existants EN PROPORTION, en les plafonnant à 0/100%.
  const handleVolumeChange = useCallback((newVolume) => {
    setEditedTrack(prev => {
      // Capture la base (volume + points) au tout début du geste de drag,
      // pas à chaque étape — évite la perte d'info en cas de plafonnement
      // intermédiaire pendant un même glissé.
      if (!volumeDragBaseRef.current) {
        volumeDragBaseRef.current = {
          baseVolume: prev.volume ?? 0.5,
          basePoints: prev.automationPoints || null,
        }
      }
      const { baseVolume, basePoints } = volumeDragBaseRef.current
      let newPoints = basePoints
      if (basePoints && basePoints.length > 0) {
        // Delta calculé en espace perceptuel (échelle dB), pas en gain linéaire
        // brut : ça préserve la sensation d'écart de volume entre les points,
        // même près de 0% où l'oreille est beaucoup plus sensible aux petites
        // variations de gain qu'autour de 100%.
        const basePerceptual = gainToPerceptual(baseVolume)
        const newPerceptual = gainToPerceptual(newVolume)
        const deltaPerceptual = newPerceptual - basePerceptual
        newPoints = basePoints.map(pt => {
          const ptPerceptual = gainToPerceptual(pt.volume)
          const shifted = Math.max(0, Math.min(1, ptPerceptual + deltaPerceptual))
          return { ...pt, volume: perceptualToGain(shifted) }
        })
      }
      return {
        ...prev,
        volume: newVolume,
        ...(newPoints ? { automationPoints: newPoints } : {}),
      }
    })
  }, [])
  // Fin du geste sur le slider Volume : on réinitialise la base pour le prochain ajustement
  const clearVolumeDragBase = useCallback(() => {
    volumeDragBaseRef.current = null
  }, [])


  const handleDelete = useCallback(() => {
    if (showDeleteConfirm) {
      deletedRef.current = true
      onDelete(soundTrack.id)
      if (onCollapse) onCollapse()
      else if (onClose) onClose()
    } else {
      setShowDeleteConfirm(true)
    }
  }, [showDeleteConfirm, onDelete, soundTrack.id, onClose, onCollapse])

  const handleCancelDelete = useCallback(() => {
    setShowDeleteConfirm(false)
  }, [])
  // Lecture d'un aperçu avec les réglages actuels (volume, pan, trim, fades)
  const handlePreviewPlay = useCallback(() => {
    if (isPreviewPlaying) {
      stopPreview()
      return
    }
    if (!sound?.url) return
    const howl = new Howl({ src: [sound.url], preload: true })
    previewHowlRef.current = howl
    const engine = new AudioEngine(new Map([[editedTrack.soundId, howl]]))
    previewEngineRef.current = engine
    const playSettings = {
      trackId: 'preview',
      soundId: editedTrack.soundId,
      volume: editedTrack.volume ?? 0.5,
      gainDb: editedTrack.gainDb ?? 0,
      loop: false,
      trimStart: editedTrack.trimStart,
      trimEnd: editedTrack.trimEnd,
      pan: editedTrack.pan ?? 0,
      panMode: editedTrack.panMode ?? 'static',
    }
    howl.once('load', () => {
      setIsPreviewPlaying(true)
      const fadeInMs = editedTrack.fadeIn || 0
      const fadeOutMs = editedTrack.fadeOut || 0
      const fullDurationMs = (howl.duration() || 0) * 1000
      const trimmedDurationMs = playSettings.trimEnd != null
        ? playSettings.trimEnd - (playSettings.trimStart || 0)
        : fullDurationMs - (playSettings.trimStart || 0)
      if (fadeInMs > 0) {
        engine.fadeInSound({ ...playSettings, duration: fadeInMs })
      } else {
        engine.playSound(playSettings)
      }
      if (fadeOutMs > 0 && trimmedDurationMs > fadeOutMs) {
        previewTimeoutRef.current = setTimeout(() => {
          engine.fadeOutSound({ trackId: 'preview', soundId: editedTrack.soundId, duration: fadeOutMs })
        }, trimmedDurationMs - fadeOutMs)
      }
      howl.once('end', () => setIsPreviewPlaying(false))
    })
    howl.once('loaderror', () => setIsPreviewPlaying(false))
    howl.load()
  }, [isPreviewPlaying, stopPreview, sound, editedTrack])
  // Trouver les indexes des segments
  const getSegmentIndex = useCallback((segmentId) => {
    if (!segmentId) return -1
    const idx = segments.findIndex(s => s.id === segmentId || s._id === segmentId)
    if (idx !== -1) return idx
    
    // Fallback: si segmentId est au format "segment_N" ou "seg_N", utiliser N comme index
    const match = segmentId?.match(/^seg(?:ment)?_(\d+)$/)
    if (match) {
      const index = parseInt(match[1], 10)
      if (index >= 0 && index < segments.length) return index
    }
    
    return -1
  }, [segments])

  const startSegmentIndex = getSegmentIndex(editedTrack.startSegmentId)
  const endSegmentIndex = getSegmentIndex(editedTrack.endSegmentId)

  // (supprimé — volume maintenant horizontal)

  const sectionTitle = { fontSize: '0.68rem', color: '#8e9198', letterSpacing: '0.06em', textTransform: 'uppercase', margin: '0 0 0.5rem' }
  const fieldLabel = { fontSize: '0.75rem', color: '#8e9198' }
  const chip = (on) => ({
    minHeight: '32px', padding: '0 0.6rem', borderRadius: '7px', cursor: 'pointer',
    border: `1px solid ${on ? color : '#34363c'}`, background: on ? `${color}22` : 'transparent',
    color: on ? color : '#a9abb2', fontSize: '0.78rem', fontWeight: 600,
    display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontFamily: 'inherit',
  })
  const startLabel = startSegmentIndex >= 0 ? startSegmentIndex + 1 : '–'
  const endLabel = endSegmentIndex >= 0 ? endSegmentIndex + 1 : startLabel
  const PAN_MODES = [
    { value: 'static', icon: '⦿', title: 'Fixe' },
    { value: 'sweep-lr', icon: '→', title: 'Gauche vers droite' },
    { value: 'sweep-rl', icon: '←', title: 'Droite vers gauche' },
    { value: 'oscillate-slow', icon: '↔', title: 'Va-et-vient lent' },
    { value: 'oscillate-fast', icon: '⇆', title: 'Va-et-vient rapide' },
    { value: 'converge', icon: '⇒|⇐', title: 'Vers le centre' },
    { value: 'diverge', icon: '⇐|⇒', title: 'Vers les côtés' },
  ]
  const fadeRow = (field, icon, label) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
      <span style={{ display: 'flex', justifyContent: 'space-between', ...fieldLabel }}>
        <span>{icon} {label}</span>
        <span style={{ color: '#ececef', fontVariantNumeric: 'tabular-nums' }}>{editedTrack[field] || 0} ms</span>
      </span>
      <input type="range" min="0" max="7000" step="100" value={editedTrack[field] || 0}
        onChange={(e) => handleChange(field, parseInt(e.target.value))} style={{ width: '100%', accentColor: color }} />
    </label>
  )

  return (
    <div ref={panelRef} style={{ borderTop: '1px solid #2a2c31', color: '#ececef', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <div role="tablist" style={{ display: 'flex', gap: '4px', margin: '0.6rem 0.6rem 0', padding: '3px', borderRadius: '9px', background: '#101114' }}>
        {[['set', 'Réglages'], ['find', isGhost ? 'Trouver le son' : 'Changer le son']].map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            style={{ flex: 1, minHeight: '32px', border: 0, borderRadius: '7px', background: tab === key ? '#2a2c32' : 'transparent', color: tab === key ? '#fff' : '#9a9ca3', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', fontFamily: 'inherit' }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'set' && (
        <div style={{ padding: '0.8rem 0.6rem 0.7rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <section>
            <div style={sectionTitle}>Fichier</div>
            {sound
              ? <InlineWaveform sound={sound} trimStart={editedTrack.trimStart} trimEnd={editedTrack.trimEnd} gainDb={editedTrack.gainDb ?? 0} onChange={handlePatch} />
              : <div style={{ fontSize: '0.78rem', color: '#e9997f' }}>Son introuvable dans la bibliothèque.</div>}
          </section>

          <section style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ ...sectionTitle, margin: 0 }}>Bloc</div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span style={{ ...fieldLabel, width: '3.4rem' }}>Volume</span>
              <input type="range" min="0" max="1" step="0.05" value={editedTrack.volume || 0.5}
                onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                onMouseUp={clearVolumeDragBase} onTouchEnd={clearVolumeDragBase} onBlur={clearVolumeDragBase} onKeyUp={clearVolumeDragBase}
                style={{ flex: 1, accentColor: color }} />
              <span style={{ width: '2.6rem', textAlign: 'right', fontSize: '0.78rem', color, fontVariantNumeric: 'tabular-nums' }}>{Math.round((editedTrack.volume || 0) * 100)} %</span>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' }}>
              {fadeRow('fadeIn', '◢', 'Entrée')}
              {fadeRow('fadeOut', '◣', 'Sortie')}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
              <button type="button" onClick={() => setShowSegPop(true)} title="Segments couverts par le bloc"
                style={{ ...chip(false), color: '#ececef', background: '#101114', fontVariantNumeric: 'tabular-nums' }}>
                §{startLabel} → §{endLabel}
              </button>
              <button type="button" aria-pressed={!!editedTrack.loop} title="Boucle" style={chip(editedTrack.loop)}
                onClick={() => {
                  const newLoop = !editedTrack.loop
                  handleChange('loop', newLoop)
                  if (newLoop && editedTrack.loopCrossfade == null) handleChange('loopCrossfade', 'medium')
                }}>⟳ Boucle</button>
              <button type="button" aria-pressed={!!editedTrack.muted} title={editedTrack.muted ? 'Rétablir le son' : 'Couper le son'}
                style={chip(editedTrack.muted)} onClick={() => handleChange('muted', !editedTrack.muted)}>
                {editedTrack.muted ? '🔇 Muet' : '🔈 Son'}
              </button>
              <label title="Délai avant le départ du son" style={{ ...chip(editedTrack.delay > 0), cursor: 'default' }}>
                ⏱
                <input type="number" min="0" step="100" value={editedTrack.delay || 0} aria-label="Délai en millisecondes"
                  onChange={(e) => handleChange('delay', Math.max(0, parseInt(e.target.value) || 0))}
                  style={{ width: '3.6rem', padding: '0.15rem 0.3rem', borderRadius: '5px', border: '1px solid #34363c', background: '#101114', color: '#ececef', fontSize: '0.75rem', textAlign: 'right' }} />
                ms
              </label>
            </div>
            {editedTrack.loop && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ ...fieldLabel, width: '3.4rem' }}>Raccord</span>
                {[{ value: 'none', label: 'Sec' }, { value: 'medium', label: 'Fondu' }, { value: 'long', label: 'Long' }].map((opt) => (
                  <button key={opt.value} type="button" onClick={() => handleChange('loopCrossfade', opt.value)}
                    style={{ ...chip((editedTrack.loopCrossfade ?? 'medium') === opt.value), flex: 1, justifyContent: 'center', minHeight: '28px' }}>
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section>
            <div style={sectionTitle}>Espace</div>
          {/* Scène stéréo interactive */}
          {(() => {
            const panValue = editedTrack.pan ?? 0
            const isPanStatic = (editedTrack.panMode ?? 'static') === 'static'
            // Position du point : 0% = gauche, 50% = centre, 100% = droite
            const dotPercent = ((panValue + 1) / 2) * 100

            return (
              <div style={{ marginBottom: '0.6rem' }}>
                {/* Barre stéréo — cliquable et draggable */}
                <div
                  style={{
                    position: 'relative',
                    height: '28px',
                    borderRadius: '6px',
                    background: 'rgba(255,255,255,0.06)',
                    border: `1px solid ${color}30`,
                    cursor: isPanStatic ? 'ew-resize' : 'default',
                    userSelect: 'none',
                    overflow: 'visible',
                  }}
                  onMouseDown={isPanStatic ? (e) => {
                    const rect = e.currentTarget.getBoundingClientRect()
                    const onMove = (ev) => {
                      const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width))
                      const newPan = parseFloat((x * 2 - 1).toFixed(2))
                      handleChange('pan', newPan)
                    }
                    const onUp = () => {
                      window.removeEventListener('mousemove', onMove)
                      window.removeEventListener('mouseup', onUp)
                    }
                    onMove(e)
                    window.addEventListener('mousemove', onMove)
                    window.addEventListener('mouseup', onUp)
                  } : undefined}
                >
                  {/* Label L / R */}
                  <span style={{ position: 'absolute', left: '6px', top: '50%', transform: 'translateY(-50%)', fontSize: '0.6rem', color: '#555', fontWeight: 700, letterSpacing: '0.05em' }}>L</span>
                  <span style={{ position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)', fontSize: '0.6rem', color: '#555', fontWeight: 700, letterSpacing: '0.05em' }}>R</span>

                  {/* Ligne centrale */}
                  <div style={{
                    position: 'absolute',
                    left: '50%',
                    top: '20%',
                    width: '1px',
                    height: '60%',
                    background: `${color}25`,
                    transform: 'translateX(-50%)',
                  }} />

                  {/* Point de position — visible seulement en mode static */}
                  {isPanStatic && (
                    <div style={{
                      position: 'absolute',
                      left: `${dotPercent}%`,
                      top: '50%',
                      transform: 'translate(-50%, -50%)',
                      width: '14px',
                      height: '14px',
                      borderRadius: '50%',
                      background: color,
                      boxShadow: `0 0 8px ${color}80`,
                      transition: 'left 0.05s',
                      pointerEvents: 'none',
                    }} />
                  )}

                  {/* Indicateur de preset animé (icône flèche) */}
                  {!isPanStatic && (
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.65rem',
                      color: color,
                      opacity: 0.8,
                      letterSpacing: '0.04em',
                    }}>
                      {editedTrack.panMode === 'sweep-lr'       && '← · · ·→'}
                      {editedTrack.panMode === 'sweep-rl'       && '←· · · →'}
                      {editedTrack.panMode === 'oscillate-slow' && '↔  lent'}
                      {editedTrack.panMode === 'oscillate-fast' && '↔ rapide'}
                      {editedTrack.panMode === 'converge'       && '→ · | · ←'}
                      {editedTrack.panMode === 'diverge'        && '← · | · →'}
                    </div>
                  )}
                </div>

                {/* Valeur pan en mode static */}
                {isPanStatic && (
                  <div style={{ textAlign: 'center', marginTop: '0.25rem', fontSize: '0.68rem', color: panValue === 0 ? '#555' : color }}>
                    {panValue === 0 ? 'Centre' : panValue > 0 ? `+${panValue.toFixed(2)} Droite` : `${panValue.toFixed(2)} Gauche`}
                  </div>
                )}
              </div>
            )
          })()}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '4px' }}>
              {PAN_MODES.map((opt) => (
                <button key={opt.value} type="button" title={opt.title} aria-label={opt.title}
                  aria-pressed={(editedTrack.panMode ?? 'static') === opt.value}
                  onClick={() => handleChange('panMode', opt.value)}
                  style={{ ...chip((editedTrack.panMode ?? 'static') === opt.value), padding: 0, justifyContent: 'center', fontSize: '0.75rem' }}>
                  {opt.icon}
                </button>
              ))}
            </div>
          {/* Vitesse d'oscillation — visible UNIQUEMENT pour les modes oscillate,
              pour ne pas encombrer le panel avec un réglage sans effet ailleurs. */}
          {(editedTrack.panMode === 'oscillate-slow' || editedTrack.panMode === 'oscillate-fast') && (
            <div style={{ marginTop: '0.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                <label style={{ fontSize: '0.68rem', color: '#888' }}>Vitesse d'oscillation</label>
                <span style={{ fontSize: '0.68rem', color }}>
                  {((editedTrack.panSpeedMs ?? (editedTrack.panMode === 'oscillate-fast' ? 1500 : 6000)) / 1000).toFixed(1)}s / cycle
                </span>
              </div>
              <input
                type="range"
                min="300"
                max="12000"
                step="100"
                value={editedTrack.panSpeedMs ?? (editedTrack.panMode === 'oscillate-fast' ? 1500 : 6000)}
                onChange={(e) => handleChange('panSpeedMs', parseInt(e.target.value))}
                style={{ width: '100%', accentColor: color }}
              />
            </div>
          )}
          </section>

          <section>
        {/* Couleur du bloc */}
        <div>
          <label style={{ fontSize: '0.75rem', color: '#888', display: 'block', marginBottom: '0.5rem' }}>Couleur</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {/* Auto (par volume) */}
            <div
              onClick={() => setEditedTrack(prev => ({ ...prev, colorOverride: false }))}
              title="Automatique (selon le volume)"
              style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                background: 'conic-gradient(from 180deg, #95DEC9, #F7C87E, #F29191, #95DEC9)',
                cursor: 'pointer',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.55rem',
                color: '#1a1a1a',
                fontWeight: 700,
                border: !editedTrack.colorOverride
                  ? '2px solid #fff'
                  : '2px solid transparent',
                boxShadow: !editedTrack.colorOverride
                  ? '0 0 0 1px #fff'
                  : 'none',
                transition: 'transform 0.1s ease, box-shadow 0.1s ease',
              }}
              onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.2)'}
              onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
            >
              A
            </div>
            {SOUND_BLOCK_COLORS.map((c) => (
              <div
                key={c}
                onClick={() => setEditedTrack(prev => ({ ...prev, color: c, colorOverride: true }))}
                title={c}
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  backgroundColor: c,
                  cursor: 'pointer',
                  flexShrink: 0,
                  border: (editedTrack.colorOverride && editedTrack.color === c)
                    ? '2px solid #fff'
                    : '2px solid transparent',
                  boxShadow: (editedTrack.colorOverride && editedTrack.color === c)
                    ? `0 0 0 1px ${c}`
                    : 'none',
                  transition: 'transform 0.1s ease, box-shadow 0.1s ease',
                }}
                onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.2)'}
                onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
              />
            ))}
          </div>
        </div>
          </section>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {showDeleteConfirm ? (
              <>
                <button type="button" onClick={handleDelete} style={{ flex: 1, minHeight: '36px', borderRadius: '8px', border: 0, background: '#dc3545', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Supprimer le bloc</button>
                <button type="button" onClick={handleCancelDelete} style={{ flex: 1, minHeight: '36px', borderRadius: '8px', border: '1px solid #34363c', background: 'transparent', color: '#ececef', cursor: 'pointer' }}>Garder</button>
              </>
            ) : (
              <>
                <button type="button" onClick={handlePreviewPlay} disabled={!sound?.url}
                  title={sound?.url ? 'Écouter avec ces réglages' : 'Son indisponible en ligne'}
                  style={{ flex: 1, minHeight: '36px', borderRadius: '8px', border: '1px solid #34363c', background: isPreviewPlaying ? `${color}25` : 'transparent', color: sound?.url ? '#ececef' : '#666', fontWeight: 600, fontSize: '0.8rem', cursor: sound?.url ? 'pointer' : 'not-allowed' }}>
                  {isPreviewPlaying ? '❚❚ Arrêter' : '▶ Écouter avec ces réglages'}
                </button>
                <button type="button" onClick={handleDelete} aria-label="Supprimer le bloc" title="Supprimer le bloc"
                  style={{ width: '40px', minHeight: '36px', borderRadius: '8px', border: '1px solid #4a2e2a', background: 'transparent', color: '#e9997f', cursor: 'pointer' }}>🗑</button>
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'find' && (
        <div style={{ padding: '0.8rem 0.6rem 0.7rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {hasOrchestrationFiche(editedTrack) && (
            <OrchestrationFicheCard inline track={editedTrack}
              onSearchLibrary={(query) => { setPickerInitialSearch(query); setShowSoundPicker(true) }} />
          )}
      {/* Note d'orchestration Claude */}
      {soundTrack._orchestrationNote && (
        <div style={{
          marginBottom: '1rem',
          padding: '0.5rem 0.75rem',
          backgroundColor: 'rgba(79,70,229,0.08)',
          border: '1px solid rgba(79,70,229,0.2)',
          borderRadius: '6px',
          fontSize: '0.73rem',
          color: 'rgba(200,200,255,0.75)',
          lineHeight: 1.5,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
        }}>
          <div style={{ opacity: 0.55, fontSize: '0.65rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
            Note Claude
          </div>
          <div style={{ fontStyle: 'italic' }}>
            {soundTrack._orchestrationNote}
          </div>
          {soundTrack._orchestrationKeyword && (
            <button
              onClick={() => {
                setPickerInitialSearch(soundTrack._orchestrationKeyword || '')
                setShowSoundPicker(true)
              }}
              title="Rechercher avec ce keyword"
              style={{
                alignSelf: 'flex-start',
                marginTop: '0.1rem',
                padding: '0.2rem 0.55rem',
                fontSize: '0.68rem',
                background: 'rgba(79,70,229,0.2)',
                border: '1px solid rgba(79,70,229,0.35)',
                borderRadius: '4px',
                color: 'rgba(180,180,255,0.9)',
                cursor: 'pointer',
              }}
            >
              🔍 Chercher «&nbsp;{soundTrack._orchestrationKeyword}&nbsp;»
            </button>
          )}
        </div>
      )}
      {/* Prompt Suno — repliable, uniquement si Claude en a proposé un */}
      {soundTrack._orchestrationSunoPrompt && (
        <div style={{ marginBottom: '1rem' }}>
          <button
            onClick={() => setShowSunoPrompt(v => !v)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.4rem 0.65rem',
              background: 'rgba(124,58,237,0.08)',
              border: '1px solid rgba(124,58,237,0.25)',
              borderRadius: '6px',
              color: 'rgba(196,181,253,0.9)',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>🎵 Prompt Suno</span>
            <span style={{ opacity: 0.6, fontSize: '0.7rem' }}>{showSunoPrompt ? '▲ replier' : '▼ afficher'}</span>
          </button>
          {showSunoPrompt && (
            <div style={{
              marginTop: '0.4rem',
              padding: '0.5rem 0.65rem',
              backgroundColor: 'rgba(124,58,237,0.06)',
              border: '1px solid rgba(124,58,237,0.18)',
              borderRadius: '6px',
            }}>
              <div style={{
                fontSize: '0.72rem',
                color: 'rgba(220,210,255,0.85)',
                lineHeight: 1.5,
                fontFamily: 'monospace',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                marginBottom: '0.5rem',
              }}>
                {soundTrack._orchestrationSunoPrompt}
              </div>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(soundTrack._orchestrationSunoPrompt).then(() => {
                    setSunoCopyStatus('copied')
                    setTimeout(() => setSunoCopyStatus('idle'), 2000)
                  }).catch(() => {
                    const el = document.createElement('textarea')
                    el.value = soundTrack._orchestrationSunoPrompt
                    el.style.cssText = 'position:fixed;opacity:0'
                    document.body.appendChild(el)
                    el.select()
                    document.execCommand('copy')
                    document.body.removeChild(el)
                    setSunoCopyStatus('copied')
                    setTimeout(() => setSunoCopyStatus('idle'), 2000)
                  })
                }}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.7rem',
                  background: sunoCopyStatus === 'copied' ? 'rgba(74,222,128,0.15)' : 'rgba(124,58,237,0.15)',
                  border: `1px solid ${sunoCopyStatus === 'copied' ? 'rgba(74,222,128,0.4)' : 'rgba(124,58,237,0.35)'}`,
                  borderRadius: '4px',
                  color: sunoCopyStatus === 'copied' ? 'rgba(134,239,172,0.9)' : 'rgba(196,181,253,0.9)',
                  cursor: 'pointer',
                }}
              >
                {sunoCopyStatus === 'copied' ? '✓ Copié' : '📋 Copier'}
              </button>
            </div>
          )}
        </div>
      )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            <button type="button" onClick={() => { setPickerInitialSearch(''); setShowSoundPicker(true) }}
              style={{ ...chip(true), background: '#4f46e5', borderColor: '#4f46e5', color: '#fff' }}>🔍 Ouvrir la bibliothèque</button>
            {!soundTrack._orchestrationSunoPrompt && (editedTrack._orchestrationBrief || editedTrack._orchestrationNote) && (
              <button type="button" title="Copie la description et ouvre ElevenLabs" style={chip(false)}
                onClick={() => {
                  const text = editedTrack._orchestrationBrief || editedTrack._orchestrationNote
                  try { navigator.clipboard.writeText(text) } catch { /* presse-papiers indisponible */ }
                  window.open('https://elevenlabs.io/app/sound-effects', '_blank', 'noopener,noreferrer')
                }}>✦ ElevenLabs ↗</button>
            )}
          </div>
        </div>
      )}

      {showSegPop && (
        <div role="dialog" aria-label="Segments du bloc"
          style={{ position: 'fixed', inset: 0, zIndex: 1300, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShowSegPop(false) }}>
          <div style={{ width: '280px', padding: '1rem', borderRadius: '12px', background: '#202126', border: '1px solid #3a3c42', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <span style={{ fontWeight: 700 }}>Segments du bloc</span>
        {/* Segments début et fin sur la même ligne */}
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end' }}>
          {/* Segment de début */}
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
              <label style={{ fontSize: '0.75rem', color: '#888' }}>Segment début</label>
            </div>
            <input
              type="number"
              min="1"
              max={segments.length}
              value={startSegText}
              onChange={(e) => {
                const value = e.target.value
                setStartSegText(value) // toujours refléter ce qui est tapé, même invalide/partiel
                if (value === '') return
                const numValue = parseInt(value)
                if (!isNaN(numValue) && numValue >= 1 && numValue <= segments.length) {
                  const newIndex = numValue - 1
                  const currentEndIndex = endSegmentIndex !== -1 ? endSegmentIndex : startSegmentIndex
                  if (newIndex >= currentEndIndex) {
                    const newEndIndex = Math.min(newIndex + 1, segments.length - 1)
                    handleChange('endSegmentId', segments[newEndIndex].id ?? `seg_${newEndIndex}`)
                    setEndSegText(String(newEndIndex + 1))
                  }
                  handleChange('startSegmentId', segments[newIndex].id ?? `seg_${newIndex}`)
                }
              }}
              onBlur={() => {
                // Si la saisie en cours était invalide/incomplète, on revient à la vraie valeur
                setStartSegText(startSegmentIndex >= 0 ? String(startSegmentIndex + 1) : '')
              }}
              style={{ 
                width: '100%', 
                padding: '0.25rem 0.5rem', 
                fontSize: '0.85rem',
                border: `1px solid ${color}60`,
                borderRadius: '4px',
                backgroundColor: 'rgba(255,255,255,0.1)',
                color: '#fff',
                textAlign: 'center'
              }}
            />
          </div>

          {/* Segment de fin */}
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
              <label style={{ fontSize: '0.75rem', color: '#888' }}>Segment fin</label>
            </div>
            <input
              type="number"
              min="1"
              max={segments.length}
              value={endSegText}
              onChange={(e) => {
                const value = e.target.value
                setEndSegText(value)
                if (value === '') return
                const numValue = parseInt(value)
                if (isNaN(numValue)) return
                if (numValue >= 1 && numValue <= segments.length) {
                  const newIndex = numValue - 1
                  handleChange('endSegmentId', segments[newIndex].id ?? `seg_${newIndex}`)
                  if (newIndex < startSegmentIndex) {
                    // Si on met une fin avant le début, on ajuste le début aussi
                    handleChange('startSegmentId', segments[newIndex].id ?? `seg_${newIndex}`)
                    setStartSegText(String(newIndex + 1))
                  }
                } else if (numValue > segments.length) {
                  // Dépassement : on clampe sur le dernier segment de l'histoire
                  const lastIndex = segments.length - 1
                  handleChange('endSegmentId', segments[lastIndex].id ?? `seg_${lastIndex}`)
                }
              }}
              onBlur={() => {
                setEndSegText(endSegmentIndex >= 0 ? String(endSegmentIndex + 1) : (startSegmentIndex >= 0 ? String(startSegmentIndex + 1) : ''))
              }}
              style={{ 
                width: '100%', 
                padding: '0.25rem 0.5rem', 
                fontSize: '0.85rem',
                border: `1px solid ${color}60`,
                borderRadius: '4px',
                backgroundColor: 'rgba(255,255,255,0.1)',
                color: '#fff',
                textAlign: 'center'
              }}
            />
          </div>
        </div>
            <button type="button" onClick={() => setShowSegPop(false)}
              style={{ minHeight: '36px', borderRadius: '8px', border: 0, background: '#f0b860', color: '#2b1d05', fontWeight: 700, cursor: 'pointer' }}>OK</button>
          </div>
        </div>
      )}

      {/* Picker de remplacement de son — rendu via portail hors du panel */}
      {showSoundPicker && soundLibrary && createPortal(
        <SoundLibraryPicker
          soundLibrary={soundLibrary}
          segments={segments}
          segmentIndex={segments.findIndex(s => s.id === editedTrack.startSegmentId || s._id === editedTrack.startSegmentId)}
          segmentId={editedTrack.startSegmentId}
          column={editedTrack.column}
          adminPassword={adminPassword}
          initialSearch={pickerInitialSearch || (sound ? sound.label : '')}          onAddSound={(soundData) => {
            const updated = { ...editedTrack, soundId: soundData.soundId }
            setEditedTrack(updated)
            if (onRealTimeUpdate) onRealTimeUpdate(updated)
            if (onSoundReplace) onSoundReplace(updated)
            setShowSoundPicker(false)
          }}
          onSoundsImported={(updatedSounds) => {
            if (!updatedSounds?.length) return
            // Remonter vers AdminPage pour mettre à jour soundLibrary
            if (onSoundsImported) onSoundsImported(updatedSounds)
            const s = updatedSounds[0]
            if (!s?.id || !s.url) return
            // Le premier son importé remplace TOUJOURS le son du bloc en cours d'édition,
            // qu'il porte le même id (re-upload d'un son cassé) ou un id différent
            // (remplacement volontaire par un nouveau fichier).
            const updated = { ...editedTrack, soundId: s.id, muted: false, broken: undefined }
            delete updated.broken
            setEditedTrack(updated)
            if (onRealTimeUpdate) onRealTimeUpdate(updated)
            if (onSoundReplace) onSoundReplace(updated)
          }}
          onClose={() => setShowSoundPicker(false)}
        />,
        document.body
      )}
    </div>
  )
}
export default SoundBlockPanel