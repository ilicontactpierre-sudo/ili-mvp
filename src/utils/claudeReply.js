// Lecture d'une réponse de Claude collée dans l'admin (étape 3a, 24/12/2026).
// Le copier-coller, ou un passage par un éditeur de texte, ajoute parfois des espaces insécables
// et des séparateurs de ligne invisibles (U+2028) : JSON.parse les refuse. On les remplace hors
// des textes ; dans les textes, l'espace insécable de l'auteur est gardé.
const isOddSpace = (c) => c === '\u00a0' || c === '\u202f' || c === '\ufeff' || c === '\u200b'

export function cleanReply(raw) {
  return String(raw || '').replace(/[\u2028\u2029]/g, '\n')
    .replace(/<script>[\s\S]*?<\/script>/gi, '')
    .replace(/```json/gi, '').replace(/```/g, '')
}

// Le tableau JSON qui commence à `start` : { value, end }. value vaut null s'il est illisible ;
// end vaut -1 si le crochet n'est jamais refermé. Les crochets écrits dans un texte ne comptent pas.
function readArrayAt(text, start) {
  let depth = 0
  let quoted = false
  let out = ''
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '\\') { out += c + (text[i + 1] ?? ''); i++; continue }
      if (c === '\n' || c === '\r') { out += ' '; continue }
      out += c
      if (c === '"') quoted = false
      continue
    }
    if (c === '"') quoted = true
    if (c === '[') depth++
    if (c === ']') depth--
    out += isOddSpace(c) ? ' ' : c
    if (depth === 0) {
      try { return { value: JSON.parse(out), end: i } } catch { return { value: null, end: i } }
    }
  }
  return { value: null, end: -1 }
}

export function jsonArrays(text) {
  const arrays = []
  let i = text.indexOf('[')
  while (i !== -1) {
    const { value, end } = readArrayAt(text, i)
    if (end === -1) break
    if (Array.isArray(value)) arrays.push(value)
    i = text.indexOf('[', end + 1)
  }
  return arrays
}

// Découpe la réponse d'après ses titres (« ### PAUSES », ou « PAUSES » seul : les ### se perdent
// souvent au copier-coller). Un titre est seul sur sa ligne ; à défaut, le mot n'importe où.
// Renvoie { nom: tableau | null } ; null = titre absent.
export function replySections(raw, names) {
  const text = cleanReply(raw)
  const found = names.map((name) => {
    const alone = text.search(new RegExp(`^[ \\t]*(?:#+[ \\t]*)?\\**${name}\\**[ \\t]*:?[ \\t]*$`, 'mi'))
    return { name, at: alone !== -1 ? alone : text.search(new RegExp(`\\b${name}\\b`)) }
  }).filter((m) => m.at !== -1).sort((a, b) => a.at - b.at)
  const out = Object.fromEntries(names.map((n) => [n, null]))
  found.forEach((m, k) => {
    const end = k + 1 < found.length ? found[k + 1].at : text.length
    out[m.name] = jsonArrays(text.slice(m.at, end))[0] || []
  })
  return { sections: out, any: found.length > 0, arrays: jsonArrays(text) }
}
