import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import OrchestrationFicheCard from './OrchestrationFicheCard.jsx'

const base = {
  _orchestrationBrief: 'Room tone d\'une vieille chambre de campagne, ni voix ni musique.',
  _orchestrationSearch: ['old farmhouse bedroom room tone quiet', 'empty old room tone', 'room tone'],
  _orchestrationAlt: 'Pièce vide plus froide, réverbération marquée.',
  _orchestrationReprise: 'Retour du room tone de l\'ouverture.',
}
const render = (track) => renderToString(createElement(OrchestrationFicheCard, { track, anchorRef: { current: null }, onSearchLibrary: () => {} }))

describe('OrchestrationFicheCard', () => {
  it('affiche ce qu\'il faut entendre, les trois requêtes et les trois actions', () => {
    const html = render({ ...base, broken: true })
    expect(html).toContain('À entendre')
    expect(html).toContain('Room tone d&#x27;une vieille chambre de campagne')
    expect(html).toContain('À chercher')
    for (const q of base._orchestrationSearch) expect(html).toContain(q)
    expect(html).toContain('Ma bibliothèque')
    expect(html).toContain('YouTube')
    expect(html).toContain('aria-label="Copier la requête"')
    expect(html).toContain('data-fiche-card')
  })
  it('bloc grisé : « Son à trouver » ; bloc avec son : « Fiche de Claude »', () => {
    expect(render({ ...base, broken: true })).toContain('Son à trouver')
    expect(render({ ...base, broken: true })).not.toContain('Fiche de Claude')
    expect(render({ ...base })).toContain('Fiche de Claude')
    expect(render({ ...base })).not.toContain('Son à trouver')
  })
  it('alternative et reprise sont des lignes repliées (titre visible, texte caché)', () => {
    const html = render(base)
    expect(html).toContain('Alternative')
    expect(html).toContain('Reprise')
    expect(html).not.toContain('Pièce vide plus froide')
    expect(html).not.toContain('Retour du room tone')
  })
  it('sans alternative ni reprise : aucune ligne repliée', () => {
    const html = render({ _orchestrationBrief: 'Pas sur gravier', _orchestrationSearch: ['a', 'b', 'c'] })
    expect(html).not.toContain('Alternative')
    expect(html).not.toContain('Reprise')
  })
  it('ancien bloc sans fiche : la carte n\'existe pas', () => {
    expect(render({ _orchestrationNote: 'note seule', _orchestrationKeyword: 'rain' })).toBe('')
    expect(render({})).toBe('')
  })
  it('la carte reste invisible tant que sa position n\'est pas calculée (pas de flash au mauvais endroit)', () => {
    expect(render(base)).toContain('visibility:hidden')
  })
})

describe('branchement des boutons de la carte (gardes)', () => {
  const card = fs.readFileSync('src/components/admin/OrchestrationFicheCard.jsx', 'utf8')
  it('les requêtes s\'affichent sur 2 lignes au lieu d\'être coupées', () => {
    expect(card).toContain('WebkitLineClamp: 2')
    expect(card).not.toContain("textOverflow: 'ellipsis'")
  })
  it('la carte s\'aligne sur le haut du panneau', () => {
    expect(card).toContain('panelTop: rect.top')
    expect(card).not.toContain("top: '50%'")
  })
  it('« Ma bibliothèque » lance la recherche avec la requête choisie', () => {
    expect(card).toContain('onSearchLibrary && onSearchLibrary(query)')
  })
  it('« YouTube » ouvre un nouvel onglet sécurisé avec la requête choisie', () => {
    expect(card).toContain("window.open(webSearchUrl(query), '_blank', 'noopener,noreferrer')")
  })
  it('le bouton de copie utilise la requête choisie', () => {
    expect(card).toContain('navigator.clipboard.writeText(query)')
  })
})

describe('branchement dans le panneau du bloc (gardes)', () => {
  const panel = fs.readFileSync('src/components/admin/SoundBlockPanel.jsx', 'utf8')
  // Étape 2a (13/12/2026) : le panneau est ancré dans l'inspecteur ; la fiche s'y affiche
  // en ligne (onglet « Changer le son ») au lieu d'une carte flottante à côté.
  // Étape 2b (18/12/2026) : « Changer le son » (SoundChooser) montre la note de Claude,
  // ses recherches en boutons, et la fiche complète à la demande.
  it('la fiche s\'affiche dans « Changer le son », ses recherches remplissent la recherche', () => {
    const chooser = fs.readFileSync('src/components/admin/SoundChooser.jsx', 'utf8')
    expect(panel).toContain('<SoundChooser')
    expect(chooser).toContain('<OrchestrationFicheCard inline track={track} onSearchLibrary={(q) => setQuery(q)} />')
    expect(chooser).toContain("track._orchestrationBrief || track._orchestrationNote")
    const ranking = fs.readFileSync('src/utils/soundRanking.js', 'utf8')
    expect(ranking).toContain('track._orchestrationKeyword')
  })
  it('le panneau ancré ne se ferme plus au clic à côté', () => {
    expect(panel).not.toContain("document.addEventListener('mousedown'")
  })
  it('la bibliothèque complète reste accessible depuis « Changer le son »', () => {
    expect(panel).toContain('onOpenLibrary={(query) => { setPickerInitialSearch(query); setShowSoundPicker(true) }}')
    expect(panel.indexOf('<SoundChooser')).toBeLessThan(panel.indexOf('<SoundLibraryPicker'))
  })
  it('la Description de l\'œuvre n\'est plus transmise à l\'IA', () => {
    const admin = fs.readFileSync('src/pages/AdminPage.jsx', 'utf8')
    expect(admin).toContain('workInfo={{ genre: storyGenre, mood: storyMood }}')
    expect(admin).not.toMatch(/workInfo=\{\{[^}]*description/)
  })
})

describe('indicateur « Analyse en cours » (gardes)', () => {
  const panel = fs.readFileSync('src/components/admin/OrchestrationPanel.jsx', 'utf8')
  it('le bouton Analyser passe par un gestionnaire qui laisse la page s\'afficher avant le calcul', () => {
    expect(panel).toContain('onClick={handleAnalyzeClick}')
    expect(panel).toContain('setAnalyzing(true)')
    expect(panel).toContain('setTimeout(() => {')
    expect(panel).toContain('setAnalyzing(false)')
  })
  it('l\'indicateur est affiché, le bouton est inactif et signalé occupé pendant l\'analyse', () => {
    expect(panel).toMatch(/^\s+Analyse en cours…\s*$/m)
    expect(panel).toContain('|| analyzing}')
    expect(panel).toContain('aria-busy={analyzing}')
    expect(panel).toContain("'ili-spin")
  })
  it('l\'analyse elle-même n\'est pas modifiée : le diagnostic reste handleDiagnose', () => {
    expect(panel).toContain('handleDiagnose()')
    expect(panel).toContain('const handleDiagnose = useCallback(() => {')
  })
})
