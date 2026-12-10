import { describe, it, expect } from 'vitest'
import {
  readableText, checkTextIntact, repairInlineTags, mapFontFamily,
  formattingFingerprint, fingerprintDiffers,
} from './formattingImport.js'

describe('readableText — texte lu, balises retirées', () => {
  it('garde le texte enveloppé, y compris censuré', () => {
    expect(readableText('Il </pulse:faible;lent|tremble/> encore')).toBe('Il tremble encore')
    expect(readableText('Le nom : </censure|Marcel/>.')).toBe('Le nom : Marcel.')
  })
  it('un compteur vaut sa valeur finale', () => {
    expect(readableText('</chiffres_up:0;78/>€.')).toBe('78€.')
    expect(readableText('plus que </chiffres_down:18;15|15/> jours.')).toBe('plus que 15 jours.')
  })
})

describe('checkTextIntact — le texte de l\'auteur ne change pas', () => {
  it('accepte un texte seulement enrichi de balises', () => {
    expect(checkTextIntact('Son verre brandit vers le ciel.', 'Son verre </taille:1.4|brandit/> vers le ciel.').intact).toBe(true)
  })
  it('repère une faute « corrigée » et montre le passage', () => {
    const r = checkTextIntact('Son verre brandit vers le ciel.', 'Son verre brandi vers le ciel.')
    expect(r.intact).toBe(false)
    expect(r.removed).toBe('t')
    expect(r.added).toBe('')
    expect(r.prefix.endsWith('brandi')).toBe(true)
  })
  it('repère une phrase réécrite', () => {
    const r = checkTextIntact('Rob éclate de rire.', 'Rob rit aux éclats.')
    expect(r.intact).toBe(false)
  })
})

describe('repairInlineTags — valeurs inconnues remplacées', () => {
  it('tremble:rapide devient tremble:moyen, avec un avertissement', () => {
    const r = repairInlineTags('le </tremble:rapide|cœur/> serré')
    expect(r.text).toBe('le </tremble:moyen|cœur/> serré')
    expect(r.warnings[0]).toContain('rapide')
  })
  it('garde intactes les balises valides', () => {
    const t = '</pulse:faible;lent|18 jours/> et </glitch:faible;once|contact/> et </fondu_mot:1800;lent|fin/>'
    expect(repairInlineTags(t)).toEqual({ text: t, warnings: [] })
  })
  it('glitch : mode inconnu → mode par défaut (boucle)', () => {
    expect(repairInlineTags('</glitch:fort;moyen|x/>').text).toBe('</glitch:fort|x/>')
  })
  it('signale une fonction inconnue et une balise imbriquée sans les toucher', () => {
    expect(repairInlineTags('</gras|mot/>').warnings[0]).toContain('inconnue')
    const nested = 'a </pulse:moyen;normal|</couleur:#fff|b/>/> c'
    expect(repairInlineTags(nested).warnings.some(w => w.includes('imbriquée'))).toBe(true)
  })
})

describe('mapFontFamily — noms du prompt → vraie police', () => {
  it('Benedict et Terminal', () => {
    expect(mapFontFamily('Terminal').value).toBe("'VT323', monospace")
    expect(mapFontFamily('Benedict').value).toBe("'Benedict Regular', serif")
  })
  it('null reste null, une police inconnue est signalée', () => {
    expect(mapFontFamily(null)).toEqual({ value: null, warning: null })
    expect(mapFontFamily('Comic Sans').warning).toContain('Comic Sans')
  })
})

describe('empreinte du texte au moment du prompt', () => {
  const segs = [{ text: 'a' }, { text: '', pause: 800 }, { text: 'b' }]
  it('identique → pas de différence ; pas d\'empreinte → pas de blocage', () => {
    expect(fingerprintDiffers(formattingFingerprint(segs), segs)).toBe(false)
    expect(fingerprintDiffers(null, segs)).toBe(false)
  })
  it('une pause ajoutée ou un texte changé → différence', () => {
    const fp = formattingFingerprint(segs)
    expect(fingerprintDiffers(fp, [segs[0], { text: '', pause: 500 }, ...segs.slice(1)])).toBe(true)
    expect(fingerprintDiffers(fp, [segs[0], segs[1], { text: 'b modifié' }])).toBe(true)
  })
})
