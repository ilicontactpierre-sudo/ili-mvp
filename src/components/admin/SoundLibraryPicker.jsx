// Bibliothèque des sons (étape 2e, 18/12/2026) : le menu de recherche dédié, refait d'après la
// maquette « Bibliothèque · recherche dédiée » (Atelier des sons).
// Même branchement qu'avant (onAddSound / onSoundsImported / onClose) : la timeline, l'ancienne
// AudioTimeline et le panneau d'un son l'ouvrent sans changement.
//   - recherche en arrière-plan (worker), 200 ms après la dernière frappe ;
//   - filtres : famille (avec les nombres), durée, en ligne / disque, sans voix parlée, mots fréquents ;
//   - liste stable, son sélectionné à droite : forme d'onde, écoute, « Prendre », similaires ;
//   - clavier : ↑↓ parcourir, Espace écouter, Entrée prendre, Échap fermer ;
//   - « Prendre » un son du disque l'envoie en ligne (disque relié, sinon le Finder) ;
//   - ménage : les sons en ligne qu'aucune histoire n'utilise, retirables un par un ou d'un coup.
import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Howl } from 'howler'
import SoundImporter from './SoundImporter'
import { searchSounds, warmUp } from '../../utils/soundRankClient'
import { FAMILIES, OTHER, soundFamily } from '../../utils/soundFamilies'
import { creationPrompt, CREATION_LINKS } from '../../utils/soundRanking'
import { DURATIONS, baseSounds, refineSounds, frequentTags, fmtDuration } from '../../utils/libraryFilters'
import { loadSoundUsage } from '../../utils/soundUsage'
import { uploadSoundFile } from '../../utils/soundUpload'
import { playableUrl, howlFormat, readSoundFile, isDiskSupported, linkDisk, onDiskChange } from '../../utils/diskAccess'
import { computePeaks } from '../../utils/audioPeaks'
import { webSearchUrl } from '../../utils/ficheCard'

const PLAY = 'M7 5l12 7-12 7z'
const PAUSE = 'M7 5h4v14H7zM13 5h4v14h-4z'
const AMBER = '#f0b860'
const PAGE = 60
const WHERES = [
  { id: '', label: 'Tout' },
  { id: 'on', label: '☁ Ligne', hint: 'Déjà en ligne' },
  { id: 'off', label: '⛁ Disque', hint: 'Sur le disque : envoyé en ligne en le prenant' },
]
const SORTS = [['rel', 'Pertinence'], ['dur', 'Durée'], ['az', 'A–Z']]

const durWidth = (d) => `${Math.min(100, Math.round((Math.log10(1 + (d || 0)) / Math.log10(301)) * 100))}%`
const folderOf = (s) => (s.localPath || '').split(/[\\/]/).slice(-2, -1)[0] || ''
const subLine = (s) => [folderOf(s), (s.library || '').replace(/ Library$/, '')].filter(Boolean).join(' · ')

const chipStyle = (on) => ({
  minHeight: '30px', borderRadius: '7px', border: `1px solid ${on ? AMBER : '#2e3035'}`, background: on ? `${AMBER}22` : 'transparent',
  color: on ? '#f3cb86' : '#c9c9ce', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', padding: '0 0.3rem', whiteSpace: 'nowrap',
})
const ghostBtn = { minHeight: '32px', padding: '0 0.75rem', borderRadius: '7px', border: '1px solid #34363c', background: 'transparent', color: '#ececef', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem', textDecoration: 'none', whiteSpace: 'nowrap' }
const sectionTitle = { margin: '0 6px 6px', color: '#8e9198', fontSize: '0.68rem', letterSpacing: '0.07em', textTransform: 'uppercase' }

let audioCtx = null
const peaksCache = new Map()

// Forme d'onde du son sélectionné, avec la tête de lecture ; cliquer place la lecture.
function PreviewWave({ sound, howlRef, playing, onSeek, diskTick }) {
  const canvasRef = useRef(null)
  const [wave, setWave] = useState({ key: null, peaks: null, error: null })
  const key = sound ? `${sound.id}#${sound.url ? 'u' : diskTick}` : null
  const [pos, setPos] = useState(0)

  useEffect(() => {
    if (!sound || peaksCache.has(key)) return undefined
    let cancelled = false
    const t = setTimeout(async () => {
      try {
        let data
        if (sound.url) {
          const res = await fetch(sound.url)
          if (!res.ok) throw new Error(`Erreur ${res.status}`)
          data = await res.arrayBuffer()
        } else {
          const file = await readSoundFile(sound)
          if (!file) throw new Error('disque')
          if (file.size > 60e6) throw new Error('trop long')
          data = await file.arrayBuffer()
        }
        if (cancelled) return
        audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)()
        const buffer = await audioCtx.decodeAudioData(data)
        const channels = []
        for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c))
        const { peaks, max } = computePeaks(channels, 220)
        const norm = Array.from(peaks, (p) => (max ? p / max : 0))
        if (peaksCache.size > 60) peaksCache.clear()
        peaksCache.set(key, norm)
        if (!cancelled) setWave({ key, peaks: norm, error: null })
      } catch (e) {
        if (!cancelled) setWave({ key, peaks: null, error: e.message })
      }
    }, 220)
    return () => { cancelled = true; clearTimeout(t) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tête de lecture : seule cette petite zone se redessine pendant l'écoute.
  useEffect(() => {
    if (!playing) return undefined
    let raf
    const tick = () => {
      const h = howlRef.current
      const d = h?.duration() || sound?.duration || 0
      const p = h && d ? Number(h.seek()) / d : 0
      setPos(Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, howlRef, sound])

  const peaks = peaksCache.get(key) || (wave.key === key ? wave.peaks : null)
  const error = wave.key === key ? wave.error : null
  const shownPos = playing ? pos : 0

  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    const w = c.clientWidth, h = c.clientHeight
    c.width = w * dpr; c.height = h * dpr
    const g = c.getContext('2d')
    g.scale(dpr, dpr)
    g.clearRect(0, 0, w, h)
    const bars = peaks || []
    const bw = w / Math.max(1, bars.length)
    bars.forEach((p, i) => {
      const bh = Math.max(2, p * (h - 10))
      g.fillStyle = i / bars.length < shownPos ? AMBER : '#4a4c53'
      g.fillRect(i * bw, (h - bh) / 2, Math.max(1, bw - 1), bh)
    })
  }, [peaks, shownPos])

  return (
    <div onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek((e.clientX - r.left) / r.width) }} title="Cliquer pour écouter depuis ici"
      style={{ position: 'relative', height: '84px', borderRadius: '10px', background: '#0f1012', cursor: 'pointer', overflow: 'hidden' }}>
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: '0 8px', width: 'calc(100% - 16px)', height: '100%' }} />
      {playing && <span style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(8px + ${shownPos} * (100% - 16px))`, width: '2px', background: AMBER }} />}
      {!peaks && (
        <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6e7179', fontSize: '0.75rem' }}>
          {error === 'disque' ? 'Son du disque : relie le disque pour le voir' : error === 'trop long' ? 'Fichier trop long pour la forme d’onde' : error ? 'Forme d’onde indisponible' : 'Chargement…'}
        </span>
      )}
    </div>
  )
}

function SoundLibraryPicker({
  soundLibrary,
  segments,
  segmentIndex,
  column,
  onAddSound,
  onClose,
  adminPassword,
  onSoundsImported,
  initialSearch,
  replacing,
}) {
  const library = useMemo(() => soundLibrary || [], [soundLibrary])
  const [query, setQuery] = useState(initialSearch || '')
  const [results, setResults] = useState({ q: null, sounds: null })
  const [family, setFamily] = useState('')
  const [duration, setDuration] = useState('')
  const [where, setWhere] = useState('')
  const [noVoice, setNoVoice] = useState(true)
  const [tags, setTags] = useState([])
  const [sort, setSort] = useState('rel')
  const [unusedOnly, setUnusedOnly] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [selId, setSelId] = useState(null)
  const [auto, setAuto] = useState(true)
  const [playingId, setPlayingId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [message, setMessage] = useState(null)
  const [overrides, setOverrides] = useState({}) // id → url (null : retiré du site)
  const [usage, setUsage] = useState(null)
  const [showImporter, setShowImporter] = useState(false)
  const [diskTick, setDiskTick] = useState(0)
  const [copied, setCopied] = useState(false)
  const howlRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const fileInputRef = useRef(null)
  const pendingUpload = useRef(null)
  const autoTimer = useRef(null)

  const urlOf = useCallback((s) => (s.id in overrides ? overrides[s.id] : s.url), [overrides])
  const withUrl = useCallback((s) => (s.id in overrides ? { ...s, url: overrides[s.id] } : s), [overrides])

  useEffect(() => { warmUp(library) }, [library])
  // Préparer « toute la bibliothèque » (doublons, familles) pendant que l'admin ne fait rien.
  useEffect(() => {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300))
    const cancel = window.cancelIdleCallback || clearTimeout
    const h = idle(() => { baseSounds(library, { urlOf }).forEach(soundFamily) })
    return () => cancel(h)
  }, [library, urlOf])
  useEffect(() => { let alive = true; loadSoundUsage().then((u) => alive && setUsage(u)); return () => { alive = false } }, [])
  useEffect(() => onDiskChange(() => setDiskTick((n) => n + 1)), [])
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select() }, [])

  // Recherche : 200 ms après la dernière frappe, hors du fil de l'interface.
  const q = query.trim()
  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      const found = await searchSounds(library, q)
      if (!cancelled) setResults({ q, sounds: found })
    }, results.q == null ? 0 : 200)
    return () => { cancelled = true; clearTimeout(t) }
  }, [q, library]) // eslint-disable-line react-hooks/exhaustive-deps
  const searching = results.q !== q
  const found = useMemo(() => (results.sounds === null ? library : (results.sounds || [])), [results.sounds, library])

  const base = useMemo(() => baseSounds(found, { query: q, noVoice, unusedOnly, usage, urlOf }), [found, q, noVoice, unusedOnly, usage, urlOf])
  const { list, counts } = useMemo(() => {
    const r = refineSounds(base, { family, duration, where, tags, urlOf })
    let sorted = r.list
    if (sort === 'az') sorted = [...sorted].sort((a, b) => (a.label || '').localeCompare(b.label || '', 'fr', { sensitivity: 'base' }))
    else if (sort === 'dur') sorted = [...sorted].sort((a, b) => (a.duration || 0) - (b.duration || 0))
    return { list: sorted, counts: r.counts }
  }, [base, family, duration, where, tags, urlOf, sort])
  const tagChoices = useMemo(() => frequentTags(list, q, tags), [list, q, tags])
  const unusedCount = useMemo(() => (usage ? library.filter((s) => urlOf(s) && !(usage[s.id] || []).length).length : null), [library, usage, urlOf])

  // Changer de recherche ou de filtre : on repart du haut de la liste.
  const filterKey = JSON.stringify([q, noVoice, family, duration, where, tags, unusedOnly, sort])
  const [lastKey, setLastKey] = useState(filterKey)
  if (lastKey !== filterKey) { setLastKey(filterKey); setLimit(PAGE); setSelId(null) }

  const shown = list.slice(0, limit)
  const selected = (selId && list.find((s) => s.id === selId)) || shown[0] || null
  const sel = selected ? withUrl(selected) : null

  // ── Écoute ──
  const stop = useCallback(() => {
    clearTimeout(autoTimer.current)
    if (howlRef.current) { howlRef.current.unload(); howlRef.current = null }
    setPlayingId(null)
  }, [])
  useEffect(() => stop, [stop])
  const play = useCallback(async (s, from = 0) => {
    clearTimeout(autoTimer.current)
    if (howlRef.current) { howlRef.current.unload(); howlRef.current = null }
    const src = await playableUrl(s)
    if (!src) { setPlayingId(null); setMessage('disk'); return }
    const howl = new Howl({
      src: [src], format: s.url ? undefined : howlFormat(s), html5: true, volume: 0.7,
      onend: () => { if (howlRef.current === howl) { howlRef.current = null; setPlayingId(null) } },
      onloaderror: () => { if (howlRef.current === howl) { howlRef.current = null; setPlayingId(null); setMessage('Écoute impossible pour ce fichier.') } },
    })
    if (from > 0) howl.once('play', () => howl.seek(from * (howl.duration() || s.duration || 0)))
    howlRef.current = howl
    howl.play()
    setPlayingId(s.id)
    setMessage((m) => (m === 'disk' ? null : m))
  }, [])
  const togglePlay = (s) => { if (playingId === s.id) stop(); else play(withUrl(s)) }
  const seek = (p) => {
    if (!sel) return
    if (playingId === sel.id && howlRef.current) howlRef.current.seek(p * (howlRef.current.duration() || sel.duration || 0))
    else play(sel, p)
  }

  const select = (s, { listen = auto } = {}) => {
    setSelId(s.id)
    if (!listen) return
    clearTimeout(autoTimer.current)
    autoTimer.current = setTimeout(() => play(withUrl(s)), 150)
  }

  // ── Prendre ──
  const segId = (() => {
    const seg = segmentIndex !== undefined ? segments?.[segmentIndex] : null
    return seg ? (seg.id || seg._id || `seg_${segmentIndex}`) : null
  })()
  const addOnline = (s) => {
    if (!segId) { setMessage('Segment cible introuvable.'); return }
    stop()
    onAddSound({
      soundId: s.id, startSegmentId: segId, endSegmentId: segId, column: column !== undefined ? column : 0,
      volume: 0.5, fadeIn: 0, fadeOut: 0, delay: 0, loop: s.loop || false, muted: false, broken: false,
    })
  }
  const uploadFile = async (s, file) => {
    setBusyId(s.id)
    setMessage(`Envoi en ligne de « ${s.label} »…`)
    try {
      const up = await uploadSoundFile({ sound: s, file, adminPassword })
      setOverrides((o) => ({ ...o, [s.id]: up.url }))
      stop()
      // Les parents rattachent le son envoyé à leur cible (nouveau bloc ou remplacement) ;
      // sans ce branchement (ancienne AudioTimeline), on l'ajoute nous-mêmes.
      if (onSoundsImported) onSoundsImported([up])
      else addOnline(up)
      setMessage(null)
      onClose()
    } catch (e) {
      setMessage(`Envoi impossible : ${e.message}`)
    } finally {
      setBusyId(null)
    }
  }
  const take = async (raw) => {
    if (!raw || busyId) return
    const s = withUrl(raw)
    if (s.url) { addOnline(s); return }
    if (!adminPassword) { setMessage('Mot de passe admin requis pour envoyer un son en ligne.'); return }
    const file = await readSoundFile(s)
    if (file) { await uploadFile(s, file); return }
    // Disque non relié : le Finder, avec le nom du fichier copié.
    pendingUpload.current = s
    const filename = (s.localPath || '').split(/[\\/]/).pop()
    if (filename) navigator.clipboard?.writeText(filename).catch(() => {})
    setMessage(filename ? `Choisis « ${filename} » (nom copié), ou relie le disque.` : 'Choisis le fichier du son.')
    fileInputRef.current?.click()
  }
  const onFilePicked = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const s = pendingUpload.current
    pendingUpload.current = null
    if (file && s) await uploadFile(s, file)
  }

  // ── Retirer du site ──
  const removeOnline = async (list_) => {
    if (!adminPassword) { setMessage('Mot de passe admin requis.'); return }
    const names = list_.slice(0, 12).map((s) => `• ${s.label}`).join('\n') + (list_.length > 12 ? `\n… et ${list_.length - 12} autres` : '')
    if (!window.confirm(`Retirer du site ${list_.length > 1 ? `ces ${list_.length} sons` : 'ce son'} ?\n\n${names}\n\nLe fichier en ligne est supprimé ; le son reste sur le disque.`)) return
    stop()
    let ok = 0, ko = 0
    for (const s of list_) {
      setBusyId(s.id)
      try {
        const res = await fetch('/api/delete-sound', {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: adminPassword, soundId: s.id, filename: `${s.id}.mp3` }),
        })
        if (!res.ok) throw new Error(String(res.status))
        setOverrides((o) => ({ ...o, [s.id]: null }))
        if (onSoundsImported) onSoundsImported([{ ...s, url: null }])
        ok++
      } catch { ko++ }
    }
    setBusyId(null)
    setMessage(`${ok} son${ok > 1 ? 's' : ''} retiré${ok > 1 ? 's' : ''} du site${ko ? ` · ${ko} erreur${ko > 1 ? 's' : ''}` : ''}.`)
  }

  // ── Clavier ──
  const move = (delta) => {
    if (!list.length) return
    const i = selected ? list.findIndex((s) => s.id === selected.id) : -1
    const next = Math.max(0, Math.min(list.length - 1, i + delta))
    if (next >= limit) setLimit((l) => l + PAGE)
    select(list[next])
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-row="${CSS.escape(list[next].id)}"]`)?.scrollIntoView({ block: 'nearest' }))
  }
  const onKeyDown = (e) => {
    e.stopPropagation() // rien ne part vers la timeline (Retour arrière y supprime des blocs)
    const typing = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA'
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
    if (showImporter) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); return }
    if (e.key === ' ' && !typing && sel) { e.preventDefault(); togglePlay(sel); return }
    if (e.key === 'Enter' && sel) {
      if (e.target.tagName === 'BUTTON' || e.target.tagName === 'A') return
      e.preventDefault()
      if (typing) { select(sel); listRef.current?.focus() } else take(sel)
    }
  }

  // ── Ailleurs ──
  const music = family === 'musique'
  const link = music ? CREATION_LINKS.music : CREATION_LINKS.sfx
  const prompt = creationPrompt({ _orchestrationBrief: q || 'soft room tone', loop: duration === 'long' }, null, { music })
  const copyPrompt = () => {
    try { navigator.clipboard.writeText(prompt) } catch { /* presse-papiers indisponible */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const anyFilter = family || duration || where || tags.length || !noVoice || unusedOnly
  const resetFilters = () => { setFamily(''); setDuration(''); setWhere(''); setTags([]); setNoVoice(true); setUnusedOnly(false) }
  const famList = [...FAMILIES, OTHER].filter((f) => f.id !== OTHER.id || counts[OTHER.id])
  const takeLabel = replacing ? 'Prendre' : 'Ajouter'
  const segNum = segmentIndex !== undefined && segmentIndex >= 0 ? `§${segmentIndex + 1}` : ''
  const selUsage = sel && usage ? usage[sel.id] || [] : null
  const listTitle = unusedOnly ? 'En ligne, utilisés par aucune histoire' : q ? `Les plus proches de « ${q} »` : 'Toute la bibliothèque'

  const dialog = (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.dataset.down = '1' }}
      onMouseUp={(e) => { if (e.target === e.currentTarget && e.currentTarget.dataset.down === '1' && !showImporter) onClose(); e.currentTarget.dataset.down = '' }}
      style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(8,9,11,.72)', padding: '22px', boxSizing: 'border-box', display: 'flex', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <input ref={fileInputRef} type="file" accept=".wav,.mp3,.aif,.aiff,.flac" style={{ display: 'none' }} onChange={onFilePicked} />
      <div role="dialog" aria-modal="true" aria-label="Bibliothèque" data-sound-picker="true" onKeyDown={onKeyDown}
        style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: '#141518', color: '#ececef', border: '1px solid #26282d', borderRadius: '14px', overflow: 'hidden', boxShadow: '0 30px 80px rgba(0,0,0,.5)', fontSize: '0.875rem', lineHeight: 1.4 }}>

        <header style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 16px', borderBottom: '1px solid #24262b' }}>
          <span style={{ fontWeight: 700, fontSize: '1rem', whiteSpace: 'nowrap' }}>Bibliothèque</span>
          {segNum && (
            <span title={replacing ? '« Prendre » remplace ce son' : '« Ajouter » pose le son sur ce segment'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', height: '30px', padding: '0 10px', borderRadius: '999px', background: '#2a2418', border: '1px solid #5a4724', color: '#f3cb86', fontSize: '0.78rem', fontWeight: 600, whiteSpace: 'nowrap', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {replacing ? `Remplace · ${segNum} · ${replacing}` : `Ajout · ${segNum}`}
            </span>
          )}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '8px', height: '40px', padding: '0 12px', borderRadius: '10px', background: '#0f1012', border: '1px solid #34363c', maxWidth: '640px', margin: '0 auto' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8e9198" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
            <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Chercher un son" placeholder="Chercher un son… (français ou anglais)"
              style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', color: '#ececef', font: 'inherit', fontSize: '0.95rem' }} />
            {query && <button type="button" onClick={() => { setQuery(''); inputRef.current?.focus() }} aria-label="Effacer" style={{ width: '24px', height: '24px', border: 0, borderRadius: '50%', background: '#26282d', color: '#a9abb2', fontSize: '0.75rem', cursor: 'pointer' }}>✕</button>}
          </div>
          <span aria-live="polite" style={{ color: '#8e9198', fontSize: '0.8rem', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', minWidth: '84px', textAlign: 'right' }}>
            {searching ? 'Recherche…' : `${list.length.toLocaleString('fr-FR')} son${list.length > 1 ? 's' : ''}`}
          </span>
          <button type="button" onClick={onClose} aria-label="Fermer" title="Fermer (Échap)" style={{ width: '34px', height: '34px', border: 0, borderRadius: '8px', background: 'transparent', color: '#8e9198', fontSize: '1.05rem', cursor: 'pointer' }}>✕</button>
        </header>

        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
          <nav aria-label="Filtres" style={{ flex: 'none', width: '214px', padding: '14px 12px', borderRight: '1px solid #24262b', display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto' }}>
            <div>
              <div style={sectionTitle}>Famille</div>
              {[{ id: '', icon: '☰', label: 'Tout' }, ...famList].map((f) => (
                <button key={f.id || 'all'} type="button" onClick={() => setFamily(f.id)} aria-pressed={family === f.id}
                  style={{ display: 'flex', alignItems: 'center', gap: '9px', width: '100%', height: '32px', padding: '0 8px', border: 0, borderRadius: '7px', background: family === f.id ? '#26282d' : 'transparent', color: family === f.id ? '#fff' : '#c9c9ce', fontSize: '0.8rem', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', opacity: f.id && !counts[f.id] ? 0.45 : 1 }}>
                  <span style={{ width: '18px', textAlign: 'center' }}>{f.icon}</span>
                  <span style={{ flex: 1 }}>{f.label}</span>
                  <span style={{ color: '#6e7179', fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}>{(counts[f.id] || 0).toLocaleString('fr-FR')}</span>
                </button>
              ))}
            </div>
            <div>
              <div style={sectionTitle}>Durée</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '4px' }}>
                {DURATIONS.map((d) => <button key={d.id || 'all'} type="button" title={d.hint} aria-pressed={duration === d.id} onClick={() => setDuration(d.id)} style={chipStyle(duration === d.id)}>{d.label}</button>)}
              </div>
            </div>
            <div>
              <div style={sectionTitle}>Où</div>
              <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1fr 1.1fr', gap: '4px' }}>
                {WHERES.map((w) => <button key={w.id || 'all'} type="button" title={w.hint} aria-pressed={where === w.id} onClick={() => setWhere(w.id)} style={chipStyle(where === w.id)}>{w.label}</button>)}
              </div>
            </div>
            <button type="button" role="switch" aria-checked={noVoice} onClick={() => setNoVoice((v) => !v)} title="Écarte les sons où l'on entend une langue (s'efface si tu cherches une voix)"
              style={{ display: 'flex', alignItems: 'center', gap: '9px', minHeight: '32px', padding: '0 8px', border: 0, borderRadius: '7px', background: 'transparent', color: '#c9c9ce', fontSize: '0.8rem', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
              <span style={{ flex: 'none', width: '30px', height: '18px', borderRadius: '999px', background: noVoice ? AMBER : '#3a3c42', position: 'relative' }}>
                <span style={{ position: 'absolute', top: '2px', left: noVoice ? '14px' : '2px', width: '14px', height: '14px', borderRadius: '50%', background: '#fff', transition: 'left 120ms' }} />
              </span>
              Sans voix parlée
            </button>
            {tagChoices.length > 0 && (
              <div>
                <div style={sectionTitle}>Affiner</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                  {tagChoices.map((t) => {
                    const on = tags.includes(t)
                    return <button key={t} type="button" aria-pressed={on} onClick={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])} style={{ ...chipStyle(on), minHeight: '26px', borderRadius: '999px', padding: '0 9px', fontWeight: 500, fontSize: '0.75rem' }}>{on ? `✓ ${t}` : t}</button>
                  })}
                </div>
              </div>
            )}
            <span style={{ flex: 1 }} />
            {anyFilter ? <button type="button" onClick={resetFilters} style={{ minHeight: '28px', border: 0, background: 'transparent', color: '#a9abb2', fontSize: '0.78rem', textDecoration: 'underline', textAlign: 'left', padding: '0 6px', cursor: 'pointer', fontFamily: 'inherit' }}>Tout réinitialiser</button> : null}
            <button type="button" aria-pressed={unusedOnly} onClick={() => { setUnusedOnly((v) => !v); setWhere('') }} title="Sons mis en ligne qu'aucune histoire publiée n'utilise"
              style={{ ...chipStyle(unusedOnly), textAlign: 'left', padding: '0 9px', fontWeight: 500, fontSize: '0.75rem', color: '#a9abb2' }}>
              ☁ En ligne, inutilisés · {unusedCount == null ? '…' : unusedCount}
            </button>
          </nav>

          <section aria-label="Résultats" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: '10px', minHeight: '40px', padding: '0 14px', borderBottom: '1px solid #1f2125', color: '#8e9198', fontSize: '0.78rem' }}>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{listTitle}</span>
              {unusedOnly && list.length > 0 && (
                <button type="button" disabled={busyId != null} onClick={() => removeOnline(list.map(withUrl))} style={{ ...ghostBtn, minHeight: '28px', borderColor: '#4a2a2a', color: '#e59a9a' }}>🗑 Tout retirer ({list.length})</button>
              )}
              <button type="button" aria-pressed={auto} onClick={() => setAuto((a) => !a)} title="Écouter le son sélectionné automatiquement"
                style={{ ...chipStyle(auto), minHeight: '28px', padding: '0 10px', fontSize: '0.75rem' }}>◉ Écoute auto</button>
              <span>Trier</span>
              {SORTS.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)}
                  style={{ minHeight: '28px', padding: '0 9px', borderRadius: '7px', border: 0, background: sort === id ? '#26282d' : 'transparent', color: sort === id ? '#fff' : '#a9abb2', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>{label}</button>
              ))}
            </div>

            <div ref={listRef} tabIndex={-1} aria-busy={searching} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '6px 8px 14px', outline: 'none', opacity: searching ? 0.5 : 1, transition: 'opacity 120ms' }}>
              {shown.map((raw) => {
                const s = withUrl(raw)
                const isSel = sel && s.id === sel.id
                const pl = playingId === s.id
                const uses = usage ? usage[s.id] || [] : []
                return (
                  <div key={s.id} data-row={s.id} onClick={() => select(s)}
                    style={{ display: 'flex', alignItems: 'center', gap: '12px', height: '50px', padding: '0 10px 0 8px', borderRadius: '9px', background: isSel ? '#202227' : 'transparent', boxShadow: isSel ? 'inset 0 0 0 1px #3a3c42' : 'none', cursor: 'default' }}>
                    <button type="button" aria-label={pl ? `Arrêter ${s.label}` : `Écouter ${s.label}`} onClick={(e) => { e.stopPropagation(); setSelId(s.id); togglePlay(s) }}
                      style={{ flex: 'none', width: '32px', height: '32px', borderRadius: '50%', border: `1px solid ${pl ? AMBER : '#34363c'}`, background: pl ? '#3a3020' : 'transparent', color: '#ececef', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={pl ? PAUSE : PLAY} /></svg>
                    </button>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontWeight: 600, fontSize: '0.84rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.label}</span>
                      <span style={{ display: 'block', color: '#7c7f87', fontSize: '0.75rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{subLine(s)}</span>
                    </span>
                    {uses.length > 0 && <span title={`Utilisé dans : ${uses.join(', ')}`} style={{ flex: 'none', height: '22px', padding: '0 8px', borderRadius: '999px', background: '#1f2a24', color: '#8fd0aa', fontSize: '0.72rem', lineHeight: '22px', maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{uses.length > 1 ? `${uses.length} histoires` : uses[0]}</span>}
                    <span title={fmtDuration(s.duration)} style={{ flex: 'none', width: '112px', display: 'flex', alignItems: 'center', gap: '7px' }}>
                      <span style={{ flex: 1, height: '4px', borderRadius: '2px', background: '#26282d', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: durWidth(s.duration), background: '#6e7179' }} /></span>
                      <span style={{ width: '62px', textAlign: 'right', color: '#a9abb2', fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{fmtDuration(s.duration)}</span>
                    </span>
                    <span title={s.url ? 'En ligne' : 'Sur le disque : envoyé en ligne en le prenant'} style={{ flex: 'none', width: '20px', textAlign: 'center', color: s.url ? '#8fb8e8' : '#6e7179' }}>{s.url ? '☁' : '⛁'}</span>
                    <button type="button" disabled={busyId != null} onClick={(e) => { e.stopPropagation(); setSelId(s.id); take(s) }}
                      style={{ flex: 'none', width: '84px', height: '32px', borderRadius: '8px', border: `1px solid ${isSel ? AMBER : '#34363c'}`, background: isSel ? AMBER : 'transparent', color: isSel ? '#2b1d05' : '#c9c9ce', fontSize: '0.78rem', fontWeight: 700, cursor: busyId != null ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
                      {busyId === s.id ? 'Envoi…' : takeLabel}
                    </button>
                  </div>
                )
              })}
              {list.length > limit && (
                <button type="button" onClick={() => setLimit((l) => l + PAGE)} style={{ ...ghostBtn, display: 'flex', margin: '10px auto 0', color: '#c9c9ce' }}>
                  Afficher {Math.min(PAGE, list.length - limit)} de plus
                </button>
              )}
              {!searching && list.length === 0 && (
                <div style={{ padding: '50px 20px', textAlign: 'center', color: '#8e9198' }}>
                  <div style={{ fontSize: '0.95rem', color: '#c9c9ce', marginBottom: '6px' }}>{q ? `Rien dans ta bibliothèque pour « ${q} ».` : 'Aucun son avec ces filtres.'}</div>
                  <div style={{ fontSize: '0.8rem' }}>{anyFilter ? 'Enlève un filtre, essaie un mot anglais, ou va le chercher ailleurs ↓' : 'Essaie un mot anglais, ou va le chercher ailleurs ↓'}</div>
                </div>
              )}
            </div>

            <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderTop: '1px solid #24262b', background: '#121316' }}>
              <span style={{ ...sectionTitle, margin: '0 4px 0 0' }}>Ailleurs</span>
              <a href={webSearchUrl(q || 'sound effect')} target="_blank" rel="noopener noreferrer" title="Chercher ces mots sur YouTube" style={ghostBtn}>▶ YouTube ↗</a>
              <a href={link.url} target="_blank" rel="noopener noreferrer" onClick={copyPrompt} title={`Copie le prompt et ouvre ${link.label}`}
                style={{ ...ghostBtn, borderColor: music ? '#8a5a72' : '#4a6488', color: music ? '#d9a9bf' : '#b7cff0' }}>{music ? '♪' : '✦'} {link.label} ↗</a>
              <button type="button" onClick={() => setShowImporter(true)} title="Envoyer un fichier de ton ordinateur" style={ghostBtn}>↑ Importer</button>
              <button type="button" onClick={copyPrompt} title={prompt} style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', color: '#6e7179', fontSize: '0.75rem', textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'copy', fontFamily: 'inherit' }}>
                {copied ? 'Prompt copié ✓' : `Prompt : « ${prompt} »`}
              </button>
            </div>
          </section>

          <aside aria-label="Son sélectionné" style={{ flex: 'none', width: '330px', borderLeft: '1px solid #24262b', background: '#17181b', display: 'flex', flexDirection: 'column' }}>
            {sel ? (
              <>
                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', lineHeight: 1.3, wordBreak: 'break-word' }}>{sel.label}</div>
                    <div style={{ color: '#8e9198', fontSize: '0.78rem', marginTop: '3px' }}>{subLine(sel)}</div>
                  </div>
                  <PreviewWave sound={sel} howlRef={howlRef} playing={playingId === sel.id} onSeek={seek} diskTick={diskTick} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button type="button" onClick={() => togglePlay(sel)} aria-label={playingId === sel.id ? 'Arrêter' : 'Écouter'}
                      style={{ width: '40px', height: '40px', borderRadius: '50%', border: 0, background: AMBER, color: '#2b1d05', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playingId === sel.id ? PAUSE : PLAY} /></svg>
                    </button>
                    <span style={{ color: '#a9abb2', fontSize: '0.8rem', fontVariantNumeric: 'tabular-nums' }}>{fmtDuration(sel.duration)}</span>
                    <span style={{ flex: 1 }} />
                    <span title={sel.url ? 'Déjà en ligne' : 'Envoyé en ligne en le prenant'} style={{ color: sel.url ? '#8fb8e8' : '#a9abb2', fontSize: '0.78rem' }}>{sel.url ? '☁ En ligne' : '⛁ Disque'}</span>
                  </div>
                  {message === 'disk' && (
                    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', borderRadius: '8px', background: '#2a2418', color: '#f3cb86', fontSize: '0.78rem' }}>
                      <span style={{ flex: 1 }}>Son du disque : relie le disque pour l&apos;écouter.</span>
                      {isDiskSupported() && <button type="button" onClick={async () => { try { await linkDisk({}); play(sel) } catch { /* annulé */ } }} style={{ ...ghostBtn, minHeight: '28px', border: 0, background: AMBER, color: '#2b1d05' }}>Relier</button>}
                    </div>
                  )}
                  <button type="button" disabled={busyId != null} onClick={() => take(sel)}
                    style={{ minHeight: '42px', borderRadius: '9px', border: 0, background: AMBER, color: '#2b1d05', fontSize: '0.875rem', fontWeight: 700, cursor: busyId != null ? 'wait' : 'pointer', fontFamily: 'inherit', opacity: busyId != null && busyId !== sel.id ? 0.6 : 1 }}>
                    {busyId === sel.id ? 'Envoi en ligne…' : replacing ? `Prendre${segNum ? ` pour ${segNum}` : ''}` : `Ajouter${segNum ? ` au ${segNum}` : ''}`}
                  </button>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <button type="button" onClick={() => setQuery((sel.label || '').replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' '))} title="Chercher des sons proches de celui-ci" style={ghostBtn}>≈ Similaires</button>
                    {sel.url && selUsage && !selUsage.length && (
                      <button type="button" disabled={busyId != null} onClick={() => removeOnline([sel])} title="Supprimer le fichier en ligne (aucune histoire ne l'utilise)" style={{ ...ghostBtn, borderColor: '#4a2a2a', color: '#e59a9a' }}>🗑 Retirer du site</button>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '82px 1fr', gap: '6px 10px', fontSize: '0.78rem' }}>
                    <span style={{ color: '#7c7f87' }}>Durée</span><span>{fmtDuration(sel.duration)}</span>
                    <span style={{ color: '#7c7f87' }}>Famille</span><span>{([...FAMILIES, OTHER].find((f) => f.id === soundFamily(sel)) || OTHER).label}</span>
                    {sel.library && <><span style={{ color: '#7c7f87' }}>Collection</span><span>{sel.library}</span></>}
                    {folderOf(sel) && <><span style={{ color: '#7c7f87' }}>Dossier</span><span style={{ wordBreak: 'break-word' }}>{folderOf(sel)}</span></>}
                    <span style={{ color: '#7c7f87' }}>Utilisé</span><span>{selUsage == null ? '…' : selUsage.length ? selUsage.join(', ') : 'Aucune histoire'}</span>
                  </div>
                  {sel.description && <p style={{ margin: 0, color: '#b9bac0', fontSize: '0.78rem', lineHeight: 1.5 }}>{sel.description}</p>}
                  {(sel.tags || []).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                      {sel.tags.slice(0, 12).map((t) => (
                        <button key={t} type="button" onClick={() => setQuery(t)} title="Chercher ce mot" style={{ minHeight: '24px', padding: '0 9px', borderRadius: '999px', border: '1px solid #34363c', background: 'transparent', color: '#c9c9ce', fontSize: '0.72rem', cursor: 'pointer', fontFamily: 'inherit' }}>{t}</button>
                      ))}
                    </div>
                  )}
                  {message && message !== 'disk' && <p role="status" style={{ margin: 0, color: '#f3cb86', fontSize: '0.78rem' }}>{message}</p>}
                </div>
                <div style={{ flex: 'none', padding: '9px 16px', borderTop: '1px solid #24262b', color: '#6e7179', fontSize: '0.72rem', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <span>↑↓ parcourir</span><span>Espace écouter</span><span>Entrée {takeLabel.toLowerCase()}</span><span>Échap fermer</span>
                </div>
              </>
            ) : (
              <div style={{ margin: 'auto', color: '#6e7179', fontSize: '0.8rem', padding: '0 20px', textAlign: 'center' }}>
                {message && message !== 'disk' ? message : 'Choisis un son dans la liste.'}
              </div>
            )}
          </aside>
        </div>
      </div>

      {showImporter && createPortal(
        <SoundImporter
          adminPassword={adminPassword}
          onSoundsImported={(newSounds) => {
            setShowImporter(false)
            const first = newSounds?.[0]
            if (first?.id && first?.url) setOverrides((o) => ({ ...o, [first.id]: first.url }))
            // Les parents rattachent le premier son importé à leur cible.
            if (onSoundsImported) onSoundsImported(newSounds)
            else if (first?.id && first?.url) addOnline(first)
            if (first?.id && first?.url) onClose()
          }}
          onClose={() => setShowImporter(false)}
        />,
        document.body,
      )}
    </div>
  )

  return createPortal(dialog, document.body)
}

export default SoundLibraryPicker
