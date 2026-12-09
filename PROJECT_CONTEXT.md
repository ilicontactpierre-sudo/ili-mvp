# ILi — Lecture Immersive — Contexte Projet

_Dernière mise à jour : 07/11/2026 (09/12/2026 : musique et bruitages réglables séparément — §12, faders `engine/categoryBus.js`, zone Musique de la timeline, orchestration ; 08/12/2026 : effets visuels — fichiers de `components/vfx/`, admin et validateur, chiffres du lint et des tests ; 20/11/2026 : chiffres du lint et des tests après le lot « invisible » du lecteur, ses nouveaux fichiers, livraison par script ; 17/11/2026 : fluidité de l'admin — timeline, « Analyser », Cmd+Z —, nombre de tests ; 16/11/2026 : orchestration par tranches et correctif des pauses, nombre de tests ; 11/11/2026 : section 0 — process et règle de fluidité —, orchestration et fiche de Claude, arbre des fichiers, commandes ; le reste date du 16/10/2026), après le chantier « ILi sans bug avec un réseau faible » (chargement des sons par `SoundLoader`, cache audio, démarrage tardif des sons en retard) — voir sections 3.1, 4.4 et 7._

## 0. Démarrage rapide (lire en premier, environ 2 minutes)

**Projet.** ILi : application web de lecture immersive (texte découpé en segments courts, sons, effets visuels, vibrations). Dépôt PUBLIC : https://github.com/ilicontactpierre-sudo/ili-mvp — site : https://ili-mvp.vercel.app. Pierre est créatif, pas développeur : français simple, une seule question à la fois, vérifier par exécution avant de livrer, dire ses doutes.

**Règles à ne jamais oublier** (détail : le fichier maître `ILi_Plan_Directeur_Statut_*.md`, que Pierre fournit — il n'est pas dans le dépôt — et `CLAUDE.md`) :
- Claude ne pousse jamais et ne lance jamais `npm run publish`, `npm run checkpoint` ni `git push` : il donne les commandes, Pierre les tape. Mise en ligne en deux phases avec accord entre les deux.
- Dépôt public : jamais de clé, de `.env`, ni de texte protégé dans un diff.
- Animations : seul le réglage « Moins d'effets » d'ILi compte ; le réglage « Réduire les animations » du téléphone n'est suivi nulle part (décision de Pierre, 18 et 22/11/2026 ; test `utils/animations.test.js`).
- **Chantiers à venir** : la liste est dans le fichier maître (section « Chantiers à venir »). En début de conversation, on choisit ensemble lequel lancer ; un gros chantier = une conversation dédiée.
- Audio : stéréo et pan sacrés. Jamais de mono, jamais le mode `html5` de Howler. `AudioEngine.js` : plan validé d'abord, test de non-régression, écoute réelle par Pierre.
- Modifier un fichier existant : blocs « à trouver / à remplacer », chacun vérifié comme existant une seule fois. Contrôles : `npx eslint .` avant `npm run build` (337 problèmes préexistants, ne pas les « corriger »), `npx vitest run` (937 tests).

**Comment on travaille ensemble (process, à respecter).**
- Pierre pose une demande ; Claude explique en français simple, **donne son avis et ses doutes**, et ne demande pas de trancher un point technique que Pierre ne peut pas évaluer. Une seule question à la fois, en conséquences concrètes (pour le site, les visiteurs, les données).
- **Ajouter, ne pas modifier** : si Pierre demande une nouvelle fonction dans une zone existante, on n'y change rien d'autre (UI, réglages, comportement) sans son accord. Une amélioration de l'existant se propose à part, avec un avis motivé. Avant de dire « rien n'a changé », **montrer le diff**.
- **Plan et maquette avant le code** pour tout ce qui se voit (maquette interactive, dimensions réelles) ; Pierre valide, puis Claude code.
- **Livraison** : tout ce qui dépasse une dizaine de lignes est un **fichier à télécharger** (un collage long est abîmé par le terminal) avec son **empreinte** `shasum -a 256`. Pierre contrôle l'empreinte avant de s'en servir et ne prend que les fichiers **à la racine de `~/Downloads`** (un dossier `files (N)` peut contenir des versions périmées). Les petites corrections se donnent en bloc « à trouver / à remplacer ». Au-delà de quelques lignes (depuis le 18/11/2026) : un **script garde-fou** `ili-…-etapeN.sh` qui contient le patch et vérifie tout (contenu de départ, `git am`, fichiers touchés, lint, tests, build) et s'arrête au moindre écart ; détail dans le fichier maître (règles du 18/11/2026).
- **Vérifier avant de livrer** : copie neuve de la version exacte de Pierre, `npx eslint .` (337) **avant** `npm run build`, `npx vitest run` (937), build ; **test de mutation** (casser volontairement le code, les tests doivent échouer) pour tout code sensible. **Ne jamais annoncer un chiffre sans l'avoir mesuré dans le même état.** Si un message est coupé avant la fin des vérifications, le dire et ne livrer qu'après.
- **Mise en ligne** : phase 0 = commit sur la branche avec une **liste explicite de fichiers** (jamais `git add .`) ; phase 1 = lecture seule (`git diff main --stat`, scan de secrets, comparaison du site construit avant/après) ; accord de Pierre ; phase 2 = `git merge --ff-only`, puis `npm run publish` sur `main` : **Claude lit le rapport avant que Pierre tape `main`**. Après envoi, Claude revérifie GitHub sur un clone neuf.
- **Limites de Claude** : il ne peut ni écouter, ni utiliser un vrai navigateur ou un iPhone, ni joindre Supabase ou Vercel. Les tests de rendu (`renderToString`) ne simulent pas les clics (pas de jsdom installé) : placement, clics et ressenti se valident **visuellement par Pierre**, avec un JSON de test fourni en fichier si besoin. Les tests « gardes » (qui lisent le code source) protègent les branchements, mais sont stricts.
- **Pièges vécus** : deux serveurs de dev (le 2e prend le port 5174 et le brouillon, stocké par navigateur et par adresse, n'y est pas : utiliser `npm run dev:clean` puis `localhost:5173/admin`) ; ne jamais coller une console qui montre un champ mot de passe ; les mesures en local (`npm run dev`) sont plus lentes que sur l'admin en ligne (React en mode développement, affichage fait deux fois par le mode « strict ») : comparer avec l'admin en ligne avant de conclure.

**Fluidité de l'admin (règle permanente).** Une histoire complète = beaucoup de segments, de blocs son et d'effets : l'admin doit rester fluide (défilement, ouverture et fermeture d'un bloc, curseurs). Mesuré les 16 et 17/11/2026 avec une grande histoire de test, puis corrigé et publié (fichier maître, Statut 26). En pratique :
- Rien qui coûte proportionnellement au nombre de segments ou de blocs **dans le rendu** ; garder la mémoïsation existante (`SegmentTimelineRow`, `SegmentSeparator`, comparateur en fin de `UnifiedSegmentsTimeline`) et ne pas la contourner (props instables, objets recréés à chaque rendu).
- Une ligne de la timeline ne reçoit que ce qui la concerne (`utils/timelineRows.js`) : jamais la liste complète des blocs, la sélection globale ou la case visée. Ses fonctions passent par `stableRowHandlers` (liste `ROW_HANDLER_NAMES`, protégée par un test « garde ») : une nouvelle fonction de ligne s'ajoute aux deux. La touche Cmd n'est transmise qu'à la ligne survolée (le curseur de coupe ne se voit que sous la souris) ; le Cmd+clic lit aussi la touche sur le clic.
- Ne jamais scanner les **109 507 sons** à chaque frappe ou pour chaque bloc sans mémoire : une recherche de mot-clé coûtait ~0,7 s, d'où « Analyser » figé ~38 s. Depuis le 17/11/2026, « Analyser » passe par un index préparé une fois par bibliothèque (`getSearchIndex` / `filterAndScoreIndexed` dans `utils/soundSearch.js`, mêmes résultats que `filterAndScoreSounds`) et une mémoire par mot-clé : ~5 s pour une tranche de 50 blocs. Un champ ajouté à `buildSoundFields` est cherché automatiquement par l'index.
- Annuler / rétablir (Cmd+Z, Cmd+Maj+Z) : on garde les segments, blocs et effets affichés identiques à ceux de l'historique (`utils/historyReuse.js`) ; si l'écran est en avance sur l'historique (capture à 300 ms), on capture d'abord. L'historique lui-même n'est jamais modifié.
- Reste lent (constat du 17/11/2026, non corrigé) : couper, fusionner, insérer une pause, ou annuler l'un d'eux, redessine toutes les lignes (≈ 1,4 s en local avec 300 segments). Piste : n'afficher que les lignes visibles, chantier délicat (blocs sur plusieurs lignes, glisser-déposer), avec plan à part.
- Toute opération de plus de ~300 ms affiche un indicateur (comme « Analyse en cours… »).
- Toute nouvelle fonction de l'admin s'accompagne d'une réflexion sur son coût avec une grande histoire. **Outils de mesure** (fournis par Claude, hors dépôt) : l'histoire `test-fluidite` (300 segments, 150 blocs, 80 effets, à charger comme brouillon, jamais publiée) et le script console `mesure-admin.js` (panneau en bas à gauche, choisir l'histoire, résumé à copier). Les bancs de Claude rendent la vraie timeline ou la vraie page d'admin dans un faux navigateur (jsdom installé sans `--save` dans ses copies, jamais dans `package.json`) et comparent HTML et données avant/après.

**Économiser les tokens.**
1. Ne pas tout lire : cette section, puis la ligne du tableau ci-dessous qui correspond à la demande, puis seulement le nécessaire.
2. Fichiers de plus de 1 000 lignes (`UnifiedSegmentsTimeline.jsx`, `AdminPage.jsx`, `GameModePanel.jsx`, `GameOverlay.jsx`, `segmentAlgorithm.js`, `SoundBlockPanel.jsx`, `OrchestrationPanel.jsx`) : jamais en entier. Chercher avec `grep -n`, puis lire l'extrait par plage de lignes.
3. `public/stories/*.json` et `public/sounds/` sont volumineux : ouvrir au plus un fichier d'exemple, jamais le dossier.
4. Les `.md` de la racine (hors `CLAUDE.md`) sont des notes anciennes : à lire seulement si la demande les concerne.
5. Le style de l'interface est surtout écrit dans chaque composant (`style={{…}}` et une balise `<style>`). Seuls `styles/global.css` (variables de couleurs et polices), `styles/vfx.css` et `components/StoryReader.css` sont de vrais fichiers CSS : pour changer l'UI d'un écran, tout est dans le `.jsx` de cet écran.

**Où regarder selon la demande** (nombres = lignes au 07/11/2026 ; § = sections de ce fichier) :

| Demande | Lire d'abord | Puis si besoin |
|---|---|---|
| Lecteur : affichage du texte, transitions, effets typographiques | `components/StoryReader.jsx` (890) + `StoryReader.css` | `pages/StoryPage.jsx` (824 : charge l'histoire, pilote audio et modes de jeu), `utils/renderMarkdown.jsx`, §3.1, §10 ; zone « retour » 25 % `utils/tapZone.js`, son coupé en arrière-plan `utils/backgroundMute.js`, marges d'encoche `utils/safeArea.js`, clavier de l'écran titre `utils/keyboard.js` |
| Accueil, liste des histoires | `pages/HomePage.jsx` (282), `components/StoryMenu.jsx` (300) | `styles/global.css`, `public/stories/index.json` ; icône du tutoriel en dessin `components/TutorialIcon.jsx`, entrée animée dans le tutoriel `components/TutorialLaunch.jsx` + `utils/tutorialLaunch.js` (temps, whoosh) |
| Écran de début, de fin, questions avant lecture | `StartScreen.jsx` (527), `EndScreen.jsx` (383), `SeuilScreen.jsx` (260) | `utils/startGate.js` |
| Réglages de lecture (police, thème…) | `components/ReaderSettings.jsx` (963) | `styles/global.css` ; « Moins d'effets » `utils/moinsEffets.js` + fin de `styles/vfx.css` ; clics et whooshes `utils/uiSounds.js` (Howler) ; interrupteurs `components/ReaderSwitch.jsx` ; ordre et dépliants (Immersion, Aller à) : maquette du 20/11/2026, tests `ReaderSettings.menu.test.js` ; interrupteurs Musique / Bruitages : `utils/soundCategories.js`, §12 |
| Tutoriel | `pages/TutorialPage.jsx` (779) | 4 écrans ; écran « réglages » : un élément du menu par étape, à essayer (`SETTINGS_STEPS`, repères envoyés par `onSectionRects`, dépliants pilotés par `tutorialFold`, faux chapitres `demoChapters`), tests `TutorialPage.settings.test.js` ; arrivée animée si `state.fromIcon` ; étape « son » (musique et ambiance jouées par le vrai moteur) : `utils/tutorialSoundDemo.js`, sons `public/sounds/tutoriel-*.mp3` |
| Son pendant la lecture (moteur) | `engine/AudioEngine.js` (702), §7 | `AudioEngine*.test.js` (dont la trace de référence `AudioEngine.trace.test.js`) ; Musique / Bruitages : `engine/categoryBus.js`, §12 |
| Chargement des sons, réseau faible, cache | `engine/SoundLoader.js` (374), `engine/audioCache.js`, §4.4 et §7 | `utils/soundOrder.js`, `soundsToPreload.js`, `startGate.js`, `startLateSound.js` ; Annexe B du fichier maître |
| **Orchestration automatique** (une IA propose les sons d'une histoire) | `components/admin/OrchestrationPanel.jsx` : le **vrai prompt** est la fonction `buildExportPrompt` (l.133 à 541). Choix « Tout le texte » (par défaut, prompt inchangé) ou « Une tranche » (numérotation d'origine, 5 segments de contexte, résumé des sons) : `components/admin/OrchestrationRangePicker.jsx` + `utils/orchestrationRange.js` (bornes, résumé, empreinte « texte changé », hors tranche). Flux : « Générer & copier le prompt » → Claude → « Coller le JSON de Claude » → « 🔍 Analyser » → « ✦ Appliquer ». `ORCHESTRATION_PROMPT.md` est l'**ancien** prompt (03/06/2026), non utilisé | `utils/soundSearch.js` (recherche dans 109 507 sons ; index pour « Analyser »), `public/sounds/soundq-keywords.json`, `scripts/validate-story.mjs` (format `soundTracks`, champs `_orchestration*` libres) ; limites connues : Statuts 24 et 25 du fichier maître |
| **Fiche de Claude à côté d'un bloc son** (ce qu'il faut entendre, requêtes de recherche) | `components/admin/OrchestrationFicheCard.jsx` + `utils/ficheCard.js` (placement, recherche web) ; branchée dans `SoundBlockPanel.jsx` par un portail ; champs `_orchestrationBrief`, `_orchestrationSearch`, `_orchestrationAlt`, `_orchestrationReprise` (`utils/orchestrationAids.js`) | retirés à la publication par `stripOrchestrationAids` dans `PublishPanel.jsx` |
| Découpage automatique du texte en segments | `utils/segmentAlgorithm.js` (1434), §8 | `segmentAlgorithm.test.js`, `PROMPT_Avant DÉCOUPAGE AUTO` |
| Éditeur admin (`/admin`) | `pages/AdminPage.jsx` (3312) et `components/admin/UnifiedSegmentsTimeline.jsx` (3877) : chercher, jamais en entier | les panneaux de `components/admin/` ; ce que chaque ligne de la timeline reçoit (ses blocs, colonnes occupées, sélection) est calculé une fois dans `utils/timelineRows.js` ; annulation : `applyHistorySnapshot` d'`AdminPage.jsx` + `utils/historyReuse.js` (fluidité, 16-17/11/2026) ; zone Musique et largeurs de la timeline : `utils/musicZone.js`, §12 |
| Modes de jeu | `components/GameOverlay.jsx` (1765, côté lecteur), `admin/GameModePanel.jsx` (1880), §9 | |
| Effets visuels (VFX) | `components/VfxOverlay.jsx` (répartit les ambiances), un fichier par effet dans `components/vfx/` (`fog.js`, `fire.js` + `embers.js`, `machine.js`, `rain.js`, `snow.js`, `underwater.js`, `sun.js`, `glitch.js` + leurs `…Layer.jsx`), réglages des intensités `vfx/configs.js`, niveaux d'affichage `vfx/levels.js` (toutes les ambiances sous le menu des réglages), `styles/vfx.css`, §11 | admin : `VFX_TYPES` (`admin/constants.js`, rangé en « Texte » / « Ambiance »), `VfxBlock.jsx`, `VfxBlockPanel.jsx` ; ambiances jouées : `utils/ambianceTracks.js` ; validateur `scripts/validate-story.mjs` |
| Texte enrichi (couleurs, polices, fonctions inline) | `utils/inlineFunctions.jsx` (730), `renderMarkdown.jsx`, §10 | `bionicReading.jsx`, `admin/FormattingPanel.jsx`, `InlineFunctionMenu.jsx` |
| Vibrations | `engine/HapticEngine.js` | |
| Bibliothèque de sons (Supabase) | `api/upload-sound.js`, `get-upload-url.js`, `delete-sound.js`, `admin/SoundLibraryPicker.jsx`, `SoundImporter.jsx`, §3.2 | `utils/soundSearch.js`, `public/sounds/sounds-index.json`, §6 |
| Publier une histoire depuis l'admin | `api/publish.js` (220), `admin/PublishPanel.jsx`, `PublishHistoryPanel.jsx`, §3.3 | Ne pas confondre avec la publication du code du site (`npm run publish`, §5) |
| Accès admin | `api/login.js` (10 lignes : mot de passe vérifié côté serveur), §3.4, §6 | |
| Statistiques | `utils/analytics.js`, `admin/AnalyticsDashboard.jsx` | utilisé par `StoryPage.jsx` |
| Format d'une histoire (JSON) | un seul fichier de `public/stories/`, §3.1 | `scripts/validate-story.mjs` (liste des champs) |
| Newsletter | `pages/NewsletterPage.jsx` (affichée dans l'admin), `api/subscribe.js`, `api/send-newsletter.js` | MIS DE CÔTÉ jusqu'au lancement (voir fichier maître) |
| Déploiement, Git, publication du code | §5, `scripts/publish.js` | fichier maître (règles, Statut 22 et 23) |

**Routes publiques** (`src/App.jsx`) : `/` (accueil), `/lire/:storyId` (lecteur), `/tutoriel`, `/admin`.

---

## 1. Stack Technique

| Couche | Technologie | Version | Rôle / Détails |
|--------|-------------|---------|----------------|
| **Frontend** | React | 19.2.6 | UI component-based |
| | React Router DOM | 7.15.0 | Navigation SPA (routes : `/`, `/lire/:storyId`, `/admin`, `/tutoriel`) |
| **Bundler** | Vite | 8.0.12 | Build + dev server avec HMR |
| **Backend dev** | Express | 5.2.1 | Serveur API local (port 3001) pour uploads et previews |
| **Backend prod** | Vercel Serverless Functions | — | API routes dans `/api/*.js` déployées sur Vercel |
| **Base de données** | Supabase | 2.106.1 | Storage (bucket `sounds`) + table `sounds` pour métadonnées audio |
| **Déploiement** | Vercel | — | SPA statique + serverless functions |
| **Audio** | Howler.js | 2.2.4 | Moteur audio (play, fade, loop, spatialisation stéréo). **Mode `html5` interdit** (le pan stéréo ne marche plus) ; les fichiers sont téléchargés par `SoundLoader`, pas par Howler |
| | @ffmpeg/ffmpeg | 0.12.15 | Compression audio côté client (upload) |
| **Recherche** | Fuse.js | 7.3.0 | Recherche floue dans la bibliothèque de sons |
| **UI** | CSS natif | — | Variables CSS, Flexbox/Grid, animations custom |
| **Tests** | Vitest | 5.0.0 | 937 tests (`npx vitest run`) : effets visuels (un test par effet, gardes des niveaux et de « Moins d'effets »),  segmentAlgorithm, AudioEngine, chargement des sons, outil de publication, fiche de Claude, orchestration (pauses, tranches), lignes de la timeline (`timelineRows`), index de recherche des sons, annulation (`historyReuse`), menu des réglages, tutoriel, entrée animée, mode emoji, sons de l'interface, règle des animations, brouillon et versions de l'admin (`draftStore`) |

---

## 2. Structure des Fichiers

```
/
├── package.json                    # Dépendances, scripts (dev, build, test, lint, publish)
├── vite.config.js                  # Config Vite : proxy API → localhost:3001, headers COOP/COEP
├── vercel.json                     # Rewrites SPA : toutes routes → index.html
├── index.html                      # Point d'entrée HTML (root div + scripts)
├── eslint.config.js                # Config ESLint (React hooks, refresh)
│
├── public/                         # Assets statiques servis tels quels
│   ├── stories/
│   │   ├── index.json              # Catalogue des histoires (id, title, author, mood, genre, hidden)
│   │   └── *.json                  # Fichiers stories individuels (segments, sounds, soundTracks, vfxTracks)
│   ├── sounds/
│   │   ├── sounds-index.json       # Index des sons (id, url, label, tags, categories)
│   │   ├── soundq-keywords.json    # Mapping mots-clés → IDs de sons
│   │   └── *.mp3                   # Fichiers audio (UI, tutoriel, whooshes)
│   ├── fonts/
│   │   ├── Benedict Regular.otf    # Police logo ILi
│   │   └── Oanteh.ttf              # Police secondaire
│   ├── textures/
│   │   └── paper.png               # Texture de fond
│   ├── icons.svg                   # Sprite SVG icônes UI
│   ├── manifest.json               # PWA manifest
│   ├── favicon.svg                 # Favicon
│   ├── tutoriel-icon.png           # Icône page tutoriel
│   └── soundSearchWorker.js        # Web Worker recherche de sons (Fuse.js)
│
├── src/
│   ├── main.jsx                    # Point d'entrée React (rendu dans #root)
│   ├── App.jsx                     # Routes + sons UI globaux (clic, settings)
│   ├── index.css                   # Styles de base + variables CSS
│   │
│   ├── pages/
│   │   ├── HomePage.jsx            # Accueil : logo animé, liste histoires, onboarding
│   │   ├── StoryPage.jsx           # Lecteur : chargement story, navigation segments, audio, game modes ; garde le SoundLoader (soundLoaderRef) et le libère à la sortie
│   │   ├── AdminPage.jsx           # Éditeur complet : segmentation, timeline audio, vfx, publication
│   │   ├── TutorialPage.jsx        # Page tutoriel interactive
│   │   └── NewsletterPage.jsx      # Inscription / envoi newsletter (affichée dans l'admin, pas une route publique)
│   │
│   ├── components/
│   │   ├── StoryReader.jsx         # Cœur lecteur : rendu segments, effets typographiques, transitions
│   │   ├── StoryReader.css         # Styles lecteur (animations, transitions, effets)
│   │   ├── StoryMenu.jsx           # Liste déroulante des histoires (accueil)
│   │   ├── ReaderSettings.jsx      # Paramètres lecture (taille police, interligne, thème, progression)
│   │   ├── ReaderSwitch.jsx        # Interrupteur unique du menu des réglages
│   │   ├── TutorialIcon.jsx        # Icône du tutoriel (dessin vectoriel)
│   │   ├── TutorialLaunch.jsx      # Entrée animée dans le tutoriel (envol, « serpent »)
│   │   ├── StartScreen.jsx         # Écran démarrage (titre, chargement des sons du début via SoundLoader, écran « connexion lente » à 15 s)
│   │   ├── EndScreen.jsx           # Écran fin (liens livre/form, partie suivante)
│   │   ├── SeuilScreen.jsx         # Questions avant lecture (seuil)
│   │   ├── GameOverlay.jsx         # Overlay modes de jeu (sound_check, choix, journal)
│   │   ├── VfxOverlay.jsx          # Ambiances plein écran : répartit le travail entre les fichiers de vfx/ (§11)
│   │   ├── vfx/                    # Un fichier par effet + outils communs (boucle, qualité automatique, WebGL, cadre)
│   │   └── admin/
│   │       ├── UnifiedSegmentsTimeline.jsx  # Timeline unifiée segments + sons + vfx
│   │       ├── OrchestrationPanel.jsx       # Panneau orchestration audio (soundTracks)
│   │       ├── OrchestrationRangePicker.jsx # Choix « Tout le texte / Une tranche » du panneau d'orchestration (barre, résumé)
│   │       ├── SoundBlockPanel.jsx          # Édition bloc son (volume, fade, pan, trim)
│   │       ├── OrchestrationFicheCard.jsx   # Carte « Fiche de Claude » à côté du bloc son (brief, requêtes, boutons)
│   │       ├── SoundBlock.jsx               # Représentation visuelle bloc son
│   │       ├── VfxBlock.jsx                 # Représentation visuelle bloc VFX
│   │       ├── VfxBlockPanel.jsx            # Édition bloc VFX
│   │       ├── FormattingPanel.jsx          # Formatage texte (gras, italic, couleur, police)
│   │       ├── FormatToolbar.jsx            # Toolbar formatage inline
│   │       ├── GameModePanel.jsx            # Configuration modes de jeu par segment
│   │       ├── AudioTimeline.jsx            # Timeline audio legacy (remplacée par UnifiedSegmentsTimeline)
│   │       ├── WaveformTrimmer.jsx          # Widget trim audio (début/fin)
│   │       ├── SoundLibraryPicker.jsx       # Sélecteur sons depuis bibliothèque
│   │       ├── SoundImporter.jsx            # Import sons locaux → Supabase
│   │       ├── TagsInput.jsx                # Input tags avec autocomplete
│   │       ├── DraftManager.jsx             # Gestion brouillons (sauvegarde locale)
│   │       ├── StoryLoader.jsx              # Chargement histoire existante
│   │       ├── StoryPreviewModal.jsx        # Modal aperçu avant publication
│   │       ├── PublishPanel.jsx             # Publication (slug, métadonnées)
│   │       ├── PublishHistoryPanel.jsx      # Historique des versions publiées (aperçu, restauration)
│   │       ├── PublishAnimation.jsx         # Animation publication
│   │       ├── MenuManagerPage.jsx          # Gestion menu histoires (ordre, hidden)
│   │       ├── AnalyticsDashboard.jsx       # Stats lectures
│   │       ├── InlineFunctionMenu.jsx       # Menu contextuel fonctions inline
│   │       └── constants.js                 # Constantes UI admin
│   │
│   ├── engine/
│   │   ├── AudioEngine.js          # Moteur audio : play, fade, loop crossfade, pan, automation volume, démarrage tardif d'un son (onSoundReady)
│   │   ├── SoundLoader.js          # Chargeur de sons : téléchargement (délai d'inactivité, 3 essais), cache téléphone, Howl via blob: (stéréo garantie)
│   │   ├── audioCache.js           # Cache audio : version (AUDIO_CACHE_VERSION), nettoyage des anciennes versions, éviction si plein
│   │   ├── HapticEngine.js         # Moteur haptique (vibrations sur segments)
│   │   └── *.test.js               # Tests : AudioEngine (31), AudioEngine.lateJoin (13), lateSound.integration (8), SoundLoader (27), SoundLoader.cache (8), audioCache (18)
│   │
│   ├── utils/
│   │   ├── segmentAlgorithm.js     # Algo découpage narratif heuristique (8 phases)
│   │   ├── renderMarkdown.jsx      # Rendu Markdown enrichi (couleurs, polices, inline functions)
│   │   ├── inlineFunctions.jsx     # Fonctions inline (`</couleur:|/>`, `{{journal:}}`, etc.)
│   │   ├── bionicReading.jsx       # Mode lecture bionique (gras sur premières lettres)
│   │   ├── emojiDict.jsx           # Mapping émojis → unicode (reconnaît aussi les mots après ’)
│   │   ├── soundSearch.js          # Recherche sons (Fuse.js + Web Worker) ; index pour « Analyser » (getSearchIndex)
│   │   ├── timelineRows.js         # Ce que chaque ligne de la timeline reçoit (ses blocs, colonnes occupées, sélection)
│   │   ├── historyReuse.js         # Annuler/rétablir : garde les objets inchangés (ne redessine que ce qui change)
│   │   ├── orchestrationAids.js    # Fiches d'aide de l'orchestration : lecture dans le JSON de Claude, retrait à la publication
│   │   ├── orchestrationRange.js   # Tranche d'orchestration : bornes, contexte, résumé des sons, fin du prompt, « texte changé »
│   │   ├── ficheCard.js            # Carte « Fiche de Claude » : placement, URL de recherche web
│   │   ├── soundOrder.js           # Ordre de téléchargement des sons (par besoin) + sons à attendre au départ
│   │   ├── soundsToPreload.js      # Sons utiles d'une histoire (exclut les blocs muets ou cassés)
│   │   ├── startGate.js            # Attente des sons du début + alerte « connexion lente » (15 s)
│   │   ├── startLateSound.js       # Colle chargeur → moteur (son arrivé en retard)
│   │   ├── analytics.js            # Tracking événements (start, progress, finish, abandon)
│   │   └── *.test.js               # Tests : segmentAlgorithm (30), soundOrder (9), soundsToPreload (6), startGate (13)
│   │
│   ├── assets/
│   │   ├── hero.png                # Image hero
│   │   ├── react.svg               # Logo React
│   │   └── vite.svg                # Logo Vite
│   │
│   └── styles/
│       ├── global.css              # Variables CSS (couleurs, polices, spacing) + reset
│       └── vfx.css                 # Styles effets visuels (particles, glitches, etc.)
│
├── api/                            # Serverless Functions Vercel (backend prod)
│   ├── upload-audio.js             # OBSOLÈTE (répond 410) : l'upload passe par get-upload-url.js (URL signée)
│   ├── upload-sound.js             # POST : upsert métadonnées son → table Supabase `sounds`
│   ├── get-upload-url.js           # POST : génération URL signée upload (Supabase)
│   ├── preview-sound.js            # GET : streaming fichier audio local (dev uniquement)
│   ├── publish.js                  # POST : publication histoire → commit GitHub (stories/*.json + index.json)
│   ├── delete-sound.js             # DELETE : suppression son (Storage + DB)
│   ├── delete.js                   # DELETE : suppression histoire (GitHub)
│   ├── toggle-visibility.js        # POST : bascule visibilité histoire (published/draft/hidden)
│   ├── manage-menu.js              # POST : réordonnancement menu histoires
│   ├── send-newsletter.js          # POST : envoi newsletter (intégration externe) — mis de côté
│   ├── subscribe.js                # POST : inscription d'un e-mail (Supabase)
│   └── login.js                    # POST : vérifie le mot de passe admin côté serveur (ADMIN_PASSWORD)
│
├── scripts/                        # Scripts utilitaires (dev uniquement)
│   ├── dev-api-server.js           # Serveur Express local (port 3001) — routes API pour dev
│   ├── addSound.js                 # CLI : ajout son à la bibliothèque
│   ├── audio-dictionary.js         # Génération dictionnaire audio
│   ├── convert-stories.js          # Conversion format stories
│   ├── generateSoundsIndex.js      # Génération index sons (sounds-index.json)
│   ├── index-boom-library.js       # Indexation bibliothèque BOOM Library
│   ├── migrate-sounds-to-supabase.js  # Migration sons locaux → Supabase
│   ├── import-soundq-keywords.js   # Import mots-clés SoundQ
│   ├── import-soundq-keywords.cjs  # Version CommonJS
│   ├── check-soundq-coverage.cjs   # Vérification couverture SoundQ
│   ├── build-curated-vocabulary-draft.cjs  # Génération vocabulaire curaté
│   ├── stats-sounds.cjs            # Stats bibliothèque sons
│   ├── debug-key-mismatch.cjs      # Debug mismatch clés
│   ├── debug-soundq-row.cjs        # Debug ligne SoundQ
│   ├── checkpoint.js               # Snapshot projet (même rapport/confirmation que publish.js)
│   ├── publish.js                  # Publication sûre (npm run publish)
│   ├── lib/safePublish.js          # Module partagé : rapport, tests, build, confirmation
│   ├── lib/safePublish.test.js     # Tests unitaires du module (20)
│   ├── update-story-urls.js        # Mise à jour URLs stories
│   ├── git-sync.sh                 # Sync Git multi-branches
│   ├── validate-story.mjs          # Validateur de schéma des stories JSON (--check-urls : vérifie aussi les URLs Supabase)
│   └── README.md                   # Documentation scripts
│
├── .gitignore                      # Fichiers ignorés (.env, node_modules, dist, etc.)
├── CLAUDE.md                       # Instructions de travail pour l'agent IA (commandes, structure, zones sensibles)
├── PROJECT_CONTEXT.md              # Ce fichier
├── PUBLISH_SETUP.md                # Guide configuration publication (Vercel + GitHub)
├── BUGFIX_ECRAN_NOIR.md            # Notes debug écran noir
├── CHECKPOINTS.md                  # Liste checkpoints projet
├── HOMEPAGE_IMPROVEMENTS.md        # Idées améliorations homepage
├── IMPLEMENTATION_SUMMARY.md       # Résumé implémentations
├── ORCHESTRATION_PROMPT.md         # ANCIEN prompt d'orchestration (03/06/2026) : le vrai est dans OrchestrationPanel.jsx
├── PROMPT_Avant DÉCOUPAGE AUTO     # Prompt découpage auto
├── REFACTORING_SUMMARY.md          # Résumé refactorings
├── publish.sh                      # Ancien script de publication (plus branché sur npm run publish depuis le 23/10/2026)
└── git-sync.sh                     # Script sync Git
```

---

## 3. Flux de Données Principal

### 3.1. Lecture d'une histoire

```
1. Homepage charge `/stories/index.json` → liste histoires
2. Utilisateur clique sur une histoire → navigation `/lire/:storyId`
3. StoryPage fetch `/stories/${storyId}.json` → données story complètes
4. StartScreen télécharge les sons du DÉBUT via SoundLoader (cache téléphone, nouvelles tentatives) ;
   après 15 s sans eux : écran « connexion lente » → AudioEngine créé avec `loader.howlMap`
   (uniquement des sons chargés) ; le reste des sons continue de se télécharger pendant la lecture
5. Lecture segment par segment :
   - StoryReader affiche le texte du segment courant
   - AudioEngine exécute les audioEvents du segment (play, fade, stop)
   - Un son qui arrive en retard est démarré par AudioEngine.onSoundReady (voir section 7)
   - Navigation : swipe/click gauche → précédent, droite → suivant
6. Fin de l'histoire → EndScreen (liens livre/form, partie suivante)
```

### 3.2. Upload d'un son (Admin)

```
1. Admin importe fichier audio local
2. FFmpeg compresse le fichier (côté client)
3. Envoi POST `/api/get-upload-url` → URL signée Supabase
4. Upload direct du fichier compressé → Supabase Storage (bucket `sounds`)
5. Envoi POST `/api/upload-sound` avec métadonnées → table `sounds` (upsert)
6. Mise à jour de la bibliothèque locale (soundLibrary state)
```

### 3.3. Publication d'une histoire

```
1. Admin clique "Publier" dans PublishPanel
2. Envoi POST `/api/publish` avec slug + storyData + password
3. Serverless Function :
   - Authentifie via ADMIN_PASSWORD
   - Lit le fichier existant sur GitHub (stories/${slug}.json)
   - Écrit le nouveau contenu (commit)
   - Met à jour public/stories/index.json (ajout ou update entrée)
4. L'histoire est immédiatement disponible sur le site
```

### 3.4. Gestion de l'authentification

| Contexte | Mécanisme | Stockage |
|----------|-----------|----------|
| **Admin** | Password simple envoyé dans le body des requêtes API | Variable d'environnement `ADMIN_PASSWORD` |
| **Lecteur** | Pas d'authentification | Progression stockée en `localStorage` (clé : `ili_progress_${storyId}`) |
| **Onboarding** | Flag `ili_onboarding_done` en `localStorage` | — |

---

## 4. Points Sensibles

### 4.1. Fichiers de Configuration Critiques

| Fichier | Rôle | Impact si mal configuré |
|---------|------|------------------------|
| `vite.config.js` | Proxy API vers localhost:3001, headers COOP/COEP (requis pour SharedArrayBuffer/FFmpeg) | Audio/FFmpeg cassé en dev |
| `vercel.json` | Rewrites SPA (toutes routes → index.html) | Routes React 404 en prod |
| `package.json` | Scripts, dépendances, type: module | Build échoue, imports cassés |
| `.env` (non commité) | Variables serveur (Supabase, GitHub, admin) | API non fonctionnelles |

### 4.2. Différences Local vs Production

| Aspect | Développement | Production |
|--------|---------------|------------|
| **Serveur API** | Express local (port 3001) via `scripts/dev-api-server.js` | Vercel Serverless Functions (`/api/*.js`) |
| **Preview audio** | Fichiers locaux streamés via `/api/preview-sound` | URLs Supabase directes |
| **Upload audio** | Compression FFmpeg → upload Supabase via serveur local | Même flux, via serverless |
| **Publication** | Commit GitHub via API (même mécanisme) | Identique |
| **Stories** | Fichiers JSON dans `public/stories/` (servis statiquement) | Même structure, fichiers sur Vercel CDN |
| **CORS** | Headers COOP/COEP dans vite.config.js | `vercel.json` ne définit aucun en-tête (seulement des rewrites SPA) |

**Piège** : si le port 5173 est déjà pris, Vite démarre sur 5174, et le brouillon de l'admin (stocké par navigateur **et par adresse**) n'y apparaît pas. Utiliser `npm run dev:clean` puis `localhost:5173/admin`.

### 4.3. Assets Statiques

| Type | Chemin | Servis depuis |
|------|--------|---------------|
| Stories (JSON) | `/stories/*.json` | `public/stories/` → CDN Vercel |
| Sons UI | `/sounds/*.mp3` | `public/sounds/` → CDN Vercel |
| Index sons | `/sounds/sounds-index.json` | `public/sounds/` → CDN Vercel |
| Fonts | `/fonts/*.otf`, `/fonts/*.ttf` | `public/fonts/` → CDN Vercel |
| Textures | `/textures/*.png` | `public/textures/` → CDN Vercel |
| Icônes | `/icons.svg` | `public/icons.svg` → CDN Vercel |

### 4.4. Gestion des Fichiers Médias

#### Audio
- **Formats supportés** : MP3 (principal), WAV, FLAC, AIFF (pour preview dev)
- **Pipeline upload** :
  1. Sélection fichier local
  2. Compression FFmpeg (côté client, via `@ffmpeg/ffmpeg`)
  3. Upload vers Supabase Storage (bucket `sounds`)
  4. Métadonnées enregistrées dans table `sounds` (id, url, label, tags, categories, duration, etc.)
- **Stockage** : Supabase Storage (bucket public `sounds`)
- **CDN** : URLs Supabase directes (ex: `https://xxx.supabase.co/storage/v1/object/public/sounds/filename.mp3`)
- **Métadonnées** : Table Supabase `sounds` avec champs : id, filename, label, url, local_path, description, tags, categories, boom_category, boom_subcategory, cat_id, library, mood, loop, duration, intensity, tempo, search_string
- **Lecture (côté lecteur)** : les MP3 sont téléchargés par `SoundLoader` (`fetch`), gardés sur le téléphone dans la Cache API (cache `ili-audio-v1`), puis donnés à Howler sous forme d'URL `blob:` (`html5:false` : stéréo et pan garantis). Détails : section 7.
- **Remplacer un fichier audio** : `api/get-upload-url.js` supprime l'ancien fichier puis recrée le nouveau **à la même adresse publique** ; un téléphone qui a gardé l'ancien l'entendrait encore. Il faut alors augmenter `AUDIO_CACHE_VERSION` dans `src/engine/audioCache.js` et publier. Changer le volume, le pan, les fades, le trim ou la boucle d'un bloc n'a **pas** besoin de cela (réglages dans le JSON de l'histoire).

#### Images / Vidéos
- **Non utilisés** dans le lecteur (texte uniquement)
- **Assets UI** : PNG, SVG, OTF, TTF dans `public/`

---

## 5. Commandes Clés

```bash
# ── Développement ──────────────────────────────────────────────────────────────
npm run dev              # Lance Vite + Express API server (concurrently)
npm run dev:clean        # Tue les process existants + redémarre proprement

# ── Build ──────────────────────────────────────────────────────────────────────
npm run build            # Build Vite → dossier dist/
npm run preview          # Preview build local

# ── Lint ───────────────────────────────────────────────────────────────────────
npm run lint             # ESLint (337 problèmes préexistants connus ; à lancer AVANT build : dist/ fausse le compte)

# ── Tests ──────────────────────────────────────────────────────────────────────
npx vitest run           # Tests (937), exécution unique — PAS `npm test` (mode surveillance qui reste ouvert)
node scripts/validate-story.mjs public/stories/   # Valide le schéma des stories (--check-urls : vérifie aussi les URLs)

# ── Utilitaires ────────────────────────────────────────────────────────────────
npm run add-sound        # CLI : ajout son à la bibliothèque (scripts/addSound.js)
npm run checkpoint       # Snapshot projet + redémarre Vite (branche de travail seulement ; essayé en vrai le 11/11/2026 : OK ; simulation : node scripts/checkpoint.js --dry-run)
npm run publish          # Publication sûre (scripts/publish.js) : rapport des fichiers, tests, build, puis mot à taper (« main » sur main, « o » ailleurs ; « risque » / « forcer » si alerte ou échec)
                         #   options : --dry-run (simulation) | --skip-checks | message de commit : npm run publish -- "message"
                         #   jamais de rebase ni de fusion automatique ; refuse de tourner sans vrai terminal
npm run sync             # Sync Git multi-branches (git-sync.sh)
```

---

## 6. Variables d'Environnement

| Variable | Usage | Requis pour |
|----------|-------|-------------|
| `SUPABASE_URL` | URL du projet Supabase (ex: `https://xxx.supabase.co`) | Uploads audio, stockage sons |
| `SUPABASE_SERVICE_KEY` | Clé service Supabase (admin, pour uploads) | Uploads audio (côté serveur) |
| `ADMIN_PASSWORD` | Mot de passe pour routes API admin (`/api/upload-*`, `/api/publish`, `/api/delete*`) | Authentification admin |
| `GITHUB_TOKEN` | Token GitHub (scope: `repo` pour write content) | Publication histoires via API GitHub |
| `GITHUB_OWNER` | Propriétaire du repo GitHub | Publication histoires |
| `GITHUB_REPO` | Nom du repo GitHub | Publication histoires |
| `GITHUB_BRANCH` | Branche cible (défaut: `main`) | Publication histoires |
| ~~`VITE_ADMIN_PASSWORD`~~ | Supprimée (faille de sécurité corrigée le 26/08/2026) — l'auth admin passe désormais uniquement par `/api/login`, qui vérifie `ADMIN_PASSWORD` côté serveur | Interface admin |

---

## 7. Architecture Audio (AudioEngine)

L'`AudioEngine` (`src/engine/AudioEngine.js`) est le cœur du système audio :

- **HowlMap** : Map<soundId, Howl instance> — uniquement les sons **déjà chargés** (fournie par `SoundLoader.howlMap`, remplie au fil des téléchargements) ; un son absent est simplement ignoré
- **Actions** : `play`, `stop`, `fadeIn`, `fadeOut`, `volume`
- **Fonctionnalités avancées** :
  - **Loop crossfade** : transition fluide entre instances pour éviter les clicks
  - **Automation volume** : points d'automation par segment (`automationPoints`)
  - **Spatialisation pan** : modes `static`, `sweep-lr`, `sweep-rl`, `oscillate-slow`, `oscillate-fast`, `converge`, `diverge`
  - **Trim** : découpage début/fin de son (`trimStart`, `trimEnd` en ms)
  - **Courbes de fade** : `natural` (linéaire en dB), `equal-power` (crossfade loop), `ease-out`, `sigmoid`, `cubic`, `log`
  - **Master volume** : contrôle global avec courbe perceptuelle quadratique
  - **Démarrage tardif** (`onSoundReady`) : démarre un son arrivé en retard, avec son fadeIn d'origine, au volume voulu au segment courant. Règle : bloc de plusieurs segments (boucle ou non) → démarre tant que le lecteur est dans le bloc ; un seul segment sans boucle → annulé ; bloc déjà dépassé → pas joué

### SoundTracks vs AudioEvents

Deux modèles coexistent :

1. **AudioEvents** (legacy) : liste d'événements par segment (`segment.audioEvents[]`)
   - Actions : play, stop, fadeIn, fadeOut, volume
   - Exécutés au changement de segment

2. **SoundTracks** (nouveau) : tracks continus sur plusieurs segments
   - Chaque track a : `id`, `soundId`, `startSegmentId`, `endSegmentId`, `volume`, `fadeIn`, `fadeOut`, `delay`, `loop`, `loopCrossfade`, `trimStart`, `trimEnd`, `pan`, `panMode`, `panSpeedMs`, `automationPoints[]`
   - Géré par `AudioEngine.onSegmentChange()` qui calcule l'état actif à chaque segment

### Chargement des sons et réseau faible (depuis le 15/10/2026)

- **Flux** : `StartScreen` (reçoit la prop `story`) → `SoundLoader` → `loader.howlMap` → `AudioEngine`. La page garde le chargeur (`soundLoaderRef`) et le libère par `dispose()` à la sortie de l'histoire et au changement de partie.
- **Stéréo garantie** : Howler ne télécharge plus rien lui-même (sur une coupure réseau, il basculait en silence en mode HTML5, où le pan stéréo ne marche plus). `html5:false` est écrit en dur dans `SoundLoader`, avec un garde-fou qui refuse un Howl en HTML5. **Ne jamais passer en mono ni en mode `html5`.**
- **Démarrage** : on n'attend que les sons du début (actifs à la position de départ ou de reprise + les 3 segments suivants). Après 15 s sans eux : écran « connexion lente » (« Commencer maintenant » / « Attendre encore »). Les autres sons se téléchargent pendant la lecture, dans l'ordre du besoin (`soundOrder.js`).
- **Réseau** : délai d'inactivité de 30 s, 3 essais (pauses 1 s puis 3 s), 3 téléchargements en parallèle, pas de réessai sur un 404 ; les sons en échec sont relancés quand le réseau revient (événement `online`).
- **Cache** : Cache API `ili-audio-v1` (version dans `audioCache.js`) ; anciennes versions supprimées ; si le téléphone est plein, les plus anciens fichiers sont supprimés, jamais ceux de l'histoire en cours.
- **Déblocage audio mobile** : un Howl factice est créé pendant le tap de démarrage (Howler enregistre le déblocage à la création du premier Howl, alors que le chargeur crée les siens plus tard).
- **Mémoire** : tous les sons restent décodés en mémoire (la « fenêtre glissante » a été mise de côté ; mesures dans le fichier maître du projet, Annexe A).
- **Paramètres** : `DEFAULT_OPTIONS` dans `SoundLoader.js` ; seuils d'alerte `SLOW_MS` / `SLOW_AGAIN_MS` dans `startGate.js` ; version du cache `AUDIO_CACHE_VERSION` dans `audioCache.js`.

---

## 8. Algorithme de Segmentation

`src/utils/segmentAlgorithm.js` — découpage narratif heuristique en 8 phases :

1. **normalizeText** : normalisation unicode (`...`→`…`, espaces, etc.)
2. **splitIntoSentences** : découpe phrases atomiques
3. **parseIntoUnits** : unités typées (dialogue, narration, chapitre, etc.)
4. **mergeFragments** : fusion des fragments non conclusifs
5. **scoreUnits** : scores narratifs (isolation, tension, continuité)
6. **detectBeats** : détection beats (révélation, punchline, respiration, accélération)
7. **composeSegments** : assemblage déterministe basé sur scores et beats
8. **serializeSegments** : conversion en segments enrichis

**Paramètres ajustables** (dans `CONFIG`) :
- `COMMA_CUT_BASE_PROB` : probabilité coupe sur virgule (défaut: 0.30)
- `SEMICOLON_CUT_PROB` : probabilité coupe sur point-virgule (défaut: 0.32)
- `COLON_CUT_PROB` : probabilité coupe sur deux-points (défaut: 0.42)
- `MAX_CHARS` : limite absolue par segment (254)
- `granularity` : 1-10, contrôle la finesse du découpage

---

## 9. Modes de Jeu (Game Modes)

Les segments peuvent avoir un `gameMode` qui bloque la navigation jusqu'à résolution :

| Type | Description | Exemple |
|------|-------------|---------|
| `sound_check` | Vérification volume écouteurs | "Un instant. Ajuste le volume de tes écouteurs." |
| `choice` | Choix multiple avec branches | Choix de direction narrative |
| `journal` | Saisie texte libre | "Écris ce que tu ressens" |
| `threshold` | Questions avant lecture (seuil) | Questions sur les intentions du lecteur |

---

## 10. Fonctions Inline (Rendu Texte Enrichi)

Le moteur de rendu (`src/utils/renderMarkdown.jsx` + `src/utils/inlineFunctions.jsx`) supporte :

| Syntaxe | Effet |
|---------|-------|
| `</couleur:#fff0c7|texte/>` | Texte coloré |
| `</police:Arial|texte/>` | Police custom |
| `{{journal:cle}}` | Insertion valeur journal (réponse utilisateur) |
| `</lire:cle|défaut/>` | Insertion réponse seuil (avec fallback) |
| `</gras:texte/>` | Texte en gras |
| `</italic:texte/>` | Texte en italique |
| `</chiffres_up:start;end/>` | Animation chiffres qui montent |

---

---

## 11. Effets visuels (chantier du 22/11 au 08/12/2026)

Référence de rendu : le laboratoire validé par Pierre (fichier maître, Statuts 32 à 40). Format inchangé : chaque bloc d'effet est un `vfxTrack` (`type`, `mode`, `startSegmentId`, `endSegmentId`, `column`).

- **Effets de texte** (classes CSS de `styles/vfx.css`, via `getVfxClass` de `admin/constants.js`) : `shake`, `tremble`, `typewriter`, `erased`, `flicker`, `flash`, `static`. Le **glitch** a son propre calque dans le segment lu (`vfx/GlitchLayer.jsx`, `vfx/glitch.js`).
- **Ambiances** (une seule jouée à la fois, la première : `utils/ambianceTracks.js` ; deux à la fois = décision encore ouverte) : `fog` (brouillard), `fire` (feu), `machine` (machine à fumée), `rain`, `snow`, `underwater` (sous-marin), `sun` (soleil). Dans l'admin, les trois fumées sont rangées ensemble (« Fumée · Brouillard / Feu / Machine à fumée »).
- **Intensités** : celles de `VFX_TYPES` (admin) sont exactement celles du lecteur (`vfx/configs.js`, `vfx/glitch.js`) ; une intensité inconnue fait prendre au lecteur une valeur par défaut, et le validateur la signale (alerte, pas erreur).
- **Brouillard, feu, machine** : simulation fluide WebGL2 (`vfx/fog.js`, `fire.js`, `machine.js`), avec une version de secours si WebGL2 manque ou se perd. **Pluie, neige** : toiles 2D (`rain.js`, `snow.js`). **Soleil** : `sun.js`. **Sous-marin** : eau derrière le texte (hors de `<main>`) et texte déformé (`underwater.js`).
- **Niveaux d'affichage** (`vfx/levels.js`) : toutes les ambiances passent SOUS le menu des réglages (7999), au-dessus du texte ; garde dans `VfxOverlay.test.jsx`.
- **« Moins d'effets »** (`html.ili-moins-effets`, `utils/moinsEffets.js`) : pluie, neige, brouillard, machine à 35 % ; feu et soleil à 40 % ; eau du sous-marin non atténuée ; glitch coupé. Hors du lecteur, le réglage est lu dans la mémoire du téléphone : le vol du « ILi » (écran de fin → accueil) et l'entrée dans le tutoriel deviennent de simples fondus (`moinsEffets.interface.test.jsx`). Les vibrations ne changent pas.
- **Qualité automatique** (`vfx/quality.js`) : baisse la netteté puis le nombre de particules si le téléphone peine. Tout s'arrête quand l'app est cachée (`vfx/loop.js`).
- Plus de cadre de contrôle `?vfx-debug` ni de calque arrière (retirés à l'étape 8) : pour vérifier un placement sur le téléphone, Claude fait une page de test.
- iPhone : jamais vérifié (WebGL2, mélange de calques, filtre SVG du sous-marin, `clip-path` du glitch).

## 12. Musique et bruitages réglables séparément (chantier du 08 au 09/12/2026)

- **Lecteur** : deux interrupteurs « Musique » et « Bruitages » en haut du dépliant Immersion (`ReaderSettings.jsx`). Choix gardé par le téléphone (`ili_musique`, `ili_bruitages`, tous deux activés par défaut ; `utils/soundCategories.js`). Couper : fondu de 2 s ; remettre : 3 s ; courbe naturelle (linéaire en dB). La musique coupée continue de tourner en silence et revient où elle en est. Les sons de l'interface ne sont jamais touchés. Faders remis à fond en quittant l'histoire.
- **Moteur** : `engine/categoryBus.js` ajoute deux GainNodes par contexte audio (musique, bruitages) entre le gain de chaque son et le volume général de Howler. Chaque son y est branché dans `AudioEngine._playInstance` (seul point de départ : lecture, fondu, crossfade de boucle) d'après l'étiquette de son bloc. Rien d'autre ne change dans le moteur (volumes, crossfades, pan, reprise à froid) : la trace de référence `AudioEngine.trace.test.js` le prouve.
- **Format** : `category: "music"` sur un bloc son = musique ; sans étiquette = bruitage. La musique diégétique (entendue par les personnages : radio, orchestre de la scène) est un **bruitage**. `column` est la colonne dans sa zone.
- **Admin** : la zone Musique est à droite des 7 colonnes de bruitages, avant les VFX ; glisser un bloc d'une zone à l'autre pose ou retire l'étiquette ; il y a toujours une colonne de musique libre au bout (`utils/musicZone.js`). Histoire ouverte sur ordinateur (hors Split) : espace de travail jusqu'à 1 200 px ; la partie son prend exactement la largeur de ses colonnes, le texte le reste (260 px au moins, sinon défilement horizontal) : `timelineLayout`.
- **Orchestration** : à l'import (« ✦ Appliquer »), un bloc de la couche `music` (ou de l'ancien type `musique`) est étiqueté musique et rangé dans la zone Musique ; tout le reste, nappes de la couche `atmosphere` comprises, est un bruitage (à déplacer à la main si besoin).
- **Tutoriel** : étape « son » après « Moins d'effets », avec une musique et une ambiance de Pierre (`public/sounds/tutoriel-musique.mp3`, `tutoriel-ambiance.mp3`) jouées par le vrai moteur (`utils/tutorialSoundDemo.js`).
- **Histoires rangées le 09/12/2026** (liste revue par Pierre) : 29 blocs musique (Monte-Cristo 19, Dicker 5, Tolkien partie 2 5) ; Brooklyn : aucun.
- Défauts existants repérés pendant le chantier (non corrigés) : une boucle courte avec crossfade s'affaiblit au fil des tours (aucune des 23 boucles de durée connue n'est concernée) ; la timeline de l'admin recrée toutes ses lignes à chaque clic (0,6 à 0,7 s pour déplacer un bloc sur la grande histoire de test, en mode dev).
