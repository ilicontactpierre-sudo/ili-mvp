// « Changer le son », dans l'inspecteur (étape 2b, 18/12/2026).
// Recherches proposées (fiche de Claude, ou mots du son actuel), candidats classés et
// écoutables d'un clic, « Prendre » (envoi en ligne depuis le disque si besoin), YouTube,
// et le prompt de création prêt à copier (ElevenLabs pour un bruitage, Suno pour la musique).
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { Howl } from 'howler'
import OrchestrationFicheCard from './OrchestrationFicheCard'
import { queriesForTrack, creationPrompt, wantsLongSound, CREATION_LINKS } from '../../utils/soundRanking'
import { rankSounds, queriesFor } from '../../utils/soundRankClient'
import { uploadSoundFile } from '../../utils/soundUpload'
import { playableUrl, readSoundFile, howlFormat } from '../../utils/diskAccess'
import { hasOrchestrationFiche, webSearchUrl } from '../../utils/ficheCard'
import { isToCreate, isPlayedMusic } from '../../utils/composeMusic'

const PLAY = 'M7 5l12 7-12 7z'
const PAUSE = 'M7 5h4v14H7zM13 5h4v14h-4z'
const btn = { minHeight: '32px', padding: '0 0.6rem', borderRadius: '7px', border: '1px solid #34363c', background: 'transparent', color: '#ececef', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none', whiteSpace: 'nowrap' }
const fmtDur = (d) => (!d ? '' : d < 60 ? `${d.toFixed(1).replace('.', ',')} s` : `${Math.floor(d / 60)} min ${String(Math.round(d % 60)).padStart(2, '0')}`)

export default function SoundChooser({ track, sound, soundLibrary, adminPassword, music = false, color = '#f0b860', onReplace, onOpenLibrary, onSoundsImported }) {
  const suggestions = useMemo(() => queriesForTrack(track, sound), [track, sound])
  const [query, setQuery] = useState(suggestions[0] || '')
  const [showFiche, setShowFiche] = useState(false)
  const [playingId, setPlayingId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [message, setMessage] = useState(null)
  const [copied, setCopied] = useState(false)
  const howlRef = useRef(null)

  // Recherche rapide (étape 2d) : tes mots seuls (les mots de la fiche ne s'y mêlent que si tu
  // cliques une recherche proposée), lancée 200 ms après la dernière frappe, hors du fil de
  // l'interface. Les résultats précédents restent affichés, estompés, le temps du calcul.
  const [results, setResults] = useState({ key: null, list: [] })
  const long = wantsLongSound(track)
  const key = JSON.stringify([query.trim(), long, track.soundId])
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      const list = await rankSounds(soundLibrary, queriesFor(query, suggestions), { long, limit: 6, exclude: track.soundId })
      if (!cancelled) setResults({ key, list })
    }, results.key == null ? 0 : 200)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [key, soundLibrary]) // eslint-disable-line react-hooks/exhaustive-deps
  const candidates = results.list
  const searching = results.key !== key

  const stop = useCallback(() => {
    if (howlRef.current) { howlRef.current.unload(); howlRef.current = null }
    setPlayingId(null)
  }, [])
  useEffect(() => stop, [stop])

  const play = async (s) => {
    if (playingId === s.id) { stop(); return }
    stop()
    const src = await playableUrl(s)
    if (!src) { setMessage('Son du disque : relie le disque (en haut du panneau).'); return }
    const howl = new Howl({ src: [src], format: howlFormat(s), html5: !s.url, onend: stop, onloaderror: () => { stop(); setMessage('Écoute impossible.') } })
    howlRef.current = howl
    howl.play()
    setPlayingId(s.id)
    setMessage(null)
  }

  const take = async (s) => {
    stop()
    if (s.url) { onReplace(s); return }
    setBusyId(s.id)
    setMessage('Envoi du son en ligne…')
    try {
      const file = await readSoundFile(s)
      if (!file) {
        setMessage('Son du disque : relie le disque (en haut du panneau), puis reprends-le.')
        return
      }
      const uploaded = await uploadSoundFile({ sound: s, file, adminPassword })
      if (onSoundsImported) onSoundsImported([uploaded])
      onReplace(uploaded)
      setMessage(null)
    } catch (e) {
      setMessage(`Envoi impossible : ${e.message}`)
    } finally {
      setBusyId(null)
    }
  }

  const toCreate = isToCreate(track)
  // Un trio joué dans la salle : un bruitage pour l'app, une musique à fabriquer.
  const played = music || (toCreate && isPlayedMusic(track._orchestrationSearch, track._orchestrationKeyword))
  const prompt = creationPrompt(track, sound, { music: played })
  const link = played ? CREATION_LINKS.music : CREATION_LINKS.sfx
  const brief = track._orchestrationBrief || track._orchestrationNote || ''
  const copy = () => {
    try { navigator.clipboard.writeText(prompt) } catch { /* presse-papiers indisponible */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  // Ailleurs (étape 2c) : tout ce qui sort de la bibliothèque, au même endroit ; en premier quand
  // la banque n'a rien de juste (étape 3k).
  const elsewhere = (
    <section aria-label="Ailleurs" style={{ borderRadius: '10px', border: '1px solid #2e3035', background: '#15161a', padding: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ fontSize: '0.68rem', color: '#8e9198', letterSpacing: '0.06em', textTransform: 'uppercase' }}>{toCreate ? 'À créer : rien de juste dans ta banque' : 'Ailleurs'}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.35rem' }}>
        <a href={webSearchUrl(query, { music: played })} target="_blank" rel="noopener noreferrer" title={`YouTube : « ${played ? query : `${query} sound effect`} »`} style={{ ...btn, justifyContent: 'center' }}>▶ YouTube ↗</a>
        <a href={link.url} target="_blank" rel="noopener noreferrer" onClick={copy} title={`Copie le prompt et ouvre ${link.label}`}
          style={{ ...btn, justifyContent: 'center', borderColor: played ? '#8a5a72' : '#4a6488', color: played ? '#d9a9bf' : '#b7cff0' }}>
          {played ? '♪' : '✦'} {link.label} ↗
        </a>
        <button type="button" onClick={() => onOpenLibrary(query)} title="Envoyer un fichier de ton ordinateur" style={{ ...btn, justifyContent: 'center' }}>↑ Importer</button>
      </div>
      <div style={{ position: 'relative' }}>
        <p style={{ margin: 0, padding: '0.45rem 4.2rem 0.45rem 0.6rem', borderRadius: '8px', background: '#101114', border: '1px solid #2e3035', fontSize: '0.75rem', color: '#d6d6da', lineHeight: 1.45 }}>{prompt}</p>
        <button type="button" onClick={copy} style={{ ...btn, position: 'absolute', top: '0.3rem', right: '0.3rem', minHeight: '26px', background: '#18191c' }}>{copied ? 'Copié ✓' : 'Copier'}</button>
      </div>
      <span style={{ fontSize: '0.7rem', color: '#6e7179' }}>Prompt pour {link.label}, copié en l&apos;ouvrant. Le fichier créé : ↑ Importer.</span>
    </section>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
      {brief && (
        <p style={{ margin: 0, fontSize: '0.8rem', color: '#c9c9ce', lineHeight: 1.45 }}>
          <span style={{ color: '#8e9198' }}>Claude : </span>{brief}
          {hasOrchestrationFiche(track) && (
            <button type="button" onClick={() => setShowFiche((v) => !v)} style={{ ...btn, minHeight: 0, padding: 0, border: 0, marginLeft: '0.4rem', color: '#8e9198', textDecoration: 'underline' }}>
              {showFiche ? 'masquer la fiche' : 'fiche complète'}
            </button>
          )}
        </p>
      )}
      {showFiche && <OrchestrationFicheCard inline track={track} onSearchLibrary={(q) => setQuery(q)} />}

      {suggestions.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
          {suggestions.map((q) => (
            <button key={q} type="button" onClick={() => setQuery(q)} title="Chercher ces mots"
              style={{ ...btn, minHeight: '28px', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', borderColor: q === query ? color : '#34363c', background: q === query ? `${color}22` : 'transparent' }}>
              {q}
            </button>
          ))}
        </div>
      )}

      {toCreate && elsewhere}

      <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Recherche dans la bibliothèque" placeholder="Chercher dans ta bibliothèque…"
        style={{ width: '100%', boxSizing: 'border-box', padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #34363c', background: '#101114', color: '#ececef', fontSize: '0.8rem', fontFamily: 'inherit' }} />

      <div aria-busy={searching} style={{ display: 'flex', flexDirection: 'column', gap: '2px', opacity: searching ? 0.45 : 1, transition: 'opacity 120ms' }}>
        {candidates.map((s) => (
          <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.4rem', borderRadius: '8px', background: playingId === s.id ? '#24221d' : 'transparent' }}>
            <button type="button" onClick={() => play(s)} aria-label={`Écouter ${s.label}`}
              style={{ flex: 'none', width: '30px', height: '30px', borderRadius: '50%', border: `1px solid ${playingId === s.id ? color : '#34363c'}`, background: 'transparent', color: '#ececef', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playingId === s.id ? PAUSE : PLAY} /></svg>
            </button>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.label}</span>
              <span style={{ display: 'block', fontSize: '0.7rem', color: '#8e9198' }}>{fmtDur(s.duration)}{s.duration ? ' · ' : ''}{s.url ? 'en ligne' : 'disque'}</span>
            </span>
            <button type="button" disabled={busyId != null} onClick={() => take(s)}
              style={{ ...btn, flex: 'none', border: 0, background: busyId === s.id ? '#555' : color, color: '#1b1407', cursor: busyId != null ? 'wait' : 'pointer' }}>
              {busyId === s.id ? 'Envoi…' : 'Prendre'}
            </button>
          </div>
        ))}
        {!candidates.length && !searching && <p style={{ margin: '0.2rem 0', fontSize: '0.78rem', color: '#8e9198' }}>{query.trim() ? 'Rien dans la bibliothèque pour ces mots.' : 'Tape une recherche.'}</p>}
        {message && <p role="status" style={{ margin: '0.2rem 0', fontSize: '0.75rem', color: '#f3cb86' }}>{message}</p>}
        <button type="button" onClick={() => onOpenLibrary(query)} style={{ ...btn, alignSelf: 'flex-start', marginTop: '0.2rem', border: 0, padding: 0, minHeight: '24px', color: '#a9abb2', textDecoration: 'underline' }}>
          Toute la bibliothèque →
        </button>
      </div>

      {!toCreate && elsewhere}
    </div>
  )
}
