// Niveaux d'affichage des ambiances (étape 7, 08/12/2026, décision de Pierre) : toutes SOUS
// le menu des réglages (.rs-menu, 7999 ; bouton 8000), qu'elles teintaient au-dessus de
// 9000 (mesuré dans le vrai lecteur : brouillard 99,7 % du menu, feu 98,9 %), mais toujours
// au-dessus du texte qu'elles couvrent. Même ordre qu'avant entre elles (le soleil le plus
// bas, brouillard et machine les plus hauts).
// Inchangés : l'eau du sous-marin (calque sans niveau, sous le texte), le flash plein
// écran d'un segment (9600, retiré avec « Moins d'effets »), le cadre ?vfx-debug (9690+).
export const VFX_LEVELS = {
  sun: 7000,
  underwater: 7100,
  snow: 7200,
  rain: 7300,
  fire: 7400,
  fog: 7500,
  machine: 7500,
}
