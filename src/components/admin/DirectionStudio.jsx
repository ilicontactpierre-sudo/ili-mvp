// Direction artistique (étape 3b, 24/12/2026) : ce que l'auteur indique avant de copier un prompt.
// D'après la maquette validée (Atelier des sons, planche « Direction artistique »).
//   - à gauche : styles, quatre réglages (Auto par défaut), et des champs ajoutés à la demande ;
//   - à droite : le texte. Glisser, Maj, Cmd ou les cases sélectionnent ; F, N et I indiquent.
// Les données et les consignes sont dans utils/direction.js. Rien n'est publié.
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { toPlainText } from '../../utils/plainText'
import { rawText, gameLine } from '../../utils/promptParts'
import {
  SETTINGS, PRESETS, LIMITS, presetOf, normalizeDirection, directionSummary, isMarkable, withMarks,
  readMarks, countOldNotes, convertOldNotes,
} from '../../utils/direction'

const AMBER = '#f0b860'
const KINDS = { strong: ['★', AMBER, 'Moment fort'], bare: ['○', '#8db4e6', 'Laisser nu'] }
const GREEN = '#9fdcc0'
const ADDS = [['vision', 'Ta vision', 'Ce que le lecteur doit ressentir'], ['never', 'Jamais', 'Ce que tu refuses'], ['voices', 'Voix', 'Une couleur par personnage'], ['thread', 'Fil rouge', 'Ce qui doit revenir']]
const FIELDS = { vision: ['Ta vision', 'On doit tomber amoureux d\'eux avant d\'avoir peur.'], never: ['Jamais', 'Pas de battement de cœur, pas de flash'], thread: ['Fil rouge', 'La montre, qui revient transformée'] }
const IDEAS = ['Un jeu', 'Une pause', 'Un silence', 'Une ambiance', 'Un son']
const VOICE_COLORS = ['#fff0c7', '#daf6e5', '#c7d9ff', '#f8d4dd', '#e2d5fb', '#ffd9b8']
const plural = (n, a, b) => `${n} ${n > 1 ? b : a}`

const CSS = `
.dst{position:fixed;inset:0;z-index:2500;display:flex;background:#0e0f11;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;line-height:1.45;color:#ececef;text-align:left}
.dst *{box-sizing:border-box}
.dst button{font-family:inherit;cursor:pointer;border:0;color:inherit}
.dst button,.dst .row{transition:background-color .14s,border-color .14s,color .14s,opacity .14s}
.dst button:focus-visible,.dst input:focus-visible,.dst textarea:focus-visible{outline:2px solid ${AMBER};outline-offset:2px}
.dst ::placeholder{color:#868a93}
.dst .scr{overflow-y:auto}.dst .scr::-webkit-scrollbar{width:10px}.dst .scr::-webkit-scrollbar-thumb{background:#2a2c31;border-radius:8px;border:2px solid transparent;background-clip:padding-box}
.dst .field{width:100%;padding:10px 12px;border-radius:9px;border:1px solid #303238;background:#0e0f11;color:#ececef;font:inherit;resize:none}
.dst .ghost{background:transparent;color:#a6a9b1;border-radius:7px;padding:0 9px;height:30px;font-size:12.5px}
.dst .ghost:hover,.dst .add:hover{background:#26282e;color:#fff}
.dst .x{width:26px;height:26px;padding:0;font-size:12px}
.dst .tile{height:58px;padding:0 14px;border-radius:10px;border:1.5px solid transparent;background:#1b1d21;text-align:left}
.dst .tile:hover{background:#1f2125}.dst .tile[aria-pressed=true]{border-color:${AMBER};background:#2a2416}
.dst .opt{height:34px;padding:0 4px;border-radius:7px;background:transparent;color:#b9bcc4;font-size:12.5px;font-weight:600;white-space:nowrap}
.dst .opt:hover{color:#fff}.dst .opt[aria-pressed=true]{background:${AMBER};color:#2b1d05}
.dst .add{height:34px;padding:0 12px;border-radius:999px;background:#1c1e22;color:#c6c9d0;font-size:13px}
.dst .step{height:46px;border-radius:10px;border:1px solid #3b3e45;background:transparent;color:#d5d7dc;font-size:14px;font-weight:700}
.dst .step:hover{border-color:#6a6e78}.dst .step.next{background:${AMBER};border-color:${AMBER};color:#2b1d05}
.dst .text{user-select:none;-webkit-user-select:none;max-width:760px;margin:0 auto}
.dst .row{position:relative;display:flex;gap:12px;align-items:flex-start;padding:8px 14px 8px 12px;border-radius:9px;cursor:default}
.dst .row:hover{background:#17191c}
.dst .row.strong{background:#2a2416}.dst .row.bare{background:#18202b}.dst .row.sel{background:#2d3038}
.dst .row.up{border-top-left-radius:0;border-top-right-radius:0}.dst .row.dn{border-bottom-left-radius:0;border-bottom-right-radius:0}
.dst .row p{margin:0;font-family:Lora,Georgia,serif;font-size:16.5px;line-height:1.6;color:#e6e7ea;overflow-wrap:anywhere}
.dst .row.bare:not(.sel) p{color:#b4bac4}
.dst .ck{flex:none;opacity:0;width:20px;height:20px;margin-top:3px;padding:0;border-radius:6px;border:1.5px solid #555963;background:transparent;color:#14161a;font-size:12px;font-weight:700;line-height:1}
.dst .row:hover .ck,.dst .has .ck,.dst .ck:focus-visible{opacity:1}
.dst .ck[aria-checked=true]{background:#ececef;border-color:#ececef}
.dst .note{display:block;margin-top:3px;padding:3px 9px;border-radius:6px;background:#1b2b25;color:${GREEN};font-size:13px;text-align:left}
.dst .note:hover{background:#22382f}
.dst .thin{padding:3px 14px 3px 44px;color:#868a93;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dst .chap{display:flex;align-items:center;gap:12px;padding:26px 12px 8px 44px}
.dst .chap h2{margin:0;flex:1;font-family:Lora,Georgia,serif;font-size:20px;font-weight:600;color:#ececef}
.dst .all{opacity:0;background:#1c1e22;color:#c6c9d0}.dst .chap:hover .all,.dst .all:focus-visible{opacity:1}
.dst .float{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);animation:dstUp .2s cubic-bezier(.2,.8,.2,1);box-shadow:0 14px 40px rgba(0,0,0,.55)}
.dst .act{height:40px;padding:0 14px;border-radius:9px;background:transparent;font-size:13.5px;font-weight:600;white-space:nowrap}
.dst .act:hover{background:#34373e}.dst .act[aria-pressed=true]{background:#3a3d45}
.dst .inn{animation:dstIn .18s ease-out}
@keyframes dstUp{from{opacity:0;transform:translate(-50%,14px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes dstIn{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:none}}
@media (max-width:1000px){.dst aside{width:330px !important}}
`

// Branche une fonction d'un panneau sur une référence : les boutons d'ici copient le même prompt que lui.
export function ExportHandle({ handle, run }) {
  useImperativeHandle(handle, () => run, [run])
  return null
}

const Row = memo(function Row({ i, text, mark, note, selected, up, down }) {
  const k = KINDS[mark]
  return (
    <div className={`row${mark ? ` ${mark}` : ''}${selected ? ' sel' : ''}${up ? ' up' : ''}${down ? ' dn' : ''}`} data-i={i}>
      <button type="button" className="ck" data-act="check" role="checkbox" aria-checked={selected} aria-label={`Sélectionner le segment ${i + 1}`}>{selected ? '✓' : ''}</button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p>{text}</p>
        {note && <button type="button" className="note" data-act="note" title="Modifier l'indication">✎ {note}</button>}
      </div>
      <span title={k?.[2]} style={{ flex: 'none', width: '20px', marginTop: '3px', textAlign: 'center', color: k?.[1], fontSize: '15px' }}>{k?.[0]}</span>
    </div>
  )
})

export default function DirectionStudio({ direction, onDirectionChange, segments, soundTracks, vfxTracks, onSegmentsChange, onSoundTracksChange, onVfxTracksChange, onCopyFormatting, onCopySounds, onClose }) {
  // ── Réglages : copie locale (la frappe reste fluide), rangée avec l'histoire peu après ──
  const [dir, setDir] = useState(() => direction || {})
  const pending = useRef(null)
  const saveRef = useRef(onDirectionChange)
  useEffect(() => { saveRef.current = onDirectionChange })
  const flush = useCallback(() => {
    if (!pending.current) return
    clearTimeout(pending.current.timer)
    const { value } = pending.current
    pending.current = null
    saveRef.current(normalizeDirection(value))
  }, [])
  useEffect(() => flush, [flush])
  const put = (patch) => {
    const value = { ...dir, ...patch }
    setDir(value)
    if (pending.current) clearTimeout(pending.current.timer)
    pending.current = { value, timer: setTimeout(flush, 400) }
  }
  const [open, setOpen] = useState(() => ({ vision: !!direction?.vision, never: !!direction?.never, thread: !!direction?.thread, voices: !!direction?.voices?.length }))
  const settings = dir.settings || {}
  const preset = presetOf(settings)
  const voices = dir.voices || []

  // ── Texte ──
  const [sel, setSel] = useState(() => new Set())
  const [filter, setFilter] = useState('')
  const [noting, setNoting] = useState(false)
  const [note, setNote] = useState('')
  const [seeing, setSeeing] = useState(false)
  const [toast, setToast] = useState(null) // { text, undo }
  const [undoStack, setUndoStack] = useState([])
  const [done, setDone] = useState([])
  const lastRef = useRef(null)
  const dragRef = useRef(null)
  const scrollRef = useRef(null)
  const rootRef = useRef(null)

  const texts = useMemo(() => segments.map((s) => toPlainText(rawText(s)).trim()), [segments])
  const marks = useMemo(() => readMarks(segments), [segments])
  const noteCount = useMemo(() => segments.filter((s) => s?._note).length, [segments])
  const oldNotes = useMemo(() => countOldNotes(segments), [segments])
  const shown = useMemo(() => segments.map((s, i) => i).filter((i) => isMarkable(segments[i])
    && (!filter || (filter === 'note' ? segments[i]._note : segments[i]._mark === filter))), [segments, filter])
  const picked = useMemo(() => [...sel].filter((i) => i < segments.length).sort((a, b) => a - b), [sel, segments])

  useEffect(() => {
    if (!toast) return undefined
    const t = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(t)
  }, [toast])

  const select = (list, last = null) => { setSel(new Set(list)); lastRef.current = last; setNoting(false); setToast(null) }
  const between = (a, b) => {
    const [x, y] = a < b ? [a, b] : [b, a]
    return shown.filter((i) => i >= x && i <= y)
  }
  const toggle = (i) => { const n = new Set(sel); if (n.has(i)) n.delete(i); else n.add(i); select(n, i) }

  // Change des segments et garde de quoi revenir en arrière (par identifiant).
  const apply = (changes, text) => {
    const before = new Map([...changes].map(([i, c]) => {
      const s = segments[i]
      return [i, { ...(c.mark !== undefined ? { mark: s?._mark || '' } : {}), ...(c.note !== undefined ? { note: s?._note || '' } : {}) }]
    }))
    onSegmentsChange(withMarks(segments, changes))
    setUndoStack((u) => [...u.slice(-49), { before }])
    select([])
    setToast({ text, undo: true })
  }
  const undo = () => {
    const last = undoStack[undoStack.length - 1]
    if (!last) return
    if (last.before) onSegmentsChange(withMarks(segments, last.before))
    else { onSegmentsChange(last.segments); onSoundTracksChange(last.soundTracks); onVfxTracksChange(last.vfxTracks) }
    setUndoStack((u) => u.slice(0, -1))
    select([])
    setToast({ text: 'Annulé' })
  }
  const allAre = (kind) => picked.length > 0 && picked.every((i) => segments[i]?._mark === kind)
  const mark = (kind) => {
    const off = allAre(kind)
    const n = picked.length
    apply(new Map(picked.map((i) => [i, { mark: off ? '' : kind }])),
      `${off ? 'Retiré : ' : `${KINDS[kind][0]} `}${kind === 'strong' ? plural(n, 'moment fort', 'moments forts') : plural(n, 'passage nu', 'passages nus')}`)
  }
  const focusLater = (id) => setTimeout(() => { const el = document.getElementById(id); if (el) { el.focus(); el.scrollIntoView?.({ block: 'nearest' }) } }, 30)
  const startNote = (at = picked[0]) => { setNote(segments[at]?._note || ''); setNoting(true); focusLater('dst-note') }
  // Une indication se pose sur le premier segment choisi, avec toute l'étendue si elle en couvre plusieurs.
  const saveNote = () => {
    const text = note.replace(/\s+/g, ' ').trim().slice(0, LIMITS.note)
    apply(new Map(picked.map((i) => [i, { note: text }])), text ? '✎ Indication ajoutée' : 'Indication retirée')
  }
  const convert = () => {
    const out = convertOldNotes(segments, soundTracks, vfxTracks)
    if (!out.count) return
    setUndoStack((u) => [...u.slice(-49), { segments, soundTracks, vfxTracks }])
    onSegmentsChange(out.segments); onSoundTracksChange(out.soundTracks); onVfxTracksChange(out.vfxTracks)
    select([])
    setToast({ text: `✎ ${plural(out.count, 'note transformée', 'notes transformées')}`, undo: true })
  }

  const close = () => { flush(); onClose() }
  const copy = (n) => {
    // Une voix sans nom ne serait pas transmise à Claude : le dire au lieu de l'ignorer.
    const unnamed = n === 1 ? voices.findIndex((v) => !v.name.trim()) : -1
    if (unnamed >= 0) {
      select([])
      setToast({ text: 'Donne un nom à chaque voix en couleur, ou retire-la' })
      focusLater(`dst-voice-${unnamed}`)
      return
    }
    flushSync(flush)
    const label = (n === 1 ? onCopyFormatting : onCopySounds)()
    if (label === false) return
    setDone((d) => [...new Set([...d, n])])
    select([])
    setToast({ text: `Prompt copié${typeof label === 'string' ? ` (${label})` : ''} : colle-le dans une nouvelle conversation` })
  }

  // ── Souris : un seul écouteur pour tout le texte ──
  const indexAt = (el) => { const r = el?.closest?.('[data-i]'); return r ? Number(r.dataset.i) : null }
  const onDown = (e) => {
    if (e.button) return
    const i = indexAt(e.target)
    if (i == null) return
    const act = e.target.closest('[data-act]')?.dataset.act
    if (act === 'note') return
    if (act === 'check' || e.metaKey || e.ctrlKey) { e.preventDefault(); toggle(i); return }
    if (e.shiftKey && lastRef.current != null) { e.preventDefault(); select([...sel, ...between(lastRef.current, i)], i); return }
    if (sel.size === 1 && sel.has(i)) { select([]); return }
    dragRef.current = { from: i, at: i, y: e.clientY }
    select([i], i)
  }
  const onTextClick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act
    const i = indexAt(e.target)
    if (act === 'check' && e.detail === 0) toggle(i) // clavier : Espace ou Entrée sur la case
    if (act === 'note') { select([i], i); startNote(i) }
  }
  // Pendant un glisser : suit la souris, et fait défiler près des bords.
  const dragTo = (x, y) => {
    const d = dragRef.current
    const i = indexAt(document.elementFromPoint(x, y))
    if (!d || i == null || i === d.at) return
    d.at = i
    setSel(new Set(between(d.from, i)))
    lastRef.current = i
  }
  const dragToRef = useRef(dragTo)
  useEffect(() => { dragToRef.current = dragTo })
  useEffect(() => {
    let mouse = null
    const move = (e) => { if (dragRef.current) { mouse = [e.clientX, e.clientY]; dragToRef.current(...mouse) } }
    const up = () => { dragRef.current = null; mouse = null }
    const timer = setInterval(() => {
      const box = scrollRef.current?.getBoundingClientRect()
      if (!dragRef.current || !mouse || !box) return
      const [x, y] = mouse
      const by = y < box.top + 40 ? -14 : y > box.bottom - 60 ? 14 : 0
      if (by) { scrollRef.current.scrollTop += by; dragToRef.current(x, Math.max(box.top + 5, Math.min(y, box.bottom - 5))) }
    }, 16)
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => { clearInterval(timer); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [])

  // ── Clavier : capté avant l'admin, dont les raccourcis ne doivent pas agir derrière cette fenêtre ──
  const onKey = (e) => {
    const typing = ['INPUT', 'TEXTAREA'].includes(e.target?.tagName)
    const key = e.key?.toLowerCase()
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation()
      if (seeing) setSeeing(false)
      else if (noting) setNoting(false)
      else if (sel.size) select([])
      else if (typing) e.target.blur()
      else close()
      return
    }
    if (typing) return
    if ((e.metaKey || e.ctrlKey) && (key === 'z' || key === 'y')) { e.preventDefault(); e.stopImmediatePropagation(); if (key === 'z' && !e.shiftKey) undo(); return }
    if ((e.metaKey || e.ctrlKey) && key === 'a') { e.preventDefault(); e.stopImmediatePropagation(); select(shown, shown[shown.length - 1]); return }
    if (e.key === 'Backspace' || e.key === 'Delete') { e.stopImmediatePropagation(); return }
    if (e.metaKey || e.ctrlKey || e.altKey || seeing || !picked.length || !'fni'.includes(key)) return
    e.preventDefault(); e.stopImmediatePropagation()
    if (key === 'f') mark('strong')
    if (key === 'n') mark('bare')
    if (key === 'i') startNote()
  }
  const keyRef = useRef(onKey)
  useEffect(() => { keyRef.current = onKey })
  useEffect(() => {
    const run = (e) => keyRef.current(e)
    window.addEventListener('keydown', run, true)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    rootRef.current?.focus({ preventScroll: true })
    return () => { window.removeEventListener('keydown', run, true); document.body.style.overflow = overflow }
  }, [])

  // ── Affichage ──
  const chapterRows = (i) => { const out = []; for (let j = i + 1; j < segments.length && segments[j]?.isChapter !== true; j++) if (isMarkable(segments[j])) out.push(j); return out }
  const tone = (i) => (i < 0 || i >= segments.length || !isMarkable(segments[i]) ? null : sel.has(i) ? 'sel' : segments[i]._mark || null)
  const shownSet = filter ? new Set(shown) : null
  const nextStep = done.includes(1) ? 2 : 1
  const canClear = picked.some((i) => segments[i]?._mark || segments[i]?._note)
  const summary = seeing ? directionSummary(normalizeDirection(dir), segments) : []
  const filters = [['strong', '★', AMBER, marks.strong.length, 'Ne voir que les moments forts'], ['bare', '○', '#8db4e6', marks.bare.length, 'Ne voir que les passages nus'], ['note', '✎', GREEN, noteCount, 'Ne voir que les indications']]
    .filter(([k, , , n]) => n || filter === k)

  const fieldHead = (k, label, forId) => (
    <div style={{ display: 'flex', alignItems: 'center', height: '26px', marginBottom: '2px' }}>
      <label htmlFor={forId} style={{ flex: 1, fontWeight: 600, fontSize: '13.5px' }}>{label}</label>
      <button type="button" className="ghost x" aria-label={`Retirer ${label}`} onClick={() => { setOpen({ ...open, [k]: false }); put({ [k]: k === 'voices' ? [] : '' }) }}>✕</button>
    </div>
  )

  return createPortal(
    <div className="dst" ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Direction artistique" style={{ outline: 'none' }}>
      <style>{CSS}</style>
      <aside aria-label="Réglages" style={{ flex: 'none', width: '396px', display: 'flex', flexDirection: 'column', background: '#151619' }}>
        <div className="scr" style={{ flex: 1, minHeight: 0, padding: '24px 24px 18px' }}>
          <header style={{ display: 'flex', alignItems: 'center', height: '30px', marginBottom: '16px' }}>
            <h1 style={{ margin: 0, flex: 1, fontSize: '18px', fontWeight: 700, color: '#ececef' }}>Direction artistique</h1>
            {preset !== PRESETS[0] && <button type="button" className="ghost" onClick={() => put({ settings: {} })} title="Remettre les réglages sur Auto">↺ Tout sur Auto</button>}
          </header>

          <div role="group" aria-label="Style" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            {PRESETS.map((p, i) => (
              <button key={p[0]} type="button" className="tile" aria-pressed={preset === p} onClick={() => put({ settings: { ...p[2] } })}
                title={i ? SETTINGS.map(([k, l, o]) => `${l} : ${o.find(([v]) => v === p[2][k])[1].toLowerCase()}`).join(' · ') : 'Rien n\'est imposé'}
                style={i ? undefined : { gridColumn: '1 / -1' }}>
                <span style={{ display: 'block', fontSize: '14px', fontWeight: 600 }}>{p[0]}</span>
                <span style={{ display: 'block', color: '#a0a3ab', fontSize: '12px', whiteSpace: 'nowrap' }}>{p[1]}</span>
              </button>
            ))}
          </div>

          <div style={{ marginTop: '22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {SETTINGS.map(([k, label, options]) => {
              const cur = options.find(([v]) => v === settings[k])
              return (
                <div key={k}>
                  <div style={{ display: 'flex', alignItems: 'baseline', height: '20px', marginBottom: '6px' }}>
                    <span style={{ flex: 1, fontWeight: 600, fontSize: '13.5px' }}>{label}</span>
                    <span style={{ color: '#a0a3ab', fontSize: '12.5px' }}>{cur ? cur[2] : 'Auto'}</span>
                  </div>
                  <div role="group" aria-label={label} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px', padding: '3px', borderRadius: '9px', background: '#0e0f11' }}>
                    {options.map(([v, name, hint]) => {
                      const on = settings[k] === v
                      return (
                        <button key={v} type="button" className="opt" aria-pressed={on} title={on ? 'Cliquer pour revenir sur Auto' : hint}
                          onClick={() => put({ settings: { ...settings, [k]: on ? undefined : v } })}>{name}</button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          <div style={{ marginTop: '22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {['vision', 'never', 'thread'].filter((k) => open[k]).map((k) => {
              const Tag = k === 'vision' ? 'textarea' : 'input'
              return (
                <div key={k} className="inn">
                  {fieldHead(k, FIELDS[k][0], `dst-${k}`)}
                  <Tag id={`dst-${k}`} className="field" value={dir[k] || ''} maxLength={LIMITS[k]} rows={k === 'vision' ? 3 : undefined} placeholder={FIELDS[k][1]}
                    onChange={(e) => put({ [k]: e.target.value })} />
                </div>
              )
            })}
            {open.voices && (
              <div className="inn">
                {fieldHead('voices', 'Voix en couleur')}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '6px' }}>
                  {voices.map((v, i) => {
                    const set = (patch) => put({ voices: voices.map((w, j) => (j === i ? { ...w, ...patch } : w)) })
                    return (
                      <span key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '38px', padding: '0 4px 0 10px', borderRadius: '9px', background: '#0e0f11', border: '1px solid #303238' }}>
                        <input type="color" value={v.color} onChange={(e) => set({ color: e.target.value })} aria-label={`Couleur de ${v.name || 'ce personnage'}`} style={{ flex: 'none', width: '20px', height: '22px', padding: 0, border: 0, background: 'transparent' }} />
                        <input id={`dst-voice-${i}`} value={v.name} maxLength={LIMITS.name} onChange={(e) => set({ name: e.target.value })} aria-label="Nom du personnage" placeholder="Nom" style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', color: v.color, font: 'inherit', fontWeight: 600 }} />
                        <button type="button" className="ghost x" aria-label={`Retirer ${v.name || 'ce personnage'}`} onClick={() => put({ voices: voices.filter((_, j) => j !== i) })}>✕</button>
                      </span>
                    )
                  })}
                  {voices.length < 12 && (
                    <button type="button" className="add" style={{ height: '38px', borderRadius: '9px', border: '1px dashed #3b3e45', background: 'transparent' }}
                      onClick={() => { put({ voices: [...voices, { name: '', color: VOICE_COLORS[voices.length % VOICE_COLORS.length] }] }); focusLater(`dst-voice-${voices.length}`) }}>+ Personnage</button>
                  )}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {ADDS.filter(([k]) => !open[k]).map(([k, label, tip]) => (
                <button key={k} type="button" className="add" title={tip} onClick={() => {
                  setOpen({ ...open, [k]: true })
                  if (k === 'voices') put({ voices: [{ name: '', color: VOICE_COLORS[0] }, { name: '', color: VOICE_COLORS[1] }] })
                  focusLater(k === 'voices' ? 'dst-voice-0' : `dst-${k}`)
                }}>+ {label}</button>
              ))}
            </div>
          </div>
        </div>

        <footer style={{ flex: 'none', padding: '14px 24px 20px', borderTop: '1px solid #222429' }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '9px', fontSize: '13px' }}>
            <span style={{ flex: 1, color: '#a0a3ab' }}>Copier le prompt</span>
            <button type="button" className="ghost" style={{ fontSize: '13px', color: '#c6c9d0' }} onClick={() => setSeeing(true)}>Vérifier avant</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {[[1, 'Mise en forme'], [2, 'Sons']].map(([n, label]) => (
              <button key={n} type="button" className={`step${nextStep === n ? ' next' : ''}`} onClick={() => copy(n)}>{done.includes(n) ? '✓' : `${n}.`} {label}</button>
            ))}
          </div>
        </footer>
      </aside>

      <main aria-label="Texte" style={{ flex: 1, minWidth: 0, position: 'relative', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: '6px', height: '62px', padding: '0 20px 0 28px' }}>
          <span style={{ flex: 1, color: '#a0a3ab', fontSize: '13px' }}>{sel.size ? '' : 'Clique ou glisse sur le texte pour donner une indication.'}</span>
          {filters.map(([k, icon, ink, n, tip]) => (
            <button key={k} type="button" className="ghost" aria-pressed={filter === k} title={tip} style={{ height: '32px', fontSize: '13px', fontWeight: 600, ...(filter === k ? { background: '#26282e', color: '#fff' } : {}) }}
              onClick={() => { setFilter(filter === k ? '' : k); select([]) }}><span style={{ color: ink }}>{icon}</span> {n}</button>
          ))}
          <button type="button" className="ghost" style={{ height: '32px', fontSize: '13px', marginLeft: '6px' }} onClick={close} title="Fermer (Échap)">✕ Fermer</button>
        </div>
        <div className="scr" ref={scrollRef} style={{ flex: 1, minHeight: 0, padding: '0 28px 130px' }}>
          <div className={`text${sel.size ? ' has' : ''}`} onMouseDown={onDown} onClick={onTextClick}>
            {oldNotes > 0 && !filter && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '0 0 6px', padding: '10px 10px 10px 16px', borderRadius: '10px', background: '#1b2b25', color: '#cfeede', fontSize: '13.5px' }}>
                <span style={{ flex: 1 }}>{plural(oldNotes, 'note *…* est', 'notes *…* sont')} encore dans ton texte : le lecteur {oldNotes > 1 ? 'les' : 'la'} verrait.</span>
                <button type="button" onClick={convert} style={{ height: '34px', padding: '0 14px', borderRadius: '8px', background: GREEN, color: '#0f2119', fontWeight: 700, fontSize: '13px' }}>En faire {oldNotes > 1 ? 'des indications' : 'une indication'}</button>
              </div>
            )}
            {segments.map((seg, i) => {
              if (seg?.isChapter === true) {
                return !filter && (
                  <div key={seg.id || i} className="chap">
                    <h2>{texts[i]}</h2>
                    <button type="button" className="ghost all" onClick={() => { const l = chapterRows(i); select(l, l[l.length - 1]) }}>Tout le chapitre</button>
                  </div>
                )
              }
              if (!isMarkable(seg)) {
                if (filter || (seg?.pause == null && !seg?.gameMode?.type)) return null
                return <div key={seg.id || i} className="thin">{seg.pause != null ? `⏸ Pause ${String(seg.pause / 1000).replace('.', ',')} s` : `🎮 ${gameLine(seg.gameMode).split(' — ')[0]}`}</div>
              }
              if (shownSet && !shownSet.has(i)) return null
              const t = tone(i)
              return <Row key={seg?.id || i} i={i} text={texts[i]} mark={seg?._mark} note={seg?._note} selected={sel.has(i)} up={!!t && tone(i - 1) === t} down={!!t && tone(i + 1) === t} />
            })}
            {filter && !shown.length && <p style={{ margin: '90px 0', textAlign: 'center', color: '#a0a3ab' }}>Aucun passage de ce type.</p>}
          </div>
        </div>

        {picked.length > 0 && (
          <div className="float" role="toolbar" aria-label="Passages sélectionnés" style={{ width: 'max-content', borderRadius: '14px', background: '#26282e', padding: '6px' }}>
            {noting && (
              <div className="inn" style={{ padding: '8px 8px 10px' }}>
                <label htmlFor="dst-note" style={{ display: 'block', fontWeight: 600, fontSize: '13.5px', marginBottom: '7px' }}>Que doit-il se passer ici ?</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input id="dst-note" className="field" value={note} maxLength={LIMITS.note} placeholder="Son d'une vibration de téléphone" onChange={(e) => setNote(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveNote() } }} style={{ flex: 1, minWidth: 0, background: '#17181b', borderColor: '#44474f' }} />
                  <button type="button" onClick={saveNote} style={{ padding: '0 16px', borderRadius: '9px', background: GREEN, color: '#0f2119', fontWeight: 700, fontSize: '13.5px' }}>{note.trim() || !picked.some((i) => segments[i]?._note) ? 'Ajouter' : 'Retirer'}</button>
                </div>
                <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                  {IDEAS.map((label) => <button key={label} type="button" className="act" style={{ height: '30px', padding: '0 10px', borderRadius: '999px', background: '#30333a', color: '#d5d7dc', fontSize: '12.5px', fontWeight: 400 }} onClick={() => { setNote(`${label} : `); focusLater('dst-note') }}>{label}</button>)}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
              <span style={{ padding: '0 14px 0 12px', fontSize: '13.5px', fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{plural(picked.length, 'segment', 'segments')}</span>
              {Object.entries(KINDS).map(([k, [icon, ink, label]]) => (
                <button key={k} type="button" className="act" aria-pressed={allAre(k)} title={`${label} (${k === 'strong' ? 'F' : 'N'})`} onClick={() => mark(k)}><span style={{ color: ink }}>{icon}</span>&nbsp; {label}</button>
              ))}
              <button type="button" className="act" aria-pressed={noting} title="Dire ce qui doit se passer ici (I)" onClick={() => (noting ? setNoting(false) : startNote())}><span style={{ color: GREEN }}>✎</span>&nbsp; Indication</button>
              {canClear && <button type="button" className="act" style={{ fontWeight: 400, color: '#c6c9d0' }} onClick={() => apply(new Map(picked.map((i) => [i, { mark: '', note: '' }])), 'Effacé')}>Effacer</button>}
              <button type="button" className="act" aria-label="Désélectionner" title="Désélectionner (Échap)" style={{ width: '40px', padding: 0, color: '#a0a3ab' }} onClick={() => select([])}>✕</button>
            </div>
          </div>
        )}
        {toast && !picked.length && (
          <div className="float" role="status" style={{ display: 'flex', alignItems: 'center', gap: '14px', height: '44px', padding: toast.undo ? '0 8px 0 16px' : '0 16px', borderRadius: '12px', background: '#ececef', color: '#17181b', fontSize: '13.5px', fontWeight: 600, whiteSpace: 'nowrap' }}>
            {toast.text}
            {toast.undo && <button type="button" onClick={undo} style={{ height: '32px', padding: '0 10px', borderRadius: '8px', background: 'transparent', color: '#7a4b00', fontWeight: 700, fontSize: '13.5px' }}>Annuler</button>}
          </div>
        )}
      </main>

      {seeing && (
        <div onClick={() => setSeeing(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(6,7,9,.66)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '30px' }}>
          <div role="dialog" aria-modal="true" aria-label="Ce que Claude lira de toi" onClick={(e) => e.stopPropagation()} className="scr inn" style={{ width: '560px', maxHeight: '80vh', padding: '24px 26px', borderRadius: '16px', background: '#1b1c20', boxShadow: '0 30px 80px rgba(0,0,0,.6)' }}>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: '12px' }}>
              <h2 style={{ margin: 0, flex: 1, fontSize: '17px', color: '#ececef' }}>Ce que Claude lira de toi</h2>
              <button type="button" className="ghost" aria-label="Fermer" onClick={() => setSeeing(false)}>✕</button>
            </div>
            {!summary.length && <p style={{ margin: 0, color: '#c6c9d0' }}>Rien de plus que ton texte : Claude décide de tout.</p>}
            {summary.map(([k, v], i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '132px 1fr', gap: '14px', padding: '9px 0', borderTop: '1px solid #2a2c31', fontSize: '13.5px' }}><span style={{ color: '#a0a3ab' }}>{k}</span><span style={{ overflowWrap: 'anywhere' }}>{v}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}

// Carte de l'admin : où en est la direction, et le bouton pour l'ouvrir.
export function DirectionCard({ direction, segments, onOpen }) {
  const { strong, bare, notes } = readMarks(segments)
  const preset = presetOf(direction?.settings)
  const parts = [
    preset ? preset[0] : 'Réglages personnels',
    strong.length && `★ ${strong.length}`, bare.length && `○ ${bare.length}`, notes.length && `✎ ${notes.length}`,
    countOldNotes(segments) && `${plural(countOldNotes(segments), 'note *…* à transformer', 'notes *…* à transformer')}`,
  ].filter(Boolean)
  return (
    <section aria-label="Direction artistique" style={{ marginTop: '2rem', paddingTop: '2rem', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
      <button type="button" onClick={onOpen} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '1rem', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid rgba(240,184,96,0.35)', background: 'rgba(240,184,96,0.06)', color: 'inherit', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: '1rem', fontWeight: 600, color: 'rgba(255,255,255,0.9)' }}>Direction artistique</span>
          <span style={{ display: 'block', marginTop: '0.2rem', fontSize: '0.8125rem', color: 'rgba(255,255,255,0.6)' }}>{parts.join(' · ')}</span>
        </span>
        <span style={{ flex: 'none', padding: '0.55rem 1rem', borderRadius: '8px', background: AMBER, color: '#2b1d05', fontSize: '0.875rem', fontWeight: 700 }}>Ouvrir</span>
      </button>
    </section>
  )
}
