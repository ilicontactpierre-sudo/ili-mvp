// Réglages des ambiances (brouillard, feu, pluie, neige, sous l'eau, soleil).
//
// Étape 0 du chantier des effets (30/11/2026) : valeurs recopiées À L'IDENTIQUE de
// l'ancien VfxOverlay.jsx (un seul fichier de 881 lignes). Rien n'a changé à l'écran.
// Étape 2 : pluie et neige remplacées par celles du laboratoire.
// Chaque fonction renvoie un objet neuf : un effet peut le lire sans risquer de
// modifier le tableau de référence.

// ── Durées des fondus (ms) ──
export const FOG_OPACITY   = { léger: 0.18, dense: 0.55, épais: 0.75 }
export const FADE_IN       = 6000
export const FADE_OUT      = 7000
export const FIRE_FADE_IN  = 2500
export const FIRE_FADE_OUT = 3500
export const RAIN_FADE_IN  = 1200   // étape 2 (labo) : la pluie commence goutte à goutte
export const RAIN_FADE_OUT = 4000   // pendant que les dernières gouttes tombent
export const SNOW_FADE_IN  = 7000   // étape 2 (labo)
export const SNOW_FADE_OUT = 9000   // étape 2 (labo) : vrai fondu de sortie
export const UW_FADE_IN    = 5000
export const UW_FADE_OUT   = 6000
export const SUN_FADE_IN   = 14000
export const SUN_FADE_OUT  = 10000

// ── Courbes des fondus ──
export const EASE       = 'cubic-bezier(0.37, 0, 0.63, 1)'
export const UW_EASE_IN = 'cubic-bezier(0.25, 0, 0.35, 1)'

// ── Brouillard : opacité visée selon le mode (léger par défaut) ──
export function fogTargetOpacity(mode) {
  return FOG_OPACITY[mode] ?? FOG_OPACITY['léger']
}

// ── Brouillard : couleur des nappes (blanc en thème sombre, brun très foncé en clair) ──
export function fogRgb(isDark) {
  return isDark ? '255,255,255' : '40,35,30'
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

// ── Soleil ──
// xCenter : position horizontale dominante [0..1]
// yBase   : hauteur de base (0=haut, 1=bas)
// arcH    : amplitude verticale de l'arc
// cycleDur: durée d'un aller-retour complet (ms)
// palette : [diskRGB, coronaRGB] selon température
const SUN = {
  aube: {
    xCenter: 0.14, yBase: 0.72, arcH: 0.12,
    cycleDur: 160000,
    diskRGB:   [255, 175, 80],   // orangé chaud
    coronaRGB: [255, 140, 40],
    diskAlpha: 0.95,
    diskRadius: 32,
  },
  zénith: {
    xCenter: 0.50, yBase: 0.18, arcH: 0.10,
    cycleDur: 200000,
    diskRGB:   [255, 248, 200],  // blanc-jaune
    coronaRGB: [255, 230, 140],
    diskAlpha: 0.98,
    diskRadius: 28,
  },
  crépuscule: {
    xCenter: 0.86, yBase: 0.68, arcH: 0.10,
    cycleDur: 160000,
    diskRGB:   [255, 110, 50],   // rouge-orangé
    coronaRGB: [255, 80, 20],
    diskAlpha: 0.95,
    diskRadius: 36,
  },
}
const SUN_DEFAULT = {
  xCenter: 0.50, yBase: 0.30, arcH: 0.15,
  cycleDur: 180000,
  diskRGB: [255, 220, 120], coronaRGB: [255, 200, 80],
  diskAlpha: 0.95, diskRadius: 30,
}

export function sunConfig(mode) {
  const c = SUN[mode] ?? SUN_DEFAULT
  return { ...c, diskRGB: [...c.diskRGB], coronaRGB: [...c.coronaRGB] }
}

// ── Sous l'eau ──
export function underwaterConfig(mode, isDark) {
  return {
    surface: {
      filterStr: isDark
        ? 'hue-rotate(160deg) saturate(1.4) brightness(0.88) sepia(0.18)'
        : 'hue-rotate(155deg) saturate(1.6) brightness(0.92) sepia(0.12)',
      overlayOp: 0.04, causticOp: 0.13,
      causticColor: isDark ? '80,180,200' : '40,140,180',
      dispScale: 12,
    },
    profond: {
      filterStr: isDark
        ? 'hue-rotate(185deg) saturate(1.8) brightness(0.72) sepia(0.35)'
        : 'hue-rotate(180deg) saturate(2.0) brightness(0.78) sepia(0.28)',
      overlayOp: 0.10, causticColor: isDark ? '50,140,170' : '20,100,150', causticOp: 0.22,
      dispScale: 18,
    },
    abyssal: {
      filterStr: isDark
        ? 'hue-rotate(210deg) saturate(2.2) brightness(0.48) sepia(0.60)'
        : 'hue-rotate(205deg) saturate(2.4) brightness(0.55) sepia(0.55)',
      overlayOp: 0.20, causticColor: isDark ? '20,80,120' : '10,50,90', causticOp: 0.10,
      dispScale: 26,
    },
  }[mode] ?? {
    filterStr: 'hue-rotate(160deg) saturate(1.4) brightness(0.88)',
    overlayOp: 0.06, causticColor: '60,160,190', causticOp: 0.14,
    dispScale: 14,
  }
}

// ── Feu : couleurs et intensités (bougie par défaut) ──
export function fireConfig(mode, isDark) {
  const m = mode || 'bougie'
  return {
    mode: m,
    fa:  isDark ? '210,100,5'  : '160,70,0',
    fb2: isDark ? '230,140,10' : '180,100,0',
    fc2: isDark ? '255,80,0'   : '200,40,0',
    baseIntensity: m === 'bougie' ? 0.32 : m === 'brasier' ? 0.80 : 1.0,
    topIntensity:  m === 'brasier' ? 0.45 : m === 'inferno' ? 0.75 : 0,
  }
}
