import { useState, useCallback } from 'react'
import { VFX_TYPES } from './constants'
import { buildFormattingExportPrompt } from '../../utils/formattingPrompt'
import { replySections } from '../../utils/claudeReply'
import { readScenePlan, withScenePlan } from '../../utils/scenePlan'
import { directionLines, unquoteVoices, hasVoices, voiceLookalikes } from '../../utils/direction'
import ReplaceOption from './ReplaceOption'
import { applyFormatting, gameFromProposal } from '../../utils/formattingApply'
import { ExportHandle } from './DirectionStudio'
import {
  checkTextIntact, repairInlineTags, mapFontFamily, formattingFingerprint, fingerprintDiffers, readableText,
} from '../../utils/formattingImport'
// Découpe la réponse de Claude par titres (utils/claudeReply.js). Filet de sécurité : sans aucun
// titre, on prend les tableaux dans leur ordre d'apparition (segments, pauses, effets).
function splitFormattingSections(rawText) {
  const { sections, any, arrays } = replySections(rawText, ['SEGMENTS_MODIFIES', 'PAUSES', 'VFX_TEXTE', 'JEUX', 'PLAN'])
  if (!any) return { segmentsRaw: arrays[0] || [], pausesRaw: arrays[1] || [], vfxRaw: arrays[2] || [], gamesRaw: [], planRaw: [] }
  return {
    segmentsRaw: sections.SEGMENTS_MODIFIES || [],
    pausesRaw: sections.PAUSES || [],
    vfxRaw: sections.VFX_TEXTE || [],
    gamesRaw: sections.JEUX || [],
    planRaw: sections.PLAN || [],
  }
}
function getSegmentText(seg) {
  if (typeof seg === 'string') return seg
  if (seg && typeof seg.text === 'string') return seg.text
  return ''
}
// ─────────────────────────────────────────────────────────────────────────────
// COMPOSANT PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────
// « 40 → 46 », ou « 40 » pour un seul segment.
const spanLabel = (v) => (v.endSegment && v.endSegment !== v.segment ? `Segments ${v.segment} → ${v.endSegment}` : `Segment ${v.segment}`)

// Effets et jeux proposés. Avant d'appliquer, chacun se décoche (onToggle) ; après, il ne reste
// que ce que l'application n'a pas pu créer.
function Proposals({ diagnosis, onToggle, existing = 0, replaceFx, onReplaceFx, s }) {
  const { validVfx = [], games = [], notes = [] } = diagnosis || {}
  const strong = { color: 'rgba(255,255,255,0.75)' }
  const box = (type) => ({ ...s.diagBox(type), marginTop: '0.5rem' })
  const excerpt = (v) => v.excerpt && <span style={{ opacity: 0.6 }}> « {v.excerpt}… »</span>
  const why = (v) => v.justification && <span style={{ opacity: 0.6 }}> — {v.justification}</span>
  const place = (g) => (g.replaces ? `À la place du segment ${g.segment}` : `Après le segment ${g.segment}`)
  const ready = games.map((g, i) => ({ g, i })).filter(({ g }) => g.gameMode)
  const manual = games.filter((g) => !g.gameMode)
  const row = (list, v, i, body) => (
    <label key={i} style={{ ...s.diagItem, display: 'flex', gap: '0.5rem', cursor: 'pointer', opacity: v.accepted ? 1 : 0.5 }}>
      <input type="checkbox" checked={v.accepted} onChange={() => onToggle(list, i)} style={{ flex: 'none', marginTop: '0.2rem' }} />
      <span>{body}</span>
    </label>
  )
  return (
    <>
      {onToggle && validVfx.length > 0 && (
        <div style={box('ok')}>
          <div style={s.diagTitle('ok')}>✨ {validVfx.length} effet(s) à poser</div>
          {existing > 0 && <ReplaceOption checked={replaceFx} onChange={onReplaceFx} label={`Remplacer les ${existing} effet(s) déjà dans l'histoire`} hint="Sinon les anciens et les nouveaux se mélangent." />}
          {validVfx.map((v, i) => row('validVfx', v, i, <>
            <strong style={strong}>{spanLabel(v)}</strong>{excerpt(v)}{' → '}{VFX_TYPES[v.type].label}{v.mode ? ` (${v.modeWarning ? `${v.mode} inconnu, réglage de base` : v.mode})` : ''}{why(v)}
          </>))}
        </div>
      )}
      {onToggle && ready.length > 0 && (
        <div style={box('ok')}>
          <div style={s.diagTitle('ok')}>🎮 {ready.length} jeu(x) à créer</div>
          {ready.map(({ g, i }) => row('games', g, i, <><strong style={strong}>{place(g)}</strong>{excerpt(g)}{' → '}{g.type} : {g.contenu || g.gameMode.text}{why(g)}</>))}
        </div>
      )}
      {manual.length > 0 && (
        <div style={box('warn')}>
          <div style={s.diagTitle('warn')}>🎮 {manual.length} jeu(x) à créer toi-même</div>
          {manual.map((g, i) => <div key={i} style={s.diagItem}><strong style={strong}>{place(g)}</strong>{excerpt(g)}{' → '}{g.type} : {g.contenu}{why(g)}</div>)}
        </div>
      )}
      {notes.length > 0 && (
        <div style={box('warn')}>
          <div style={s.diagTitle('warn')}>✱ {notes.length} note(s) encore visible(s) par le lecteur</div>
          {notes.map((n) => <div key={n.segment} style={s.diagItem}><strong style={strong}>Segment {n.segment}</strong> {n.text} — à remplacer par un jeu, ou à transformer en indication dans la Direction artistique</div>)}
        </div>
      )}
    </>
  )
}

function FormattingPanel({ segments, onSegmentsChange, onSaveToHistory, workInfo, direction, exportRef, vfxTracks = [], onVfxTracksChange }) {
  const [exportText, setExportText] = useState('')
  const [importText, setImportText] = useState('')
  const [showImport, setShowImport] = useState(false)
  const [diagnosis, setDiagnosis] = useState(null)
  const [applyStatus, setApplyStatus] = useState('idle')
  const [applied, setApplied] = useState('') // ce qui vient d'être posé
  const [replaceFx, setReplaceFx] = useState(true)
  const [copyStatus, setCopyStatus] = useState('idle')
  const [importError, setImportError] = useState('')
  // Empreinte du texte au moment où le prompt a été généré (étape 1, 10/12/2026)
  const [promptFingerprint, setPromptFingerprint] = useState(null)
  // ── Export ──────────────────────────────────────────────────────────────
  const handleExport = useCallback(() => {
    if (!segments || segments.length === 0) {
      alert('Aucun segment à exporter.')
      return false
    }
    const text = buildFormattingExportPrompt(segments, { work: workInfo || {}, author: directionLines(direction, segments, 'image'), intensity: direction?.settings?.intensite, voices: hasVoices(direction) })
    setExportText(text)
    setPromptFingerprint(formattingFingerprint(segments))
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
    return true
  }, [segments, workInfo, direction])
  // ── Diagnostic ──────────────────────────────────────────────────────────
  const handleDiagnose = useCallback(() => {
    setImportError('')
    setDiagnosis(null)
    setApplyStatus('idle')
    if (!importText.trim()) {
      setImportError('Colle le retour de Claude ici.')
      return
    }
    const { segmentsRaw, pausesRaw, vfxRaw, gamesRaw, planRaw } = splitFormattingSections(importText)
    if ([segmentsRaw, pausesRaw, vfxRaw, gamesRaw].every((l) => l.length === 0)) {
      setImportError('Aucun tableau JSON valide trouvé dans le texte collé.')
      return
    }
    // Le texte a changé depuis le prompt (pause ajoutée, segment coupé…) :
    // les numéros de Claude ne correspondent plus, on n'applique rien.
    if (fingerprintDiffers(promptFingerprint, segments)) {
      setImportError('Le texte a changé depuis la génération du prompt (pause, découpage ou texte modifié) : les numéros de Claude ne correspondent plus. Régénère le prompt et refais la demande à Claude.')
      return
    }
    // ── Segments modifiés ──
    const validSegments = []
    const invalidSegments = []
    segmentsRaw.forEach((item, idx) => {
      const segNum = Number(item.segment)
      const inRange = Number.isInteger(segNum) && segNum >= 1 && segNum <= segments.length
      const hasText = typeof item.text === 'string' && item.text.trim().length > 0
      if (inRange && hasText) {
        const oldText = getSegmentText(segments[segNum - 1])
        const repaired = repairInlineTags(item.text)
        const textCheck = checkTextIntact(oldText, repaired.text)
        const font = mapFontFamily(item.fontFamily)
        validSegments.push({
          segment: segNum,
          oldText,
          newText: repaired.text,
          bold: item.bold,
          italic: item.italic,
          underline: item.underline,
          strikethrough: item.strikethrough,
          fontFamily: item.fontFamily === undefined ? undefined : font.value,
          fontWarning: font.warning,
          tagWarnings: [...repaired.warnings, ...voiceLookalikes(repaired.text, direction)],
          textCheck,
          // Texte de l'auteur réécrit : refusé par défaut, l'auteur peut l'accepter
          accepted: textCheck.intact,
          changed: oldText !== repaired.text,
        })
      } else {
        invalidSegments.push({ index: idx, reason: !inRange ? 'numéro de segment hors limites' : 'texte manquant', raw: item })
      }
    })
    // ── Pauses ──
    const validPauses = []
    const invalidPauses = []
    pausesRaw.forEach((p, idx) => {
      const afterSegment = Number(p.afterSegment)
      const durationMs = Number(p.durationMs)
      const inRange = Number.isInteger(afterSegment) && afterSegment >= 1 && afterSegment <= segments.length
      const validDuration = Number.isFinite(durationMs) && durationMs > 0
      if (inRange && validDuration) {
        validPauses.push({ afterSegment, durationMs, transition: p.transition || null })
      } else {
        invalidPauses.push({ index: idx, reason: !inRange ? 'afterSegment hors limites' : 'durationMs invalide', raw: p })
      }
    })
    // ── Effets ──
    const validVfx = []
    const invalidVfx = []
    vfxRaw.forEach((v, idx) => {
      const segNum = Number(v.segment)
      const inRange = Number.isInteger(segNum) && segNum >= 1 && segNum <= segments.length
      const knownType = VFX_TYPES[v.type]
      if (inRange && knownType) {
        const modeOk = !knownType.modes?.length || knownType.modes.includes(v.mode)
        validVfx.push({
          segment: segNum,
          endSegment: Number(v.endSegment) > segNum && Number(v.endSegment) <= segments.length ? Number(v.endSegment) : segNum,
          type: v.type,
          mode: v.mode,
          modeWarning: !modeOk,
          accepted: true,
          justification: v.justification || '',
          // Extrait pour retrouver le segment : son numéro change dès qu'une pause est insérée
          excerpt: readableText(getSegmentText(segments[segNum - 1])).slice(0, 50),
        })
      } else {
        invalidVfx.push({ index: idx, reason: !inRange ? 'numéro de segment hors limites' : `type "${v.type}" inconnu`, raw: v })
      }
    })
    // ── Jeux (créés s'ils sont complets) et notes entre astérisques ──
    const games = gamesRaw
      .filter((g) => g && Number(g.segment) >= 1 && Number(g.segment) <= segments.length && g.type)
      // Déjà créé à cet endroit (import refait) : rien à redire.
      .filter((g) => !(g.remplaceLeTexte === true && segments[Number(g.segment) - 1]?.gameMode?.type === g.type))
      .map((g) => ({
        segment: Number(g.segment), type: String(g.type), contenu: String(g.contenu || ''), replaces: g.remplaceLeTexte === true,
        // Jamais par-dessus un jeu déjà posé.
        gameMode: g.remplaceLeTexte === true && segments[Number(g.segment) - 1]?.gameMode ? null : gameFromProposal(g), accepted: true,
        justification: String(g.justification || ''), excerpt: readableText(getSegmentText(segments[Number(g.segment) - 1])).slice(0, 50),
      }))
    const notes = segments
      .map((seg, i) => ({ segment: i + 1, text: getSegmentText(seg).trim() }))
      .filter((n) => /^\*[^*]+\*$/.test(n.text) && !segments[n.segment - 1]?.gameMode)
    setReplaceFx(true)
    setDiagnosis({ validSegments, invalidSegments, validPauses, invalidPauses, validVfx, invalidVfx, games, notes, plan: readScenePlan(planRaw, segments) })
  }, [importText, segments, promptFingerprint, direction])
  const toggle = (list, index) => setDiagnosis(d => d && ({ ...d, [list]: d[list].map((m, j) => (j === index ? { ...m, accepted: !m.accepted } : m)) }))
  // ── Application ─────────────────────────────────────────────────────────
  const handleApply = useCallback(() => {
    if (!diagnosis) return
    const texts = new Map(diagnosis.validSegments.filter(mod => mod.accepted).map(mod => [mod.segment, (base) => {
      base.text = unquoteVoices(mod.newText, direction)
      for (const k of ['bold', 'italic', 'underline', 'strikethrough', 'fontFamily']) if (mod[k] !== undefined) base[k] = mod[k]
      return base
    }]))
    const games = diagnosis.games.filter(g => g.gameMode && g.accepted)
    const replacing = replaceFx && vfxTracks.length > 0 && diagnosis.validVfx.some(v => v.accepted)
    const res = applyFormatting({ segments, texts, pauses: diagnosis.validPauses, effects: diagnosis.validVfx.filter(v => v.accepted), games, vfxTracks: replacing ? [] : vfxTracks })
    onSegmentsChange(withScenePlan(res.segments, diagnosis.plan))
    if (res.added || replacing) onVfxTracksChange(res.vfxTracks)
    setApplied([
      texts.size && `${texts.size} segment(s)`, diagnosis.validPauses.length && `${diagnosis.validPauses.length} pause(s)`,
      res.added && `${res.added} effet(s)${replacing ? ` à la place des ${vfxTracks.length} anciens` : ''}`, games.length && `${games.length} jeu(x)`,
    ].filter(Boolean).join(', '))
    if (onSaveToHistory) onSaveToHistory()
    setApplyStatus('success')
  }, [diagnosis, segments, direction, vfxTracks, replaceFx, onSegmentsChange, onVfxTracksChange, onSaveToHistory])
  const handleReset = () => {
    setImportText('')
    setDiagnosis(null)
    setApplyStatus('idle')
    setImportError('')
    setShowImport(false)
  }
  // ── Styles (repris d'OrchestrationPanel pour rester cohérent visuellement) ──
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
  return (
    <div style={s.container}>
      {exportRef && <ExportHandle handle={exportRef} run={handleExport} />}
      <div style={s.title}>✎ Mise en forme automatique (Claude)</div>
      <div style={{ marginBottom: '1rem' }}>
        <span style={s.stat}>📝 {segments?.length || 0} segments</span>
      </div>
      {/* ── Étape 1 : Export ── */}
      <div style={s.box}>
        <div style={s.label}>
          <strong style={s.labelStrong}>Étape 1</strong> — Exporte le prompt complet et colle-le dans une nouvelle conversation Claude.
        </div>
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
        {exportText && (
          <>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.35)', marginBottom: '0.4rem' }}>
              {exportText.length.toLocaleString()} caractères
            </div>
            <textarea value={exportText} readOnly style={{ ...s.textarea, minHeight: '120px' }} />
          </>
        )}
      </div>
      {/* ── Étape 2 : Import ── */}
      <div style={s.box}>
        <div style={s.label}>
          <strong style={s.labelStrong}>Étape 2</strong> — Colle ici la réponse de Claude, vérifie le diagnostic, puis applique.
        </div>
        {!showImport && applyStatus === 'idle' && (
          <button onClick={() => setShowImport(true)} style={s.btn()}>
            ↙ Coller la réponse de Claude
          </button>
        )}
        {(showImport || importText) && applyStatus !== 'success' && (
          <>
            <textarea
              value={importText}
              onChange={e => {
                setImportText(e.target.value)
                setDiagnosis(null)
                setImportError('')
                setApplyStatus('idle')
              }}
              placeholder="Colle ici toute la réponse de Claude (avec <script>, ### SEGMENTS_MODIFIES, ### PAUSES…)"
              style={{ ...s.textarea, marginBottom: '0.75rem' }}
            />
            {importError && <div style={s.error}>{importError}</div>}
            <div style={s.row}>
              <button onClick={handleDiagnose} disabled={!importText.trim()} style={{ ...s.btn('primary'), opacity: importText.trim() ? 1 : 0.4, cursor: importText.trim() ? 'pointer' : 'not-allowed' }}>
                🔍 Analyser
              </button>
              <button onClick={handleReset} style={s.btn()}>Annuler</button>
            </div>
          </>
        )}
        {/* ── Diagnostic ── */}
        {diagnosis && applyStatus !== 'success' && (
          <div style={{ marginTop: '0.75rem' }}>
            {/* Segments modifiés */}
            {diagnosis.validSegments.length > 0 && (
              <div style={s.diagBox('ok')}>
                <div style={s.diagTitle('ok')}>✓ {diagnosis.validSegments.length} segment(s) à modifier</div>
                {diagnosis.validSegments.map((m, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>Segment {m.segment}</strong>
                    {' — '}
                    {m.changed ? <span>texte enrichi</span> : <span style={{ opacity: 0.5 }}>texte identique</span>}
                    {(m.bold || m.italic || m.underline || m.strikethrough || m.fontFamily) && (
                      <span style={{ opacity: 0.6 }}>
                        {' · '}
                        {[m.bold && 'gras', m.italic && 'italique', m.underline && 'souligné', m.strikethrough && 'barré', m.fontFamily && `police:${m.fontFamily}`]
                          .filter(Boolean).join(', ')}
                      </span>
                    )}
                    {!m.textCheck.intact && (
                      <div style={{ ...s.diagBox('error'), marginTop: '0.35rem', padding: '0.6rem 0.75rem' }}>
                        <div style={{ color: 'rgba(220,53,69,0.95)', fontWeight: 600, marginBottom: '0.25rem' }}>
                          ✕ Claude a modifié ton texte — segment non appliqué
                        </div>
                        <div style={{ lineHeight: 1.6 }}>
                          {m.textCheck.prefix}
                          <span style={{ textDecoration: 'line-through', color: 'rgba(220,53,69,0.95)' }}>{m.textCheck.removed}</span>
                          <span style={{ color: 'rgba(74,222,128,0.95)' }}>{m.textCheck.added}</span>
                          {m.textCheck.suffix}
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.35rem', cursor: 'pointer' }}>
                          <input type="checkbox" checked={!!m.accepted} onChange={() => toggle('validSegments', i)} />
                          Accepter quand même
                        </label>
                      </div>
                    )}
                    {[...m.tagWarnings, ...(m.fontWarning ? [m.fontWarning] : [])].map((w, k) => (
                      <div key={k} style={{ color: 'rgba(255,193,7,0.9)' }}>⚠ {w}</div>
                    ))}
                  </div>
                ))}
              </div>
            )}
            {diagnosis.invalidSegments.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>⚠ {diagnosis.invalidSegments.length} segment(s) ignoré(s)</div>
                {diagnosis.invalidSegments.map((item, i) => (
                  <div key={i} style={s.diagItem}>{item.reason}</div>
                ))}
              </div>
            )}
            {/* Pauses */}
            {diagnosis.validPauses.length > 0 && (
              <div style={{ ...s.diagBox('ok'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('ok')}>⏱ {diagnosis.validPauses.length} pause(s) à insérer</div>
                {diagnosis.validPauses.map((p, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>après segment {p.afterSegment}</strong>
                    {' · '}{p.durationMs}ms
                    {p.transition && <span style={{ opacity: 0.6 }}> · transition {p.transition.type}</span>}
                  </div>
                ))}
              </div>
            )}
            {diagnosis.invalidPauses.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>⚠ {diagnosis.invalidPauses.length} pause(s) ignorée(s)</div>
                {diagnosis.invalidPauses.map((p, i) => (
                  <div key={i} style={s.diagItem}>{p.reason}</div>
                ))}
              </div>
            )}
            <Proposals diagnosis={diagnosis} onToggle={toggle} existing={vfxTracks.length} replaceFx={replaceFx} onReplaceFx={setReplaceFx} s={s} />
            {diagnosis.invalidVfx.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>⚠ {diagnosis.invalidVfx.length} VFX ignoré(s)</div>
                {diagnosis.invalidVfx.map((v, i) => (
                  <div key={i} style={s.diagItem}>{v.reason}</div>
                ))}
              </div>
            )}
            {(diagnosis.validSegments.length > 0 || diagnosis.validPauses.length > 0 || diagnosis.validVfx.length > 0 || diagnosis.games.some(g => g.gameMode)) && (
              <div style={{ ...s.row, marginTop: '1rem' }}>
                <button onClick={handleApply} style={s.btn('success')}>
                  ✦ Tout appliquer
                </button>
              </div>
            )}
          </div>
        )}
        {/* ── Succès ── */}
        {applyStatus === 'success' && (
          <div style={{ ...s.diagBox('ok'), marginTop: '0.75rem' }}>
            <div style={s.diagTitle('ok')}>✓ Mise en forme appliquée</div>
            <div style={s.diagItem}>
              Posé : {applied || 'rien de nouveau'}.{diagnosis?.plan?.length > 0 ? ' Le plan des scènes sera transmis à l\'orchestration.' : ''}
            </div>
            <Proposals diagnosis={diagnosis} s={s} />
            <button onClick={handleReset} style={{ ...s.btn(), marginTop: '0.75rem' }}>
              Nouvelle mise en forme
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
export default FormattingPanel
