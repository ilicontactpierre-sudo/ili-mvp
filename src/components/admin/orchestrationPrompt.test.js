import { describe, it, expect } from 'vitest'
import { buildExportPrompt } from './OrchestrationPanel.jsx'
import { buildOrchestrationPrompt } from '../../utils/orchestrationPrompt.js'
import { withScenePlan, readScenePlan } from '../../utils/scenePlan.js'
import { readFileSync } from 'node:fs'

const segments = [{ text: 'Elle poussa la porte du café.' }, { text: 'Dehors, la pluie redoublait.' }]
const p = buildExportPrompt(segments, [], {})

describe('prompt d\'orchestration — l\'œuvre', () => {
  it('sans informations, rien', () => {
    expect(p).not.toContain('## L\'œuvre')
    expect(buildExportPrompt(segments, [], { genre: '  ', mood: '', description: null })).not.toContain('## L\'œuvre')
  })
  it('avec informations : transmises avant le texte, et le ton de la scène prime', () => {
    const q = buildExportPrompt(segments, [], { genre: 'Roman', mood: ['Mélancolie', 'Mystère'], description: 'Une nuit\n à Paris' })
    expect(q).toContain('- Humeur : Mélancolie, Mystère')
    expect(q).toContain('- Résumé : Une nuit à Paris')
    expect(q).toContain('Le ton de chaque scène prime toujours')
    expect(q.indexOf('## L\'œuvre')).toBeLessThan(q.indexOf('Elle poussa la porte du café.'))
  })
})

describe('prompt d\'orchestration — règles', () => {
  it('la fiche demande brief et 3 requêtes en anglais ; plus de liste de mots imposés', () => {
    expect(p).toContain('3 requêtes en anglais')
    expect(p).toContain('"brief"')
    expect(p).not.toContain('Keywords autorisés')
  })
  it('intention par scène, couches, univers, aucune langue reconnaissable, aucun quota', () => {
    ;['INTENTION', '**Superpose les moments qui comptent.**', '"universe"', '**Aucune langue reconnaissable.**', 'Aucun quota', 'Une scène peut rester nue'].forEach((t) => expect(p, t).toContain(t))
    expect(p).not.toMatch(/tou(te)?s les \d+/)
  })
  it('une musique entendue par les personnages est un bruitage', () => {
    expect(p).toContain('est un diegetic "sequence", jamais music')
  })
  it('les redites se justifient, un thème récurrent reste rare', () => {
    expect(p).toContain('"reprise"')
    expect(p).toContain('Un thème récurrent seulement si l\'histoire en réclame un')
  })
  it('secondes et millisecondes sont dites sans ambiguïté', () => {
    expect(p).toContain('fadeIn et fadeOut sont en SECONDES, fadeMs et durationMs en MILLISECONDES')
  })
  it('l\'exemple JSON est valide', () => {
    const block = p.slice(p.indexOf('\n### SONS\n') + 10, p.indexOf('- Obligatoires partout'))
    const list = JSON.parse(block)
    expect(list).toHaveLength(4)
    list.forEach((b) => ['layer', 'startSegment', 'endSegment', 'volume', 'loop', 'fadeIn', 'fadeOut', 'keyword', 'brief', 'note'].forEach((k) => expect(b, k).toHaveProperty(k)))
  })
  it('reste léger : moins de 12 500 caractères de consignes', () => {
    expect(p.indexOf('## Le texte (')).toBeGreaterThan(4000)
    expect(p.indexOf('## Le texte (')).toBeLessThan(12500)
  })
})

describe('prompt d\'orchestration — jeux, effets visuels, plan', () => {
  const story = withScenePlan([
    { id: 'a', text: '</couleur:#fff0c7|À ta fin de mission, mon amour !/> Rob rit.' },
    { id: 'g1', text: '', gameMode: { type: 'message_smart', text: 'Rdv au QG', notificationSound: true } },
    { id: 'g2', text: '', gameMode: { type: 'image', imageUrl: 'https://x/Flash.mov', videoMuted: false } },
    { id: 'b', text: 'Le </glitch:faible|brouillard/> monte.' },
  ], [{ from: 'a', to: 'g1', lieu: 'restaurant', intention: 'trop heureux' }, { at: ['a', 'b'], fil: 'le vert' }])
  const vfx = [{ type: 'fog', mode: 'dense', startSegmentId: 'b', endSegmentId: 'b' }]
  const q = buildOrchestrationPrompt(story, { vfxTracks: vfx })
  it('chaque jeu est décrit, avec ce qui s\'entend déjà', () => {
    expect(q).toContain('[2] 🎮 JEU : message reçu sur un téléphone « Rdv au QG » — joue déjà son son de notification')
    expect(q).toContain('[3] 🎮 JEU : vidéo créée par l\'auteur — a sa propre bande-son')
  })
  it('les balises disparaissent, les paroles colorées retrouvent leurs guillemets', () => {
    expect(q).toContain('[1] « À ta fin de mission, mon amour ! » Rob rit.')
    expect(q).toContain('[4] Le brouillard monte.')
  })
  it('effets visuels et plan de la mise en forme sont transmis', () => {
    expect(q).toContain('- 4 : brouillard ou fumée (dense)')
    expect(q).toContain('- 1→2 : restaurant — trop heureux')
    expect(q).toContain('- fil (1, 4) : le vert')
    expect(p).not.toContain('Plan de la mise en scène visuelle')
  })
  it('le plan suit les segments quand une pause est ajoutée', () => {
    const moved = [story[0], { id: 'p', text: '', pause: 900 }, ...story.slice(1)]
    expect(buildOrchestrationPrompt(moved)).toContain('- fil (1, 5) : le vert')
  })
  it('entrées douteuses de Claude ignorées', () => {
    expect(readScenePlan([null, { segment: 99, lieu: 'x' }, { segment: 1 }, { segments: [], fil: 'y' }], story)).toEqual([])
    expect(readScenePlan('texte', story)).toEqual([])
  })
})

describe('gardes', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
  it('le panoramique est gardé aussi quand layer vaut diegetic', () => {
    expect(read('./OrchestrationPanel.jsx')).toContain("const isDiegetique = block.type === 'diegetique' || block.layer === 'diegetic'")
  })
  it('le plan est retiré à la publication, dans les deux modes', () => {
    const pub = read('./PublishPanel.jsx')
    expect(pub).toContain('stripScenePlan(partSegmentsWithAudio)')
    expect(pub).toContain('stripScenePlan(segmentsWithAudio)')
  })
  it('l\'admin transmet les effets visuels de la partie affichée', () => {
    expect(read('../../pages/AdminPage.jsx')).toMatch(/<OrchestrationPanel[\s\S]{0,300}vfxTracks=\{activeVfxTracks\}/)
  })
})

describe('caractère et contre-pied (étape 3k)', () => {
  it('humeur, point de vue, gestes banals retenus, prompt de création', () => {
    const text = buildExportPrompt([{ id: 'a', text: 'Bonjour' }], [], {})
    for (const bit of ['HUMEUR', 'contre-pied', 'perdrait-il une émotion', '"createPrompt"']) expect(text).toContain(bit)
    expect(text.match(/^8\. Idée libre/m)).not.toBe(null)
  })
})

describe('couches et sons fabriqués (étape 3m)', () => {
  const text = buildExportPrompt([{ id: 'a', text: 'Bonjour' }], [], {})
  it('une fiche = un son ; rôles des couches ; palette ; doigt du lecteur ; mesure', () => {
    for (const bit of ['Une fiche = un son simple', "l'attaque", 'Les sons fabriqués', 'Le doigt du lecteur', 'Le pont', "Ce n'est pas une bande-annonce"]) expect(text).toContain(bit)
  })
  it('le whoosh n\'est plus interdit en soi', () => {
    expect(text).not.toContain('tic-tac, whoosh, crescendo')
    expect(text).not.toContain('une rupture forte, rare')
  })
})
