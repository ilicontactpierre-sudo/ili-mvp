// Réglages des ambiances (brouillard, feu, pluie, neige, sous l'eau, soleil).
//
// Étape 0 du chantier des effets (30/11/2026) : valeurs recopiées À L'IDENTIQUE de
// l'ancien VfxOverlay.jsx (un seul fichier de 881 lignes). Rien n'a changé à l'écran.
// Chaque fonction renvoie un objet neuf : un effet peut le lire sans risquer de
// modifier le tableau de référence.

// ── Durées des fondus (ms) ──
export const FOG_OPACITY   = { léger: 0.18, dense: 0.55, épais: 0.75 }
export const FADE_IN       = 6000
export const FADE_OUT      = 7000
export const FIRE_FADE_IN  = 2500
export const FIRE_FADE_OUT = 3500
export const RAIN_FADE_IN  = 3000
export const RAIN_FADE_OUT = 4000
export const SNOW_FADE_IN  = 10000
export const SNOW_FADE_OUT = 12000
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

// ── Pluie ──
const RAIN = {
  bruine:  { count: 280, lenMin: 8,   lenMax: 18,  speedMin: 5,   speedMax: 11,  angleRad: 0.06, widthMin: 0.4, widthMax: 0.8, opMin: 0.13, opMax: 0.28 },
  averse:  { count: 360, lenMin: 14,  lenMax: 30,  speedMin: 11,  speedMax: 20,  angleRad: 0.18, widthMin: 0.5, widthMax: 1.0, opMin: 0.13, opMax: 0.28 },
  tempête: { count: 500, lenMin: 22,  lenMax: 55,  speedMin: 22,  speedMax: 40,  angleRad: 0.45, widthMin: 0.6, widthMax: 1.3, opMin: 0.13, opMax: 0.28 },
}
const RAIN_DEFAULT = { count: 320, lenMin: 10, lenMax: 22, speedMin: 8, speedMax: 16, angleRad: 0.18, widthMin: 0.5, widthMax: 1.0, opMin: 0.13, opMax: 0.26 }

export function rainConfig(mode) {
  return { ...(RAIN[mode] ?? RAIN_DEFAULT) }
}

// ── Neige ──
const SNOW = {
  légère:  { count: 90,  radMin: 0.8, radMax: 2.2, speedMin: 0.4, speedMax: 1.1, driftAmp: 22, driftFreq: 0.0008, opMin: 0.10, opMax: 0.28 },
  normale: { count: 180, radMin: 1.0, radMax: 3.0, speedMin: 0.6, speedMax: 1.8, driftAmp: 35, driftFreq: 0.0012, opMin: 0.12, opMax: 0.32 },
  blizzard:{ count: 340, radMin: 0.8, radMax: 3.5, speedMin: 1.2, speedMax: 3.5, driftAmp: 70, driftFreq: 0.0022, opMin: 0.14, opMax: 0.38 },
}
const SNOW_DEFAULT = { count: 140, radMin: 1.0, radMax: 2.8, speedMin: 0.5, speedMax: 1.5, driftAmp: 30, driftFreq: 0.001, opMin: 0.12, opMax: 0.30 }

export function snowConfig(mode) {
  return { ...(SNOW[mode] ?? SNOW_DEFAULT) }
}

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
