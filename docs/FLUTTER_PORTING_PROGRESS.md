# Suivi de portage MireDo v2 → Flutter

Journal tenu au fil du travail, conformément à la consigne
(`docs/FLUTTER_PORTING_PROGRESS.md`). Branche : `feat/flutter-multiplatform`.

## Phase 1 — Audit (terminée)

- Exploration du dépôt (`miredo-v2/`, `02 - Notation Tonic Sol-fa/`,
  `04 - Architecture/Format de fichier MireDo/`).
- Lecture complète des modules du domaine (`pitch.js`, `notation.js`,
  `model.js`, `timeline.js`, `lyrics-layout.js`, `json-files.js`),
  lecture partielle documentée de `player.js`, `render.js`, `app.js`.
- Analyse de `partition-446.mrd` (0.2, voix imbriquées) et comparaison avec
  `partition-446.mrd.json` / `446_…Raiko.mrd` (0.1) et `partition-446-erreur.mrd`.
- Tests JavaScript exécutés : **136/136 réussis** (`npm test`, Node v24.23.0).
- Livrable : `docs/FLUTTER_PORTING_AUDIT.md` (commit `321b75c`).

## Phase 2 — Modèle de données et moteur musical (terminée)

Portage sans dépendance Flutter (purement Dart, testable sans widget) :

- `core/fractions/fraction.dart` : fractions exactes, `rescale` pour le
  dénominateur commun conservé par unité.
- `domain/pitch/pitch.dart` : table chromatique, formes ascendantes/rares,
  octaves (`d1`, `d_1`, `d'`), codes (`-1`/-2/`≤-3`→`+2`), `formatPitch`,
  références tonales (dièses → bémols).
- `domain/notation/notation.dart` : parseur complet (`|`, `||`, `:`, `!`,
  `.`, `,`, `-`, `[ ]`, `(X)` diagnostiqué), répartition implicite,
  triolet/sextolet, dénominateur commun, `replaceUnitSource`,
  `replaceUnitSeparator`, `serializeVoiceMeasures`, `automaticTransitions`,
  `repriseAnchorPositions`.
- `domain/model/partition.dart` : modèle complet + opérations (mesures, voix,
  paroles, couplets, anacrouse, modulations, reprises avec `checkAnchor`,
  `linkSegnos`) + `rebuildPartitionFromNotation` porté ligne à ligne.
- `domain/timeline/timeline.dart` : `buildTimeline` complet — meta mesures
  (anacrouse/compensation), notes MIDI (`60 + offset + staffOffset +
  coordinateFromCode`), segments de reprise (sauts pris une fois), table de
  tempo séquentielle, répétition par couplets (`coupletPass`).
- `domain/lyrics/lyrics_layout.dart` : dispositions communes/groupes/
  partial/independent, sections, inférence.
- `data/mrd/mrd_codec.dart` : `serialize`/`hydrate` (0.2 + 0.1),
  normalisation des annotations par famille, `importKeyChanges`,
  fusion des paroles à sous-positions, `reconstructSource`, conservation des
  champs inconnus (`extra`).
- Tests : **58 tests Dart** (`flutter test`) — hauteurs, parseur,
  chronologie, round-trip sur les fichiers réels, reprises, paroles.
  **Résultat : 58/58 réussis.**

## Phase 3 — Compatibilité `.mrd` (terminée)

- Round-trips testés : `partition-446.mrd`, `partition-1.mrd` (fichier réel
  0.2 récent fourni), `nouvelle-partition.mrd` (fichier réel 0.2),
  `partition-446-v01.mrd` (0.1), `partition-446-erreur.mrd` (diagnostics).
- Vérifications : ids, voix, mesures, unités, séparateurs, événements (code,
  kind, label, octave), graphies, paroles (3 couplets de `partition-1`),
  annotations, layout, `sourceByVoice`.

## Phase 4 — Rendu Flutter (terminée en première version)

- `presentation/score/score_painter.dart` : `CustomPainter` — systèmes avec
  retours à la ligne (`layout.lineBreaks` ou découpe par unités), colonnes
  partagées entre voix, séparateurs `:`/`!`, barres de mesure traversant le
  système, doubles barres, accolade, exposants/indices d'octave, mélismes
  soulignés, silences, fenêtre d'anacrouse (`unitClipWindow`), paroles par
  groupes de voix et couplets.

## Phase 5 — Éditeur (première version fonctionnelle)

- `presentation/editor/editor_screen.dart` : ouverture/enregistrement `.mrd`
  (sélecteur de fichiers), édition des sources Sol-fa par voix +
  reconstruction, diagnostics affichés, éditeur de paroles par cellule avec
  navigation clavier (Tab/Maj+Tab, ←/→, ↑/↓), couplets + second passage,
  infos (titre, référence tonale, signature, anacrouse, mesures).
- Visualiseur lecture seule (`presentation/viewer/viewer_screen.dart`) :
  rendu + lecteur, choix du couplet, taille des notes, noms de voix.
- Restant : ruban complet, palette d'informations supplémentaires,
  sélection/édition directe dans le rendu (clic sur note), mode notes au
  clavier unité par unité.

## Phase 6 — Lecteur audio (terminée en première version)

- `services/audio/wav_generator.dart` : synthèse PCM 16 bits depuis la
  chronologie (timbres et enveloppes calés sur `player.js`), N couplets =
  N lectures complètes.
- `services/audio/audio_service.dart` : transport lire/pause/arrêt, volume,
  voix muettes, vitesse, flux d'état pour l'interface ; mise en cache du
  rendu tant que la partition ne change pas.
- Vérifié par les tests de chronologie (positions MIDI, durées, tempo,
  segments de reprise, répétitions) ; la sortie audio elle-même reste à
  valider sur appareil réel.

## Phase 7 — Visualiseur portable (terminée en première version)

- `ViewerScreen` : lecture seule, sans outils d'édition, lecteur intégré,
  choix du couplet, options de taille et de noms de voix (parité avec les
  réglages du visualiseur JS).

## Phase 8 — Multiplateforme et CI (partiellement vérifiée)

- `flutter analyze` : 0 erreur (infos restantes sans impact).
- `flutter test` : 58/58.
- `flutter build web --release` : réussi (vérifié localement).
- Workflows GitHub Actions ajoutés : AppImage Linux, APK Android, Web ;
  déclenchement `workflow_dispatch` + push `feat/**` + PR `main` avec filtres
  de chemins ; artefacts nommés `miredo-linux-appimage`,
  `miredo-android-apk`, `miredo-web-release` (rétention 14 jours) ;
  fichiers explicites `MireDo-linux-x86_64.AppImage`,
  `MireDo-android-release.apk`, `MireDo-web.zip`.
- Compilations Linux/Android locales impossibles (pas de GTK/SDK Android dans
  l'environnement) : la vérification réelle s'est faite dans la CI.
- **Exécutions CI vérifiées (commit `e98818c`)** :
  - Build Linux AppImage : succès — artefact `miredo-linux-appimage`
    (`MireDo-linux-x86_64.AppImage`, 9,6 Mo) téléchargé et contrôlé : ELF
    x86-64, signature AppImage « AI » présente à l'octet 8, exécutable ;
  - Build Android APK : succès après relance (Maven Central renvoyait
    HTTP 429) — artefact `miredo-android-apk`
    (`MireDo-android-release.apk`, 23,8 Mo) contrôlé : APK Android valide ;
    APK signé avec la clé de debug (installable, voir README) ;
  - Build Web : succès — artefact `miredo-web-release`
    (`MireDo-web.zip`, 14 Mo) contenant `build/web/` avec `index.html`,
    `flutter_bootstrap.js` et `assets/`.
- Corrections apportées aux workflows après lecture des logs complets :
  1. `audioplayers_linux` exige GStreamer → ajout des paquets
     `libgstreamer1.0-dev` + `libgstreamer-plugins-base1.0-dev` ;
  2. `libgstreamer1.0-dev` brisé sur ubuntu-22.04 (libunwind) → passage à
     ubuntu-24.04, `libfuse2` retiré (appimagetool lancé avec
     `--appimage-extract-and-run`) ;
  3. `android-actions/setup-android` échouait sur le paquet obsolète `tools`
     → étape retirée (SDK préinstallé), licences acceptées via `sdkmanager` ;
  4. erreurs 429 de Maven → relance automatique (3 tentatives).

## Phase 9 — Écran blanc Android / Linux : diagnostic et correction

**Méthode** (aucune correction à l'aveugle) : les artefacts CI réels ont été
téléchargés et exécutés localement. L'AppImage a été lancée sous Xvfb avec
EGL Mesa logiciel ; l'APK a été autopsié (libs, assets, dex).

**Cause 1 — crash AOT (Android ET Linux).** `lyrics_layout.dart` recevait
`dynamic partition` (portage paresseux du JS) ; les fermetures passées à
`couplet.entries.any(...)` avaient donc le type runtime `(dynamic) => dynamic`,
qui n'est pas un sous-type de `bool Function(LyricEntry)` → `TypeError` à la
première frame (`_voicesWithText`) → **écran blanc en release** (l'écran
d'erreur de debug n'existe pas en release). Le Web (dart2js) tolère ce cas,
d'où l'asymétrie observée. Reproduit et prouvé par le harnais
`tool/aot_smoke.dart` compilé en AOT (`dart compile exe`), qui exécutait le
crash avec exactement la même pile qu'en exécution réelle. **Correctif** :
typage complet du domaine (`Partition`, `List<Voice>`) pour `lyrics_layout`
et `notation` — règle : jamais `dynamic` dans les API MireDo. Le harnais AOT
tourne maintenant en CI dans les workflows Android et Linux.

**Cause 2 — AppImage sans dépendances.** Le premier empaquetage ne
contenait que le bundle Flutter (4 bibliothèques) : le moteur s'arrêtait
avant tout affichage (`Couldn't open libEGL.so.1`, puis GStreamer absent).
**Correctif** : empaquetage avec linuxdeploy + plugins GTK 3 et GStreamer
(fermeture complète : 128+ bibliothèques embarquées, hooks AppRun),
validé localement sous Xvfb (Impeller s'initialise, la fenêtre rend).
Exigences documentées : glibc ≥ 2.39 (construction ubuntu-24.04) et
libEGL côté système (Mesa, présent sur tout bureau standard).

**Correctifs de robustesse associés** : `ErrorWidget.builder` (écran
d'erreur explicite en release), `runZonedGuarded`, échec de chargement de
la partition affiché dans le bandeau ; événements `null` (placeholders de
`createMeasure`, comme le rendu JS) non dessinés — crash sur partition
vierge ; barres de l'éditeur en `Wrap` (débordement de 1242 px à l'écran
étroit, typique mobile) ; service audio créé paresseusement.

## Phase 10 — Fonctionnalités d'édition et de lecture

- **Sélection directe dans le rendu** : géométrie centralisée dans
  `ScoreLayout`, partagée entre peintre et test de toucher ; toucher une
  unité sélectionne mesure/unité/voix.
- **Mode notes au clavier** : `d r m f s l t` (notes), `i/a/e/o`
  (altérations en bascule), `1-3`/`_` (octaves), `-` (prolongation),
  espace/`0` (silence), `[ ]` (mélisme), flèches (unités à travers les
  mesures, voix). Chaque frappe passe par `replaceUnitSource` puis
  `rebuildPartitionFromNotation` : la source Sol-fa reste la vérité
  éditoriale.
- **Onglet Reprises** : D.C. unique, Segno numéroté, Dal Segno lié à son
  Segno ; ancres exactes via `repriseAnchorPositions`, ajouts/suppressions
  validés, issues de la chronologie affichées.
- **Marques de reprise dans le rendu** : rangée commune au-dessus de la
  première voix, alignées sur l'unité et la sous-position exacte, numéros
  en indice — comme `render.js` ; marques invalides en couleur d'alerte.
- **Curseur de lecture synchronisé** : points de repère (`WavCue`)
  collectés pendant le rendu PCM (seconde, mesure, unité, passage,
  couplet) ; la position audio est convertie par recherche binaire et
  le rendu surligne l'unité sonore + défile automatiquement, à travers
  reprises et couplets (éditeur et visualiseur).
- **Tests** : 62/62 (démarrage 446, erreur visible, sélection tactile,
  édition clavier `m` puis flèche + `s`) + harnais AOT sur les 3
  partitions réelles embarquées.

## Phase 11 — Validation réelle multiplateforme en CI

- **Linux** : test de fumée sous Xvfb — l'AppImage est exécutée, le
  marqueur `MireDoReady` (première trame) est attendu dans le journal,
  deux captures d'écran sont publiées avec contrôle non-blanc (pixels
  non blancs ≥ 3 %, ≥ 16 niveaux de gris).
- **Android** : job émulateur (KVM, api 34, image `aosp_atd` conçue pour
  la CI) — installation de l'APK, lancement, attente de `MireDoReady`
  dans logcat, captures du lanceur et de l'application, contrôle
  non-blanc, journal complet publié.
- **Web** : artefact ZIP inchangé (l'interface y fonctionnait déjà).
- `apt-get update` tolérant aux dépôts tiers en 403 (Microsoft sur les
  runners ubuntu-24.04) avec vérification forte des paquets requis.

**Résultats vérifiés (commit `6e16df7`) :**

- *Build Linux AppImage* : succès. L'AppImage (37 Mo, 154 bibliothèques
  embarquées dont GTK 3 et GStreamer) a été exécutée dans la CI sous
  Xvfb : `Using the Impeller rendering backend` puis
  `MireDoReady: 16 mesures, 4 voix` dans le journal, capture d'écran
  non blanche (38,2 % de pixels non blancs, 228 niveaux). L'artefact a
  ensuite été re-téléchargé et ré-exécuté localement sous Xvfb avec EGL
  Mesa logiciel : 30 s d'exécution stable sans exception, première trame
  rendue — l'écran blanc Linux est corrigé et prouvé.
- *Build Web* : succès (ZIP 14 Mo).
- *Build Android APK* : succès — APK release signé (clé debug, installable),
  tests JIT + harnais AOT verts dans la CI, puis **test réel sur émulateur
  Android réussi** (job dédié) : image `aosp_atd` (API 34) avec émulation
  logicielle TCG (`ANDROID_I_WANT_MY_TCG=yes`, les runners n'exposant pas
  toujours `/dev/kvm`), installation de l'APK, lancement, et dans le logcat :
  `Using the Impeller rendering backend (OpenGLES)` puis
  `MireDoReady: 16 mesures, 4 voix` et
  `ActivityTaskManager: Fully drawn ... +17s128ms` ; capture d'écran
  contrôlée non blanche (93 niveaux de gris). Trois itérations de workflow
  ont été nécessaires : image par défaut (timeout de démarrage), ATD sans
  consentement TCG (l'émulateur quittait immédiatement), et timeout de boot
  interprété en secondes par l'action (35 ne donnait que 35 s) ; le parseur
  de script de l'action impose aussi des structures de contrôle sur une
  seule ligne.
- Capture locale du rendu de l'éditeur (1400×900, partition 446) via un
  test `RepaintBoundary` : toutes les zones de l'interface contiennent
  du rendu, notation Sol-fa dessinée (`test/capture_test.dart`).

**Bilan plateformes (commit `969fcab`)** : Web ✓ (ZIP), Linux ✓ (AppImage
exécutée et rendue sous Xvfb, en CI et localement), Android ✓ (application
installée, lancée et rendue sur émulateur, capture non blanche).

## Décisions notables

1. **Audio PCM/WAV + `audioplayers`** plutôt qu'un port direct de Web Audio :
   portable sur toutes les cibles, aucune logique musicale dans le plugin ;
   le scheduling temps réel fin (reprise à la position exacte) reste à
   améliorer si besoin.
2. **Champs inconnus du `.mrd` conservés** (`extra`) pour un round-trip sans
   perte, règle absolue du format.
3. **`sourceByVoice` reste la vérité éditoriale** : l'édition modifie la
   source puis reconstruit le modèle (`rebuildPartitionFromNotation`).
4. Comportements fidèles au JS, même quand ils surprennent : mesure vide
   ajoutée après une anacrouse sérialisée `:d:d||m|` (double barre), ancre de
   reprise refusée dans la partie masquée par la levée, `emptyMeasureNotation`
   avec marqueur de début `:`.
