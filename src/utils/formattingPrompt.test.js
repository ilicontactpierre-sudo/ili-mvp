import { describe, it, expect } from 'vitest'
import { buildFormattingExportPrompt } from './formattingPrompt.js'
import { INLINE_FUNCTIONS } from './inlineFunctions.jsx'
import { VFX_TYPES } from '../components/admin/constants.js'
import { AMBIANCE_TYPES } from './ambianceTracks.js'

const segments = [
  { text: 'Un.' }, { text: 'Deux.', isChapter: true }, { text: '', pause: 800 },
  { text: '', gameMode: { type: 'code', answer: '1234' } }, { text: '</couleur:#fff0c7|Trois/>.' }, { text: '' },
]
const p = buildFormattingExportPrompt(segments, { work: { genre: 'Nouvelle', mood: ['Tendre', 'Noir'] } })

describe('prompt de mise en forme (étape 3a)', () => {
  it('décrit toutes les fonctions du texte, sauf « lire » (exclue exprès)', () => {
    Object.keys(INLINE_FUNCTIONS).filter((n) => n !== 'lire').forEach((n) => expect(p, n).toMatch(new RegExp(`\\b${n}\\b`)))
    expect(p).not.toMatch(/^- lire/m)
  })
  it('décrit tous les effets et toutes les ambiances, avec leurs vrais modes', () => {
    Object.entries(VFX_TYPES).filter(([t]) => p.includes(`- ${t} (`)).forEach(([t, def]) => {
      const line = p.split('\n').find((l) => l.startsWith(`- ${t} (`))
      ;(def.modes || []).filter(Boolean).forEach((m) => expect(line, `${t} ${m}`).toContain(m))
    })
    AMBIANCE_TYPES.forEach((t) => expect(p, t).toContain(`- ${t} (`))
    ;['shake', 'typewriter', 'erased', 'glitch', 'static', 'flash', 'flicker', 'tremble'].forEach((t) => expect(p, t).toContain(`- ${t} (`))
  })
  it('la mesure suit le réglage Intensité (essai 3)', () => {
    const make = (o) => buildFormattingExportPrompt([{ id: 'a', text: 'Un.' }], o)
    expect(make({})).toContain('une dizaine d\'interventions')
    expect(make({ intensity: 'sobre' })).toContain('quatre ou cinq interventions')
    expect(make({ intensity: 'intense' })).toContain('quinze à vingt-cinq')
    expect(make({ intensity: 'intense' })).not.toContain('une dizaine')
    for (const t of ['Ne souligne jamais ce que la phrase dit déjà', 'Jamais une métaphore', 'deux effets différents']) expect(make({})).toContain(t)
  })
  it('couleur : libre si elle apporte quelque chose, à l’écart des voix quand il y en a', () => {
    const make = (voices) => buildFormattingExportPrompt([{ id: 'a', text: 'Un.' }], { voices })
    expect(make(true)).toContain('leur sont réservées')
    expect(make(false)).toContain('Ne colore pas les paroles des personnages')
    expect(make(false)).not.toContain('leur sont réservées')
  })
  it('le style vise le segment entier ; le texte de l\'auteur est intouchable', () => {
    expect(p).toContain('S\'applique à tout le segment, jamais à un mot')
    expect(p).toContain('tu ne changes, ne corriges et ne retires aucun mot')
  })
  it('« Moins d\'effets » : le sens ne repose pas sur eux seuls ; pas de transition blur', () => {
    expect(p).toContain('le sens ne doit jamais reposer sur eux seuls')
    expect(p).not.toMatch(/blur/)
  })
  it('les jeux déjà posés sont visibles, le texte garde ses balises et ses numéros', () => {
    expect(p).toContain('[1] Un.')
    expect(p).toContain('[2] (chapitre) Deux.')
    expect(p).toContain('[3] ⏸ PAUSE 800 ms')
    expect(p).toContain('[4] 🎮 JEU : digicode')
    expect(p).toContain('[5] </couleur:#fff0c7|Trois/>.')
    expect(p).not.toContain('[6]')
    expect(p).not.toContain('1234')
  })
  it('demande les cinq parties, dont les jeux et le plan pour le son', () => {
    ;['### SEGMENTS_MODIFIES', '### PAUSES', '### VFX_TEXTE', '### JEUX', '### PLAN'].reduce((from, t) => {
      const at = p.indexOf(`\n${t}\n`)
      expect(at, t).toBeGreaterThan(from)
      return at
    }, 0)
  })
  it('l\'œuvre et les envies de l\'auteur n\'apparaissent que si elles sont remplies', () => {
    expect(p).toContain('- Humeur : Tendre, Noir')
    expect(p).not.toContain('Ce que veut l\'auteur')
    expect(buildFormattingExportPrompt(segments)).not.toContain('## L\'œuvre')
    expect(buildFormattingExportPrompt(segments, { author: ['Jamais de flash.'] })).toContain('- Jamais de flash.')
  })
  it('dit à quoi servent les millisecondes : attente ou durée (essai 3)', () => {
    const prompt = buildFormattingExportPrompt([{ id: 'a', text: 'Un.' }])
    expect(prompt).toContain('apparition:attente en ms')
    expect(prompt).toContain('fondu_mot:durée en ms')
    expect(prompt).toContain('Tout part en même temps')
  })
  it('la création reste à l’auteur : ni image proposée, ni contenu inventé', () => {
    const prompt = buildFormattingExportPrompt([{ id: 'v', text: '', gameMode: { type: 'image', imageUrl: 'x.mov' } }])
    expect(prompt).toContain('vidéo créée par l\'auteur')
    expect(prompt).toContain('s\'il faut l\'inventer, ne propose pas de jeu')
    expect(prompt).toContain('Ne propose jamais d\'image ni de vidéo')
    expect(prompt).not.toContain('décris la photo')
  })
})
