// Ambiances actives à un segment donné (étape 1 du chantier des effets, 30/11/2026).
//
// Même règle qu'avant dans StoryReader : un bloc d'effet couvre ses segments de
// `startSegmentId` à `endSegmentId` (repérés par `id` ou `_id`) ; si la fin est
// introuvable, le bloc ne couvre que son début. Comportement d'origine gardé tel
// quel : si le début est introuvable mais la fin trouvée, le bloc couvre tout depuis
// le premier segment jusqu'à sa fin ; si les deux sont introuvables, il ne couvre rien.
//
// La fonction renvoie TOUTES les ambiances actives, dans l'ordre du fichier. Le lecteur
// n'en joue toujours qu'une (la première, comme avant) : jouer deux ambiances en même
// temps est une décision encore ouverte (l'admin propose deux colonnes).
export const AMBIANCE_TYPES = ['fog', 'fire', 'rain', 'snow', 'underwater', 'sun', 'machine']   // machine : étape 5 bis

export function trackCovers(segments, track, index) {
  const si = segments.findIndex(s => s.id === track.startSegmentId || s._id === track.startSegmentId)
  const ei = segments.findIndex(s => s.id === track.endSegmentId   || s._id === track.endSegmentId)
  const te = ei !== -1 ? ei : si
  return si <= index && index <= te
}

export function getActiveAmbiances(storyData, index) {
  if (!storyData?.vfxTracks) return []
  const segs = storyData.segments || []
  return storyData.vfxTracks.filter(t => AMBIANCE_TYPES.includes(t.type) && trackCovers(segs, t, index))
}
