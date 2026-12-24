// Musique à composer (étape 3b, 24/12/2026) : la bibliothèque contient des bruitages, pas la musique
// d'une histoire. Une musique demandée par Claude n'y est donc plus cherchée : son bloc attend,
// grisé et muet, avec le prompt Suno dans « Changer le son ».
export const COMPOSE_ID = 'musique-a-composer'
export const COMPOSE_SOUND = { id: COMPOSE_ID, label: 'À composer' }
export const isToCompose = (track) => track?.soundId === COMPOSE_ID
export const isMusicBlock = (block) => (block?.layer || block?.type) === 'music' || (!block?.layer && block?.type === 'musique')
