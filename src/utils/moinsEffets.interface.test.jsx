// « Moins d'effets » sur l'interface (étape 7 bis, 08/12/2026, décision de Pierre) : les
// grands mouvements deviennent de simples fondus. Le vol du « ILi » (écran de fin →
// accueil) et l'entrée dans le tutoriel (départ et arrivée) ; l'indice de départ, l'écran
// de fin, le menu, les sons et les vibrations ne changent pas.
// Rendu serveur + gardes qui lisent le code : le confort se juge sur le Pixel.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import TutorialLaunch from '../components/TutorialLaunch.jsx'
import { LAUNCH_DOUX, LAUNCH_TIMING } from './tutorialLaunch.js'

const lire = (c) => readFileSync(new URL(c, import.meta.url), 'utf8')
const home = lire('../pages/HomePage.jsx')
const tuto = lire('../pages/TutorialPage.jsx')
const lanceur = lire('../components/TutorialLaunch.jsx')
const FROM = { left: 10, top: 20, width: 40, height: 40, opacity: 0.65 }
const moins = (on) => vi.stubGlobal('localStorage', { getItem: (k) => (k === 'ili_moins_effets' && on ? 'true' : null), setItem() {} })

afterEach(() => vi.unstubAllGlobals())

describe('entrée dans le tutoriel', () => {
  it('« Moins d’effets » : l’icône reste à sa place et s’efface en fondu, aucun déplacement', () => {
    globalThis.window ??= { innerWidth: 390, innerHeight: 844 }
    moins(true)
    for (const variant of ['accueil', 'liste']) {
      const html = renderToString(<TutorialLaunch from={FROM} variant={variant} />)
      expect(html).toContain('class="tl-launch tl-doux"')
      expect(html).toContain('left:10px;top:20px;width:40px;height:40px')
      expect(html).toContain('opacity:0.65;transition:opacity 500ms ease')
      expect(html).not.toMatch(/translate|scale\(/)
      expect(html).not.toContain('tl-presse')
    }
    expect(LAUNCH_DOUX).toEqual({ fade: 500, whoosh: 120, end: 800 })
  })
  it('réglage éteint : l’envol de la maquette, inchangé', () => {
    globalThis.window ??= { innerWidth: 390, innerHeight: 844 }
    moins(false)
    const html = renderToString(<TutorialLaunch from={FROM} variant="liste" />)
    expect(html).toContain('class="tl-launch"')
    expect(html).not.toContain('tl-doux')
    expect(html).toContain('tl-presse')
    expect(LAUNCH_TIMING.liste.end).toBe(2100)
  })
  it('le réglage est lu une fois, au toucher ; mêmes minuteurs (whoosh, fin) pour les deux versions', () => {
    expect(lanceur).toContain('const [doux] = useState(() => loadMoinsEffets())')
    expect(lanceur).toContain('const T = doux ? LAUNCH_DOUX : (LAUNCH_TIMING[variant] ?? LAUNCH_TIMING.accueil)')
    // le rendu doux vient APRÈS les hooks (même ordre de hooks dans les deux versions)
    expect(lanceur.indexOf('if (doux) {')).toBeGreaterThan(lanceur.indexOf('}, [T])'))
    // une fois lancée (classe tl-go), l'icône s'efface jusqu'à 0, sur place
    const bloc = lanceur.slice(lanceur.indexOf('if (doux) {'), lanceur.indexOf('const size = from.width'))
    expect(bloc).toContain("className={`tl-launch tl-doux${go ? ' tl-go' : ''}`}")
    expect(bloc).toContain('opacity: go ? 0 : from.opacity,')
    expect(bloc).not.toMatch(/transform|translate|scale/)
  })
  it('accueil : le reste de l’écran s’efface en simple fondu (ni flou ni glissement)', () => {
    expect(home).toContain('doux: loadMoinsEffets() })')
    expect(home).toContain("${launch?.doux ? ' hp-launch--doux' : ''}")
    expect(home).toContain('@keyframes hp-sortie-douce { from { opacity: 1; } to { opacity: 0; } }')
    expect(home).toContain('.hp-launch--doux .logo-container > * { filter: none !important; transform: none !important; }')
    expect(home).toContain('.hp-launch--doux .story-card { animation-name: hp-sortie-douce !important; }')
    // les règles douces viennent après celles de l'envol (elles l'emportent)
    expect(home.indexOf('.hp-launch--doux .story-card')).toBeGreaterThan(home.indexOf('.hp-launch .story-card {'))
  })
  it('arrivée : simple fondu de chaque élément (les traits ne poussent pas, rien ne monte)', () => {
    expect(tuto).toContain('const [arriveeDouce] = useState(() => loadMoinsEffets())')
    expect(tuto).toContain("data-arrivee-douce={arriveeDouce ? '' : undefined}")
    for (const c of ['tut-a-trait-haut', 'tut-a-trait-bas', 'tut-a-points', 'tut-a-consigne', 'tut-a-fleche-g', 'tut-a-fleche-d', 'tut-a-croix']) {
      expect(tuto, c).toContain(`.tut-arrivee[data-arrivee-douce] .${c}`)
    }
    expect(tuto).toContain('.tut-arrivee[data-arrivee-douce] .tut-a-croix { animation: tut-a-apparait 700ms ease backwards; }')
    expect(tuto.indexOf('[data-arrivee-douce] .tut-a-croix')).toBeGreaterThan(tuto.indexOf('.tut-arrivee .tut-a-croix {'))
  })
})

describe('vol du « ILi » (écran de fin → accueil)', () => {
  it('« Moins d’effets » : pas de vol, le logo apparaît en fondu à sa place ; l’arrivée est oubliée ensuite', () => {
    const i = home.indexOf('if (loadMoinsEffets()) {')
    const flip = home.indexOf('el.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`')
    expect(i).toBeGreaterThan(0)
    expect(i).toBeLessThan(flip)                 // décidé AVANT le vol
    const bloc = home.slice(i, home.indexOf('\n    }\n', i))
    expect(bloc).not.toMatch(/transform|translate|scale/)
    expect(bloc).toContain("el.style.transition = 'opacity 700ms ease'")
    expect(bloc).toContain("window.history.replaceState({ ...window.history.state, usr: null }, '')")
    expect(bloc).toContain('return () => { cancelAnimationFrame(raf); clearTimeout(done);')
  })
})

describe('ce qui ne change pas', () => {
  it('indice de départ, écran de fin : pas de « Moins d’effets »', () => {
    expect(lire('../components/StartScreen.jsx')).not.toContain('loadMoinsEffets')
    expect(lire('../components/EndScreen.jsx')).not.toContain('loadMoinsEffets')
  })
  it('le réglage du téléphone n’est toujours pas suivi', () => {
    for (const src of [home, tuto, lanceur]) expect(src).not.toContain('prefers-reduced-motion')
  })
})
