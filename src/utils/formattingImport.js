// ─────────────────────────────────────────────────────────────────────────────
// Vérifications de l'import de la mise en forme automatique (étape 1 du
// chantier « qualité des prompts », 10/12/2026). Fonctions pures, testées
// dans formattingImport.test.js.
//
// - texte de l'auteur intact (balises retirées) : sinon le segment est refusé
//   par défaut, l'auteur peut l'accepter quand même ;
// - balises valides : une valeur inconnue (ex. tremble:rapide) est remplacée
//   par la valeur par défaut, avec un avertissement ;
// - empreinte du texte prise à la génération du prompt ;
// - noms de police du prompt traduits en vraie police.
// ─────────────────────────────────────────────────────────────────────────────
import { parseInlineSegments, INLINE_FUNCTIONS } from './inlineFunctions.jsx'

const INTENSITIES = ['faible', 'moyen', 'fort']
const SPEEDS = ['lent', 'normal', 'rapide']
const isNumber = (v) => v !== '' && v !== undefined && Number.isFinite(Number(v))

// Pour chaque fonction : une règle par argument (liste de mots permis ou
// nombre). Les valeurs par défaut viennent de INLINE_FUNCTIONS.
const ARG_RULES = {
  pulse: [INTENSITIES, SPEEDS],
  tremble: [INTENSITIES],
  glitch: [INTENSITIES, ['', 'loop', 'once']],
  rupture: ['number', SPEEDS],
  couleur: ['hex'],
  taille: ['number'],
  fondu_mot: ['number', SPEEDS],
  apparition: ['number', SPEEDS],
  chiffres_up: ['number', 'number'],
  chiffres_down: ['number', 'number'],
}

function argIsValid(rule, value) {
  if (Array.isArray(rule)) return rule.includes(value)
  if (rule === 'number') return isNumber(value)
  if (rule === 'hex') return /^#[0-9a-f]{3,8}$/i.test(value || '')
  return true
}

// Texte tel que le lecteur le lit, balises retirées. Contrairement à
// toPlainText (fait pour les aperçus), le texte censuré est gardé : on
// vérifie ici que le texte de l'auteur n'a pas changé.
export function readableText(text) {
  if (typeof text !== 'string' || text === '') return ''
  return parseInlineSegments(text).map((seg) => {
    if (seg.type === 'text') return seg.value
    if (seg.name === 'chiffres_up' || seg.name === 'chiffres_down') {
      const to = seg.args[1]
      if (to !== undefined && to !== '') return to
      return seg.content ?? ''
    }
    return seg.content ?? ''
  }).join('').replace(/\s+/g, ' ').trim()
}

// Compare le texte d'origine et celui de Claude. Renvoie le passage changé
// (avec un peu de contexte) pour l'afficher en rouge.
export function checkTextIntact(oldText, newText) {
  const before = readableText(oldText)
  const after = readableText(newText)
  if (before === after) return { intact: true }
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start++
  let endB = before.length
  let endA = after.length
  while (endB > start && endA > start && before[endB - 1] === after[endA - 1]) { endB--; endA-- }
  const ctx = 20
  const from = Math.max(0, start - ctx)
  return {
    intact: false,
    prefix: (from > 0 ? '…' : '') + before.slice(from, start),
    removed: before.slice(start, endB),
    added: after.slice(start, endA),
    suffix: before.slice(endB, endB + ctx) + (endB + ctx < before.length ? '…' : ''),
  }
}

// Répare les balises d'un texte : valeur inconnue → valeur par défaut.
// Signale aussi les fonctions inconnues et les balises mal formées
// (imbriquées), sans les modifier.
export function repairInlineTags(text) {
  const warnings = []
  if (typeof text !== 'string' || text === '') return { text: text || '', warnings }
  const parts = parseInlineSegments(text)
  const malformed = parts.some((seg) => (seg.type === 'text'
    ? seg.value.includes('</') || seg.value.includes('/>')
    : (seg.content || '').includes('</')))
  if (malformed) warnings.push('balise mal formée ou imbriquée : elle s\'afficherait telle quelle')
  const out = parts.map((seg) => {
    if (seg.type === 'text') return seg.value
    const def = INLINE_FUNCTIONS[seg.name]
    if (!def) {
      warnings.push(`fonction inconnue « ${seg.name} »`)
      return seg.raw
    }
    const rules = ARG_RULES[seg.name]
    if (!rules) return seg.raw
    let changed = false
    const args = seg.args.slice()
    rules.forEach((rule, i) => {
      const value = args[i]
      if (value === undefined || value === '') return
      if (!argIsValid(rule, value)) {
        const fallback = def.params?.[i]?.default ?? ''
        warnings.push(`${seg.name} : « ${value} » n'existe pas, remplacé par « ${fallback || 'valeur par défaut'} »`)
        args[i] = fallback
        changed = true
      }
    })
    if (!changed) return seg.raw
    while (args.length && args[args.length - 1] === '') args.pop()
    const argsPart = args.length ? `:${args.join(';')}` : ''
    const contentPart = seg.content !== null ? `|${seg.content}` : ''
    return `</${seg.name}${argsPart}${contentPart}/>`
  })
  return { text: out.join(''), warnings }
}

// Noms de police du prompt → vraie police (celles de global.css et index.html).
const FONT_MAP = {
  benedict: "'Benedict Regular', serif",
  terminal: "'VT323', monospace",
}
export function mapFontFamily(value) {
  if (value === null || value === undefined || value === '') return { value: value ?? null, warning: null }
  const key = String(value).trim().toLowerCase()
  if (FONT_MAP[key]) return { value: FONT_MAP[key], warning: null }
  if (Object.values(FONT_MAP).includes(value)) return { value, warning: null }
  return { value, warning: `police « ${value} » inconnue : elle risque de ne pas s'afficher` }
}

// Empreinte du texte au moment où le prompt est généré : si une pause a été
// ajoutée ou un segment modifié entre-temps, les numéros ne correspondent plus.
export function formattingFingerprint(segments) {
  return (segments || []).map((seg) => {
    if (typeof seg === 'string') return seg
    if (!seg) return ''
    if (seg.pause != null) return `⏸${seg.pause}`
    return seg.text || ''
  })
}
export function fingerprintDiffers(fingerprint, segments) {
  if (!fingerprint) return false
  const now = formattingFingerprint(segments)
  if (now.length !== fingerprint.length) return true
  return now.some((t, i) => t !== fingerprint[i])
}
