import { describe, it, expect } from 'vitest'
import { buildFormattingExportPrompt } from './formattingPrompt.js'

const segments = [{ text: 'Un.' }, { text: 'Deux.', isChapter: true }, { text: '', pause: 800 }, { text: 'Trois.' }]
const p = buildFormattingExportPrompt(segments)

describe('prompt de mise en forme — consignes corrigées (étape 1, 10/12/2026)', () => {
  it('le formatage simple vise le segment entier', () => {
    expect(p).toContain('s\'applique au segment ENTIER, jamais à un seul mot')
    expect(p).not.toContain('un mot/groupe qui porte le poids de la phrase')
  })
  it('les intensités de tremble et glitch sont listées', () => {
    expect(p).toContain('| tremble | intensité(faible/moyen/fort) |')
    expect(p).toContain('| glitch | intensité(faible/moyen/fort);mode(loop/once) |')
  })
  it('censure enveloppe le texte caché', () => {
    expect(p).toContain('</censure|texte caché/>')
  })
  it('plus de transition blur, plus de glitch en mode « moyen »', () => {
    expect(p).not.toMatch(/blur/)
    expect(p).not.toContain('"type": "glitch", "mode": "moyen"')
  })
  it('« Moins d\'effets » est expliqué', () => {
    expect(p).toContain('« Moins d\'effets »')
    expect(p).toContain('ne doit donc JAMAIS reposer sur ces effets seuls')
  })
  it('le texte reste numéroté comme avant (chapitre, pause)', () => {
    expect(p).toContain('[1] Un.')
    expect(p).toContain('[2] (chapitre) Deux.')
    expect(p).toContain('[3] ⏸ PAUSE existante — 800ms')
    expect(p).toContain('[4] Trois.')
  })
})
