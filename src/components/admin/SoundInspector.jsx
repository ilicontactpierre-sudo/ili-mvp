// Inspecteur de segment (étape 2a, 13/12/2026).
// Panneau ancré à droite, à la place de la fenêtre qui recouvrait la timeline :
// tout ce qui s'attache au segment choisi (sons, musique, effets visuels), et le son
// ouvert se règle sur place (SoundBlockPanel). La timeline elle-même ne change pas.
import { useMemo, useRef, useState, useEffect, useCallback } from 'react'
import { Howl } from 'howler'
import SoundBlockPanel from './SoundBlockPanel'
import { VFX_TYPES, getVolumeColor } from './constants'
import { buildSegmentIndex, buildSoundLookup } from '../../utils/timelineRows'
import { isToCompose, waitingLabel } from '../../utils/composeMusic'
import { soundsOnSegment, vfxOnSegment, soundSummary, isGhostTrack } from '../../utils/segmentInspector'
import { warmUp } from '../../utils/soundRankClient'
import { playableUrl, howlFormat, isDiskSupported, linkedFolderName, restoreDisk, linkDisk, onDiskChange } from '../../utils/diskAccess'

export const INSPECTOR_WIDTH = 400

const PLAY = 'M7 5l12 7-12 7z'
const PAUSE = 'M7 5h4v14H7zM13 5h4v14h-4z'

const plainText = (seg) => String(seg?.text || '').replace(/<\/?[^>]*>/g, '').replace(/\s+/g, ' ').trim()

function trackColor(track) {
  return track.colorOverride && track.color ? track.color : getVolumeColor(track.volume)
}

export default function SoundInspector({
  topOffset = 0,
  segments,
  soundTracks,
  vfxTracks,
  soundLibrary,
  focusIndex,
  openTrackId,
  findSound,
  adminPassword,
  onOpenTrack,
  onClose,
  onPreviewFromSegment,
  onLiveChange,
  onCommit,
  onDelete,
  onSoundReplace,
  onRealTimeUpdate,
  onSoundsImported,
}) {
  const segIndex = useMemo(() => buildSegmentIndex(segments), [segments])
  const lookup = useMemo(() => buildSoundLookup(soundLibrary), [soundLibrary])
  useEffect(() => { warmUp(soundLibrary) }, [soundLibrary])
  // Le son d'une ligne : la table d'abord ; la recherche lente (anciens noms de fichiers) une seule
  // fois par son, gardée en mémoire (étape 2d : elle reparcourait 109 000 sons à chaque frappe).
  const slowCache = useMemo(() => new Map(), [findSound, lookup]) // eslint-disable-line react-hooks/exhaustive-deps
  const soundOf = useCallback((track) => {
    const hit = lookup.get(track.soundId)
    if (hit || !findSound) return hit
    if (!slowCache.has(track.soundId)) slowCache.set(track.soundId, findSound(track))
    return slowCache.get(track.soundId)
  }, [findSound, lookup, slowCache])
  const { sounds, music } = useMemo(
    () => soundsOnSegment(segIndex, segments, soundTracks, focusIndex),
    [segIndex, segments, soundTracks, focusIndex],
  )
  const vfx = useMemo(() => vfxOnSegment(segIndex, segments, vfxTracks, focusIndex), [segIndex, segments, vfxTracks, focusIndex])
  const segment = segments[focusIndex]

  // Disque de la bibliothèque (étape 2c) : relié depuis l'admin en ligne, une fois par session.
  const [disk, setDisk] = useState({ name: linkedFolderName(), state: linkedFolderName() ? 'linked' : 'unknown', error: null })
  useEffect(() => {
    const off = onDiskChange(() => setDisk({ name: linkedFolderName(), state: 'linked', error: null }))
    restoreDisk().then((state) => setDisk((d) => (d.state === 'linked' ? d : { ...d, state })))
    return off
  }, [])
  const relink = async (choose = false) => {
    try { await linkDisk({ choose }) } catch (e) {
      if (e?.name !== 'AbortError') setDisk((d) => ({ ...d, error: e.message }))
    }
  }

  // Échap ferme l'inspecteur quand aucun son n'est ouvert (sinon le son ouvert se replie).
  useEffect(() => {
    if (openTrackId) return undefined
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openTrackId, onClose])

  // Écoute rapide d'un son replié (le son brut, à son volume).
  const howlRef = useRef(null)
  const [playingId, setPlayingId] = useState(null)
  const stop = useCallback(() => {
    if (howlRef.current) { howlRef.current.unload(); howlRef.current = null }
    setPlayingId(null)
  }, [])
  useEffect(() => stop, [stop])
  const quickPlay = async (track) => {
    if (playingId === track.id) { stop(); return }
    stop()
    const sound = soundOf(track)
    const src = await playableUrl(sound)
    if (!src) return
    const howl = new Howl({
      src: [src], format: howlFormat(sound), html5: !sound?.url, volume: Math.min(1, track.volume ?? 0.5),
      sprite: track.trimEnd != null ? { sel: [track.trimStart || 0, track.trimEnd - (track.trimStart || 0)] } : undefined,
      onend: stop, onloaderror: stop,
    })
    howlRef.current = howl
    howl.play(track.trimEnd != null ? 'sel' : undefined)
    setPlayingId(track.id)
  }

  const row = ({ track, from, to }) => {
    const open = track.id === openTrackId
    const sound = soundOf(track)
    const ghost = isGhostTrack(track)
    const c = trackColor(track)
    const compose = isToCompose(track)
    const waiting = waitingLabel(track)
    const name = compose ? (track._orchestrationLeitmotiv || 'Musique') : waiting ? (track._orchestrationSearch?.[0] || track._orchestrationKeyword || 'Son') : sound?.label || track.soundId || 'Son'
    return (
      <div key={track.id} style={{ margin: '0 8px 6px', borderRadius: '10px', background: open ? '#202126' : '#1c1d21', border: `1px solid ${open ? '#3a3c42' : '#25272c'}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px', padding: '6px 4px 6px 10px' }}>
          <span aria-hidden="true" style={{
            flex: 'none', width: '12px', height: '24px', borderRadius: '4px',
            background: ghost ? 'transparent' : track.loop ? `repeating-linear-gradient(135deg, ${c} 0 4px, rgba(255,255,255,.5) 4px 6px)` : c,
            border: ghost ? '1.5px dashed #f0b860' : 'none',
          }} />
          <button type="button" onClick={() => { stop(); onOpenTrack(open ? null : track) }}
            style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', padding: 0, color: '#ececef', textAlign: 'left', font: 'inherit', cursor: 'pointer' }}>
            <span style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
            <span style={{ display: 'block', fontSize: '0.72rem', color: ghost ? '#f0b860' : '#8e9198', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {waiting ? waiting : ghost ? (track._orchestrationBrief || track._orchestrationKeyword || track._orchestrationSearch ? 'À trouver' : 'Son introuvable') : soundSummary(track, from, to)}
            </span>
          </button>
          <button type="button" aria-label={`Écouter ${name}`} disabled={ghost || !(sound?.url || sound?.localPath)} onClick={() => quickPlay(track)}
            style={{ flex: 'none', width: '32px', height: '32px', borderRadius: '50%', border: '1px solid #34363c', background: playingId === track.id ? '#3a3020' : 'transparent', color: '#ececef', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: ghost || !(sound?.url || sound?.localPath) ? 0.35 : 1 }}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playingId === track.id ? PAUSE : PLAY} /></svg>
          </button>
          <button type="button" aria-label={open ? 'Replier' : 'Régler'} onClick={() => { stop(); onOpenTrack(open ? null : track) }}
            style={{ flex: 'none', width: '28px', height: '32px', border: 0, background: 'transparent', color: '#8e9198', cursor: 'pointer' }}>{open ? '⌃' : '⌄'}</button>
        </div>
        {open && (
          <SoundBlockPanel
            key={track.id}
            soundTrack={track}
            sound={sound}
            segments={segments}
            soundLibrary={soundLibrary}
            adminPassword={adminPassword}
            onLiveChange={onLiveChange}
            onCommit={onCommit}
            onCollapse={() => onOpenTrack(null)}
            onDelete={onDelete}
            onSoundReplace={onSoundReplace}
            onRealTimeUpdate={onRealTimeUpdate}
            onSoundsImported={onSoundsImported}
          />
        )}
      </div>
    )
  }

  const groupTitle = (title) => (
    <div style={{ margin: '14px 16px 6px', color: '#8e9198', fontSize: '0.68rem', letterSpacing: '0.06em', textTransform: 'uppercase' }}>{title}</div>
  )
  const none = <p style={{ margin: '0 16px', color: '#6e7179', fontSize: '0.8rem' }}>—</p>

  return (
    <aside aria-label="Inspecteur du segment" style={{
      position: 'fixed', top: `${topOffset}px`, right: 0, bottom: 0, width: `${INSPECTOR_WIDTH}px`, zIndex: 900,
      background: '#18191c', color: '#ececef', borderLeft: '1px solid #2a2c31', boxShadow: '-12px 0 40px rgba(0,0,0,0.25)',
      display: 'flex', flexDirection: 'column', fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      <div style={{ padding: '12px 12px 10px 16px', borderBottom: '1px solid #2a2c31', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span style={{ color: '#f0b860', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>§{focusIndex + 1}</span>
        <span style={{ flex: 1, minWidth: 0, color: '#a9abb2', fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {plainText(segment) || (segment?.gameMode ? 'Jeu' : '')}
        </span>
        {onPreviewFromSegment && (
          <button type="button" title="Lire depuis ici dans le lecteur" aria-label="Lire depuis ici dans le lecteur" onClick={() => onPreviewFromSegment(focusIndex)}
            style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #34363c', background: 'transparent', color: '#ececef', cursor: 'pointer' }}>▶</button>
        )}
        <button type="button" aria-label="Fermer l'inspecteur" title="Fermer (Échap)" onClick={onClose}
          style={{ width: '32px', height: '32px', borderRadius: '8px', border: 0, background: 'transparent', color: '#8e9198', fontSize: '1rem', cursor: 'pointer' }}>✕</button>
      </div>
      {isDiskSupported() && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 16px', borderBottom: '1px solid #2a2c31', fontSize: '0.75rem' }}>
          {disk.state === 'linked' ? (
            <>
              <span style={{ flex: 1, color: '#7fc79d', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>● Disque relié · {disk.name}</span>
              <button type="button" onClick={() => relink(true)} title="Choisir un autre dossier" style={{ border: 0, background: 'transparent', color: '#8e9198', fontSize: '0.72rem', textDecoration: 'underline', cursor: 'pointer' }}>changer</button>
            </>
          ) : (
            <>
              <span style={{ flex: 1, color: '#a9abb2' }}>{disk.error || 'Sons du disque : à relier une fois par session'}</span>
              <button type="button" onClick={() => relink(false)}
                style={{ minHeight: '28px', padding: '0 10px', borderRadius: '7px', border: 0, background: '#f0b860', color: '#2b1d05', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}>
                Relier le disque
              </button>
            </>
          )}
        </div>
      )}
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: '16px' }}>
        {groupTitle('Sons')}
        {sounds.length ? sounds.map(row) : none}
        {groupTitle('Musique')}
        {music.length ? music.map(row) : none}
        {groupTitle('Effets visuels')}
        {vfx.length ? vfx.map(({ vfx: v, from, to }) => (
          <div key={v.id} style={{ margin: '0 16px 6px', fontSize: '0.8rem', color: '#c9c9ce' }}>
            {VFX_TYPES[v.type]?.label || v.type}
            <span style={{ color: '#8e9198' }}> · {from === to ? `§${from + 1}` : `§${from + 1}–${to + 1}`}</span>
          </div>
        )) : none}
      </div>
    </aside>
  )
}
