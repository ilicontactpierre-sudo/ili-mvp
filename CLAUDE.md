# ILi — Lecture Immersive

Ce fichier donne le contexte nécessaire pour travailler sur ce repo. Lis-le avant toute modification. Pour savoir où regarder selon la demande (et économiser des tokens), lis d'abord la section 0 de `PROJECT_CONTEXT.md`.

## Stack

- React 19.2.6, React Router 7.15, Vite 8.0.12
- Express (serveur API local, dev uniquement) + Vercel Serverless Functions (prod)
- Supabase (base de données + stockage fichiers)
- Howler.js (audio), Fuse.js (recherche), ffmpeg côté client

## Commandes

- `npm run dev` — lance le serveur API local (Express, port 3001) + Vite (port 5173) en parallèle
- `npm run build` — build de production
- `npm run lint` — ESLint (337 problèmes préexistants : ne pas chercher à les « corriger » ; le lancer AVANT `npm run build`, car le dossier `dist/` fausse le compte)
- `npm run preview` — prévisualise le build de production
- `npm run sync` — synchronisation Git manuelle (`git-sync.sh`) — **ne tourne plus automatiquement**, à lancer volontairement uniquement
- `npm run publish` — publication sûre (`scripts/publish.js`) : rapport des fichiers, tests, build, puis un mot à taper (« main » sur `main`, « o » sur une autre branche). Options : `--dry-run` (simulation), `--skip-checks` ; message de commit : `npm run publish -- "message"`. **Un agent IA ne le lance jamais : c'est Pierre qui le tape.** `publish.sh` est l'ancien script, plus branché.
- `npm run checkpoint` — snapshot (même rapport et même confirmation que `publish`) + étiquette + relance Vite en écoute réseau (0.0.0.0) ; sur une branche de travail seulement. Simulation : `node scripts/checkpoint.js --dry-run` (et non `npm run checkpoint -- --dry-run`)
- `npm run add-sound` — script d'ajout de son à la bibliothèque
- `npx vitest run` — lance les tests une seule fois (937 tests). Ne pas utiliser `npm test` : il lance Vitest en mode surveillance et reste ouvert
- `node scripts/validate-story.mjs public/stories/` — valide le format de toutes les stories JSON (références cassées, champs manquants...) ; ajouter `--check-urls` pour vérifier aussi que les URLs de sons Supabase répondent (plus lent, nécessite une connexion réseau) ; peut aussi cibler un seul fichier (`node scripts/validate-story.mjs public/stories/nom-de-la-story.json`)

## Structure du repo

```
src/
├── main.jsx / App.jsx / index.css       # Point d'entrée, routes, styles globaux
├── pages/
│   ├── HomePage.jsx                     # Accueil
│   ├── StoryPage.jsx                    # Lecteur d'histoire
│   ├── AdminPage.jsx                    # Éditeur complet (segmentation, timeline, publication)
│   ├── TutorialPage.jsx
│   └── NewsletterPage.jsx               # Affichée dans l'admin (l'analytics est dans components/admin/)
├── components/
│   ├── StoryReader.jsx                  # Cœur du rendu de lecture
│   ├── StoryMenu.jsx / StartScreen.jsx / EndScreen.jsx / SeuilScreen.jsx
│   ├── GameOverlay.jsx / VfxOverlay.jsx  # VfxOverlay répartit les ambiances ; chaque effet vit dans vfx/
│   ├── vfx/                             # Un fichier par effet (brouillard, feu, machine, pluie, neige, sous-marin, soleil, glitch),
│   │                                    # réglages des intensités dans configs.js, niveaux d'affichage dans levels.js
│   └── admin/                           # ~20 composants de l'éditeur admin
│       (timeline unifiée, orchestration audio, blocs son/vfx, formatage,
│        game modes, gestion brouillons, publication, menu, analytics...)
├── engine/
│   ├── AudioEngine.js                   # ⚠️ ZONE SENSIBLE — voir ci-dessous
│   ├── categoryBus.js                   # Deux faders Musique / Bruitages (Web Audio), réglés par les interrupteurs du lecteur
│   ├── HapticEngine.js                  # Vibrations sur segments
│   └── SoundLoader.js / audioCache.js   # Chargement des sons (téléchargement, cache téléphone) — voir PROJECT_CONTEXT.md §7
├── utils/
│   ├── segmentAlgorithm.js              # ⚠️ ZONE SENSIBLE — voir ci-dessous
│   ├── segmentAlgorithm.test.js         # Tests de non-régression (30 tests) — `npx vitest run`
│   ├── renderMarkdown.jsx / inlineFunctions.jsx / bionicReading.jsx
│   ├── emojiDict.jsx / soundSearch.js (Web Worker) / analytics.js
├── assets/ et styles/
api/                                     # Endpoints Vercel Serverless (prod)
scripts/dev-api-server.js                # Serveur Express (dev local) — voir ⚠️ ci-dessous
scripts/validate-story.mjs               # Validateur de schéma pour public/stories/*.json — voir ⚠️ ci-dessous
public/stories/*.json                    # ⚠️ ZONE SENSIBLE — format story, voir ci-dessous
public/sounds/
```

## ⚠️ Deux environnements API à ne jamais confondre

- **Production (Vercel)** : chaque fichier dans `api/*.js` est découvert et servi automatiquement par Vercel. Format : `export default async function handler(req, res) {...}`.
- **Développement local (Express)** : `scripts/dev-api-server.js` sert les routes, mais **chaque route doit y être déclarée manuellement**, en plus d'exister dans `api/*.js`. Format : `app.post('/api/nom-route', express.json(), async (req, res) => {...})`.

**Piège déjà rencontré** : créer un nouvel endpoint dans `api/*.js` sans l'ajouter aussi à `dev-api-server.js` produit une erreur 404 silencieuse en local, alors que la prod fonctionnerait normalement. Toujours déclarer un nouvel endpoint aux deux endroits, et tester dans les deux environnements avant de considérer une modification API terminée.

## Zones sensibles — prudence maximale, jamais de modification sans plan détaillé validé au préalable

1. **`src/engine/AudioEngine.js`** — coexistence de deux systèmes : ancien système `AudioEvents` (actions `play`/`stop`/`fadeIn`/`fadeOut`/`volume` déclenchées par segment) et nouveau système `SoundTracks` (blocs continus multi-segments : fade, crossfade de loop, panoramique animé, automation de volume point par point). `onSegmentChange()` gère les deux en même temps, avec une logique fine pour démarrer un son "à froid" en milieu de bloc au volume exact attendu (sans fondu parasite). Risque : régression silencieuse. **Depuis le 09/12/2026** : `AudioEngine.trace.test.js` compare tout ce que fait le moteur (lectures, fondus, boucles, automation, reprise à froid, sons en retard) à une trace de référence enregistrée sur le moteur d'origine (`engine/testing/audioEngine.trace.json`) ; **ne jamais régénérer cette trace pour faire passer un test**. Les catégories Musique / Bruitages passent par `categoryBus.js`, branché à un seul endroit (`_playInstance`) : un fader par catégorie après le gain de chaque son, sans toucher aux calculs de volume, ni au pan.

2. **`src/utils/segmentAlgorithm.js`** — pipeline heuristique en plusieurs phases dépendantes les unes des autres : normalisation → découpe en phrases → parsing en unités typées → fusion des fragments → scoring narratif (isolation/tension/continuité) → détection de "beats" dramatiques → composition des segments → coupe sur ponctuation faible → lissage anti-monotonie → sérialisation → anti-blocs longs consécutifs → limite d'affichage. Modifier une phase a des effets en cascade sur les suivantes. **30 tests de non-régression existent** (`src/utils/segmentAlgorithm.test.js`, lancer `npx vitest run`) — toute modification de ce fichier doit les faire passer avant merge, et une modification de comportement volontaire doit s'accompagner d'une mise à jour des tests concernés, jamais l'inverse.

3. **Format JSON des stories (`public/stories/*.json`)** — contrat implicite entre l'éditeur admin et le lecteur. **Un validateur existe** (`node scripts/validate-story.mjs public/stories/`) qui détecte les références cassées (`soundId`/`startSegmentId`/`endSegmentId`), IDs dupliqués, champs mal typés, types d'effets et intensités inconnus (liste prise dans `VFX_TYPES` de `components/admin/constants.js`) — mais il ne bloque rien automatiquement (pas de build/CI branché dessus à ce jour) : à lancer manuellement après toute modification du format ou avant une publication importante. Un bloc son portant `category: "music"` est de la musique, sinon c'est un bruitage (la musique entendue par les personnages, une radio par exemple, est un bruitage) ; `column` est la colonne dans sa zone (bruitages 0 à 6, musique 0, 1, 2…) ; le validateur signale une catégorie inconnue (alerte, pas erreur).

4. **Authentification admin et endpoints `/api/*`** — l'authentification passe désormais par `/api/login`, qui vérifie le mot de passe côté serveur uniquement contre `process.env.ADMIN_PASSWORD`. **Ne jamais réintroduire de comparaison de mot de passe côté client**, et ne jamais exposer `ADMIN_PASSWORD` via une variable `VITE_*` (tout ce qui est préfixé `VITE_` finit dans le bundle JS public). Chaque endpoint protégé vérifie le mot de passe reçu contre `ADMIN_PASSWORD` — c'est le pattern à respecter pour tout nouvel endpoint.

5. **`git-sync.sh`** — ne tourne plus automatiquement (retiré du script `npm run dev`). Disponible uniquement via `npm run sync`, à la demande. En cas de conflit, il s'arrête et prévient plutôt que de résoudre automatiquement en faveur du local.

6. **`scripts/checkpoint.js`** (via `npm run checkpoint`) — le script npm ne contient plus de chemin en dur ; fonctionne quel que soit l'emplacement du repo. Depuis le 23/10/2026, il affiche un rapport et demande une confirmation avant d'écrire, et ne fusionne plus automatiquement. À lancer sur une branche de travail seulement.

## Règles de travail

- Toujours proposer un plan avant d'éditer du code — ne jamais éditer directement sans validation préalable, surtout sur les zones sensibles ci-dessus.
- Branche dédiée dès qu'une tâche touche plus d'1-2 fichiers ou une zone sensible.
- Après implémentation : `npx eslint .` (doit rester à 337), puis `npm run build`, et `npx vitest run` (937 tests) avant de considérer une tâche terminée.
- **Ajouter, ne pas modifier** : une nouvelle fonction dans une zone existante ne touche à rien d'autre (UI, réglages, comportement) sans l'accord explicite de Pierre. Avant d'affirmer « rien n'a changé », montrer le diff.
- **Fluidité de l'admin** : beaucoup de segments, de blocs son et d'effets ne doivent jamais faire ramer l'interface. Pas de travail proportionnel au nombre de blocs dans le rendu ; garder la mémoïsation de la timeline ; ne pas scanner les 109 507 sons à chaque frappe ou pour chaque bloc sans mémoire ; indicateur de chargement au-delà de ~300 ms. Une ligne de la timeline ne reçoit que ce qui la concerne (`utils/timelineRows.js`, fonctions via `stableRowHandlers`) ; « Analyser » passe par l'index de `utils/soundSearch.js` ; Cmd+Z garde les objets inchangés (`utils/historyReuse.js`). Mesurer avec la grande histoire `test-fluidite` et le script `mesure-admin.js` (fournis par Claude, hors dépôt). Détails : `PROJECT_CONTEXT.md`, section 0.
- **Livraison et process de travail** (fichier + empreinte, copie neuve, mutation, mise en ligne en deux phases, limites de Claude) : `PROJECT_CONTEXT.md`, section 0, « Comment on travaille ensemble ».
- Ne jamais exécuter sans confirmation explicite : `git push --force`, rebase, réécriture d'historique, toute commande touchant `.env`/secrets/clés, suppression de fichiers dans `public/stories/` ou `public/sounds/`, modification des credentials admin ou du script de publication, installation de package non demandée.
- Un agent IA ne lance jamais `npm run publish`, `npm run checkpoint` ni `git push` : il donne la commande, Pierre la tape (règles complètes : section 0 de `PROJECT_CONTEXT.md`).
