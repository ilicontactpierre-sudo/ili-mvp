import { useState, useCallback } from 'react'
import { VFX_TYPES } from './constants'
import { buildFormattingExportPrompt } from '../../utils/formattingPrompt'
import {
  checkTextIntact, repairInlineTags, mapFontFamily, formattingFingerprint, fingerprintDiffers, readableText,
} from '../../utils/formattingImport'
// ─────────────────────────────────────────────────────────────────────────────
// EXTRACTION — découpe le texte collé en 3 sections via les marqueurs ###,
// puis extrait le premier tableau JSON de chaque section (comptage de
// crochets, ignore <script> et les balises ```json).
// ─────────────────────────────────────────────────────────────────────────────
function extractFirstJsonArray(text) {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '')
  const start = cleaned.indexOf('[')
  if (start === -1) return []
  let depth = 0
  for (let j = start; j < cleaned.length; j++) {
    if (cleaned[j] === '[') depth++
    if (cleaned[j] === ']') depth--
    if (depth === 0) {
      const candidate = cleaned.slice(start, j + 1)
      try { return JSON.parse(candidate) } catch { return [] }
    }
  }
  return []
}
function extractAllJsonArrays(rawText) {
  const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '')
  const arrays = []
  let i = 0
  while (i < cleaned.length) {
    if (cleaned[i] === '[') {
      let depth = 0
      const start = i
      let closed = false
      for (let j = i; j < cleaned.length; j++) {
        if (cleaned[j] === '[') depth++
        if (cleaned[j] === ']') depth--
        if (depth === 0) {
          const candidate = cleaned.slice(start, j + 1)
          try { arrays.push(JSON.parse(candidate)) } catch {}
          i = j + 1
          closed = true
          break
        }
      }
      if (!closed) break
    } else {
      i++
    }
  }
  return arrays
}
function splitFormattingSections(rawText) {
  const withoutScript = rawText.replace(/<script>[\s\S]*?<\/script>/gi, '')
  // Tolérant : accepte "### SEGMENTS_MODIFIES" comme "SEGMENTS_MODIFIES" seul
  // (les ### disparaissent souvent au copier-coller depuis une interface qui
  // affiche le markdown au lieu du texte brut).
  const markerDefs = [
    { name: 'segments', re: /\bSEGMENTS_MODIFIES\b/i },
    { name: 'pauses',   re: /\bPAUSES\b/i },
    { name: 'vfx',      re: /\bVFX_TEXTE\b/i },
  ]
  const markers = markerDefs
    .map(m => ({ name: m.name, idx: withoutScript.search(m.re) }))
    .filter(m => m.idx !== -1)
    .sort((a, b) => a.idx - b.idx)
  if (markers.length > 0) {
    const sections = { segments: '', pauses: '', vfx: '' }
    markers.forEach((m, i) => {
      const end = i + 1 < markers.length ? markers[i + 1].idx : withoutScript.length
      sections[m.name] = withoutScript.slice(m.idx, end)
    })
    return {
      segmentsRaw: extractFirstJsonArray(sections.segments),
      pausesRaw:   extractFirstJsonArray(sections.pauses),
      vfxRaw:      extractFirstJsonArray(sections.vfx),
    }
  }
  // ── Filet de sécurité : aucun marqueur trouvé (cas extrême) — on prend les
  // tableaux JSON dans leur ordre d'apparition (segments, pauses, vfx).
  const allArrays = extractAllJsonArrays(withoutScript)
  return {
    segmentsRaw: allArrays[0] || [],
    pausesRaw:   allArrays[1] || [],
    vfxRaw:      allArrays[2] || [],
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
function FormattingPanel({ segments, onSegmentsChange, onSaveToHistory }) {
  const [exportText, setExportText] = useState('')
  const [importText, setImportText] = useState('')
  const [showImport, setShowImport] = useState(false)
  const [diagnosis, setDiagnosis] = useState(null)
  const [applyStatus, setApplyStatus] = useState('idle')
  const [copyStatus, setCopyStatus] = useState('idle')
  const [importError, setImportError] = useState('')
  // Empreinte du texte au moment où le prompt a été généré (étape 1, 10/12/2026)
  const [promptFingerprint, setPromptFingerprint] = useState(null)
  // ── Export ──────────────────────────────────────────────────────────────
  const handleExport = useCallback(() => {
    if (!segments || segments.length === 0) {
      alert('Aucun segment à exporter.')
      return
    }
    const text = buildFormattingExportPrompt(segments)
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
  }, [segments])
  // ── Diagnostic ──────────────────────────────────────────────────────────
  const handleDiagnose = useCallback(() => {
    setImportError('')
    setDiagnosis(null)
    setApplyStatus('idle')
    if (!importText.trim()) {
      setImportError('Colle le retour de Claude ici.')
      return
    }
    const { segmentsRaw, pausesRaw, vfxRaw } = splitFormattingSections(importText)
    if (segmentsRaw.length === 0 && pausesRaw.length === 0 && vfxRaw.length === 0) {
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
          tagWarnings: repaired.warnings,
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
    // ── VFX texte (informationnel uniquement) ──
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
          type: v.type,
          mode: v.mode,
          modeWarning: !modeOk,
          justification: v.justification || '',
          // Extrait pour retrouver le segment : son numéro change dès qu'une pause est insérée
          excerpt: readableText(getSegmentText(segments[segNum - 1])).slice(0, 50),
        })
      } else {
        invalidVfx.push({ index: idx, reason: !inRange ? 'numéro de segment hors limites' : `type "${v.type}" inconnu`, raw: v })
      }
    })
    setDiagnosis({ validSegments, invalidSegments, validPauses, invalidPauses, validVfx, invalidVfx })
  }, [importText, segments, promptFingerprint])
  const toggleAccepted = (index) => {
    setDiagnosis(d => d && ({
      ...d,
      validSegments: d.validSegments.map((m, j) => (j === index ? { ...m, accepted: !m.accepted } : m)),
    }))
  }
  // ── Application ─────────────────────────────────────────────────────────
  const handleApply = useCallback(() => {
    if (!diagnosis) return
    // 1. Pauses d'abord (plus grand numéro → plus petit, comme l'insertion
    //    de pause manuelle), pour ne jamais invalider les positions restantes.
    const pausesToInsert = (diagnosis.validPauses || []).slice().sort((a, b) => b.afterSegment - a.afterSegment)
    const workingSegments = [...segments]
    pausesToInsert.forEach((p, i) => {
      const pauseSeg = {
        id: `seg_pause_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
        text: '',
        pause: p.durationMs,
        ...(p.transition ? { transition: p.transition } : {}),
      }
      workingSegments.splice(p.afterSegment, 0, pauseSeg)
    })
    // Remap : un numéro de segment "d'origine" (tel que Claude l'a vu, avant
    // insertion des pauses) → sa position réelle après insertion.
    const remap = (originalNum) => {
      if (pausesToInsert.length === 0) return originalNum
      const shift = pausesToInsert.filter(p => p.afterSegment < originalNum).length
      return originalNum + shift
    }
    // 2. Appliquer les modifications de texte/formatage sur les bons index
    diagnosis.validSegments.filter(mod => mod.accepted).forEach(mod => {
      const idx = remap(mod.segment) - 1
      const seg = workingSegments[idx]
      if (!seg) return
      const base = typeof seg === 'string' ? { text: seg } : { ...seg }
      base.text = mod.newText
      if (mod.bold !== undefined) base.bold = mod.bold
      if (mod.italic !== undefined) base.italic = mod.italic
      if (mod.underline !== undefined) base.underline = mod.underline
      if (mod.strikethrough !== undefined) base.strikethrough = mod.strikethrough
      if (mod.fontFamily !== undefined) base.fontFamily = mod.fontFamily
      workingSegments[idx] = base
    })
    onSegmentsChange(workingSegments)
    if (onSaveToHistory) onSaveToHistory()
    setApplyStatus('success')
  }, [diagnosis, segments, onSegmentsChange, onSaveToHistory])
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
              placeholder="Colle ici toute la réponse de Claude (avec <script>, ### SEGMENTS_MODIFIES, ### PAUSES, ### VFX_TEXTE)"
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
                          <input type="checkbox" checked={!!m.accepted} onChange={() => toggleAccepted(i)} />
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
            {/* VFX texte — informationnel */}
            {diagnosis.validVfx.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>💡 {diagnosis.validVfx.length} VFX texte proposé(s) — à activer manuellement dans la timeline</div>
                {diagnosis.validVfx.map((v, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>Segment {v.segment}</strong>
                    {v.excerpt && <span style={{ opacity: 0.6 }}> « {v.excerpt}… »</span>}
                    {' → '}{v.type} ({v.mode}{v.modeWarning ? ' — mode non standard' : ''})
                    {v.justification && <span style={{ opacity: 0.6 }}> — {v.justification}</span>}
                  </div>
                ))}
              </div>
            )}
            {diagnosis.invalidVfx.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>⚠ {diagnosis.invalidVfx.length} VFX ignoré(s)</div>
                {diagnosis.invalidVfx.map((v, i) => (
                  <div key={i} style={s.diagItem}>{v.reason}</div>
                ))}
              </div>
            )}
            {/* Bouton appliquer — segments + pauses uniquement (VFX restent informationnels) */}
            {(diagnosis.validSegments.length > 0 || diagnosis.validPauses.length > 0) && (
              <div style={{ ...s.row, marginTop: '1rem' }}>
                <button onClick={handleApply} style={s.btn('success')}>
                  ✦ Appliquer
                  {diagnosis.validSegments.some(m => m.accepted) ? ` ${diagnosis.validSegments.filter(m => m.accepted).length} segment(s)` : ''}
                  {diagnosis.validPauses.length > 0 ? ` + ${diagnosis.validPauses.length} pause(s)` : ''}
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
              Les segments et pauses ont été mis à jour. Les VFX texte proposés restent à activer manuellement dans la timeline.
            </div>
            {diagnosis?.validVfx?.length > 0 && (
              <div style={{ ...s.diagBox('warn'), marginTop: '0.5rem' }}>
                <div style={s.diagTitle('warn')}>💡 VFX texte proposés, à créer dans la timeline</div>
                {diagnosis.validVfx.map((v, i) => (
                  <div key={i} style={s.diagItem}>
                    <strong style={{ color: 'rgba(255,255,255,0.75)' }}>Segment {v.segment}</strong>
                    {v.excerpt && <span style={{ opacity: 0.6 }}> « {v.excerpt}… »</span>}
                    {' → '}{v.type} ({v.mode}{v.modeWarning ? ' — mode non standard' : ''})
                    {v.justification && <span style={{ opacity: 0.6 }}> — {v.justification}</span>}
                  </div>
                ))}
              </div>
            )}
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
