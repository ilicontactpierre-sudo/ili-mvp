import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import SoundInspector from './SoundInspector.jsx'

const noop = () => {}
const segments = [
  { id: 'a', text: 'Il y a des matins heureux à Brooklyn.' },
  { id: 'b', text: 'Les paupières en bernes, Rim sonde son lit.' },
  { id: 'c', text: '', gameMode: 'digicode' },
]
const tracks = [
  { id: 'amb', soundId: 'birds', startSegmentId: 'a', endSegmentId: 'c', column: 0, volume: 0.15, loop: true },
  { id: 'respi', soundId: 'respi', startSegmentId: 'b', endSegmentId: 'b', column: 4, volume: 0.8, trimStart: 0, trimEnd: 4824, delay: 300 },
  { id: 'tv', soundId: 'tv', startSegmentId: 'b', endSegmentId: 'b', column: 5, volume: 0.7, broken: true, _orchestrationKeyword: 'tv' },
  { id: 'perdu', soundId: 'perdu', startSegmentId: 'b', endSegmentId: 'b', column: 6, volume: 0.5, broken: true },
  { id: 'bob', soundId: 'bob', startSegmentId: 'a', endSegmentId: 'b', column: 0, volume: 0.75, category: 'music', _orchestrationSunoPrompt: 'reggae instrumental' },
]
const library = [
  { id: 'birds', label: '08 S02 Brooklyn Birds', url: 'https://x/birds.mp3', duration: 60 },
  { id: 'respi', label: '15 S04 Respi', url: 'https://x/respi.mp3', duration: 6.2 },
  { id: 'bob', label: 'Get Up Stand Up', url: 'https://x/bob.mp3', duration: 210 },
]
const render = (props) => renderToString(createElement(SoundInspector, {
  segments, soundTracks: tracks, vfxTracks: [{ id: 'v', type: 'fog', startSegmentId: 'b', endSegmentId: 'b' }],
  soundLibrary: library, focusIndex: 1, openTrackId: null, adminPassword: '',
  onOpenTrack: noop, onClose: noop, onLiveChange: noop, onCommit: noop, onDelete: noop,
  onSoundReplace: noop, onRealTimeUpdate: noop, onSoundsImported: noop, ...props,
}))
const text = (html) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/\s+/g, ' ')

describe('inspecteur de segment (étape 2a)', () => {
  it('montre tout ce qui couvre le segment : sons, musique, effets visuels', () => {
    const t = text(render())
    expect(t).toContain('§2')
    expect(t).toContain('08 S02 Brooklyn Birds')
    expect(t).toContain('§1–3 · 15 % · ⟳')
    expect(t).toContain('15 S04 Respi')
    expect(t).toContain('§2 · 80 % · ⏱ 300 ms')
    expect(t).toContain('À trouver')
    expect(t).toContain('Son introuvable')
    expect(t).toContain('Get Up Stand Up')
    expect(t.indexOf('Musique')).toBeGreaterThan(t.indexOf('15 S04 Respi'))
    expect(t).toContain('Effets visuels')
  })
  it('un son ouvert : Fichier, Bloc, Espace, Couleur, sans fenêtre par-dessus la timeline', () => {
    const html = render({ openTrackId: 'respi' })
    const t = text(html)
    for (const w of ['Réglages', 'Changer le son', 'Fichier', 'Bloc', 'Volume', '◢ Entrée', '◣ Sortie', '§2 → §2', '⟳ Boucle', '🔈 Son', 'Espace', 'Couleur', 'Écouter avec ces réglages']) {
      expect(t).toContain(w)
    }
    expect(html).toContain('aria-label="Délai en millisecondes"')
    expect(html).toContain('value="300"')
    for (const m of ['Fixe', 'Gauche vers droite', 'Droite vers gauche', 'Va-et-vient lent', 'Va-et-vient rapide', 'Vers le centre', 'Vers les côtés']) {
      expect(html).toContain(`aria-label="${m}"`)
    }
    expect(html).not.toContain('position:fixed;top:50%')
  })
  it('un son à trouver s\'ouvre sur « Trouver le son »', () => {
    const t = text(render({ openTrackId: 'tv' }))
    expect(t).toContain('Trouver le son')
    expect(t).toContain('Toute la bibliothèque')
    // Ailleurs : YouTube, ElevenLabs et l'import, au même endroit
    const ailleurs = t.slice(t.indexOf('Ailleurs'))
    for (const w of ['YouTube ↗', 'ElevenLabs ↗', '↑ Importer', 'Copier']) expect(ailleurs).toContain(w)
  })
  it('la musique garde son prompt Suno', () => {
    const html = renderToString(createElement(SoundInspector, {
      segments, soundTracks: tracks, vfxTracks: [], soundLibrary: library, focusIndex: 0, openTrackId: 'bob', adminPassword: '',
      onOpenTrack: noop, onClose: noop, onLiveChange: noop, onCommit: noop, onDelete: noop, onSoundReplace: noop, onRealTimeUpdate: noop, onSoundsImported: noop,
    }))
    expect(text(html)).toContain('Get Up Stand Up')
  })
  it('la coupe du fichier montre aussi ses fondus', () => {
    const t = text(render({ openTrackId: 'respi' }))
    expect(t).toContain('◢ 0 ms')
    expect(t).toContain('◣ 0 ms')
  })
})

describe('branchement (gardes)', () => {
  const timeline = fs.readFileSync('src/components/admin/UnifiedSegmentsTimeline.jsx', 'utf8')
  const admin = fs.readFileSync('src/pages/AdminPage.jsx', 'utf8')
  const panel = fs.readFileSync('src/components/admin/SoundBlockPanel.jsx', 'utf8')
  it('le double-clic sur un bloc ouvre l\'inspecteur, plus la fenêtre', () => {
    expect(timeline).toContain('<SoundInspector')
    expect(timeline).not.toContain('<SoundBlockPanel')
    expect(timeline).toContain('setInspector({ index, selection: selectedSegmentIndices })')
  })
  it('les réglages s\'appliquent en direct, l\'historique se fait en repliant', () => {
    expect(timeline).toContain('onLiveChange={handleLiveSoundTrack}')
    expect(timeline).toContain('onCommit={handleCommitSoundTrack}')
    expect(panel).toContain('setTimeout(() => onLiveChangeRef.current?.(editedTrack), 120)')
    // étape 2d : seul un vrai changement de réglage relance l'envoi (sinon boucle de rendus)
    expect(panel).toContain('onLiveChangeRef.current?.(editedTrack), 120)\n    return () => clearTimeout(t)\n  }, [editedTrack])')
    expect(panel).toContain('if (JSON.stringify(latestRef.current) !== initialJsonRef.current) onCommit(latestRef.current)')
  })
  it('un bloc supprimé n\'est pas réenregistré en repliant', () => {
    expect(panel).toContain('deletedRef.current = true')
    expect(panel).toContain('if (deletedRef.current || !onCommit) return')
  })
  it('l\'admin réserve la place de l\'inspecteur à droite', () => {
    expect(admin).toContain('onInspectorChange={setInspectorOpen}')
    expect(admin).toContain('paddingRight: inspectorOpen && !isMobile')
  })
  it('la coupe et le gain se règlent dans le panneau (plus de fenêtre « Modifier le trim »)', () => {
    expect(panel).toContain('<InlineWaveform')
    expect(panel).not.toContain('WaveformTrimmer')
  })
})
