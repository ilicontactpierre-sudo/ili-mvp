import { describe, it, expect } from 'vitest'
import { computePeaks, normalizeGainDb, dbToLinear, soundSource } from './audioPeaks.js'

describe('forme d\'onde du fichier', () => {
  it('le pic de chaque tranche, sur tous les canaux', () => {
    const left = Float32Array.from([0.1, -0.5, 0.2, 0.05])
    const right = Float32Array.from([0.0, 0.1, -0.9, 0.3])
    const { peaks, max } = computePeaks([left, right], 2)
    expect(Array.from(peaks).map((v) => Math.round(v * 10) / 10)).toEqual([0.5, 0.9])
    expect(Math.round(max * 10) / 10).toBe(0.9)
  })
  it('normaliser : pic juste sous 0 dB (0,3 dB de marge), borné à ±10 dB', () => {
    expect(normalizeGainDb(0.5)).toBe(5.7)
    expect(normalizeGainDb(1)).toBe(-0.3)
    expect(normalizeGainDb(0.001)).toBe(10)
    expect(normalizeGainDb(0)).toBeNull()
  })
  it('gain en dB → multiplicateur', () => {
    expect(dbToLinear(0)).toBe(1)
    expect(Math.round(dbToLinear(-6) * 100) / 100).toBe(0.5)
  })
  it('source : en ligne d\'abord, sinon le disque via le serveur local', () => {
    expect(soundSource({ url: 'https://x/a.mp3', localPath: '/V/a.wav' })).toBe('https://x/a.mp3')
    expect(soundSource({ localPath: '/V/a b.wav' })).toBe('/api/preview-sound?path=%2FV%2Fa%20b.wav')
    expect(soundSource({})).toBeNull()
  })
})
