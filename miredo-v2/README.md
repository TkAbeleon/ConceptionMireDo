# MireDo v2 — éditeur Sol-fa avec lecteur audio

Éditeur autonome de saisie et de rendu de partitions en notation Tonic Sol-fa. Il respecte les trois références du dépôt : le rendu Sol-fa établi par la grille du générateur de tableaux rythmiques, les règles Tonic Sol-fa documentées dans `02 - Notation Tonic Sol-fa/`, et le système de fichiers MireDo (JSON de travail 0.2, exemple réel `partition-446.mrd`). Le format natif `.mrd` définitif reste à concevoir ; cette v2 n’en fige pas le schéma.

## Utilisation

Ouvrir `index.html` dans un navigateur moderne. Le mode **Rendu** affiche la partition en systèmes. En mode **Édition**, les cellules d’unité et les cellules de paroles deviennent directement éditables. En mode **Notes**, `Tab`/`→` passent à l’unité suivante, `←` à la précédente et `↑`/`↓` changent de voix. En mode **Paroles**, `Tab`/`→` passent à l’unité suivante sur la même ligne, `←` revient à l’unité précédente et `↑`/`↓` parcourent les lignes de paroles visibles, de haut en bas. `Maj`+`Tab` revient également à l’unité précédente.

La signature choisie dans « Signature suivante » s’applique à la prochaine mesure ajoutée. Chaque mesure conserve sa propre signature. La référence tonale est déclarée séparément de la signature et ne détermine pas automatiquement le mode majeur ou mineur.

Les données sont conservées comme brouillon local et peuvent être ouvertes ou enregistrées au format JSON de travail MireDo.

## Rendu de la partition

- chaque unité native dispose d’une cellule distincte partagée par toutes les voix ;
- chaque mesure possède un identifiant stable ; son numéro d’affichage est calculé par ordre. Le numéro 0 est réservé à une anacrouse explicite ; sans anacrouse, la première mesure complète porte le numéro 1 ;
- les cellules de saisie sont encadrées et indépendantes pour chaque voix ;
- les séparateurs `:` et `!` occupent des colonnes fixes alignées entre les voix ;
- `!` est rendu comme une petite barre verticale, sans remplacer le caractère source ;
- la barre de mesure est une colonne verticale commune traversant toutes les voix du système ;
- les doubles barres de fin de phrase restent des marques de barre et ne créent pas de mesure ;
- une modulation au milieu d’une mesure peut afficher une grande barre interne, masquable dans les préférences ;
- `partition-446-erreur.mrd` garde les fragments d’origine pour visualiser les erreurs de mesure ; `partition-446.mrd` regroupe ses 64 unités en 16 mesures complètes de 4/4, avec les doubles barres aux fins de phrase ;
- le crochet de système est affiché par défaut et peut être masqué ;
- les paroles restent alignées sous les unités et distinctes des événements musicaux.

## Anacrouse et dernière mesure compensée

L'option **Anacrouse** active une position de départ dans la mesure théorique complète. Le champ accepte une valeur décimale (par exemple `2.5`) ou une fraction exacte (par exemple `5/2`) ; la virgule décimale est également acceptée.

Pour une signature 3/4 et une position de départ à 2,5 unités :

- la mesure 0 conserve un suffixe des unités de la mesure théorique, aligné à droite. Avec deux unités enregistrées en 3/4, elles correspondent aux unités 2 et 3 ;
- la position 2,5 coupe le contenu avant le milieu de l'unité 3 : le premier demi-temps de l'unité 3 est écarté et seule sa seconde moitié appartient à l'anacrouse ;
- la dernière mesure conserve un préfixe d'unités et est automatiquement limitée à 2,5 unités. Les événements, silences et prolongations au-delà de cette limite ne sont pas rendus ni lus ;
- les mesures intermédiaires restent complètes. La durée de la mesure 0 et celle de la dernière mesure forment ensemble une mesure complète ;
- la même position s'applique à toutes les voix. Le lecteur, les repères de position et les indications D.C./tempo tiennent compte de ce décalage.

La position est enregistrée dans la mesure 0 sous forme fractionnaire, dans `pickupPosition` (par exemple `"5/2"`). Sans option Anacrouse, le comportement des mesures reste inchangé.

## Interface : ruban d'outils (organisation type Word)

Tous les outils sont en haut de l'application, regroupés en **neuf onglets** ; la partition occupe seule la zone principale, sous le ruban. Le ruban ne contient que de la structure : chaque commande garde son identifiant DOM et son gestionnaire dans `src/app.js` (aucune règle métier, aucun format JSON n'a changé). Changer d'onglet ne modifie jamais la partition.

- **Comportement** : un seul onglet actif ; flèches gauche/droite, Début et Fin entre les onglets ; un clic sur l'onglet actif réduit ou rouvre le ruban (comme dans Word) ; l'onglet actif est mémorisé dans le navigateur (`miredo-v2.ribbonTab`). Code : `src/ui/ribbon.js`.
- **Commandes contextuelles** : la parole de la cellule et le passage D.C. sont désactivés (avec une infobulle) tant qu'aucune note n'est sélectionnée ; le mélisme n'est actif que sur une note ; la position de début d'anacrouse, le passage D.C., les voix de la disposition des paroles et « Supprimer le D.C. » n'apparaissent que lorsqu'ils sont pertinents.
- **Responsive** : sur grand écran le ruban reste visible en haut ; sur petit écran les onglets passent sur une grille de 3 colonnes, les groupes s'empilent dans un panneau défilant verticalement (jamais de défilement horizontal), et le ruban se réduit d'un clic pour laisser toute la place à la partition.

| Onglet | Groupes | Outils (identifiants conservés) |
|---|---|---|
| Fichier | Document · Consultation | Nouvelle partition, Ouvrir JSON, Enregistrer, Aperçu / Lecture seule (la fermeture de l'aperçu reste dans la barre de l'aperçu) |
| Accueil | Mode de travail · Titre · Mesures | Rendu / Édition notes / Édition paroles (+ aide), titre, ajouter / supprimer une mesure |
| Partition | Mesure suivante · Tonalité · Anacrouse · Notation | Signature suivante, référence tonale, anacrouse et position de début, disposition de la notation |
| Notes | Position sélectionnée · Repères de notation | Chemin de la sélection, mélisme, repères point / virgule / groupe / unité |
| Paroles | Couplets · Parole de l'unité · Présentation · Disposition des paroles | Couplet actif, ajouter / supprimer, parole de la cellule et passage D.C., présentation des couplets, disposition (à partir d'une mesure, mode, emplacement, voix propres, liste) |
| Voix | Voix · Propriétés de la voix | Ajouter une voix, choisir la voix, nom libre, référence de portée |
| Structure et tonalité | Modulation · Da Capo · Indications de reprise · Informations musicales | Changement de référence (mesure, unité, barre, nouvelle référence, liste), D.C. (mesure, unité, position fractionnaire, définir, supprimer), annotations (type, valeur, liste) |
| Lecture | Transport · Tempo et volume · Voix entendues · Progression | Lecture / pause, arrêt, tempo, volume, voix activées, position et progression |
| Affichage | Affichage de la partition | Accolade, noms des voix, doubles barres de phrase |

Les mesures sont uniquement dans **Accueil** (usage fréquent) : aucune commande n'existe en double. Les fonctions déjà présentes dans les cellules (saisie directe des notes et des paroles, navigation au clavier, raccourcis) ne sont pas touchées. Le test `tests/ribbon.test.js` vérifie que les 76 identifiants de l'ancienne interface existent toujours, sont uniques, que chaque outil se trouve dans exactement un onglet et que chaque `$('#…')` de `app.js` existe dans la page.

## Rendu responsive

Le rendu s'adapte à la largeur disponible (téléphone, tablette, bureau) et garde l'aspect des partitions du dossier `01 - Vision/` (PDF 210, 445, 446, 451 et captures d'écran) :

- **grille fluide** : toutes les dimensions sont en `em` ; les colonnes d'unité sont `minmax(<contenu>em, <contenu>fr)`. Chaque système occupe donc toute la largeur, comme une ligne justifiée de partition imprimée, et une longue syllabe élargit sa colonne au lieu de déborder ;
- **taille de note adaptative** : `--note-size` varie de 13 px (téléphone) à 16 px (grand écran) selon la largeur du conteneur ;
- **mesures par système** : recalculées selon la largeur (une mesure sur téléphone, jusqu'à quatre sur grand écran), réparties de façon équilibrée (2 + 2 plutôt que 3 + 1). `layout.lineBreaks` (numéros de mesures après lesquelles la partition passe à la ligne, comme `[4, 8, 12, 16]` dans `partition-446.mrd`) est respecté tant que la largeur le permet ; un changement de disposition des paroles impose aussi un nouveau système ;
- **voix abrégées** : S, A, T, B en mode Rendu et sur petit écran (le nom complet reste en infobulle) ; les noms complets apparaissent en mode Édition sur écran large ;
- **mélismes soulignés** comme dans les partitions réelles, plus de cadres autour des cellules en mode Rendu ;
- **recalcul au redimensionnement** : seulement quand la largeur change (rotation, fenêtre). L'ouverture du clavier d'un téléphone ne casse pas la saisie ; pendant l'édition d'une cellule, le recalcul attend la fin de la saisie ;
- en mode Édition sur écran étroit, un système trop large défile horizontalement dans son cadre, la page ne défile jamais latéralement.

## Gestion des couplets

Le panneau **Gestion des couplets** reste visible dans l'inspecteur, même lorsqu'aucune note n'est sélectionnée. Il permet de choisir le couplet actif, d'en ajouter un nouveau ou de supprimer le couplet sélectionné. La suppression est désactivée lorsqu'il ne reste qu'un seul couplet.

La création ajoute un nouvel identifiant de couplet pour les voix de la partition, avec des cellules de paroles vides. Elle ne copie ni les notes ni les paroles des couplets existants. Le couplet nouvellement créé devient immédiatement le couplet actif ; ses paroles se saisissent ensuite dans les cellules de la partition ou dans l'inspecteur lorsqu'une position est sélectionnée.

## Couplets alignés sous la notation

Tous les couplets sont affichés simultanément sous la notation musicale, quel que soit le mode d'édition ou de présentation : une ligne numérotée par couplet (1, 2, 3…), avec une cellule de texte par unité musicale. Les colonnes des paroles sont les mêmes que celles des notes ; la musique n'est ni répétée ni dupliquée. Le rendu normal et le visualiseur en lecture seule suivent la même règle.

En mode Édition des paroles, chaque ligne reste directement éditable. Chaque cellule porte son identifiant de couplet et conserve ainsi le texte dans le bon couplet, la bonne voix, la bonne mesure et la bonne unité. La largeur des unités tient compte des syllabes de tous les couplets affichés. Le sélecteur **Couplet actif** de l'inspecteur reste disponible pour la saisie depuis une note sélectionnée.

Les barres de mesure et l'accolade du système s'arrêtent à la dernière portée musicale. En SATB, leur limite inférieure est la portée de Basse ; les lignes de paroles placées dessous ne les prolongent pas.

## Modes de paroles : commune, propre à certaines voix, propre à toutes

Règle du dépôt (`02 - Notation Tonic Sol-fa/06 - Voix et portées` §7.1, exigences du format §8) confirmée par les partitions réelles : les paroles peuvent être **communes** ou **propres aux voix**, et une même partition peut combiner les deux selon le passage. Trois modes sont pris en charge :

1. **Paroles communes** : une seule ligne partagée par les voix, jamais dupliquée, placée **sous la basse** (partitions 111, 210, 445, 446) ou **entre l'alto et le ténor** (partition 111). Variante « par groupes » : une ligne commune aux voix hautes (sous l'alto) et une aux voix basses (sous la basse), comme au début de la partition 451 ;
2. **Paroles indépendantes pour certaines voix** : les voix choisies ont leur propre ligne juste sous leur portée ; les autres voix partagent une ligne commune (partition 445 : le soprano a son texte, les trois autres partagent la ligne sous la basse) ;
3. **Paroles indépendantes pour toutes les voix** : une ligne sous chaque voix (fin de la partition 451).

Le mode se choisit dans l'inspecteur, panneau **Disposition des paroles**, à partir d'une mesure donnée jusqu'à la disposition suivante. Stockage dans le JSON de travail : `lyrics.layouts = [{ "from": 1, "mode": "common", "position": "between" }, { "from": 5, "mode": "partial", "independent": ["soprano"] }]` (`from` = numéro de mesure, `mode` ∈ `common | groups | partial | independent`). Le texte reste dans les couplets, rattaché à la voix propriétaire de la ligne (la première voix du groupe qui a du texte) ; la musique n'est pas dupliquée. Un fichier sans disposition déclarée (anciens fichiers) est déduit : texte sous une seule voix = paroles communes sous la basse ; texte sous toutes les voix = indépendantes.

### Navigation au clavier dans les paroles

La navigation suit les **lignes de paroles affichées**, et non le nombre ni l'identifiant des portées. C'est important lorsqu'une partition comporte quatre voix musicales, mais seulement trois lignes de texte, comme dans l'exemple FF14 fourni :

- `Tab` ou `→` : unité suivante sur la même ligne ;
- `←` ou `Maj`+`Tab` : unité précédente sur la même ligne ;
- `↑` : ligne de paroles immédiatement au-dessus, à la même unité ;
- `↓` : ligne de paroles immédiatement en dessous, à la même unité.

Le texte est enregistré avant chaque déplacement. Les déplacements horizontaux continuent au début ou à la fin d'un système en rejoignant la ligne correspondante du système voisin ; si la disposition des paroles change, le rang visuel de la ligne sert de correspondance de repli. Les modes commun, par groupes, partiel et indépendant déterminent le nombre de lignes disponibles.

## Règle des paroles : texte aligné dans chaque cellule (unité)

Les documents du dépôt définissent les paroles comme une information attachée aux unités musicales : « les paroles restent organisées au niveau des unités musicales » (05 - Organisation temporelle §8.4 ; 06 - Voix et portées §7.5). La v2 applique cette règle telle quelle :

- **un texte par cellule** : chaque entrée est rattachée à une mesure et à une unité (`measure`, `unit`), avec `position: "0/1"` ; le texte s’affiche dans la cellule située sous la colonne de son unité ;
- **saisie dans la cellule** : en mode Édition, la cellule de paroles est directement éditable sous chaque unité ; l’inspecteur écrit également dans la cellule de l’unité sélectionnée, même si une sous-position (`0/2`, `1/3`…) est sélectionnée ;
- **fusion des anciens brouillons** : à l’ouverture, les anciennes entrées portées par des sous-positions d’une même unité sont fusionnées dans la cellule de cette unité, dans l’ordre chronologique ;
- **format conforme à l’exemple réel** : la sérialisation reproduit la forme de `partition-446.json` — `{ "measure": 1, "unit": 1, "position": "0/1", "text": "A-" }` ;
- **couplets et voix** : les couplets sont identifiés séparément, les paroles peuvent être propres à une voix ; supprimer une mesure remonte les cellules suivantes sans dupliquer la musique ;
- le mélisme reste porté par les notes, jamais par le texte.

## Saisie Tonic Sol-fa

Le parseur applique la convention documentée :

- degrés `d r m f s l t` ;
- altération ascendante par la voyelle `i` : `di ri mi fi si li ti` ;
- altération descendante par les voyelles `a`/`e`/`o` : `de ra ma fe se la to`, avec toutes les variantes valides de la convention, y compris les formes rares (`sa`, `so`, `le`, `ta`…) ;
- deux graphies peuvent partager une hauteur (`mi` = `f`) ; la graphie saisie est conservée sans être remplacée ;
- `s1` écrit `s` une octave plus haut (`s¹`) ; `d_1` une octave plus bas (`d₁`) ; `m2` deux octaves au-dessus (`m²`) ;
- l’apostrophe traditionnelle est aussi acceptée : `d'` vaut `d1` (`d¹`, valeur 12 de la table chromatique documentée) et `d''` deux octaves ;
- `.` divise l’unité en deux moitiés égales ; `,` subdivise une moitié déjà créée par le point ; les portions vides délimitées par une subdivision explicite représentent des silences ;
- `:` sépare les unités natives ; `!` sépare les groupes égaux lorsque la disposition documentée le prévoit (4/4 et 6/4 et 6/8 après la 2e/3e unité, 9/8 après les 3e et 6e unités) ;
- `|` termine une mesure ; les mesures ordinaires utilisent une barre simple. Une double barre n'est conservée que si elle est explicitement demandée comme indication musicale, jamais ajoutée automatiquement à chaque mesure ;
- `-` prolonge la note précédente ; une suite entre `[` et `]` est marquée comme mélisme ;
- Les transitions de tonalité sont déterminées par les annotations de mesure et d’unité ; le rendu place l’équivalence en exposant à droite de la note concernée. Les anciens marqueurs saisis dans une note sont signalés et retirés de l’événement au chargement.

Les signes autonomes `♮`, `♯` et `♭` ne sont pas des altérations des notes Sol-fa ; les références tonales utilisent `b` et `#` selon la convention documentée.

## Lecteur audio

Le lecteur intégré permet d’écouter la partition. Il utilise **l’API Web Audio**, la bibliothèque audio native du navigateur déjà référencée par le projet ; aucune dépendance externe n’est ajoutée et l’éditeur reste autonome.

- **Transport** : lire / mettre en pause, arrêter, reprendre à la position en pause.
- **Tempo** : exprimé en noires par minute (30 à 208), pris en compte immédiatement.
- **Volume** : réglage global de la lecture, sans effet sur les données du fichier.
- **Voix** : chaque voix peut être rendue muette individuellement ; les timbres simples diffèrent par rang de voix pour distinguer les lignes.
- **Hauteurs** : la lecture suit l’axe chromatique entier ; la référence tonale détermine la hauteur chromatique de base (valeur 0 sur MIDI 60 pour C), puis la référence numérique de portée est appliquée séparément à chaque voix (0 = octave de base, -1 = une octave plus bas, +1 = une octave plus haut ; chaque unité vaut 12 demi-tons). Les déplacements d’octave écrits (`d1`, `d_1`, `d'`) s’ajoutent à ce registre ; les codes de hauteurs graves suivent l’échelle documentée des événements (coordonnée = code + 2 pour les codes ≤ -3).
- **Modulations** : chaque changement référence l’identifiant stable d’une mesure et l’index 0-based de son unité. La tonalité s’applique à partir de cette unité. L’équivalence de la première note de chaque voix est calculée depuis les annotations globales, puis rendue en exposant à droite de la note. Elle n’est pas stockée dans l’événement de note. Les anciennes déclarations du format d’échange (`text` de type `keyChange`, `sectionInfo.keyChange`) sont converties à l’ouverture ; un retour à la tonalité d’origine reste enregistré.
- **Durées** : fractions exactes rapportées à l’unité native (en noires, une unité vaut 4/dénominateur de la signature) ; les prolongations sont fusionnées avec la note précédente, y compris à travers `:`, `!` et les barres de mesure ; les silences sont respectés.
- **Suivi visuel** : la note en cours est surlignée et la progression indique la mesure et l’unité courantes.

Le lecteur interprète l’état de la partition au moment du démarrage. Les réglages de lecture (tempo, volume, voix muettes) ne sont pas enregistrés dans le JSON : ils concernent l’interprétation, pas la notation.

## Reprise D.C. et paroles du second passage

MireDo prend en charge une reprise **Da Capo (D.C.)** définie à une position musicale exacte :

- le signe est associé à une mesure, à une unité précise et à une fraction de cette unité (`0/1`, `1/2`, `2/3`, etc.) ;
- le premier passage est lu du début jusqu'à cette position exacte ; les notes qui la dépasseraient sont interrompues à cet endroit ;
- le lecteur revient ensuite au début et rejoue la partition complète jusqu'à sa fin. La progression et le suivi visuel tiennent compte des deux passages ;
- le D.C. est une instruction de lecture globale : les notes ne sont pas dupliquées dans les données de la partition.

Les paroles restent dans **le même couplet**. Chaque cellule peut conserver le texte du premier passage et, si nécessaire, un texte alternatif destiné au retour D.C. Dans l'inspecteur, le choix « Passage du même couplet » permet d'éditer séparément les deux versions. Pendant la lecture, MireDo affiche automatiquement les paroles correspondant au passage joué. Si aucune variante n'est renseignée pour une cellule, le texte initial est réutilisé ; une variante explicitement vide permet de ne pas chanter de parole à cet emplacement au second passage.

Le point D.C. et les variantes de paroles sont enregistrés dans le JSON de travail et sont conservés après enregistrement puis réouverture.

## Indications de reprise : D.C., S_x et D.S._x

Trois indications, **communes à la partition** (jamais répétées par voix), enregistrées dans `annotations` :

| Indication | Rôle | Champs JSON |
|---|---|---|
| **D.C.** (`daCapo`) | renvoie au début de la partition ; un seul par partition | `id, type, measureId, unitIndex, position` |
| **S_x** (`segno`) | marqueur Segno numéroté x (entier ≥ 1, unique) : destination d'une reprise | + `number` |
| **D.S._x** (`dalSegno`) | renvoie au marqueur **S_x de même numéro** (D.S._1 → S_1, D.S._2 → S_2…) | + `number`, `segnoId` (relation recalculée) |

S_x et D.S._x sont deux éléments distincts, ancrés chacun à une mesure, une unité et une position rythmique fractionnaire (`position`, par exemple `1/2`). La position `1/1` représente la fin de la dernière unité d'une mesure ; elle n'est pas une position hors mesure.

**Création** : cliquez sur une unité de la **voix la plus haute** → MireDo identifie la mesure et l'unité → « Ajouter une indication » → type (D.C. / S_x / D.S._x) et numéro x. Les points d'ancrage sont calculés depuis les fins réelles des événements rythmiques, jamais depuis leurs attaques. Le point `.` partage l'unité en deux et la virgule subdivise une moitié en deux quarts : les positions proposées correspondent à la fin de chaque événement/sous-unité. Une unité simple (`d`) est automatiquement ancrée à la fin de son événement (`1/1`). Une prolongation (`-`) est également prise en compte : dans `|d!-|`, l'indication placée sur la dernière unité prend effet après la prolongation, et non à son début. La fin d'une unité peut être sélectionnée même si une autre unité suit ; elle correspond alors exactement à la frontière avant l'unité suivante. Aucune fraction libre n'est proposée. Un clic sur une indication affichée (ou « Modifier » dans Structure et tonalité › Indications de reprise) permet de la modifier, la déplacer (mesure, unité, point d'ancrage) ou la supprimer. La carte « Da Capo » du ruban reste disponible.

**Lecture** : un seul moteur (`buildTimeline`, `src/domain/timeline.js`) convertit les indications en *sauts*, puis en *segments de lecture* `{scoreFrom, scoreTo, playFrom, pass}`. Chaque saut n'est pris **qu'une fois** : le parcours est toujours fini. Après un saut, la lecture continue jusqu'à la fin de la partition. Les notes d'un segment sont découpées exactement sur ses bornes (sous-unité comprise) ; une note tenue à travers le point d'arrivée reprend à ce point. Durée totale, progression et curseur utilisent la position en temps de lecture ; les paroles suivent le passage (passage 1, puis passage 2 pour tous les passages suivants).

**Validation** (signalée dans la zone de messages, indication soulignée en rouge, aucun saut exécuté pour l'indication fautive) : numéro invalide (non entier ou < 1), S_x dupliqué (marqueurs ambigus ignorés), D.S._x sans S_x, D.S._x situé avant ou sur son S_x, position hors partition, D.C. supplémentaire.

**Rendu** : les indications sont dessinées dans une rangée commune au-dessus de la première voix (jamais dans les cellules de voix), alignées sur l'unité et la position rythmique exacte (y compris `1/1` au bord droit) ; `S₁` et `D.S.₁` utilisent l'indice comme `t_1` ailleurs dans MireDo. Même rendu dans l'éditeur et dans le visualiseur portable.

**Compatibilité** : les anciens fichiers sans `id` reçoivent un identifiant à l'ouverture ; aucune autre donnée n'est modifiée.

### Correction du silence des voix au 2ᵉ passage

Cause : la table de tempo de `buildTimeline` calculait chaque `startSeconds` à partir des points *bruts* (sans `startSeconds`). Dès deux points de tempo — toujours le cas avec un D.C. sur une partition portant un tempo — les dates devenaient `NaN`, `beatToCtxTime` ne passait plus jamais sous la fenêtre de planification et **aucune note du 2ᵉ passage n'était programmée**. Corrigé par un calcul séquentiel ; couvert par des tests qui vérifient les oscillateurs réellement programmés (faux `AudioContext`).


## Structure de fichier

Le JSON enregistré conserve `document.format: "mrd"`, la version de travail `0.2`, les métadonnées, les voix, les mesures communes, les unités, les positions fractionnaires, les paroles, les annotations, la mise en page et `partition.notation.sourceByVoice`. La source par voix reste la référence éditoriale pour l’ouverture en mode édition. Les fichiers v0.1 sont convertis à l’ouverture, y compris les index de mesure des annotations.

Le dossier contient aussi l’exemple réel `partition-446.mrd` (la partition n° 446 du recueil FFPM, quatre voix, paroles alignées par cellule) : il s’ouvre directement via « Ouvrir JSON » et sert de cas d’essai de bout en bout.

## Tests

Depuis ce dossier, exécuter `npm test`. La commande vérifie la syntaxe de tous les modules JavaScript puis lance les tests du parseur, de la règle des paroles alignées par cellule, des trois modes de paroles, du rendu responsive et de la chronologie de lecture (hauteurs, durées, prolongations, modulations).

## Organisation du code

- `src/domain/pitch.js` : degrés, formes chromatiques (voyelle `i` / `a` `e` `o`), codes numériques, rendu des octaves.
- `src/domain/notation.js` : lecture de la source, durées, octaves, séparateurs et reconstruction.
- `src/domain/model.js` : partition, voix, paroles par cellule d’unité, annotations et conversion JSON.
- `src/domain/timeline.js` : chronologie audible (hauteurs MIDI, durées en noires, modulations).
- `src/services/player.js` : lecteur audio Web Audio (planification, tempo, voix, enveloppes).
- `src/services/json-files.js` : brouillon local, ouverture et enregistrement JSON.
- `src/domain/lyrics-layout.js` : modes de paroles (communes, par groupes, propres à certaines voix, propres à toutes), sections par passage, déduction pour les anciens fichiers.
- `src/ui/render.js` : grille partagée et fluide, systèmes responsives, cellules, barres, crochet, notes et paroles alignées.
- `src/app.js` : événements de l’interface et synchronisation du modèle.
- `styles/main.css` : style du compositeur, rendu de partition et barre du lecteur.


## Visualiseur portable en lecture seule

Le visualiseur autonome avec écoute audio est disponible via `viewer.html` et le bouton **Aperçu / Lecture seule** de l'éditeur. Il réutilise le modèle, le parseur, le moteur de rendu et le lecteur Web Audio de MireDo. Les notes sont non interactives et la partition source n'est jamais réécrite.

Voir [docs/VIEWER.md](docs/VIEWER.md) pour l'API, les options et l'intégration dans un site externe.

Pour produire les fichiers distribuables :

```sh
npm install --no-save --package-lock=false esbuild@0.25.12
npm run build:viewer
```

Les fichiers sont générés dans `dist/` : `miredo-viewer.js` (global `MireDoViewer`), `miredo-viewer.esm.js`, `miredo-viewer.css` et `version.json`. La CI publie le dossier comme artefact `miredo-viewer`.
