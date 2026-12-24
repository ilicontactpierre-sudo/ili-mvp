import { describe, it, expect } from 'vitest'
import { cleanReply, jsonArrays, replySections } from './claudeReply.js'

describe('lecture d\'une réponse de Claude (étape 3a)', () => {
  it('séparateurs invisibles et espaces insécables hors du texte : acceptés', () => {
    const raw = '<script>plan [1]</script>\u2028### PAUSES\u2028[ {\u00a0"a": 1 } ]\u2028### SONS\u2028[\u202f{ "t": "« oui »" } ]'
    expect(jsonArrays(cleanReply(raw))).toEqual([[{ a: 1 }], [{ t: '« oui »' }]])
  })
  it('l\'espace insécable du texte de l\'auteur est gardé', () => {
    expect(jsonArrays('[ { "t": "Un discours\u00a0!" } ]')[0][0].t).toBe('Un discours\u00a0!')
  })
  it('un crochet dans un texte ne casse pas la lecture', () => {
    expect(jsonArrays('[ { "t": "fin ] ici [" } ] [ 2 ]')).toEqual([[{ t: 'fin ] ici [' }], [2]])
  })
  it('titres avec ou sans ###, et mot du titre présent dans le texte d\'un segment', () => {
    const raw = 'SEGMENTS_MODIFIES\n[ { "text": "Les PAUSES du soir" } ]\nPAUSES\n[ { "afterSegment": 2 } ]\n### JEUX\n[]'
    const { sections } = replySections(raw, ['SEGMENTS_MODIFIES', 'PAUSES', 'VFX_TEXTE', 'JEUX'])
    expect(sections.PAUSES).toEqual([{ afterSegment: 2 }])
    expect(sections.SEGMENTS_MODIFIES[0].text).toBe('Les PAUSES du soir')
    expect(sections.JEUX).toEqual([])
    expect(sections.VFX_TEXTE).toBeNull()
  })
  it('JSON illisible ou jamais refermé : pas d\'erreur', () => {
    expect(jsonArrays('[ { a: 1 } ]')).toEqual([])
    expect(jsonArrays('[ { "a": 1 }')).toEqual([])
    expect(jsonArrays('')).toEqual([])
  })
})
