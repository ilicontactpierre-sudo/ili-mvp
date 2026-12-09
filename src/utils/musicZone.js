// Zone Musique de la timeline de l'admin (chantier Musique et Bruitages, étape 6, 09/12/2026).
//
// Décisions de Pierre (08-09/12) :
// - l'étiquette d'un bloc (`category: "music"`, sinon bruitage) est ce que lit le lecteur ;
//   la timeline la MONTRE par des zones : les 7 colonnes de bruitages restent où elles sont,
//   la zone Musique vient à leur droite, juste avant les VFX (maquette, option B) ;
// - glisser un bloc d'une zone à l'autre change son étiquette ; sa couleur reste celle de
//   son volume ;
// - il y a toujours une colonne de musique libre au bout de la zone : dès qu'on la remplit,
//   une nouvelle apparaît (rien à régler ni à enregistrer).
//
// Dans le fichier, `column` reste le numéro de colonne DANS SA ZONE (0 à 6 pour les
// bruitages, 0, 1, 2… pour la musique) : les histoires existantes ne changent pas.
// À l'écran, une « colonne affichée » numérote tout d'un bloc : bruitages 0 à 6, puis musique.
import { COLUMN_COUNT, COLUMN_WIDTH, VFX_COLUMN_COUNT, VFX_COLUMN_WIDTH } from '../components/admin/constants.js'

export const SFX_COLUMNS = COLUMN_COUNT

export const isMusic = (track) => Boolean(track) && track.category === 'music'

// Nombre de colonnes de musique à afficher : la dernière occupée + une libre (1 s'il n'y en a aucune).
export function musicColumnCount(tracks) {
  let max = -1
  for (const t of tracks || []) {
    if (isMusic(t) && Number.isInteger(t.column) && t.column >= 0 && t.column > max) max = t.column
  }
  return max + 2
}

// Colonne affichée d'un bloc.
export function displayColumn(track, sfxColumns = SFX_COLUMNS) {
  return isMusic(track) ? sfxColumns + track.column : track.column
}

// Zone et colonne (dans la zone) d'une colonne affichée.
export function fromDisplayColumn(display, sfxColumns = SFX_COLUMNS) {
  return display >= sfxColumns
    ? { music: true, column: display - sfxColumns }
    : { music: false, column: display }
}

// Le bloc posé sur une colonne affichée : colonne et étiquette mises à jour. Un bloc qui
// rejoint les bruitages perd son étiquette (pas de `category` du tout dans le fichier).
export function placeAtDisplayColumn(track, display, sfxColumns = SFX_COLUMNS) {
  const { music, column } = fromDisplayColumn(display, sfxColumns)
  const { category, ...rest } = track
  void category
  return music ? { ...rest, column, category: 'music' } : { ...rest, column }
}

// Colonnes affichées d'une zone, dans l'ordre (pour chercher une place libre).
export function zoneDisplayColumns(display, musicColumns, sfxColumns = SFX_COLUMNS) {
  const out = []
  if (display >= sfxColumns) for (let i = 0; i < musicColumns; i++) out.push(sfxColumns + i)
  else for (let i = 0; i < sfxColumns; i++) out.push(i)
  return out
}

// Largeurs de la timeline (étape 6 bis, 09/12/2026, validé par Pierre).
// La partie son prend exactement la largeur de ses colonnes (bruitages + musique + VFX) :
// les VFX ne sont plus jamais coupés. Le texte prend le reste, sans descendre sous
// TEXT_MIN_WIDTH ; s'il manque de la place, la timeline défile de gauche à droite.
// Si Pierre a tiré le séparateur, le texte garde sa part, dans la limite de la place.
export const TEXT_MIN_WIDTH = 260
export const DIVIDER_WIDTH = 6
export const ROW_LEFT_BORDER = 3 // liseré gauche de chaque ligne (chapitre, leader, ou transparent)
export const VFX_ZONE_WIDTH = VFX_COLUMN_COUNT * VFX_COLUMN_WIDTH + 2 // + bordure gauche

export function timelineLayout({ rowsWidth = 0, musicColumns = 1, userPercent = null } = {}) {
  const soundZoneWidth = (SFX_COLUMNS + musicColumns) * COLUMN_WIDTH + VFX_ZONE_WIDTH
  const boardMinWidth = ROW_LEFT_BORDER + TEXT_MIN_WIDTH + DIVIDER_WIDTH + soundZoneWidth
  const room = rowsWidth - ROW_LEFT_BORDER - DIVIDER_WIDTH - soundZoneWidth
  const wanted = userPercent == null ? room : Math.floor((userPercent / 100) * rowsWidth)
  const textWidth = Math.max(TEXT_MIN_WIDTH, Math.min(room, wanted))
  return { soundZoneWidth, boardMinWidth, textWidth }
}
