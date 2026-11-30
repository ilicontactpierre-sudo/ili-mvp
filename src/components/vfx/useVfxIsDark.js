// Thème vu par les ambiances (étape 0, 30/11/2026) : recopié tel quel de l'ancien
// VfxOverlay.jsx. Connu et laissé en l'état pour l'instant : au chargement, seul
// `isDark` est lu (un thème Toutdoux enregistré est donc pris pour un thème sombre
// jusqu'au premier changement de thème). À unifier avec utils/theme.js plus tard.
import { useEffect, useState } from 'react'

export function getIsDark() {
  try {
    return JSON.parse(localStorage.getItem('ili_theme') || '{}').isDark !== false
  } catch { return true }
}

// Thème annoncé par l'événement 'ili:settings' (type 'theme').
export function isDarkFromSettings(detail) {
  const { isDark: dark, isToutdoux, isSynthwave } = detail ?? {}
  return isSynthwave ? true : isToutdoux ? false : (dark ?? getIsDark())
}

export function useVfxIsDark() {
  const [isDark, setIsDark] = useState(getIsDark)
  useEffect(() => {
    const handler = (e) => {
      if (e.detail?.type === 'theme') setIsDark(isDarkFromSettings(e.detail))
    }
    window.addEventListener('ili:settings', handler)
    return () => window.removeEventListener('ili:settings', handler)
  }, [])
  return isDark
}
