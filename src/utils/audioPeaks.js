// Forme d'onde d'un fichier son (étape 2a, 13/12/2026), sans React.
// Même calcul que WaveformTrimmer : le PIC de chaque tranche, sur tous les canaux,
// dans l'échelle réelle -1..1 (1 = seuil de saturation).

export function computePeaks(channels, n = 600) {
  const length = channels[0]?.length || 0
  const peaks = new Float32Array(n)
  let max = 0
  if (!length) return { peaks, max }
  const step = Math.max(1, Math.floor(length / n))
  for (let i = 0; i < n; i++) {
    let peak = 0
    const start = i * step
    const end = Math.min(start + step, length)
    for (let j = start; j < end; j++) {
      for (let c = 0; c < channels.length; c++) {
        const v = Math.abs(channels[c][j] || 0)
        if (v > peak) peak = v
      }
    }
    peaks[i] = peak
    if (peak > max) max = peak
  }
  return { peaks, max }
}

export const dbToLinear = (db) => (db ? Math.pow(10, db / 20) : 1)

// Normaliser : le gain (dB) qui amène le pic juste sous 0 dB, avec 0,3 dB de marge,
// borné à ±10 dB et arrondi au dixième (même règle que WaveformTrimmer).
export function normalizeGainDb(maxPeak) {
  if (!maxPeak || maxPeak <= 0) return null
  const target = -20 * Math.log10(maxPeak) - 0.3
  return Math.round(Math.max(-10, Math.min(10, target)) * 10) / 10
}

// Source jouable d'un son : en ligne d'abord ; sinon le disque via le serveur local.
export function soundSource(sound) {
  if (!sound) return null
  if (sound.url) return sound.url
  if (sound.localPath) return `/api/preview-sound?path=${encodeURIComponent(sound.localPath)}`
  return null
}
