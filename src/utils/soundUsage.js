// Quels sons chaque histoire publiée utilise (repris du sélecteur de sons, étape 2e).
// { soundId → ['Titre histoire 1', …] }, chargé une fois par session.
let pending = null
export function loadSoundUsage() {
  if (!pending) pending = load().catch(() => { pending = null; return {} })
  return pending
}
async function load() {
  const indexRes = await fetch('/stories/index.json')
  if (!indexRes.ok) return {}
  const stories = await indexRes.json()
  const usage = {}
  await Promise.all(stories.map(async (story) => {
    try {
      const res = await fetch(`/stories/${story.id}.json`)
      if (!res.ok) return
      const data = await res.json()
      const ids = new Set()
      const scan = (d) => {
        ;(d.sounds || []).forEach((s) => s.id && ids.add(s.id))
        ;(d.soundTracks || []).forEach((t) => t.soundId && ids.add(t.soundId))
        ;(d.segments || []).forEach((seg) => (seg.audioEvents || []).forEach((ev) => ev.soundId && ids.add(ev.soundId)))
      }
      scan(data)
      ;(data.parts || []).forEach(scan)
      ids.forEach((id) => { (usage[id] = usage[id] || []).push(story.title || story.id) })
    } catch { /* histoire inaccessible */ }
  }))
  return usage
}
