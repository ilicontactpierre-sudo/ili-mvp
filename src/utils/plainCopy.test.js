import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { bareText, plainCopy, voiceColors } from './plainCopy.js'
import { buildFormattingExportPrompt } from './formattingPrompt.js'
import { unquoteVoices } from './direction.js'

const V = new Set(['#fff0c7'])
describe('copie « Texte seul »', () => {
  it('balises retirées ; seules les voix retrouvent leurs guillemets', () => {
    expect(bareText('</chiffres_up:0;78/>€. </taille:2.0|Oula/>, fini.', V)).toBe('78€. Oula, fini.')
    expect(bareText('</couleur:#fff0c7|À nous !/> </couleur:#fff0c7|"Well done" comme on dit !/> Il rit.', V)).toBe('« À nous ! "Well done" comme on dit ! » Il rit.')
    expect(bareText('Il dit :\n</couleur:#fff0c7|« Un discours ! »./>', V)).toBe('Il dit :\n« Un discours ! ».')
    expect(bareText('Une </couleur:#ff0000|porte rouge/>.', V)).toBe('Une porte rouge.')
  })
  it('jeux, pauses, effets, sons et styles partent ; image, volume et marques restent', () => {
    const segments = [
      { id: 'v', text: '', gameMode: { type: 'sound_check' } }, { id: 'p0', text: '', pause: 500 },
      { id: 'c', text: 'Chapitre 1', isChapter: true }, { id: 'a', text: 'Un.', bold: true, fontFamily: 'x', delay: 3000, _mark: 'strong' },
      { id: 'p1', text: '', pause: 900 }, { id: 'i', text: '', gameMode: { type: 'image', imageUrl: 'u' } },
      { id: 'm', text: '', gameMode: { type: 'message_smart', sender: 'QG', text: 'Viens.' } }, { id: 'k', text: '', gameMode: { type: 'code', answer: '1' } },
    ]
    const src = { title: 'T', segments, vfxTracks: [{ id: 1 }], soundTracks: [{ startSegmentId: 'v', endSegmentId: 'p0' }, { startSegmentId: 'a', endSegmentId: 'a' }] }
    const out = plainCopy(src)
    expect(out.segments.map((s) => s.id)).toEqual(['v', 'p0', 'c', 'a', 'i', 'm'])
    expect(out.segments[3]).toEqual({ id: 'a', text: 'Un.', audioEvents: [], _mark: 'strong' })
    expect(out.segments[5].text).toBe('QG : « Viens. »')
    expect([out.vfxTracks.length, out.soundTracks.length]).toEqual([0, 1])
    expect(segments[3].bold).toBe(true)
  })
  it('le vrai Brooklyn : aucune trace de mise en scène dans le prompt', () => {
    const story = JSON.parse(readFileSync('public/stories/pierre-delaup-brooklyn.json', 'utf8'))
    expect(voiceColors(story.segments).size).toBeGreaterThan(0)
    const prompt = buildFormattingExportPrompt(plainCopy(story).segments)
    const text = prompt.slice(prompt.indexOf('## Le texte ('))
    expect(text).not.toContain('</')
    expect(text).not.toMatch(/digicode, le lecteur|message reçu sur/)
  })
  it('réimport : les guillemets extérieurs partent même s’il y en a d’autres dedans', () => {
    expect(unquoteVoices('</couleur:#fff0c7|« À nous ! "Well done" comme on dit ! »/>', { voices: [{ name: 'Rob', color: '#fff0c7' }] })).toBe('</couleur:#fff0c7|À nous ! "Well done" comme on dit !/>')
  })
})
