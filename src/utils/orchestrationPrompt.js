// Prompt d'orchestration (réécrit à l'étape 3a, 24/12/2026, d'après les essais 0 et 1 sur Brooklyn).
// Claude voit les jeux, les effets visuels et le plan de la mise en forme. Ses trois requêtes en
// anglais servent au choix du son (utils/soundRanking.js). Fonction pure : aucun état, aucun React.
import { RHYTHM, workLines, authorLines, segmentLine } from './promptParts.js'
import { scenePlanLines } from './scenePlan.js'
import { rangePromptLines } from './orchestrationRange.js'

const VFX_NAMES = {
  fog: 'brouillard ou fumée', machine: 'fumée de scène', fire: 'feu', rain: 'pluie', snow: 'neige', underwater: 'sous l\'eau', sun: 'lumière du soleil',
  shake: 'secousse', tremble: 'tremblement', typewriter: 'machine à écrire', erased: 'lettres effacées', glitch: 'glitch', static: 'parasites', flash: 'flash', flicker: 'scintillement',
}
export function vfxLines(segments, tracks, range = null) {
  const num = new Map(segments.map((s, i) => [(s && typeof s === 'object' && s.id) || `seg_${i}`, i + 1]))
  return (tracks || [])
    .map((t) => ({ t, a: num.get(t.startSegmentId), b: num.get(t.endSegmentId) || num.get(t.startSegmentId) }))
    .filter(({ a, b }) => a && (!range || (b >= range.from && a <= range.to)))
    .sort((x, y) => x.a - y.a)
    .map(({ t, a, b }) => `- ${a === b ? a : `${a}→${b}`} : ${VFX_NAMES[t.type] || t.type}${t.mode ? ` (${t.mode})` : ''}`)
}

// `range` (facultatif) = { from, to, soundTracks } : n'orchestrer que ces segments, avec quelques
// segments de contexte et la liste des sons déjà en place.
export function buildOrchestrationPrompt(segments, { work = {}, author = [], vfxTracks = [], range = null, soundLibrary = [] } = {}) {
  const vfx = vfxLines(segments, vfxTracks, range)
  const plan = scenePlanLines(segments)
  const line = (seg, i, mark) => segmentLine(seg, i, { mark, plain: true })
  return [`# Création sonore d'une histoire ILi

Tu es le sound designer, le compositeur et le monteur son d'une fiction de niveau cinéma. L'œuvre est lue, pas écoutée : dans ILi, le lecteur avance segment par segment, à son rythme, casque sur les oreilles. Un son démarre quand son premier segment s'affiche et s'arrête après son dernier. Tu ne sais donc jamais combien de temps dure un segment : environ 3 à 8 secondes.
`,
  ...workLines(work),
  ...authorLines(author),
  `## Ta méthode
Écris d'abord un bloc <script>, ta partition :
1. Univers : époque, monde, matières. Ce qui sonnerait faux ici.
2. Scènes. Pour chacune : segments, lieu, HUMEUR en un mot (ironie, pression, ennui, colère, joie, malaise, tendresse…), et surtout INTENTION, c'est-à-dire ce que le lecteur doit ressentir et l'énergie de l'endroit à ce moment précis. « Un marché » ne suffit pas ; « marché qui se vide, derniers marchands pressés, l'orage approche » guide chaque son.
3. Point de vue : pour chaque scène, la bande-son illustre-t-elle, ou dit-elle quelque chose que le texte tait ? Trouve au moins une scène où elle prend le contre-pied : un sérieux démesuré sur un geste banal, une légèreté sur une menace, un détail qui trahit le personnage. Seulement si le ton du texte l'autorise.
4. Musique : où, pourquoi, et où elle se tait. Un thème récurrent seulement si l'histoire en réclame un. Elle a du caractère : on doit pouvoir dire en trois mots ce qu'elle pense de la scène. Une musique « agréable » de fond ne dit rien : change-la ou retire-la.
5. Moments clés : ce qui apparaît, ce qui disparaît, comment on en sort. Un silence n'est pas vide : dis ce qui reste.
6. Tension et bascules : sur quels segments elle monte, avec quelles matières, et ce qui la brise. Et les scènes sans aucun son fabriqué.
7. Passages d'une scène à l'autre, jamais deux fois le même procédé de suite.
8. Idée libre : une seule idée audacieuse que l'auteur n'a pas demandée, faisable avec les moyens de ce prompt et sans rien ajouter à l'histoire. Tu la décris, tu ne l'appliques pas.
Puis relis-toi du premier au dernier segment, et corrige : clichés (tout son posé sans raison propre à la scène : cœur qui bat, tic-tac, whoosh automatique), oublis, sons qui illustrent un mot sans rien apporter. Test : si le lecteur n'entendait pas ce son, perdrait-il une émotion, une information ou un sourire ? Sinon, retire-le. Une suite de gestes quotidiens (se lever, ouvrir, poser, verser) ne demande pas un bruit chacun : garde celui ou ceux qui montrent l'état du personnage, et laisse le lieu ou la musique porter le reste.

${RHYTHM}

## Construire un son crédible
- **Une fiche = un son simple.** La banque contient des sons isolés : une fiche qui décrit quatre bruits n'en trouvera aucun. Plusieurs sources dans ton "brief" = plusieurs fiches. Seul un lieu (un port, une rue) s'enregistre d'un bloc.
- **Superpose les moments qui comptent.** Un lieu fort, une machine, un choc se fabriquent avec 2 à 4 couches, un bloc chacune, reliées par le même "groupe". Chacune a son rôle, dit dans "note" : l'attaque (ce qui claque), le corps (la matière), le grave (le poids), la texture (le caractère), la queue (ce qui reste dans l'air). Exemple, un portail d'usine qu'on ferme : le verrou sec, la masse de tôle, un choc grave et feutré, la vibration du métal qui traîne. Un geste banal reste un son seul : si une couche ne manquerait à personne, retire-la.
- **Place dans l'espace.** La distance raconte autant que le son. Aucun traitement n'est possible après coup : un son étouffé, lointain ou résonnant se demande ainsi dans "search".
- **Donne du corps.** Les vêtements, le souffle, les objets manipulés rendent une scène présente, même quand le texte les évoque à peine.
- **Sépare.** Deux sons simultanés ne se gênent pas s'ils n'ont ni la même hauteur ni la même distance.
- **Aucune langue reconnaissable.** Voix, foule, radio, télévision : brouhaha ou voix étouffées, sans mot compréhensible. Écris-le dans la fiche.
- **Ne répète pas.** Un son ne revient que si ce retour raconte quelque chose ; explique-le alors dans "reprise".

## Les sons fabriqués
Des sons sans source visible, qui portent ce que le personnage ressent. Penses-y à chaque bascule, menace ou malaise, avec une matière tirée de l'univers de l'histoire (métal, souffle, eau, électricité, verre…), jamais un effet générique.
- Nappe, drone, texture (atmosphere) : une pression, une présence, un lieu malsain. Une deuxième nappe, plus fine, peut arriver quand la situation s'aggrave.
- Impact, choc sourd, chute dans le grave (transition) : une nouvelle qui tombe, une décision, un titre.
- Souffle, sweep, son inversé (transition) : on change de lieu, de temps, ou d'état intérieur.
- Montée, riser (atmosphere ou transition) : une tension qui demande une suite.
- Glitch, parasites, sifflement d'oreille : une perception ou une technologie qui se dérègle.
Leur nombre dépend du style de l'histoire et des consignes de l'auteur : thriller, science-fiction ou horreur en demandent dans leurs passages tendus ; une scène intime peut s'en passer. Deux moments forts ne se marquent pas pareil. Ce n'est pas une bande-annonce.

**Le doigt du lecteur.** Tu ignores quand il passera au segment suivant, donc quand une montée doit culminer. Fais monter une nappe sur plusieurs segments avec "automationPoints", puis pose l'impact, ou la coupure nette, au début du segment suivant : c'est son geste qui le déclenche.
**Le pont.** Un son peut commencer un segment avant sa scène ou déborder sur la suivante.

## Les couches ("layer")
| layer | rôle | volume | réglages |
|---|---|---|---|
| bed | le lieu, en fond | 0.12–0.28 | loop, fondus de 3 à 8 s, un seul à la fois sauf passage |
| atmosphere | la tension ou l'émotion, sans lieu | 0.10–0.22 | loop, évolue avec la scène |
| music | la musique que les personnages n'entendent PAS | 0.20–0.45 | s'efface sous les dialogues |
| diegetic | tout ce qui existe dans la scène | ponctuel 0.55–0.82, sequence 0.35–0.55 | voir ci-dessous |
| transition | un son fabriqué bref : impact, souffle, montée, sweep | 0.35–0.70 | 1 segment, sans loop |

- diegetic demande "diegeticMode" : "ponctuel" (un événement sur 1 segment, sans loop ni fondu) ou "sequence" (une action qui dure sur plusieurs segments). Dans un groupe, les couches discrètes peuvent descendre sous ces volumes.
- Une musique entendue par les personnages (orchestre dans la salle, radio, fête) est un diegetic "sequence", jamais music : le lecteur peut couper la musique, et le groupe doit continuer de jouer dans la salle. Ajoute-lui un "sunoPrompt" (voir plus bas) : la banque n'a pas de musique.
- La musique se mérite. Le son seul porte souvent mieux une scène.
- "automationPoints" fait varier le volume d'un son long : une musique qui recule sous une réplique, une menace qui monte. N'enchaîne jamais deux blocs identiques pour obtenir cela.
- "pan" de -1 (gauche) à 1 (droite) : seulement pour un diegetic que le texte situe dans l'espace.

## Jeux et image
Les segments 🎮 sont des moments où le lecteur regarde ou agit. Ils sont muets ou ont déjà leur son, c'est indiqué.
- Ne double jamais le son d'un jeu, ni sur lui ni juste avant : si un message joue sa notification, pas de vibration au segment précédent.
- Ne joue pas à la place du lecteur : pas de bips de clavier quand c'est lui qui tape le code.
- Sous une vidéo qui a sa bande-son, aucun autre son, sauf un fond déjà très bas.
- Le fond et l'atmosphère peuvent traverser les autres jeux pour garder le lecteur dans la scène.`,
  vfx.length ? '\nEffets visuels déjà posés. Le son les accompagne ou leur répond, il ne les contredit jamais. Inutile de tous les souligner :' : null,
  ...vfx,
  plan.length ? '\nPlan de la mise en scène visuelle. Pars de ces intentions, et fais entendre les fils quand le son peut les prolonger ; écarte-t\'en si le texte demande autre chose. Fie-toi aux numéros en début de ligne ; ceux cités dans une phrase peuvent dater d\'avant l\'ajout des pauses :' : null,
  ...plan,
  `
## La fiche de chaque son
L'auteur cherche ensuite chaque son dans une très grande banque professionnelle (bruitages, ambiances), avec tes mots. La fiche décide donc du résultat.
- "brief" (français) : ce qu'on ENTEND, en 1 ou 2 phrases : une seule source, sa matière, distance, intensité, évolution, plus l'énergie voulue par la scène. Pas d'image poétique.
- "search" : 3 requêtes en anglais, de la plus précise à la plus large, 2 à 5 mots chacune, avec les mots qu'un ingénieur du son mettrait dans un nom de fichier : l'objet, l'action, la matière, le lieu. Exemple : ["car door close heavy exterior", "car door close", "car door"].
- "createPrompt" (facultatif) : si le son a peu de chances d'exister tel quel dans une banque (geste rare, mélange précis), son prompt de création en anglais : une ou deux phrases, source, matière, distance, durée, et ce qu'il ne faut pas entendre.
- "keyword" : le mot anglais le plus simple pour ce son, un seul.
- "universe" : "scifi", "historical" ou "fantasy" si le son n'appartient pas au monde réel d'aujourd'hui ; ajoute alors ce monde dans "search".
- "note" : pourquoi ce son est là, en une phrase.
Pour "music" : pas de "search", mais un "sunoPrompt" en anglais de 150 à 300 caractères (genre, instruments, humeur, tempo, enregistrement ; finis par "instrumental, no vocals") et "sunoMode" : "theme" (une mélodie qu'on retient) ou "texture" (une matière ; ajoute alors "no melody, no lead instrument, textural only").

## Pauses
Tu peux ajouter une pause là où le son a besoin d'un temps seul. Rare, et toujours pour une raison qui s'entend. Les pauses déjà là sont marquées ⏸ : un son peut s'y prolonger.

## Format de réponse
Le bloc <script>, puis ces deux titres dans cet ordre, chacun suivi d'un tableau JSON (vide : []) et de rien d'autre :

### PAUSES
[ { "afterSegment": 24, "durationMs": 1200, "intention": "suspense", "note": "une phrase" } ]

### SONS
[
  { "layer": "bed", "startSegment": 5, "endSegment": 20, "volume": 0.2, "loop": true, "fadeIn": 4, "fadeOut": 5,
    "automationPoints": [ { "segment": 12, "volume": 0.1, "fadeMs": 2500 }, { "segment": 15, "volume": 0.2, "fadeMs": 1500 } ],
    "keyword": "harbor", "search": ["harbor morning boats creaking", "harbor ambience", "port ambience"],
    "brief": "Petit port au réveil : coques qui grincent, eau calme contre le quai, activité lointaine et paisible, sans voix.", "note": "Installe le calme que la lettre va briser." },
  { "layer": "diegetic", "diegeticMode": "ponctuel", "startSegment": 9, "endSegment": 9, "volume": 0.65, "loop": false, "fadeIn": 0, "fadeOut": 0,
    "delayTarget": "enveloppe", "groupe": "lettre",
    "keyword": "paper", "search": ["envelope tear open slow", "paper tear", "envelope"],
    "brief": "Une enveloppe épaisse déchirée lentement, tout près de l'oreille, papier sec.", "note": "Le geste dure plus que la phrase : on retient son souffle." },
  { "layer": "music", "startSegment": 14, "endSegment": 20, "volume": 0.3, "loop": true, "fadeIn": 5, "fadeOut": 6, "leitmotiv": "thème du départ",
    "keyword": "cello", "sunoMode": "theme", "sunoPrompt": "…", "brief": "Violoncelle seul, notes longues et espacées, prise de son intime.", "note": "Dit l'adieu que personne ne prononce." },
  { "layer": "transition", "startSegment": 21, "endSegment": 21, "volume": 0.5, "loop": false, "fadeIn": 0, "fadeOut": 0, "groupe": "départ",
    "keyword": "impact", "search": ["deep sub impact soft muffled", "sub impact", "low impact"],
    "brief": "Choc très grave et feutré, sans attaque, longue queue.", "note": "Le grave : le poids de la coque qui quitte le quai." }
]

- Obligatoires partout : layer, startSegment, endSegment, volume, loop, fadeIn, fadeOut, keyword, brief, note.
- Facultatifs, à omettre s'ils ne servent pas : automationPoints, delayTarget (le mot exact du segment sur lequel le son tombe), pan, groupe, universe, reprise, leitmotiv, alt (une autre piste vraiment différente), createPrompt, loopCrossfade ("long" pour une nappe très lente, "none" pour un rythme).
- fadeIn et fadeOut sont en SECONDES, fadeMs et durationMs en MILLISECONDES.
- Les numéros sont ceux du texte ci-dessous, sans tenir compte des pauses que tu ajoutes.`,
  '',
  ...(range
    ? rangePromptLines(segments, range, range.soundTracks, soundLibrary, line)
    : [`## Le texte (${segments.length} segments)`, '', ...segments.map((seg, i) => line(seg, i)).filter((l) => l !== null)]),
  '', 'Réponds maintenant : <script>, puis ### PAUSES, puis ### SONS.',
  ].filter((l) => l !== null).join('\n')
}
