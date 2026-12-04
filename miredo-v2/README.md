# MireDo v2 — éditeur Sol-fa avec lecteur audio

Éditeur autonome de saisie et de rendu de partitions en notation Tonic Sol-fa. Il respecte les trois références du dépôt : le rendu Sol-fa établi par la grille du générateur de tableaux rythmiques, les règles Tonic Sol-fa documentées dans `02 - Notation Tonic Sol-fa/`, et le système de fichiers MireDo (JSON de travail 0.1, exemple réel `partition-446.json`). Le format natif `.mrd` définitif reste à concevoir ; cette v2 n’en fige pas le schéma.

## Utilisation

Ouvrir `index.html` dans un navigateur moderne. Le mode **Rendu** affiche la partition en systèmes. En mode **Édition**, les cellules d’unité et les cellules de paroles deviennent directement éditables. `Tab` passe à l’unité suivante et `Entrée` à la même unité de la voix suivante (notes comme paroles).

La signature choisie dans « Signature suivante » s’applique à la prochaine mesure ajoutée. Chaque mesure conserve sa propre signature. La référence tonale est déclarée séparément de la signature et ne détermine pas automatiquement le mode majeur ou mineur.

Les données sont conservées comme brouillon local et peuvent être ouvertes ou enregistrées au format JSON de travail MireDo.

## Rendu de la partition

- chaque unité native dispose d’une cellule distincte partagée par toutes les voix ;
- les cellules de saisie sont encadrées et indépendantes pour chaque voix ;
- les séparateurs `:` et `!` occupent des colonnes fixes alignées entre les voix ;
- `!` est rendu comme une petite barre verticale, sans remplacer le caractère source ;
- la barre de mesure est une colonne verticale commune traversant toutes les voix du système ;
- le crochet de système est affiché par défaut et peut être masqué ;
- les paroles restent alignées sous les unités et distinctes des événements musicaux.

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
- `|` termine une mesure ; `||` marque une double barre ;
- `-` prolonge la note précédente ; une suite entre `[` et `]` est marquée comme mélisme ;
- `(l_1)s_1` : indication de transition entre deux tonalités (05 - Rythme et durée §9) — le groupe entre parenthèses représente, dans la tonalité précédente, l’équivalent de la note suivante, laquelle est écrite dans la nouvelle tonalité ; ce n’est ni une note supplémentaire ni un remplacement, et la graphie `(l_1)s_1` reste conservée telle quelle.

Les signes autonomes `♮`, `♯` et `♭` ne sont pas des altérations des notes Sol-fa ; les références tonales utilisent `b` et `#` selon la convention documentée.

## Lecteur audio

Le lecteur intégré permet d’écouter la partition. Il utilise **l’API Web Audio**, la bibliothèque audio native du navigateur déjà référencée par le projet ; aucune dépendance externe n’est ajoutée et l’éditeur reste autonome.

- **Transport** : lire / mettre en pause, arrêter, reprendre à la position en pause.
- **Tempo** : exprimé en noires par minute (30 à 208), pris en compte immédiatement.
- **Volume** : réglage global de la lecture, sans effet sur les données du fichier.
- **Voix** : chaque voix peut être rendue muette individuellement ; les timbres simples diffèrent par rang de voix pour distinguer les lignes.
- **Hauteurs** : la lecture suit l’axe chromatique entier validé ; la valeur 0 de l’axe est placée sur MIDI 60 (do médium) selon la référence tonale déclarée ; les déplacements d’octave écrits (`d1`, `d_1`, `d'`) s’appliquent tels quels ; les codes de hauteurs graves suivent l’échelle documentée des événements (coordonnée = code + 2 pour les codes ≤ -3). Ce placement d’octave de base reste un choix de lecture provisoire.
- **Modulations** : les changements de référence s’appliquent à partir de la mesure choisie, comme dans le rendu écrit. À l’ouverture d’un fichier, les changements déclarés par le format d’échange (éléments `text` de type `keyChange`, `sectionInfo.keyChange`) deviennent des annotations de modulation ; un retour à la tonalité d’origine reste enregistré.
- **Durées** : fractions exactes rapportées à l’unité native (en noires, une unité vaut 4/dénominateur de la signature) ; les prolongations sont fusionnées avec la note précédente, y compris à travers `:`, `!` et les barres de mesure ; les silences sont respectés.
- **Suivi visuel** : la note en cours est surlignée et la progression indique la mesure et l’unité courantes.

Le lecteur interprète l’état de la partition au moment du démarrage. Les réglages de lecture (tempo, volume, voix muettes) ne sont pas enregistrés dans le JSON : ils concernent l’interprétation, pas la notation.

## Structure de fichier

Le JSON enregistré conserve `document.format: "mrd"`, la version de travail `0.1`, les métadonnées, les voix, les mesures communes, les unités, les positions fractionnaires, les paroles, les annotations, la mise en page et `partition.notation.sourceByVoice`. La source par voix reste la référence éditoriale pour l’ouverture en mode édition.

Le dossier contient aussi l’exemple réel `partition-446.mrd` (la partition n° 446 du recueil FFPM, quatre voix, paroles alignées par cellule) : il s’ouvre directement via « Ouvrir JSON » et sert de cas d’essai de bout en bout.

## Tests

Depuis ce dossier, exécuter `npm test`. La commande vérifie la syntaxe de tous les modules JavaScript puis lance les tests du parseur, de la règle des paroles alignées par cellule et de la chronologie de lecture (hauteurs, durées, prolongations, modulations).

## Organisation du code

- `src/domain/pitch.js` : degrés, formes chromatiques (voyelle `i` / `a` `e` `o`), codes numériques, rendu des octaves.
- `src/domain/notation.js` : lecture de la source, durées, octaves, séparateurs et reconstruction.
- `src/domain/model.js` : partition, voix, paroles par cellule d’unité, annotations et conversion JSON.
- `src/domain/timeline.js` : chronologie audible (hauteurs MIDI, durées en noires, modulations).
- `src/services/player.js` : lecteur audio Web Audio (planification, tempo, voix, enveloppes).
- `src/services/json-files.js` : brouillon local, ouverture et enregistrement JSON.
- `src/ui/render.js` : grille partagée, cellules, barres, crochet, notes et paroles alignées.
- `src/app.js` : événements de l’interface et synchronisation du modèle.
- `styles/main.css` : style du compositeur, rendu de partition et barre du lecteur.
