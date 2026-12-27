import { useState, useCallback } from 'react'
import { getSearchIndex } from '../../utils/soundSearch'
import { pickSound, SURE } from '../../utils/soundRanking'
import { buildOrchestrationPrompt } from '../../utils/orchestrationPrompt'
import { cleanReply, jsonArrays } from '../../utils/claudeReply'
import { readOrchestrationAids } from '../../utils/orchestrationAids'
import {
  rangeFingerprint, fingerprintChanged, blockInRange, pauseInRange,
  rangeAfterApply, defaultRange, clampRange, contextBounds,
} from '../../utils/orchestrationRange'
import OrchestrationRangePicker from './OrchestrationRangePicker'
import { isMusic } from '../../utils/musicZone.js'
import { COMPOSE_SOUND, CREATE_SOUND, isMusicBlock, isPlayedMusic } from '../../utils/composeMusic'
import ReplaceOption from './ReplaceOption'
import { introTracks, coversStory } from '../../utils/replaceTracks'
import { directionLines } from '../../utils/direction'
import { ExportHandle } from './DirectionStudio'

// Prompt : utils/orchestrationPrompt.js. Signature gardée pour les appels et les tests existants.
export function buildExportPrompt(segments, soundLibrary, workInfo = {}, range = null, vfxTracks = [], direction = null) {
  return buildOrchestrationPrompt(segments, { author: directionLines(direction, segments, 'son', range), work: workInfo || {}, range, soundLibrary, vfxTracks })
}

function findSoundById(soundId, soundLibrary) {
  if (!soundId) return null
  return soundLibrary.find(s => s.id === soundId) || null
}

// Choix du son à l'import (étape 3a, 24/12/2026) : le mieux classé pour les requêtes de la fiche
// (avant : tiré au hasard parmi 20 résultats du mot-clé). Un son déjà en ligne est préféré s'il
// est dans les trois premiers et presque aussi bien noté : il s'entend tout de suite.
// Étape 3k : si la banque n'a rien de juste, `create` ; on ne pose plus d'à-peu-près.
function chooseSound(block, soundLibrary) {
  const queries = [...(Array.isArray(block.search) ? block.search : [block.search]), block.keyword]
    .filter((q) => typeof q === 'string' && q.trim() !== '')
  const long = Boolean(block.loop) || block.diegeticMode === 'sequence'
  const picked = pickSound(getSearchIndex(soundLibrary), queries, { long })
  const ranked = picked.ranked.slice(0, 3)
  if (!picked.sure || (long && isPlayedMusic(block.search, block.keyword))) return { best: [], online: null, create: true }
  const online = ranked.find(({ s, v, c }) => s.url && s.url.startsWith('http') && v >= 0.8 * ranked[0].v && c >= SURE)
  return { best: ranked.map(({ s }) => s), online: online?.s || null }
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPOSANT PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────
function OrchestrationPanel({
  segments,
  soundLibrary,
  soundLibraryReady = true,
  soundTracks,
  onSoundTracksChange,
  onSegmentsChange,
  onSaveToHistory,
  workInfo,
  vfxTracks,
  direction,
  exportRef,
}) {
  const [exportText, setExportText] = useState('')
  const [importJson, setImportJson] = useState('')
  const [showImport, setShowImport] = useState(false)
  const [diagnosis, setDiagnosis] = useState(null)
  const [applyStatus, setApplyStatus] = useState('idle')
  const [copyStatus, setCopyStatus] = useState('idle')
  const [importError, setImportError] = useState('')
  const [analyzing, setAnalyzing] = useState(false)
  // ── Tranche (Statut 24, étape 2) — ajouté après les états existants ─────────
  const [rangeMode, setRangeMode] = useState('all') // 'all' = tout le texte (comme avant) | 'range'
  const [rangeSel, setRangeSel] = useState(null) // { from, to } choisi ; null = 1 → 50
  const [generatedRange, setGeneratedRange] = useState(null) // tranche du dernier prompt généré
  const [nextAfterApply, setNextAfterApply] = useState(null) // tranche proposée après « Appliquer »
  const [replaceSounds, setReplaceSounds] = useState(false)
  const totalSegments = segments?.length || 0
  const currentRange = rangeSel
    ? clampRange(rangeSel.from, rangeSel.to, totalSegments)
    : defaultRange(totalSegments)
  const rangeFrom = currentRange.from
  const rangeTo = currentRange.to
  const rangeCtx = contextBounds(currentRange, totalSegments)

  // ── Export ────────────────────────────────────────────────────────────────
  const handleExport = useCallback(() => {
    if (!segments || segments.length === 0) {
      alert('Aucun segment à exporter.')
      return false
    }

    const isRange = rangeMode === 'range'
    const text = isRange
      ? buildExportPrompt(segments, soundLibrary, workInfo, { from: rangeFrom, to: rangeTo, soundTracks }, vfxTracks, direction)
      : buildExportPrompt(segments, soundLibrary, workInfo, null, vfxTracks, direction)
    setExportText(text)
    setGeneratedRange(isRange
      ? { from: rangeFrom, to: rangeTo, fingerprint: rangeFingerprint(segments, { from: rangeFrom, to: rangeTo }), at: new Date() }
      : null)

    navigator.clipboard.writeText(text).then(() => {
      setCopyStatus('copied')
      setTimeout(() => setCopyStatus('idle'), 2500)
    }).catch(() => {
      const el = document.createElement('textarea')
      el.value = text
      el.style.cssText = 'position:fixed;opacity:0'
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      setCopyStatus('copied')
      setTimeout(() => setCopyStatus('idle'), 2500)
    })
    return isRange ? `segments ${rangeFrom} à ${rangeTo}` : true
  }, [segments, soundLibrary, workInfo, rangeMode, rangeFrom, rangeTo, soundTracks, vfxTracks, direction])

  // ── Diagnostic ───────────────────────────────────────────────────────────
  const handleDiagnose = useCallback(() => {
    setImportError('')
    setDiagnosis(null)
    setApplyStatus('idle')
    // Garde-fou : si la bibliothèque sonore n'a pas fini de charger (fetch
    // Supabase encore en cours), tous les sons paraîtraient "manquants" à
    // tort — mieux vaut bloquer l'analyse que produire des blocs grisés
    // par erreur.
    if (!soundLibraryReady) {
      setImportError('La bibliothèque sonore est encore en cours de chargement — patiente quelques secondes puis relance l\'analyse.')
      return
    }
    if (!importJson.trim()) {
      setImportError('Colle le JSON de Claude ici.')
      return
    }
    const arrays = jsonArrays(cleanReply(importJson))
    let pausesRaw = []
    let soundsRaw = []
    if (arrays.length >= 2) {
      pausesRaw = arrays[0]
      soundsRaw = arrays[1]
    } else if (arrays.length === 1) {
      // Rétrocompatibilité : ancien format, un seul tableau (sons uniquement)
      soundsRaw = arrays[0]
    } else {
      setImportError('Aucun tableau JSON valide trouvé dans le texte collé.')
      return
    }
    if (!Array.isArray(pausesRaw) || !Array.isArray(soundsRaw)) {
      setImportError('Le format JSON est invalide (pauses et sons doivent être des tableaux).')
      return
    }
    // ── Validation des pauses proposées ──────────────────────────────────
    const validPauses = []
    const invalidPauses = []
    pausesRaw.forEach((p, idx) => {
      const afterSegment = Number(p.afterSegment)
      const durationMs = Number(p.durationMs)
      const inRange = Number.isInteger(afterSegment) && afterSegment >= 1 && afterSegment <= segments.length
      const validDuration = Number.isFinite(durationMs) && durationMs > 0
      if (inRange && validDuration && generatedRange && !pauseInRange(afterSegment, generatedRange)) {
        invalidPauses.push({ index: idx, reason: `après segment ${afterSegment} : hors de la tranche ${generatedRange.from}→${generatedRange.to}`, raw: p })
      } else if (inRange && validDuration) {
        validPauses.push({
          afterSegment,
          durationMs,
          intention: p.intention || '',
          note: p.note || '',
        })
      } else {
        invalidPauses.push({ index: idx, reason: !inRange ? 'afterSegment hors limites' : 'durationMs invalide', raw: p })
      }
    })
    // ── Diagnostic des sons (logique inchangée) ──────────────────────────
    const found = []
    const missing = []
    const outOfRange = []
    const compose = []
    const create = []
    soundsRaw.forEach((block, idx) => {
      // Tranche : un bloc qui sort de la tranche (contexte compris) n'est pas appliqué.
      if (generatedRange && !blockInRange(block, generatedRange)) {
        outOfRange.push({ index: idx, block, keyword: block.soundId || block.keyword || '(manquant)' })
        return
      }
      if (block.soundId) {
        const sound = findSoundById(block.soundId, soundLibrary)
        if (!sound) {
          missing.push({
            index: idx,
            keyword: block.soundId,
            reason: `Son introuvable avec l'ID "${block.soundId}"`,
            type: block.type,
            block,
          })
          return
        }
        const hasUrl = !!(sound.url && sound.url.startsWith('http'))
        if (hasUrl) {
          found.push({ index: idx, keyword: block.soundId, sound, block, type: block.type, matchedById: true })
        } else {
          missing.push({
            index: idx,
            keyword: block.soundId,
            reason: `Son trouvé mais non uploadé sur Supabase`,
            candidates: [sound.label],
            ghostSound: sound,
            type: block.type,
            block,
          })
        }
        return
      }
      if (isMusicBlock(block)) { compose.push({ index: idx, block }); return }
      const name = block.keyword || (Array.isArray(block.search) ? block.search[block.search.length - 1] : block.search)
      if (!name) {
        missing.push({ index: idx, keyword: '(manquant)', reason: 'Ni mot-clé ni requête', type: block.type, block })
        return
      }
      const { best, online, create: nothingRight } = chooseSound(block, soundLibrary)
      if (nothingRight) {
        create.push({ index: idx, block })
      } else if (online) {
        found.push({ index: idx, keyword: name, sound: online, block, type: block.type })
      } else {
        missing.push({
          index: idx,
          keyword: name,
          reason: best.length ? 'Pas encore en ligne' : 'Aucun son trouvé dans la bibliothèque',
          candidates: best.map(s => s.label),
          type: block.type,
          ghostSound: best[0] || null,
          block,
        })
      }
    })
    setReplaceSounds(!generatedRange && coversStory(soundsRaw, segments.length))
    setDiagnosis({ found, missing, compose, create, pauses: validPauses, invalidPauses, parsed: soundsRaw, outOfRange, range: generatedRange })
  }, [importJson, soundLibrary, segments, soundLibraryReady, generatedRange])

  // ── Application ───────────────────────────────────────────────────────────
  // Laisse le navigateur afficher « Analyse en cours… » AVANT le calcul, qui occupe la page quelques secondes.
  const handleAnalyzeClick = useCallback(() => {
    setAnalyzing(true)
    setTimeout(() => {
      try {
        handleDiagnose()
      } finally {
        setAnalyzing(false)
      }
    }, 50)
  }, [handleDiagnose])

  const handleApply = useCallback(() => {
    if (!diagnosis) return
    // Tranche : si le texte a changé depuis le prompt, les numéros de Claude sont faux.
    if (diagnosis.range && fingerprintChanged(diagnosis.range.fingerprint, segments)) return

    // ── 1. Insérer les pauses proposées AVANT toute résolution de son ──────
    // On construit une nouvelle liste de segments en insérant les pauses,
    // des numéros les plus grands vers les plus petits (comme handleDeleteSegment
    // le fait déjà pour les suppressions), afin que les positions déjà traitées
    // ne soient jamais invalidées par une insertion suivante.
    const pausesToInsert = (diagnosis.pauses || []).slice().sort((a, b) => b.afterSegment - a.afterSegment)
    let workingSegments = segments
    if (pausesToInsert.length > 0 && onSegmentsChange) {
      workingSegments = [...segments]
      pausesToInsert.forEach((p, i) => {
        const pauseSeg = {
          id: `seg_pause_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
          text: '',
          pause: p.durationMs,
          _orchestrationPauseIntention: p.intention || '',
          _orchestrationPauseNote: p.note || '',
        }
        workingSegments.splice(p.afterSegment, 0, pauseSeg)
      })
      onSegmentsChange(workingSegments)
    }

    // Fonction de remappage : convertit un numéro de segment "d'origine"
    // (tel que Claude l'a vu, avant insertion des pauses) vers sa nouvelle
    // position réelle dans workingSegments.
    const remap = (originalNum) => {
      if (pausesToInsert.length === 0) return originalNum
      const shift = pausesToInsert.filter(p => p.afterSegment < originalNum).length
      return originalNum + shift
    }

    // ── 2. Construire les soundTracks à partir des sons diagnostiqués ──────
    const keptTracks = replaceSounds ? introTracks(segments, soundTracks) : soundTracks
    const newTracks = []
    const resolveSegmentId = (segNum) => {
      const idx = segNum - 1
      if (idx < 0 || idx >= workingSegments.length) return null
      const seg = workingSegments[idx]
      return { id: seg?.id || `seg_${idx}`, idx }
    }
    // music = true : on cherche dans la zone Musique (colonnes 0, 1, 2… sans limite) ;
    // sinon dans les colonnes des bruitages, comme avant (09/12/2026)
    const findFreeColumn = (startIdx, endIdx, music = false) => {
      const maxCol = music ? 1000 : 6
      for (let c = 0; c < maxCol; c++) {
        const conflict = [...keptTracks, ...newTracks].some(track => {
          const ts = workingSegments.findIndex(s => (s.id || `seg_${workingSegments.indexOf(s)}`) === track.startSegmentId)
          const te = workingSegments.findIndex(s => (s.id || `seg_${workingSegments.indexOf(s)}`) === track.endSegmentId)
          const teR = te !== -1 ? te : ts
          // un bloc de la zone Musique n'occupe pas les colonnes des bruitages (09/12/2026)
          return isMusic(track) === music && track.column === c && ts <= endIdx && teR >= startIdx
        })
        if (!conflict) return c
      }
      return 0
    }
    const computeDelayFromTarget = (block, segmentText) => {
      if (!block.delayTarget || !segmentText) return Math.round((block.delay ?? 0) * 1000)
      const words = segmentText.trim().split(/\s+/)
      const target = block.delayTarget.toLowerCase()
      const targetIdx = words.findIndex(w => w.toLowerCase().includes(target))
      if (targetIdx === -1) return Math.round((block.delay ?? 0) * 1000)
      return Math.round(targetIdx * 300)
    }
    const buildAutomationPoints = (block, startSeg) => {
      if (block.automationPoints && block.automationPoints.length > 0) {
        return block.automationPoints.map(pt => {
          const remappedPtSeg = remap(pt.segment)
          const segOffset = remappedPtSeg - remap(block.startSegment)
          const segIdx = startSeg.idx + segOffset
          const seg = workingSegments[segIdx]
          if (!seg) return null
          return {
            segmentId: seg.id || seg._id || `seg_${segIdx}`,
            volume: Math.round(pt.volume * 100) / 100,
            fadeMs: pt.fadeMs ?? 800,
          }
        }).filter(Boolean)
      }
      const envelope = block.volumeEnvelope || 'flat'
      if (envelope === 'flat') return []
      const vol = block.volume ?? 0.5
      const makePoint = (segIdx, volume) => {
        const seg = workingSegments[segIdx]
        if (!seg) return null
        return {
          segmentId: seg.id || seg._id || `seg_${segIdx}`,
          volume: Math.round(volume * 100) / 100,
          fadeMs: 800,
        }
      }
      const startIdx = startSeg.idx
      const endSeg = resolveSegmentId(remap(block.endSegment))
      const endIdx = endSeg ? endSeg.idx : startIdx
      const midIdx = Math.round((startIdx + endIdx) / 2)
      if (envelope === 'crescendo') return [makePoint(startIdx, vol * 0.3), makePoint(endIdx, vol)].filter(Boolean)
      if (envelope === 'decrescendo') return [makePoint(startIdx, vol), makePoint(endIdx, vol * 0.3)].filter(Boolean)
      if (envelope === 'swell') return [makePoint(startIdx, vol * 0.3), makePoint(midIdx, vol), makePoint(endIdx, vol * 0.3)].filter(Boolean)
      return []
    }
    const buildTrack = (sound, block, muted = false, broken = false) => {
      const start = resolveSegmentId(remap(block.startSegment))
      const end = resolveSegmentId(remap(block.endSegment))
      if (!start || !end) return null
      // Couche « music » de l'orchestration : étiquetée musique, rangée dans la zone Musique
      // (règle validée par Pierre le 09/12/2026 ; le reste, nappes comprises, reste bruitage)
      const music = isMusicBlock(block)
      const col = findFreeColumn(start.idx, end.idx, music)
      const segmentText = (() => {
        const seg = workingSegments[start.idx]
        if (!seg) return ''
        return typeof seg === 'string' ? seg : (seg.text || '')
      })()
      const delayMs = computeDelayFromTarget(block, segmentText)
      const automationPoints = buildAutomationPoints(block, start)
      // Panoramique : gardé dès que le son est un bruitage, que Claude l'ait
      // dit par `type` ou par `layer` (étape 1, 10/12/2026)
      const isDiegetique = block.type === 'diegetique' || block.layer === 'diegetic'
      const pan = isDiegetique ? (block.pan ?? 0) : 0
      const panMode = isDiegetique ? (block.panMode ?? 'static') : 'static'
      return {
        id: `st_${Date.now()}_${Math.random().toString(36).substr(2, 9)}_${newTracks.length}`,
        soundId: sound.id,
        startSegmentId: start.id,
        endSegmentId: end.id,
        column: col,
        ...(music ? { category: 'music' } : {}),
        volume: block.volume ?? 0.5,
        loop: block.loop ?? false,
        loopCrossfade: block.loop ? (block.loopCrossfade ?? 'medium') : undefined,
        fadeIn: Math.round((block.fadeIn ?? 0) * 1000),
        fadeOut: Math.round((block.fadeOut ?? 0) * 1000),
        delay: delayMs,
        pan,
        panMode,
        muted,
        broken: broken || undefined,
        automationPoints: automationPoints.length > 0 ? automationPoints : undefined,
        _orchestrationNote: block.note || '',
        _orchestrationKeyword: block.soundId || block.keyword || '',
        _orchestrationLayer: block.layer || block.type || '',
        _orchestrationLeitmotiv: block.leitmotiv || '',
        _orchestrationDiegeticMode: block.diegeticMode || null,
        _orchestrationSunoPrompt: block.sunoPrompt || null,
        _orchestrationSunoMode: block.sunoMode || null,
        _orchestrationPlan: block.plan || null,
        ...readOrchestrationAids(block),
      }
    }
    diagnosis.found.forEach(({ block, sound }) => {
      const track = buildTrack(sound, block, false, false)
      if (track) newTracks.push(track)
    })
    diagnosis.missing.forEach(({ block, ghostSound }) => {
      if (!block || !ghostSound) return
      const track = buildTrack(ghostSound, block, true, true)
      if (track) newTracks.push(track)
    })
    ;(diagnosis.compose || []).forEach(({ block }) => {
      const track = buildTrack(COMPOSE_SOUND, block, true, true)
      if (track) newTracks.push(track)
    })
    ;(diagnosis.create || []).forEach(({ block }) => {
      const track = buildTrack(CREATE_SOUND, block, true, true)
      if (track) newTracks.push(track)
    })
    if (newTracks.length === 0 && pausesToInsert.length === 0) { setApplyStatus('error'); return }
    onSoundTracksChange([...(newTracks.length ? keptTracks : soundTracks), ...newTracks])
    if (onSaveToHistory) onSaveToHistory()
    setApplyStatus('success')
    // Tranche : proposer la suivante, décalée des pauses réellement insérées.
    if (diagnosis.range) {
      const inserted = workingSegments !== segments ? pausesToInsert.length : 0
      setNextAfterApply(rangeAfterApply(diagnosis.range, inserted, workingSegments.length))
    } else {
      setNextAfterApply(null)
    }
  }, [diagnosis, segments, soundTracks, replaceSounds, onSoundTracksChange, onSegmentsChange, onSaveToHistory])

  // ── Reset ─────────────────────────────────────────────────────────────────
  const handleReset = () => {
    setImportJson('')
    setDiagnosis(null)
    setApplyStatus('idle')
    setImportError('')
    setShowImport(false)
  }

  // ── Tranche suivante (après « Appliquer ») ────────────────────────────────
  const handlePrepareNext = () => {
    if (!nextAfterApply) return
    setRangeSel(nextAfterApply)
    setRangeMode('range')
    setNextAfterApply(null)
    setExportText('')
    handleReset()
    const target = typeof document !== 'undefined' ? document.getElementById('ili-orchestration-tranche') : null
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const diagnosisStale = !!(diagnosis?.range && fingerprintChanged(diagnosis.range.fingerprint, segments))
  const hasNextRange = !!(nextAfterApply && diagnosis?.range && nextAfterApply.from > diagnosis.range.to)

  // ── Styles ────────────────────────────────────────────────────────────────
  const s = {
    container: { marginTop: '2rem', paddingTop: '2rem', borderTop: '1px solid rgba(255,255,255,0.08)' },
    title: { fontSize: '1.125rem', fontWeight: 500, color: 'rgba(255,255,255,0.7)', marginBottom: '1.25rem' },
    box: {
      padding: '1.25rem',
      backgroundColor: 'rgba(255,255,255,0.02)',
      border: '1px solid rgba(255,255,255,0.07)',
      borderRadius: '8px',
      marginBottom: '1rem',
    },
    label: { fontSize: '0.8125rem', color: 'rgba(255,255,255,0.5)', marginBottom: '0.875rem' },
    labelStrong: { color: 'rgba(255,255,255,0.75)' },
    row: { display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' },
    btn: (variant = 'secondary') => ({
      padding: '0.625rem 1.25rem',
      fontSize: '0.875rem',
      borderRadius: '7px',
      border: variant === 'primary' ? 'none' : '1px solid rgba(255,255,255,0.12)',
      backgroundColor: variant === 'primary' ? '#4f46e5' : variant === 'success' ? 'rgba(40,167,69,0.2)' : variant === 'danger' ? 'rgba(220,53,69,0.15)' : 'rgba(255,255,255,0.06)',
      color: variant === 'primary' ? 'white' : variant === 'success' ? 'rgba(74,222,128,0.9)' : variant === 'danger' ? '#dc3545' : 'rgba(255,255,255,0.75)',
      cursor: 'pointer',
      fontWeight: variant === 'primary' ? 500 : 400,
      transition: 'all 0.15s ease',
      display: 'flex', alignItems: 'center', gap: '0.4rem',
    }),
    textarea: {
      width: '100%', minHeight: '180px', padding: '0.875rem',
      fontSize: '0.8125rem', fontFamily: 'monospace',
      backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: '7px', color: 'rgba(255,255,255,0.85)', resize: 'vertical',
      lineHeight: '1.5', boxSizing: 'border-box',
    },
    diagBox: (type) => ({
      padding: '1rem', borderRadius: '7px', marginTop: '0.75rem',
      backgroundColor: type === 'ok' ? 'rgba(40,167,69,0.06)' : type === 'warn' ? 'rgba(255,193,7,0.06)' : 'rgba(220,53,69,0.06)',
      border: `1px solid ${type === 'ok' ? 'rgba(40,167,69,0.2)' : type === 'warn' ? 'rgba(255,193,7,0.2)' : 'rgba(220,53,69,0.2)'}`,
    }),
    diagTitle: (type) => ({
      fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.5rem',
      color: type === 'ok' ? 'rgba(74,222,128,0.9)' : type === 'warn' ? 'rgba(255,193,7,0.9)' : 'rgba(220,53,69,0.9)',
    }),
    diagItem: { fontSize: '0.75rem', color: 'rgba(255,255,255,0.6)', lineHeight: '1.6', marginBottom: '0.25rem' },
    error: {
      fontSize: '0.8125rem', color: 'rgba(220,53,69,0.9)', marginTop: '0.5rem',
      padding: '0.5rem 0.75rem', backgroundColor: 'rgba(220,53,69,0.06)',
      borderRadius: '5px', border: '1px solid rgba(220,53,69,0.15)',
    },
    stat: {
      display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
      padding: '0.2rem 0.6rem', borderRadius: '4px', fontSize: '0.72rem',
      backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)',
      color: 'rgba(255,255,255,0.5)', marginRight: '0.5rem', marginBottom: '0.5rem',
    },
  }

  const canExport = segments && segments.length > 0
  const uploadedCount = soundLibrary.filter(s => s.url && s.url.startsWith('http')).length

  return (
    <div style={s.container}>
      {exportRef && <ExportHandle handle={exportRef} run={handleExport} />}
      <div style={s.title}>🎼 Orchestration automatique (Claude)</div>

      {/* ── Stats bibliothèque ── */}
      <div style={{ marginBottom: '1rem' }}>
        <span style={s.stat}>📚 {soundLibrary.length} sons</span>
        <span style={s.stat}>☁️ {uploadedCount} uploadés</span>
        <span style={s.stat}>📝 {segments?.length || 0} segments</span>
        {!soundLibraryReady && (
          <span style={{ ...s.stat, color: 'rgba(255,193,7,0.85)', borderColor: 'rgba(255,193,7,0.3)' }}>
            ⏳ bibliothèque en cours de chargement…
          </span>
        )}
      </div>

      {/* ── Étape 1 : Export ── */}
      <div style={s.box}>
        <div style={s.label}>
          <strong style={s.labelStrong}>Étape 1</strong> — Exporte le prompt complet et colle-le directement dans une nouvelle conversation Claude.
          Il contient les consignes, les jeux et effets déjà posés, le plan de la mise en forme et le texte.
        </div>
        <OrchestrationRangePicker
          segments={segments}
          soundTracks={soundTracks}
          soundLibrary={soundLibrary}
          mode={rangeMode}
          onModeChange={setRangeMode}
          range={currentRange}
          onRangeChange={setRangeSel}
        />
        <div style={s.row}>
          <button
            onClick={handleExport}
            disabled={!canExport}
            style={{ ...s.btn('primary'), opacity: canExport ? 1 : 0.4, cursor: canExport ? 'pointer' : 'not-allowed' }}
          >
            {copyStatus === 'copied' ? '✓ Copié dans le presse-papier !' : '↗ Générer & copier le prompt'}
          </button>
          {exportText && (
            <button onClick={() => setExportText('')} style={s.btn()}>Masquer</button>
          )}
        </div>
        {rangeMode === 'range' && (
          <div style={{ fontSize: '0.75rem', color: 'rgba(165,180,252,0.8)', margin: '-0.5rem 0 0.75rem' }}>
            Tranche {rangeFrom} → {rangeTo} · {rangeTo - rangeFrom + 1} segments, plus {rangeFrom - rangeCtx.ctxFrom} avant
            et {rangeCtx.ctxTo - rangeTo} après en contexte. Applique-la avant de générer la suivante.
          </div>
        )}

        {exportText && (
          <>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.35)', marginBottom: '0.4rem' }}>
              {exportText.length.toLocaleString()} caractères · colle tout ça dans Claude
            </div>
            <textarea value={exportText} readOnly style={{ ...s.textarea, minHeight: '120px' }} />
          </>
        )}
      </div>

      {/* ── Étape 2 : Import ── */}
      <div style={s.box}>
        <div style={s.label}>
          <strong style={s.labelStrong}>Étape 2</strong> — Colle ici le JSON retourné par Claude, vérifie le diagnostic, puis applique.
        </div>

        {!showImport && applyStatus === 'idle' && (
          <button onClick={() => setShowImport(true)} style={s.btn()}>
            ↙ Coller le JSON de Claude
          </button>
        )}

        {(showImport || importJson) && applyStatus !== 'success' && (
          <>
            <textarea
              value={importJson}
              onChange={e => {
                setImportJson(e.target.value)
                setDiagnosis(null)
                setImportError('')
                setApplyStatus('idle')
              }}
              placeholder='Colle ici le JSON retourné par Claude [ { "keyword": "rain", ... }, ... ]'
              style={{ ...s.textarea, marginBottom: '0.75rem' }}
            />
            {importError && <div style={s.error}>{importError}</div>}
            <div style={s.row}>
              <button
                onClick={handleAnalyzeClick}
                aria-busy={analyzing}
                disabled={!importJson.trim() || !soundLibraryReady || analyzing}
                style={{ ...s.btn('primary'), opacity: (importJson.trim() && soundLibraryReady) ? 1 : 0.4, cursor: (importJson.trim() && soundLibraryReady) ? 'pointer' : 'not-allowed' }}
              >
                {analyzing ? (
                  <>
                    <style>{'@keyframes ili-spin { to { transform: rotate(360deg) } }'}</style>
                    <span
                      aria-hidden="true"
                      style={{
                        display: 'inline-block',
                        width: '0.8em',
                        height: '0.8em',
                        marginRight: '0.5em',
                        border: '2px solid currentColor',
                        borderRightColor: 'transparent',
                        borderRadius: '50%',
                        animation: 'ili-spin 0.8s linear infinite',
                        willChange: 'transform',
                        verticalAlign: '-0.1em',
                      }}
                    />
                    Analyse en cours…
                  </>
                ) : '🔍 Analyser'}
              </button>
              <button onClick={handleReset} style={s.btn()}>Annuler</button>
            </div>
          </>
        )}

        {/* ── Diagnostic ── */}
        {diagnosis && applyStatus !== 'success' && (
          <div style={{ marginTop: '0.75rem' }}>
            {/* Tranche : rappel, et blocage si le texte a changé depuis le prompt */}
            {diagnosis.range && (
              <div style={{ fontSize: '0.75rem', color: 'rgba(199,210,254,0.85)', padding: '0.5rem 0.75rem', borderRadius: '6px', backgroundColor: 'rgba(79,70,229,0.08)', border: '1px solid rgba(129,140,248,0.25)' }}>
                Analyse de la tranche {diagnosis.range.from} → {diagnosis.range.to}
                {diagnosis.range.at ? ` (prompt généré à ${diagnosis.range.at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})` : ''}.
                {' '}Ce qui tombe hors de la tranche n'est pas appliqué.
              </div>
            )}
            {diagnosisStale && (
              <div style={{ ...s.diagBox('error'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('error')}>✕ Le texte a changé depuis que ce prompt a été généré</div>
                <div style={s.diagItem}>
                  Un segment a été ajouté, supprimé ou déplacé (par exemple une pause insérée) avant la fin de la tranche ou dans son contexte.
                  Les numéros donnés par Claude ne tombent plus sur les bons segments.
                </div>
                <div style={s.diagItem}>→ Régénère le prompt de cette tranche à l'étape 1, puis recolle la nouvelle réponse de Claude.</div>
              </div>
            )}
            {/* Pauses proposées */}
            {diagnosis.pauses && diagnosis.pauses.length > 0 && (
              <div style={s.diagBox('ok')}>
                <div style={s.diagTitle('ok')}>⏱ {diagnosis.pauses.length} pause(s) proposée(s)</div>
                {diagnosis.pauses.map((p, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>
                      après segment {p.afterSegment}
                    </strong>{' '}
                    · {p.durationMs}ms · <em>{p.intention || 'sans intention précisée'}</em>
                    {p.note && <span style={{ opacity: 0.5 }}> — {p.note}</span>}
                  </div>
                ))}
              </div>
            )}
            {diagnosis.invalidPauses && diagnosis.invalidPauses.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>⚠ {diagnosis.invalidPauses.length} pause(s) ignorée(s)</div>
                {diagnosis.invalidPauses.map((p, i) => (
                  <div key={i} style={s.diagItem}>{p.reason}</div>
                ))}
              </div>
            )}
            {/* Sons trouvés */}
            {diagnosis.found.length > 0 && (
              <div style={s.diagBox('ok')}>
                <div style={s.diagTitle('ok')}>✓ {diagnosis.found.length} bloc(s) prêts</div>
                {diagnosis.found.map((item, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>
                      [{item.block.startSegment}→{item.block.endSegment}]
                    </strong>{' '}
                    {item.matchedById
                      ? <span style={{ fontSize: '0.68rem', color: 'rgba(74,222,128,0.7)' }}>id direct</span>
                      : <code style={{ fontSize: '0.7rem', opacity: 0.8 }}>{item.keyword}</code>
                    }
                    {' → '}
                    <span style={{ fontStyle: 'italic' }}>{item.sound.label}</span>
                    {item.block.note && <span style={{ opacity: 0.5 }}> — {item.block.note}</span>}
                  </div>
                ))}
              </div>
            )}

            {/* Musiques à composer */}
            {diagnosis.compose?.length > 0 && (
              <div style={{ ...s.diagBox('ok'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('ok')}>♪ {diagnosis.compose.length} musique(s) à composer</div>
                {diagnosis.compose.map(({ block }, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>[{block.startSegment}→{block.endSegment}]</strong> {block.brief || block.note || block.keyword}
                  </div>
                ))}
                <div style={{ ...s.diagItem, opacity: 0.8 }}>Chaque bloc attendra dans la timeline, avec son prompt Suno prêt à copier.</div>
              </div>
            )}

            {/* Sons à créer : la banque n'a rien de juste */}
            {diagnosis.create?.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>✦ {diagnosis.create.length} son(s) à créer : rien de juste dans ta banque</div>
                {diagnosis.create.map(({ block }, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>[{block.startSegment}→{block.endSegment}]</strong> {block.brief || block.note || block.keyword}
                  </div>
                ))}
                <div style={{ ...s.diagItem, opacity: 0.8 }}>Dans chaque bloc : le prompt de création, YouTube, et la recherche dans ta banque.</div>
              </div>
            )}

            {/* Sons manquants */}
            {diagnosis.missing.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>○ {diagnosis.missing.length} bloc(s) dont le son est à mettre en ligne ou à trouver</div>
                {diagnosis.missing.map((item, i) => (
                  <div key={i} style={{ ...s.diagItem, marginBottom: '0.5rem' }}>
                    <strong style={{ color: 'rgba(255,255,255,0.7)' }}>
                      keyword : <code style={{ fontSize: '0.7rem' }}>{item.keyword}</code>
                    </strong>
                    <br />
                    <span style={{ opacity: 0.7 }}>{item.reason}</span>
                    {item.candidates?.length > 0 && (
                      <>
                        <br />
                        <span style={{ opacity: 0.6 }}>Proposés : {item.candidates.join(' · ')}</span>
                      </>
                    )}
                    {item.ghostSound && (
                      <>
                        <br />
                        <span style={{ opacity: 0.5, fontSize: '0.7rem' }}>→ Bloc grisé créé avec : {item.ghostSound.label}</span>
                      </>
                    )}
                  </div>
                ))}
                {diagnosis.missing.some(m => m.candidates) && (
                  <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: 'rgba(255,193,7,0.7)', fontStyle: 'italic' }}>
                    → Applique, puis ouvre chaque bloc grisé dans la timeline : écoute, et « Prendre ».
                  </div>
                )}
              </div>
            )}

            {/* Tranche : blocs hors de la tranche, non appliqués */}
            {diagnosis.outOfRange && diagnosis.outOfRange.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>
                  ⚠ {diagnosis.outOfRange.length} bloc(s) hors de la tranche {diagnosis.range.from}→{diagnosis.range.to} — non appliqués
                </div>
                {diagnosis.outOfRange.map((item, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>
                      [{item.block.startSegment}→{item.block.endSegment ?? item.block.startSegment}]
                    </strong>{' '}
                    <code style={{ fontSize: '0.7rem', opacity: 0.8 }}>{item.keyword}</code>
                    {item.block.note && <span style={{ opacity: 0.5 }}> — {item.block.note}</span>}
                  </div>
                ))}
                <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: 'rgba(255,193,7,0.7)', fontStyle: 'italic' }}>
                  → Pose-les à la main sur la timeline si tu les veux, ou garde-les pour la tranche voisine.
                </div>
              </div>
            )}

            {/* Bouton appliquer */}
            {soundTracks?.length > introTracks(segments, soundTracks).length && !diagnosis.range && (
              <div style={{ marginTop: '0.75rem' }}>
                <ReplaceOption checked={replaceSounds} onChange={setReplaceSounds}
                  label={`Remplacer les ${soundTracks.length - introTracks(segments, soundTracks).length} sons déjà dans l'histoire`}
                  hint="Sinon les deux bandes-son jouent ensemble. Les sons du réglage du volume sont gardés." />
              </div>
            )}
            {(diagnosis.found.length > 0 || diagnosis.compose?.length > 0 || diagnosis.create?.length > 0 || diagnosis.missing.some(m => m.ghostSound)) && (
              <div style={{ ...s.row, marginTop: '1rem' }}>
                <button
                  onClick={handleApply}
                  disabled={diagnosisStale}
                  style={diagnosisStale ? { ...s.btn('success'), opacity: 0.35, cursor: 'not-allowed' } : s.btn('success')}
                >
                  ✦ Appliquer{diagnosis.found.length > 0 ? ` ${diagnosis.found.length} bloc(s)` : ''}
                  {diagnosis.missing.some(m => m.ghostSound) ? ` + ${diagnosis.missing.filter(m => m.ghostSound).length} grisé(s)` : ''}{diagnosis.compose?.length > 0 ? ` + ${diagnosis.compose.length} musique(s)` : ''}{diagnosis.create?.length > 0 ? ` + ${diagnosis.create.length} à créer` : ''} sur la timeline
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Succès ── */}
        {applyStatus === 'success' && (
          <div style={{ ...s.diagBox('ok'), marginTop: '0.75rem' }}>
            <div style={s.diagTitle('ok')}>✓ Orchestration appliquée</div>
            <div style={s.diagItem}>
              {diagnosis.found.length} bloc(s) ajouté(s){diagnosis.compose?.length > 0 ? `, ${diagnosis.compose.length} musique(s) à composer` : ''}{diagnosis.create?.length > 0 ? `, ${diagnosis.create.length} son(s) à créer` : ''}. Tu peux modifier chaque bloc manuellement.
            </div>
            <button onClick={handleReset} style={{ ...s.btn(), marginTop: '0.75rem' }}>
              Nouvelle orchestration
            </button>
            {hasNextRange && (
              <button onClick={handlePrepareNext} style={{ ...s.btn('primary'), marginTop: '0.75rem', backgroundColor: 'rgba(79,70,229,0.35)' }}>
                Préparer la tranche suivante ({nextAfterApply.from} → {nextAfterApply.to}) ↑
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default OrchestrationPanel