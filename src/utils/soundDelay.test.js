import { describe, it, expect } from 'vitest'
import { delayFor, MS_PER_WORD } from './soundDelay.js'

const at = (text, delayTarget) => delayFor({ delayTarget }, { text }) / MS_PER_WORD

describe('moment d\'un son dans son segment (étape 3l)', () => {
  it('compte les mots avant le mot visé, sans la ponctuation isolée', () => {
    expect(at('Au loin sonne la cloche.', 'cloche')).toBe(4)
    expect(at('• Lampe éteinte • Porte fermée', 'Porte')).toBe(2)
  })
  it('ignore les balises d\'effet', () => {
    expect(at('</couleur:#fff0c7|La vieille porte/> grince', 'grince')).toBe(3)
  })
  it('le mot entier avant un mot qui le contient ; plusieurs mots : le plus long', () => {
    expect(at('Le passé revient, le pas vif', 'pas')).toBe(4)
    expect(at('Dans le noir, le réveil sonne', 'le réveil')).toBe(4)
    expect(at('Sur l’oreillette, un bruit', 'oreillette')).toBe(1)
  })
  it('un son en fin de phrase tombe avant qu\'un lecteur rapide ait fini (300 mots par minute)', () => {
    const text = Array.from({ length: 17 }, (_, i) => `mot${i}`).join(' ')
    expect(delayFor({ delayTarget: 'mot16' }, text)).toBeLessThan((17 * 60000) / 300)
  })
  it('mot absent, ou pas de mot : le délai donné, en secondes', () => {
    expect(delayFor({ delayTarget: 'zèbre', delay: 1.5 }, { text: 'Rien ici' })).toBe(1500)
    expect(delayFor({ delay: 0.2 }, { text: 'Rien ici' })).toBe(200)
    expect(delayFor({}, null)).toBe(0)
  })
})
