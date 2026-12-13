// Inspecteur de segment (étape 2a, 13/12/2026) : ce qui s'attache à un segment,
// calculé une fois, sans React. Testé dans segmentInspector.test.js.
import { rowIndexOf } from './timelineRows.js'
import { isMusic } from './musicZone.js'

// Segments couverts par un bloc (son ou effet) : [début, fin] en index (0 = premier segment).
// Fin introuvable → le bloc ne couvre que son début (même règle que la timeline).
export function blockSpan(segIndexMap, segments, block) {
  const from = rowIndexOf(segIndexMap, segments, block.startSegmentId)
  if (from < 0) return null
  const end = rowIndexOf(segIndexMap, segments, block.endSegmentId)
  return { from, to: end >= from ? end : from }
}

// Sons d'un segment : d'abord les sons (par début puis colonne), puis la musique.
export function soundsOnSegment(segIndexMap, segments, soundTracks, index) {
  const here = []
  ;(soundTracks || []).forEach((track) => {
    const span = blockSpan(segIndexMap, segments, track)
    if (span && span.from <= index && index <= span.to) here.push({ track, ...span })
  })
  const byStart = (a, b) => a.from - b.from || (a.track.column ?? 0) - (b.track.column ?? 0)
  return {
    sounds: here.filter((e) => !isMusic(e.track)).sort(byStart),
    music: here.filter((e) => isMusic(e.track)).sort(byStart),
  }
}

// Effets visuels d'un segment.
export function vfxOnSegment(segIndexMap, segments, vfxTracks, index) {
  const here = []
  ;(vfxTracks || []).forEach((vfx) => {
    const span = blockSpan(segIndexMap, segments, vfx)
    if (span && span.from <= index && index <= span.to) here.push({ vfx, ...span })
  })
  return here.sort((a, b) => a.from - b.from)
}

// Ligne de résumé d'un son replié : « §38–40 · 80 % · ⟳ · muet · ⏱ 300 ms ».
export function soundSummary(track, from, to) {
  const span = from === to ? `§${from + 1}` : `§${from + 1}–${to + 1}`
  const parts = [span, `${Math.round((track.volume ?? 0.5) * 100)} %`]
  if (track.loop) parts.push('⟳')
  if (track.muted) parts.push('muet')
  if (track.delay > 0) parts.push(`⏱ ${track.delay} ms`)
  return parts.join(' · ')
}

// Un bloc dont le son reste à trouver (« fantôme » posé par l'import d'orchestration).
export const isGhostTrack = (track) => track?.broken === true
