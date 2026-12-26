// Importer dans une histoire qui a déjà des sons (étape 3f, 27/12/2026). Le prompt de l'histoire
// entière ne dit pas à Claude ce qui est déjà posé : garder les deux ferait jouer deux bandes-son.
const idOf = (seg, i) => seg?.id || seg?._id || `seg_${i}`

// Sons gardés quand on remplace : ceux du réglage du volume, avant l'histoire (et sa pause).
export function introTracks(segments, tracks) {
  let end = -1
  segments.forEach((s, i) => { if (s?.gameMode?.type === 'sound_check') end = i })
  if (end < 0) return []
  while (segments[end + 1]?.pause != null) end++
  const intro = new Set(segments.slice(0, end + 1).map(idOf))
  return tracks.filter((t) => intro.has(t.startSegmentId) && (!t.endSegmentId || intro.has(t.endSegmentId)))
}

// La réponse couvre-t-elle l'histoire, ou seulement un morceau ? Un morceau ne remplace pas
// d'office : il effacerait les sons des autres tranches.
export function coversStory(blocks, count) {
  const starts = blocks.map((b) => Number(b.startSegment)).filter(Number.isFinite)
  const ends = blocks.map((b) => Number(b.endSegment)).filter(Number.isFinite)
  return starts.length > 0 && count > 0 && (Math.max(...ends) - Math.min(...starts) + 1) / count >= 0.7
}
