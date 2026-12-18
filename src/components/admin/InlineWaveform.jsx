// Forme d'onde du fichier, dans l'inspecteur (étape 2a, 13/12/2026).
// Coupe (on tire les bords), fondus du fichier (les poignées en haut des bords, étape 2b),
// gain et normalisation, appliqués en direct au bloc.
// Remplace la fenêtre « Modifier le trim » (WaveformTrimmer) dans le panneau.
import { useEffect, useRef, useState, useCallback } from 'react'
import { computePeaks, dbToLinear, normalizeGainDb } from '../../utils/audioPeaks'
import { readSoundFile, onDiskChange } from '../../utils/diskAccess'

const H = 64
const C_OUT = '#3a3c42'
const C_IN = '#c9a15c'
const C_CLIP = '#e9775f'
const C_EDGE = '#f0b860'
const HANDLE_Y = 7
const HANDLE_R = 5

const fmt = (ms) => {
  const s = (ms || 0) / 1000
  return s < 60 ? `${s.toFixed(2).replace('.', ',')} s` : `${Math.floor(s / 60)} min ${(s % 60).toFixed(1).replace('.', ',')}`
}

export default function InlineWaveform({ sound, trimStart, trimEnd, gainDb = 0, fileFadeIn = 0, fileFadeOut = 0, onChange }) {
  const canvasRef = useRef(null)
  const boxRef = useRef(null)
  const dragging = useRef(null)
  // Forme d'onde chargée, rattachée à sa source (un autre son = rien d'affiché tant qu'il charge).
  const [loaded, setLoaded] = useState(null) // { src, peaks, max, durationMs } | { src, error }
  const [diskTick, setDiskTick] = useState(0)
  useEffect(() => onDiskChange(() => setDiskTick((n) => n + 1)), [])
  // Source : l'URL en ligne, sinon le fichier du disque (dossier relié ou serveur local).
  const src = sound?.url || (sound?.localPath ? `disque:${sound.localPath}#${diskTick}` : null)

  useEffect(() => {
    if (!src) return undefined
    let cancelled = false
    ;(async () => {
      try {
        let data
        if (sound.url) {
          const res = await fetch(sound.url)
          if (!res.ok) throw new Error(`Erreur ${res.status}`)
          data = await res.arrayBuffer()
        } else {
          const file = await readSoundFile(sound)
          if (!file) throw new Error('Son du disque : relie le disque')
          data = await file.arrayBuffer()
        }
        const buffer = await new AudioContext().decodeAudioData(data)
        if (cancelled) return
        const channels = []
        for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c))
        const { peaks, max } = computePeaks(channels, 400)
        setLoaded({ src, peaks, max, durationMs: buffer.duration * 1000 })
      } catch (e) {
        if (!cancelled) setLoaded({ src, error: e.message || 'Forme d\u2019onde indisponible' })
      }
    })()
    return () => { cancelled = true }
  }, [src]) // eslint-disable-line react-hooks/exhaustive-deps

  const current = loaded && loaded.src === src ? loaded : null
  const peaks = current?.peaks || null
  const maxPeak = current?.max || 0
  const durationMs = current?.durationMs || (sound?.duration || 0) * 1000
  const error = !src ? 'Son indisponible : ni en ligne, ni disque relié' : current?.error || null

  const start = trimStart || 0
  const end = trimEnd != null ? Math.min(trimEnd, durationMs || trimEnd) : durationMs

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !peaks || !durationMs) return
    const W = canvas.width
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, W, H)
    const g = dbToLinear(gainDb)
    const sx = (start / durationMs) * W
    const ex = (end / durationMs) * W
    const bw = Math.max(1, W / peaks.length - 0.6)
    for (let i = 0; i < peaks.length; i++) {
      const x = (i / peaks.length) * W
      const a = peaks[i] * g
      const h = Math.max(1, Math.min(a, 1) * (H - 8))
      ctx.fillStyle = a > 1 ? C_CLIP : (x >= sx && x <= ex ? C_IN : C_OUT)
      ctx.fillRect(x, (H - h) / 2, bw, h)
    }
    ctx.fillStyle = 'rgba(8,8,10,0.62)'
    if (sx > 0) ctx.fillRect(0, 0, sx, H)
    if (ex < W) ctx.fillRect(ex, 0, W - ex, H)
    ctx.fillStyle = C_EDGE
    ctx.fillRect(Math.max(0, sx - 1.5), 0, 3, H)
    ctx.fillRect(Math.min(W - 3, ex - 1.5), 0, 3, H)
    // Fondus du fichier : la pente du volume, et une poignée en haut de chaque bord.
    const fix = ((start + fileFadeIn) / durationMs) * W
    const fox = ((end - fileFadeOut) / durationMs) * W
    ctx.strokeStyle = C_EDGE
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(sx, H - 2); ctx.lineTo(fix, HANDLE_Y); ctx.lineTo(fox, HANDLE_Y); ctx.lineTo(ex, H - 2)
    ctx.stroke()
    for (const x of [fix, fox]) {
      ctx.beginPath()
      ctx.arc(Math.min(W - HANDLE_R, Math.max(HANDLE_R, x)), HANDLE_Y, HANDLE_R, 0, Math.PI * 2)
      ctx.fillStyle = '#18191c'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }, [peaks, durationMs, start, end, gainDb, fileFadeIn, fileFadeOut])

  useEffect(() => { draw() }, [draw])

  useEffect(() => {
    const box = boxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => {
      const canvas = canvasRef.current
      if (canvas) { canvas.width = box.clientWidth; canvas.height = H; draw() }
    })
    ro.observe(box)
    return () => ro.disconnect()
  }, [draw])

  const msAt = useCallback((clientX) => {
    const r = canvasRef.current.getBoundingClientRect()
    return Math.round(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * durationMs)
  }, [durationMs])

  const onDown = (e) => {
    if (!peaks) return
    const r = canvasRef.current.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const px = (ms) => (ms / durationMs) * r.width
    // En haut, près d'une poignée : on règle un fondu ; ailleurs : la coupe la plus proche.
    if (y <= HANDLE_Y + 9) {
      const dIn = Math.abs(x - px(start + fileFadeIn))
      const dOut = Math.abs(x - px(end - fileFadeOut))
      if (Math.min(dIn, dOut) <= 12) {
        dragging.current = dIn <= dOut ? 'fadeIn' : 'fadeOut'
        e.preventDefault()
        return
      }
    }
    const ms = msAt(e.clientX)
    dragging.current = Math.abs(ms - start) <= Math.abs(ms - end) ? 'start' : 'end'
    e.preventDefault()
  }

  useEffect(() => {
    const gap = Math.max(10, durationMs * 0.01)
    const move = (e) => {
      if (!dragging.current) return
      const ms = msAt(e.clientX)
      const span = end - start
      if (dragging.current === 'fadeIn') onChange({ fileFadeIn: Math.round(Math.max(0, Math.min(ms - start, span - fileFadeOut)) / 10) * 10 })
      else if (dragging.current === 'fadeOut') onChange({ fileFadeOut: Math.round(Math.max(0, Math.min(end - ms, span - fileFadeIn)) / 10) * 10 })
      else if (dragging.current === 'start') onChange({ trimStart: Math.max(0, Math.min(ms, end - gap - fileFadeIn - fileFadeOut)) })
      else onChange({ trimEnd: Math.min(durationMs, Math.max(ms, start + gap + fileFadeIn + fileFadeOut)) })
    }
    const up = () => { dragging.current = null }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [msAt, durationMs, start, end, fileFadeIn, fileFadeOut, onChange])

  const norm = normalizeGainDb(maxPeak)
  const label = { color: '#8e9198', fontSize: '0.72rem' }
  const small = { background: 'transparent', border: '1px solid #34363c', color: '#ececef', borderRadius: '6px', padding: '0.2rem 0.5rem', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }

  return (
    <div>
      <div ref={boxRef} style={{ position: 'relative', height: `${H}px`, borderRadius: '8px', background: '#101114', overflow: 'hidden', cursor: peaks ? 'ew-resize' : 'default', userSelect: 'none' }}>
        {!peaks && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', color: error ? '#e9997f' : '#6e7179' }}>
            {error || 'Chargement…'}
          </div>
        )}
        <canvas ref={canvasRef} onMouseDown={onDown} aria-label="Coupe du fichier : tirer les bords ; fondus : tirer les poignées du haut" style={{ display: 'block', width: '100%', height: '100%' }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.3rem', fontSize: '0.72rem', color: '#a9abb2', fontVariantNumeric: 'tabular-nums' }}>
        <span style={{ display: 'flex', gap: '0.7rem' }}>
          <span>✂ {fmt(start)} – {fmt(end)}</span>
          <span title="Fondu d'entrée du fichier (poignée en haut à gauche)">◢ {Math.round(fileFadeIn)} ms</span>
          <span title="Fondu de sortie du fichier (poignée en haut à droite)">◣ {Math.round(fileFadeOut)} ms</span>
        </span>
        {(start > 0 || (trimEnd != null && trimEnd < durationMs - 5) || fileFadeIn > 0 || fileFadeOut > 0) && (
          <button type="button" onClick={() => onChange({ trimStart: 0, trimEnd: undefined, fileFadeIn: 0, fileFadeOut: 0 })} style={{ ...small, border: 'none', color: '#8e9198', padding: 0, textDecoration: 'underline' }}>fichier entier</button>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.45rem' }}>
        <span style={{ ...label, width: '2.6rem' }}>Gain</span>
        <input type="range" min={-10} max={10} step={0.5} value={gainDb} aria-label="Gain du fichier"
          onChange={(e) => onChange({ gainDb: parseFloat(e.target.value) })} style={{ flex: 1, accentColor: C_EDGE }} />
        <button type="button" onClick={() => onChange({ gainDb: 0 })} title="Revenir à 0 dB"
          style={{ ...small, border: 'none', padding: 0, width: '3.6rem', textAlign: 'right', color: gainDb > 0 ? '#f3a47e' : '#ececef', fontVariantNumeric: 'tabular-nums' }}>
          {gainDb > 0 ? '+' : ''}{gainDb.toFixed(1).replace('.', ',')} dB
        </button>
        <button type="button" disabled={norm == null} onClick={() => norm != null && onChange({ gainDb: norm })}
          title="Pic du fichier juste sous la saturation" style={{ ...small, opacity: norm == null ? 0.4 : 1 }}>Normaliser</button>
      </div>
    </div>
  )
}
