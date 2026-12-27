// Morceaux communs aux deux prompts (étape 3a, 24/12/2026) : mise en forme et orchestration.
import { parseInlineSegments } from './inlineFunctions.jsx'

export const oneLine = (v) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim()
export const rawText = (seg) => (typeof seg === 'string' ? seg : typeof seg?.text === 'string' ? seg.text : '')

// Texte sans balises. Les paroles mises en couleur perdent souvent leurs guillemets : on les
// remet, sinon l'orchestration confond dialogue et narration.
export function spokenText(text) {
  return parseInlineSegments(text).map((p) => {
    if (p.type === 'text') return p.value
    if (p.name === 'chiffres_up' || p.name === 'chiffres_down') return p.args[1] || p.content || ''
    const c = p.content ?? ''
    if (p.name === 'couleur' && c.trim().split(/\s+/).length > 3 && !/["«“]/.test(c)) return `« ${c.trim()} »`
    return c
  }).join('').replace(/\s+/g, ' ').trim()
}

export function workLines(work = {}) {
  const lines = [['Titre', work?.title], ['Genre', work?.genre], ['Humeur', work?.mood], ['Résumé', work?.description]]
    .filter(([, v]) => oneLine(v)).map(([k, v]) => `- ${k} : ${oneLine(v)}`)
  return lines.length ? ['## L\'œuvre', ...lines, 'Le ton de chaque scène prime toujours sur le genre.', ''] : []
}

// Réglages de l'auteur : des lignes déjà rédigées. Rien à dire : rien dans le prompt.
export function authorLines(lines) {
  const list = (lines || []).map(oneLine).filter(Boolean)
  return list.length ? ['## Ce que veut l\'auteur', 'Ces indications orientent tes choix ; le texte décide où et quand. Elles priment sur les conseils qui suivent.', ...list.map((l) => `- ${l}`), ''] : []
}

// Un jeu en une ligne : ce que vit le lecteur, et ce qui s'entend déjà (voir GameOverlay.jsx).
export function gameLine(game) {
  const q = (v) => (oneLine(v) ? ` « ${oneLine(v).slice(0, 160)} »` : '')
  const g = game || {}
  switch (g.type) {
    case 'message_smart': return `message reçu sur un téléphone${q(g.text)}${g.notificationSound === false ? ' — muet' : ' — joue déjà son son de notification'}`
    case 'image': return /\.(mov|mp4|webm|m4v)(\?|$)/i.test(g.imageUrl || '')
      ? `vidéo créée par l'auteur${q(g.caption)}${g.videoMuted ? ' — muette' : ' — a sa propre bande-son'}`
      : `image choisie par l'auteur${q(g.caption)} — muette`
    case 'code': return 'digicode, le lecteur tape lui-même le code — joue déjà un bip par touche'
    case 'sound_check': return 'réglage du volume avant la lecture, hors de l\'histoire — n\'y pose rien'
    default: return `${g.type || 'jeu'}${q(g.text || g.prompt || g.caption)}`
  }
}

// Une ligne par segment ; null pour un segment vide.
export function segmentLine(seg, i, { mark = '', plain = false } = {}) {
  const head = `[${i + 1}]${mark}`
  if (seg?.pause != null) return `${head} ⏸ PAUSE ${seg.pause} ms`
  if (seg?.gameMode?.type) return `${head} 🎮 JEU : ${gameLine(seg.gameMode)}`
  const text = plain ? spokenText(rawText(seg)) : rawText(seg).trim()
  return text ? `${head}${seg?.isChapter === true ? ' (chapitre)' : ''} ${text}` : null
}

export const RHYTHM = `## Tenir le lecteur
Le lecteur doit avoir envie du segment suivant, sans jamais sortir de l'histoire.
- N'interviens que si l'histoire y gagne. Une scène peut rester nue, si c'est un choix.
- La surprise vient de l'intérieur du récit : un objet, un lieu, une sensation du personnage, un détail que personne n'aurait relevé. Jamais un effet spectaculaire plaqué dessus.
- Un procédé s'use dès qu'on le reconnaît. Change de nature d'un moment à l'autre ; ce sont les passages calmes qui donnent leur force aux moments marqués.
- Aucun quota. Mais si une douzaine de segments passent sans rien de nouveau pour le lecteur, demande-toi : calme voulu, ou oubli ? Les oublis arrivent surtout au milieu des textes longs.`
