// Message de connexion de l'admin selon la réponse du serveur (08/12/2026).
// Avant, tout refus affichait « Mot de passe incorrect », même quand le serveur ne
// répondait pas (admin lancé par `npm run checkpoint`, qui ne démarre pas le serveur
// local de l'API : réponse 502). Mesuré en local : 401 mauvais mot de passe, 502 serveur
// local éteint ; en ligne, le pare-feu Vercel répond 429 au-delà de 60 essais par minute.
export function loginErrorMessage(status) {
  if (status === 401) return 'Mot de passe incorrect'
  if (status === 429) return 'Trop d’essais : attends une minute, puis réessaie'
  return `Serveur injoignable (réponse ${status}). En local, lance « npm run dev ».`
}
