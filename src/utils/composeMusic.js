// Musique à composer (étape 3b, 24/12/2026) : la bibliothèque contient des bruitages, pas la musique
// d'une histoire. Une musique demandée par Claude n'y est donc plus cherchée : son bloc attend,
// grisé et muet, avec le prompt Suno dans « Changer le son ».
export const COMPOSE_ID = 'musique-a-composer'
export const COMPOSE_SOUND = { id: COMPOSE_ID, label: 'À composer' }
export const isToCompose = (track) => track?.soundId === COMPOSE_ID
export const isMusicBlock = (block) => (block?.layer || block?.type) === 'music' || (!block?.layer && block?.type === 'musique')

// Son à créer (étape 3k, 27/12/2026) : la banque n'a rien de juste. Plutôt qu'un à-peu-près, le bloc
// attend, avec sa fiche, le prompt ElevenLabs et la recherche YouTube.
export const CREATE_ID = 'son-a-creer'
export const CREATE_SOUND = { id: CREATE_ID, label: 'À créer' }
export const isToCreate = (track) => track?.soundId === CREATE_ID
// Nom affiché tant que le bloc attend : « ♪ À composer », « ✦ À créer », ou null.
export const waitingLabel = (track) => (isToCompose(track) ? '♪ À composer' : isToCreate(track) ? '✦ À créer' : null)

// Musique jouée dans la scène (un trio dans la salle, une chanson à la radio) : la banque n'a que des
// bruitages. À créer aussi, mais avec Suno ; le bloc reste un bruitage, dans la scène.
const PLAYED = /\b(jazz|orchestra|quartet|trio|band|song|ballad|waltz|tango|swing|music|melody|lullaby|anthem|piano|accordion|violin|guitar)\b/i
const NOT_PLAYED = /\b(no|without) music\b/gi
export const isPlayedMusic = (search, keyword) => PLAYED.test([].concat(search || [], keyword || '').join(' ').replace(NOT_PLAYED, ''))
