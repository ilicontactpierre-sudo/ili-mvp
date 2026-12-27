// Prompt de mise en forme (réécrit à l'étape 3a, 24/12/2026, d'après les essais 0 et 1 sur Brooklyn).
// Aucun quota : le dosage vient du texte et du réglage Intensité (MEASURE). Claude propose aussi les ambiances et les jeux, et résume
// son plan pour l'orchestration (utils/scenePlan.js). Fonction pure : aucun état, aucun React.
import { workLines, authorLines, segmentLine } from './promptParts.js'

// Repère de densité selon le réglage Intensité. « auto » vient de Brooklyn mis en scène à la main
// (27/12/2026) : c'est un ordre de grandeur, pas un quota.
const LONG = 'pour 70 segments, hors couleur des voix. C\'est un ordre de grandeur, pas un quota.'
const MEASURE = {
  auto: `Repère, d'après une nouvelle mise en scène à la main : une dizaine d'interventions ${LONG} De longues suites de segments nus sont normales.`,
  sobre: `L'auteur veut une mise en scène sobre : quatre ou cinq interventions ${LONG} Presque tout reste nu.`,
  equilibree: `L'auteur veut une mise en scène équilibrée : dix à quinze interventions ${LONG} Des scènes entières peuvent rester nues.`,
  intense: `L'auteur veut une mise en scène intense : quinze à vingt-cinq interventions ${LONG} Garde de vrais passages nus pour préparer les moments forts.`,
}

// `intensity` et `voices` viennent de la Direction artistique (utils/direction.js).
export function buildFormattingExportPrompt(segments, { work = {}, author = [], intensity = 'auto', voices = false } = {}) {
  return [`# Mise en scène visuelle d'une histoire ILi

Tu mets en scène un texte pour ILi, une application de lecture immersive. Le lecteur avance segment par segment : un seul est net, les voisins sont flous. Un effet se joue quand son segment devient net. Le son sera ajouté plus tard, à partir de ton travail.

Le texte est à l'auteur : tu ne changes, ne corriges et ne retires aucun mot, même une faute. Tu n'ajoutes que des balises.
La création lui appartient aussi : tu mets en scène ce qui est écrit, avec les seuls moyens décrits plus bas. Tu n'inventes ni événement, ni objet, ni message, ni énigme.
`,
  ...workLines(work),
  ...authorLines(author),
  `## Ta méthode
Écris d'abord un bloc <script>, court :
1. Scènes : segments, lieu, moment, ce que le lecteur doit ressentir.
2. Fil d'ensemble : ce qui revient d'une scène à l'autre, et pourquoi. Un effet ou une ambiance ne se répète que si ce retour raconte quelque chose (même lieu, souvenir, écho).
3. Moments choisis : segment, moyen, raison en quelques mots. Demande-toi à chaque fois si le passage ne serait pas plus fort sans rien.
4. Idée libre : une seule idée audacieuse que l'auteur n'a pas demandée, faisable avec les moyens ci-dessous et sans rien ajouter à l'histoire. Tu la décris, tu ne l'appliques pas.
Puis relis ton plan : chaque choix sert-il l'histoire entière, ou seulement sa phrase ?

## La juste mesure
Le texte porte l'histoire, et le son, ajouté ensuite, portera l'essentiel de l'immersion. ${MEASURE[intensity] || MEASURE.auto}
- Choisis les moments où l'image apporte ce que la phrase seule ne donne pas. Laisse le reste nu, même si une idée te plaît.
- Ne souligne jamais ce que la phrase dit déjà : ni un objet important, ni un mot fort, ni une émotion. C'est ce qui fait kitsch.
- Reste dans le lieu réel de la scène : qui est là, où, dans quelle lumière.
- Si le lecteur risque de remarquer l'effet avant la phrase, retire-le.
- Ne refais pas le même procédé d'un moment à l'autre.

## Tes moyens

### 1. Balises dans le texte
Syntaxe : </nom:réglage;réglage|mots visés/>. Elles visent quelques mots précis, sauf la couleur d'une voix, apparition et fondu_mot, qui peuvent couvrir une phrase. Un segment peut porter deux effets différents, chacun sur ses mots, si leur rencontre vaut vraiment le coup : ils doivent se répondre, pas se succéder. Évite deux façons de faire arriver du texte à la suite (fondu_mot puis apparition).
- couleur:#hex — quelques mots, quand la couleur ajoute un sens ou une sensation que la phrase ne donne pas. Jamais pour signaler qu'un objet est important. ${voices ? 'Les couleurs de voix données par l\'auteur leur sont réservées : toute autre couleur doit s\'en distinguer au premier coup d\'œil, par une teinte franchement différente' : 'Ne colore pas les paroles des personnages pour les distinguer : l\'auteur ne l\'a pas demandé'}
- apparition:attente en ms;vitesse — les mots restent invisibles pendant l'attente, puis arrivent en fondu
- fondu_mot:durée en ms;vitesse — les mots se déposent un à un ; lent double la durée, rapide la divise par deux
- pulse:intensité;vitesse — le mot respire : urgence, attente
- tremble:intensité — malaise, froid, peur contenue
- taille:0.5 à 2.0 — le mot grandit ou rapetisse
- rupture:attente en ms;vitesse — le mot se fait barrer : idée niée, abandonnée
- glitch:intensité;once ou loop — panne, dissonance
- censure, sans réglage : </censure|mots cachés/> — information cachée au lecteur
- chiffres_up:de;à et chiffres_down:de;à — compteur. Il enveloppe le nombre écrit dans le texte et doit finir dessus : </chiffres_up:0;1250|1250/> voix. La forme courte </chiffres_up:0;1250/>, posée par l'auteur, est correcte : laisse-la.
Intensité : faible, moyen, fort. Vitesse : lent, normal, rapide. Aucun autre mot.
Jamais une balise dans une autre. Jamais |, ; ou > dans les mots visés.
Tout part en même temps, dès que le segment devient net, et les mots sans balise sont déjà lisibles. Si le début se dépose lentement, la fin est donc lue avant lui. Pour garder une chute, laisse le début sans balise et mets la fin dans une apparition. Évite un trou au milieu d'une phrase déjà lisible. Le lecteur peut avancer à tout moment : rarement plus de 4 secondes en tout.

### 2. Style d'un segment entier
italic (pensée, citation), bold (rare), strikethrough (rare), fontFamily "Benedict" (écriture à la main) ou "Terminal" (écran), sinon null. S'applique à tout le segment, jamais à un mot.

### 3. Pauses
Rares : un changement de lieu, ou un vrai basculement. Un temps sans texte entre deux segments : 600 à 1200 ms pour respirer, 1500 à 2500 pour marquer, 3000 ou plus pour changer de scène. Transition "fade" ou "veil".

### 4. Effets sur un ou plusieurs segments
Texte :
- shake (normal, intense) : secousse
- tremble (lent, moyen, rapide)
- typewriter (lent, normal, rapide) : machine à écrire
- erased (faible, normal, intense) : lettres effacées
- glitch (faible, normal, intense)
- static (léger, normal, intense) : parasites
- flash (lent, moyen, rapide)
- flicker (mode "") : scintillement
Ambiances plein écran, qui durent le temps d'une scène ou d'un passage :
- fog (léger, dense, épais) : brouillard, fumée
- machine (léger, dense, épais) : fumée de scène, concert, club
- fire (bougie, brasier, inferno)
- rain (bruine, averse, tempête)
- snow (légère, normale, blizzard)
- underwater (surface, profond, abyssal)
- sun (aube, zénith, crépuscule)
Une ambiance montre ce qui existe vraiment dans le lieu : il pleut, la pièce est enfumée, le soleil entre. Jamais une métaphore : pas d'eau pour des larmes ou l'ivresse, pas de fumée pour une plaisanterie. Seule exception : l'auteur a demandé un point de vue dans la tête du personnage. Elle met environ 3 secondes à s'installer : sur un seul segment court, elle se voit à peine. Une seule à la fois : si elle change d'intensité, termine la première au segment qui précède la suivante.

### 5. Jeux
Un segment où le lecteur agit ou regarde : message_smart (message sur un téléphone), message, document, code (digicode), riddle (énigme), timer (minuteur), sequence (remettre dans l'ordre), journal (écrire), crypte (déchiffrer), choice_quiz, choice_branch.
Propose un jeu seulement si le lecteur y fait le geste du personnage, ou voit ce que le personnage voit. Son contenu vient du texte ou d'une indication de l'auteur, mot pour mot quand c'est un message, une lettre ou un code ; s'il faut l'inventer, ne propose pas de jeu. L'application le créera tel que tu le décris, alors reste simple et complet : un expéditeur et un texte pour un message, un code et un indice pour un digicode. Rien qui bloque la lecture.
Les images, vidéos et jeux déjà présents dans le texte sont des créations de l'auteur : mets en scène autour, sans les remplacer. Ne propose jamais d'image ni de vidéo.

### 6. Notes de l'auteur
Un segment écrit entre astérisques, comme *TONNERRE*, est une note pour toi : le lecteur ne doit pas la voir. Réponds-y par un jeu qui remplace le segment. Si un jeu ne convient pas, pose l'effet ou la pause sur le segment voisin, et signale la note dans <script> pour que l'auteur la retire.

Certains lecteurs coupent shake, tremble, glitch, flicker, flash, static et pulse : le sens ne doit jamais reposer sur eux seuls.

## Format de réponse
Le bloc <script>, puis ces cinq titres dans cet ordre, chacun suivi d'un tableau JSON (vide : []) et de rien d'autre :

### SEGMENTS_MODIFIES
[ { "segment": 12, "text": "texte complet du segment, avec ses balises", "bold": false, "italic": false, "underline": false, "strikethrough": false, "fontFamily": null } ]

### PAUSES
[ { "afterSegment": 24, "durationMs": 1500, "transition": { "type": "veil", "color": "#1a1a1a", "easing": "ease-in-out", "fadeInDuration": 400, "holdDuration": 300, "fadeOutDuration": 400 } } ]

### VFX_TEXTE
[ { "segment": 40, "endSegment": 46, "type": "rain", "mode": "bruine", "justification": "une phrase" } ]
Texte et ambiances ensemble. "segment" est le début, "endSegment" la fin (le même numéro si un seul segment).

### JEUX
[ { "segment": 31, "type": "message_smart", "contenu": "ce que le lecteur voit ou fait", "reglages": { "sender": "Maman", "text": "Tu rentres quand ?" }, "remplaceLeTexte": true, "justification": "une phrase" } ]
"reglages", selon le type : message_smart { sender, text } ; message { text } ; code { answer, prompt, hint } ; riddle { question, answer, hint } ; document { title, body, from, to, date } ; journal { prompt, placeholder } ; timer { seconds, prompt }. Autres types : sans réglages, décris-les dans "contenu".
"remplaceLeTexte" : true si le jeu prend la place du segment, false s'il vient juste après.

### PLAN
[ { "segment": 2, "endSegment": 14, "lieu": "port, à l'aube", "intention": "calme qui sonne faux" }, { "segments": [9, 40], "fil": "la lettre : même papier, mais le lecteur sait ce qu'elle contient" } ]
Ton plan en résumé, pour la personne qui fera le son : chaque scène, puis chaque élément qui revient. Une phrase courte à chaque fois. N'y cite aucun numéro de segment : ils changeront.

Dans le JSON, écris les guillemets droits du texte sous la forme \\".

## Le texte (${segments.length} segments)
Le numéro entre crochets est la position du segment : c'est lui que tu utilises partout.`, '',
  ...segments.map((seg, i) => segmentLine(seg, i)).filter((l) => l !== null),
  '', 'Réponds maintenant : <script>, puis ### SEGMENTS_MODIFIES, ### PAUSES, ### VFX_TEXTE, ### JEUX et ### PLAN.'].join('\n')
}
