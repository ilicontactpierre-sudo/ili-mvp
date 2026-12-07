// Réglages des ambiances (brouillard, feu, pluie, neige, sous l'eau, soleil).
//
// Étape 0 du chantier des effets (30/11/2026) : valeurs recopiées À L'IDENTIQUE de
// l'ancien VfxOverlay.jsx (un seul fichier de 881 lignes). Rien n'a changé à l'écran.
// Étape 2 : pluie et neige remplacées par celles du laboratoire.
// Étape 3 : brouillard remplacé par celui du laboratoire (simulation fluide).
// Étape 4 : sous-marin remplacé par celui du laboratoire (eau derrière le texte).
// Chaque fonction renvoie un objet neuf : un effet peut le lire sans risquer de
// modifier le tableau de référence.

// ── Durées des fondus (ms) ──
export const FADE_IN       = 6000   // brouillard (labo, étape 3 : inchangé)
export const FADE_OUT      = 7000
export const FIRE_FADE_IN  = 3000   // étape 5 (labo) : le feu prend
export const FIRE_FADE_OUT = 4000   // étape 5 (labo) ; les braises s'éteignent en 3 s
export const EMBERS_FADE  = 3000
export const RAIN_FADE_IN  = 1200   // étape 2 (labo) : la pluie commence goutte à goutte
export const RAIN_FADE_OUT = 4000   // pendant que les dernières gouttes tombent
export const SNOW_FADE_IN  = 7000   // étape 2 (labo)
export const SNOW_FADE_OUT = 9000   // étape 2 (labo) : vrai fondu de sortie
export const UW_FADE_IN    = 4000   // étape 4 (labo)
export const UW_FADE_OUT   = 5000   // étape 4 (labo) : l'ondulation retombe pendant le fondu
export const SUN_FADE_IN   = 5000    // étape 6 (labo)
export const SUN_FADE_OUT  = 6000    // étape 6 (labo)

// ── Courbes des fondus ──
export const EASE       = 'cubic-bezier(0.37, 0, 0.63, 1)'
export const UW_EASE_IN = 'cubic-bezier(0.25, 0, 0.35, 1)'

// ── Brouillard (étape 3, 30/11/2026 : réglages du laboratoire, version 1795623183-ae00) ──
// Simulation fluide (vfx/fog.js). dens : densité de la brume de fond ; op : opacité finale.
// Ces valeurs sont celles du labo (validées par Pierre) : à baisser ici si le brouillard
// de Brooklyn paraît trop présent (avant l'étape 3, « léger » était à 0,18).
const FOG = {
  léger: { dens: 0.55, op: 0.62 },
  dense: { dens: 0.8,  op: 0.8 },
  épais: { dens: 1.05, op: 0.92 },
}
export function fogConfig(mode) {
  return { ...(FOG[mode] ?? FOG['léger']) } // mode inconnu : léger (comme avant)
}
// Réglages de la simulation (curseurs du labo) : amortissement, tourbillons, force du
// passage, sillage, retour au calme, mouvement de fond, retour sur le texte, chasse.
export const FOG_PARAMS = { damp: 0.8, curl: 18, force: 1, cut: 0.3, relax: 0.22, amb: 1, slow: 0.18, chase: 1.6 }
// Grilles : air 64 cases de large, brume 168 (hauteur selon le cadre).
export const FOG_GRID = { air: 64, mist: 168 }
// Calculs de pression par image (18 dans le labo) ; « Moins d'effets » : 10.
export const FOG_JACOBI = 18
export const FOG_JACOBI_MOINS = 10
// « Moins d'effets » (labo) : remous 40 %, tourbillons 40 %, la phrase ne pousse plus
// l'air, chasse 30 %, geste 30 % (+ l'atténuation CSS habituelle des ambiances).
export const FOG_MOINS = { amb: 0.4, curl: 0.4, chase: 0.3, gesture: 0.3 }
// Couleur de la brume (0 à 1) : claire en thème sombre, gris foncé en thème clair.
// Étape 3 bis (30/11/2026, choix « D » de Pierre) : en thème clair, la brume du labo
// (gris 0,68) ne se voyait presque pas ; elle est plus foncée ET plus épaisse.
// Le thème sombre est inchangé.
export const FOG_LIGHT_RGB = [0.42, 0.45, 0.49]   // thème clair (labo : 0,68 / 0,71 / 0,74)
export const FOG_LIGHT_THICKNESS = 1.5            // épaisseur en thème clair (× opacité, plafonnée à 1)
export function fogColor(isDark) {
  return isDark ? [0.8, 0.83, 0.86] : [...FOG_LIGHT_RGB]
}
export function fogOpacity(op, isDark) {
  return isDark ? op : Math.min(1, op * FOG_LIGHT_THICKNESS)
}

// ── Brouillard de secours (WebGL2 absent ou perdu) : nappes du labo (`fogB`) ──
// L : nombre de nappes ; op : opacité ; veil : voile uniforme.
const FOG_FALLBACK = {
  léger: { L: 2, op: 0.55, veil: 0 },
  dense: { L: 3, op: 0.8,  veil: 0.1 },
  épais: { L: 3, op: 0.95, veil: 0.28 },
}
export function fogFallbackConfig(mode) {
  return { ...(FOG_FALLBACK[mode] ?? FOG_FALLBACK['léger']) }
}
// Étape 3 ter (30/11/2026) : en thème clair, même choix « D » que la simulation (couleur
// FOG_LIGHT_RGB, épaisseur × FOG_LIGHT_THICKNESS via fogOpacity) ; sombre inchangé.
export function fogFallbackRgb(isDark) {
  return isDark ? [214, 220, 226] : FOG_LIGHT_RGB.map(v => Math.round(v * 255))
}

// ── Pluie (étape 2, 30/11/2026 : réglages du laboratoire, version 1795623183-ae00) ──
// n : gouttes pour un écran de 412 × 915 (proportionnel à la surface) ; sp : vitesse
// (px par image à 60 img/s) ; len : longueur ; ang : inclinaison (radians) ; gust : rafales ;
// splash : impacts au sol ; light : éclairs lointains.
const RAIN = {
  bruine:  { n: 240, sp: [6, 10],  len: [9, 17],  ang: 0.07, gust: 0.05, splash: false, light: false },
  averse:  { n: 420, sp: [12, 20], len: [16, 32], ang: 0.15, gust: 0.09, splash: true,  light: false },
  tempête: { n: 620, sp: [21, 36], len: [26, 58], ang: 0.34, gust: 0.2,  splash: true,  light: true },
}
// 3 plans de profondeur : opacité, épaisseur du trait, échelle (vitesse et longueur).
export const RAIN_LAYERS = [{ a: 0.13, w: 0.6, k: 0.55 }, { a: 0.22, w: 0.9, k: 0.8 }, { a: 0.34, w: 1.35, k: 1.1 }]

export function rainConfig(mode) {
  const c = RAIN[mode] ?? RAIN.averse // mode inconnu : averse
  return { ...c, sp: [...c.sp], len: [...c.len] }
}
export function rainRgb(isDark) {
  return isDark ? '205,218,240' : '70,90,125'
}

// ── Neige (étape 2, 30/11/2026 : réglages du laboratoire) ──
// n : flocons pour 412 × 915 ; sp : vitesse de chute ; sz : taille ; wind / gust : vent
// et rafales ; bokeh : gros flocons flous très proches (profondeur de champ).
const SNOW = {
  légère:   { n: 110, sp: [0.35, 0.8], sz: [1.6, 4.4], wind: 0.12, gust: 0.25, bokeh: 3 },
  normale:  { n: 210, sp: [0.5, 1.25], sz: [1.6, 5],   wind: 0.25, gust: 0.45, bokeh: 6 },
  blizzard: { n: 460, sp: [1.3, 3.2],  sz: [1.4, 4.6], wind: 2.4,  gust: 1.7,  bokeh: 5 },
}
// 3 plans : opacité et échelle.
export const SNOW_LAYERS = [{ a: 0.35, k: 0.55 }, { a: 0.6, k: 0.8 }, { a: 0.85, k: 1.15 }]

export function snowConfig(mode) {
  const c = SNOW[mode] ?? SNOW.normale // mode inconnu : normale
  return { ...c, sp: [...c.sp], sz: [...c.sz] }
}
export function snowRgb(isDark) {
  return isDark ? '238,243,252' : '115,130,158'
}

// « Moins d'effets » (pluie, neige) : 40 % des particules, vent et rafales de moitié,
// aucun geste au changement de segment, aucun éclair.
export const MOINS_PART = 0.4

// ── Soleil (étape 6, 07/12/2026 : réglages du laboratoire, `sunB`, version
// 1795623183-ae00, validé par Pierre le 07/12) ──
// x, y : position du soleil dans le cadre (0 à 1 ; y > 1 ou < 0 : hors champ) ;
// r : rayon du disque (px) ; core / hal / sky : couleurs du disque, du halo et du voile
// du ciel ; ray : force des rayons ; nRay : rayons fins (les larges en ont 60 %) ;
// dust : poussières dans la lumière ; wash : force du voile du ciel.
const SUN = {
  aube: {
    dark:  { core: '255,214,160', hal: '255,150,70',  sky: '255,120,70' },
    light: { core: '255,196,110', hal: '255,176,78',  sky: '255,192,118' },
    x: 0.1, y: 0.84, r: 34, ray: 0.55, nRay: 8, dust: 46, wash: 0.3,
  },
  zénith: {
    dark:  { core: '255,250,228', hal: '255,226,150', sky: '255,232,180' },
    light: { core: '255,228,140', hal: '255,212,108', sky: '255,224,140' },
    x: 0.6, y: -0.05, r: 30, ray: 0.42, nRay: 9, dust: 60, wash: 0.2,
  },
  crépuscule: {
    dark:  { core: '255,170,110', hal: '255,112,60',  sky: '170,70,100' },
    light: { core: '255,164,84',  hal: '250,142,60',  sky: '245,162,108' },
    x: 0.9, y: 0.8, r: 40, ray: 0.6, nRay: 7, dust: 40, wash: 0.34,
  },
}
// Mode inconnu : zénith.
export function sunConfig(mode, isDark = true) {
  const m = SUN[mode] ? mode : 'zénith'
  const { dark, light, ...rest } = SUN[m]
  return { ...rest, ...(isDark ? dark : light), mode: m }
}
// Thème clair : la lumière teinte le papier. Labo : k = 0,62, couleurs rosées, poussières
// à 50 % : presque invisible sur le Pixel. Choix « C » de Pierre (07/12/2026, comparaison
// de 4 dosages) : lumière à pleine force, couleurs plus dorées, poussières à 75 %.
export const SUN_LIGHT_K = 1
export const SUN_LIGHT_DUST = 0.75
// « Moins d'effets » (règle du labo seule, sans atténuation CSS : décision du 07/12) :
// mouvements à moitié, rayons immobiles et à 60 %, 1/4 des poussières (toujours les
// mêmes), ni nuage ni tourbillon au changement de segment.
// Décision du 07/12 après essai sur le Pixel : en plus, tout le soleil à 40 % (intensité
// du labo, que l'étape 6 avait oubliée).
export const SUN_MOINS = { speed: 0.5, rays: 0.6, part: 0.25, intensity: 0.4 }
// Retouches du 07/12/2026 après l'essai de Pierre sur le Pixel (le labo les rendait
// presque invisibles) :
//  - nuage : la lumière entière baisse au passage (de 18 à 40 % au plus fort, selon le
//    nuage), plus seulement les rayons ;
//  - tourbillon : zone 1,5 fois plus large, et les poussières soufflées s'allument un
//    instant (elles « attrapent la lumière »), puis s'éteignent en ~0,8 s.
export const SUN_CLOUD_GLOW = 0.73
// Retouche du 07/12 (soir, essai de Pierre : « ça réagit avec ~0,7 s de retard ») : le
// tourbillon part tout de suite (attack : montée en ~6 % de sa durée, soit ~0,1 s, au lieu
// d'une cloche dont le maximum arrivait à mi-durée), puis s'éteint doucement.
// Retouche du 07/12 (soir, 2e essai de Pierre : « trop violent, on dirait qu'on les chasse ;
// bien plus doux, mais naturel ») : force à 20 % de celle du labo et poussée vers
// l'extérieur réduite (0,25 au lieu de 0,6) : les poussières tournoient plus qu'elles ne
// fuient. Mesuré : vitesse au plus fort 20 px/s (labo 86 ; dérive normale ≈ 6), écart
// maximal dû au tourbillon 80 px (labo > 300).
export const SUN_GUST = { radius: 1.5, glint: 0.9, fade: 0.8, attack: 0.06, force: 0.2, push: 0.25 }
// (divisée par sa valeur la plus haute, 0,670 vers 13 % de la durée : même force maximale
// qu'avant, simplement atteinte tout de suite)
export const SUN_GUST_PEAK = 0.670345
export const sunGustEnvelope = (u) => (u <= 0 || u >= 1 ? 0 : (1 - Math.exp(-u / SUN_GUST.attack)) * (1 - u) ** 2 / SUN_GUST_PEAK)
// Qualité automatique du soleil (07/12 : le Pixel était descendu à « netteté 1 » à
// cause du chargement de la page) : rien n'est mesuré pendant les 3 premières secondes,
// ni pendant 3 s après chaque retour dans l'app, et il faut deux mesures lentes
// d'affilée (2 × 1,5 s) pour baisser d'un cran.
export const SUN_QUALITY = { warmupMs: 3000, windows: 2 }

// ── Sous l'eau (étape 4, 01/12/2026 : réglages du laboratoire, `underwaterB`, version
// 1795623183-ae00, validée par Pierre le 26/11) ──
// top / deep : couleur de l'eau en haut et en bas (0 à 1) ; light : couleur des reflets et
// rayons ; caus / rays : force des reflets et des rayons ; snow : particules en suspension
// (pour 412 × 915) ; glow : lueurs vivantes (abysse) ; amp : ondulation du texte (px).
const UW = {
  surface: {
    dark:  { top: [0.08, 0.16, 0.19], deep: [0.025, 0.06, 0.08], light: [0.42, 0.58, 0.6], caus: 0.32, rays: 0.22, snow: 34, glow: false },
    light: { top: [0.85, 0.86, 0.85], deep: [0.66, 0.69, 0.7], light: [0.97, 0.96, 0.93], caus: 0.45, rays: 0.25, snow: 26, glow: false },
    amp: 18,
  },
  profond: {
    dark:  { top: [0.05, 0.11, 0.17], deep: [0.01, 0.035, 0.065], light: [0.3, 0.45, 0.5], caus: 0.18, rays: 0.16, snow: 54, glow: false },
    light: { top: [0.72, 0.74, 0.75], deep: [0.5, 0.54, 0.57], light: [0.9, 0.9, 0.88], caus: 0.3, rays: 0.2, snow: 40, glow: false },
    amp: 21,
  },
  abyssal: {
    dark:  { top: [0.035, 0.075, 0.13], deep: [0.005, 0.015, 0.04], light: [0.2, 0.35, 0.42], caus: 0, rays: 0.06, snow: 70, glow: true },
    light: { top: [0.56, 0.59, 0.61], deep: [0.36, 0.39, 0.42], light: [0.8, 0.8, 0.78], caus: 0, rays: 0.1, snow: 50, glow: true },
    amp: 24,
  },
}
export function underwaterConfig(mode, isDark) {
  const m = UW[mode] ? mode : 'profond' // mode inconnu : profond
  const c = UW[m][isDark ? 'dark' : 'light']
  return { ...c, top: [...c.top], deep: [...c.deep], light: [...c.light], amp: UW[m].amp, abyss: m === 'abyssal' }
}
// « Moins d'effets » (labo) : mouvements ralentis de moitié, 1/4 des particules (abysse :
// 2 lueurs sur 5, 3 grosses particules sur 9), ondulation du texte à 30 %, pas de poussée
// au changement de segment. L'eau elle-même n'est pas atténuée (c'est un fond).
export const UW_MOINS = { speed: 0.5, part: 0.25, amp: 0.3 }

// ── Feu fluide (étape 5, 03/12/2026) : réglages du laboratoire (`fogC` sorte 2, `fireC`,
// `embersLayer`, version 1795623183-ae00). Mode inconnu ou vide : bougie (comme avant).
// heat : chaleur du foyer ; buoy : poussée de l'air chaud ; fire = [hauteur du foyer,
// fréquence des langues, largeur si foyer unique (bougie), refroidissement] ; glow : lueur
// sur la page ; pool : lueur ronde (bougie) ou nappe venue du bas ; burst = [écart
// minimal et maximal entre deux gerbes (ms), puissance] (fréquences gardées le 03/12).
export const FIRE_MODES = {
  bougie:  { heat: 0.9,  buoy: 0.4,  fire: [0.025, 3, 0.07, 1.7], glow: 0.55, pool: 1, burst: [9000, 18000, 0.5] },
  brasier: { heat: 0.75, buoy: 0.46, fire: [0.03, 9, 0, 2.1],     glow: 0.3,  pool: 0, burst: [4000, 10000, 1.6] },
  inferno: { heat: 0.8,  buoy: 0.54, fire: [0.04, 7.5, 0, 1.75],  glow: 0.45, pool: 0, burst: [2500, 7000, 1.7] },
}
export function fireConfig(mode) {
  const m = FIRE_MODES[mode] ? mode : 'bougie'
  return { mode: m, ...FIRE_MODES[m] }
}
// Simulation du feu (labo) : tourbillons 18 × 0,7, mouvement de fond 1 × 0,35, pas de
// poussée du texte, amortissement 0,8.
export const FIRE_PARAMS = { damp: 0.8, curl: 18 * 0.7, amb: 0.35 }
// « Moins d'effets » (labo, décision du 03/12 : SANS l'atténuation CSS 0,35, sinon le feu
// disparaît presque) : remous et tourbillons à 40 %, vacillement à 25 %, ni baisses
// soudaines ni gerbes, braises 4 fois moins nombreuses et 2 fois plus lentes, pas de
// braises floues, aucune réaction au changement de segment.
export const FIRE_MOINS = { amb: 0.4, curl: 0.4, flick: 0.25, part: 0.25, speed: 0.5 }
// Braises (labo, `embersLayer`) : emb = braises par seconde × 2, bok = grosses braises
// floues, h = hauteur d'où elles partent, dust = poussière de braises, fx = écart des
// étincelles d'une gerbe.
export const EMBERS_MODES = {
  bougie:  { emb: 8,   bok: 1,  h: 0.03, dust: 24,  fx: 0.5 },
  brasier: { emb: 100, bok: 8,  h: 0.12, dust: 110, fx: 0.3 },
  inferno: { emb: 180, bok: 14, h: 0.25, dust: 170, fx: 0.3 },
}
export function embersColors(isDark) {
  return isDark
    ? { lines: ['255,206,130', '255,140,60', '220,80,30'], maxA: 0.9, bok: '255,170,90', dustA: '255,190,110', dustB: '255,150,80', bokA: 0.16, dustK: 0.75 }
    : { lines: ['190,70,15', '190,70,15', '170,60,15'], maxA: 0.6, bok: '220,110,40', dustA: '190,80,20', dustB: '170,60,15', bokA: 0.1, dustK: 0.5 }
}

// ── Machine à fumée (étape 5 bis, 07/12/2026) : réglages du laboratoire (`fogC` sorte 3,
// version 1795623183-ae00). Mode inconnu ou vide : léger.
// dens : quantité de fumée par jet ; op : opacité ; every : écart entre deux salves de
// jets (ms, tiré au hasard) ; n : jets au plus par salve.
export const MACHINE_MODES = {
  léger: { dens: 0.9, op: 0.62, every: [6000, 11000], n: 1 },
  dense: { dens: 1,   op: 0.72, every: [3500, 7000],  n: 2 },
  épais: { dens: 1.1, op: 0.82, every: [1800, 4000],  n: 3 },
}
export function machineConfig(mode) {
  const m = MACHINE_MODES[mode] ? mode : 'léger'
  return { mode: m, ...MACHINE_MODES[m] }
}
// Simulation (labo) : tourbillons 18 × 1,4, fumée plus fine (240 de large), elle
// s'efface lentement (retour au calme 0,05) ; le reste comme le brouillard.
export const MACHINE_PARAMS = { curl: 18 * 1.4, amb: 1, relax: 0.05, mist: 240 }
// Qualité automatique : pression 18 → 12 → 8, puis fumée 240 → 168.
export const MACHINE_QUALITY = [
  { jacobi: 18, mist: 240 },
  { jacobi: 12, mist: 240 },
  { jacobi: 8, mist: 240 },
  { jacobi: 8, mist: 168 },
]
// « Moins d'effets » (labo + atténuation CSS 0,35 des ambiances, décision du 03/12) :
// remous et tourbillons à 40 %, la phrase ne pousse plus l'air ni ne creuse la fumée,
// geste à 30 %, jets à moitié de puissance et deux fois plus rares.
export const MACHINE_MOINS = { amb: 0.4, curl: 0.4, gesture: 0.3, jet: 0.5, every: 2 }
export const MACHINE_FADE_IN = 6000    // labo
export const MACHINE_FADE_OUT = 7000   // labo
// Couleur (0 à 1) : la fumée du labo. Thème clair : à juger sur le Pixel (voir 3 bis).
export function machineColor(isDark) {
  return isDark ? [0.84, 0.86, 0.885] : [0.6, 0.63, 0.66]
}
