# MireDo v1 — prototype HTML/CSS/JS

Prototype autonome de saisie et de rendu de partitions en notation Tonic Sol-fa. Il conserve une source textuelle par voix et un modèle temporel interprété dans le JSON MireDo de travail v0.1. Le format natif `.mrd` définitif reste à concevoir ; ce prototype n’en fige pas le schéma.

## Utilisation

Ouvrir `index.html` dans un navigateur moderne. Le mode **Rendu** affiche la partition en systèmes. En mode **Édition**, les cellules d’unité deviennent directement éditables. `Tab` passe à l’unité suivante et `Entrée` à la même unité de la voix suivante.

La signature choisie dans « Signature suivante » s’applique à la prochaine mesure ajoutée. Chaque mesure conserve sa propre signature. La référence tonale est déclarée séparément de la signature et ne détermine pas automatiquement le mode majeur ou mineur.

Les données sont conservées comme brouillon local et peuvent être ouvertes ou enregistrées au format JSON de travail MireDo.

## Rendu de la partition

Le rendu reprend le principe de grille établi dans `generateur-tableaux-rythmiques/` :

- chaque unité native dispose d’une cellule distincte ;
- les cellules de saisie sont encadrées et indépendantes pour chaque voix ;
- les séparateurs `:` et `!` occupent des colonnes fixes alignées entre les voix ;
- `!` est rendu comme une petite barre verticale, sans remplacer le caractère source ;
- la barre de mesure est une colonne verticale commune traversant toutes les voix du système ;
- le crochet de système est affiché par défaut et peut être masqué ;
- les paroles restent alignées sous les unités et distinctes des événements musicaux.

Ces éléments sont des choix de rendu. Ils ne créent pas une nouvelle syntaxe Sol-fa et ne changent pas les durées musicales. Les séparateurs conservés au début d’un passage sont distingués des préfixes techniques des mesures vides.

## Saisie Tonic Sol-fa

Le parseur reconnaît les degrés et les formes chromatiques implémentées dans `src/domain/pitch.js`, notamment `d`, `di`, `r`, `ri`, `m`, `mi`, `f`, `fa`, `fi`, `s`, `se`, `sa`, `so`, `si`, `l`, `le`, `te`, `t`, `ti` et `to`. L’alias `ta` reste accepté pour préserver les brouillons v1 existants.

La graphie saisie est conservée. Des graphies enharmoniques peuvent partager une hauteur numérique, mais MireDo ne remplace pas automatiquement une graphie par une autre.

- `s1` écrit `s` une octave plus haut ; l’affichage utilise `s¹`.
- `d_1` écrit `d` une octave plus bas ; l’affichage utilise `d₁`.
- `.` divise l’unité en deux moitiés égales.
- `,` subdivise une moitié déjà créée par le point.
- `:` sépare les unités natives.
- `!` sépare les groupes égaux de mesure lorsque la disposition le prévoit.
- `|` termine une mesure ; `||` marque une double barre.
- `-` prolonge la note précédente ; une suite entre `[` et `]` est marquée comme mélisme.

Les signes autonomes `♮`, `♯` et `♭` ne sont pas introduits comme altérations des notes Sol-fa. Les références tonales peuvent utiliser `b` et `#` selon la convention documentée.

## Regroupements rythmiques par défaut

La signature et la disposition sont deux notions distinctes. Les regroupements par défaut intégrés suivent les exemples explicitement documentés :

| Signature | Unités principales | Petites barres |
|---|---:|---:|
| 2/4 | 2 | aucune |
| 3/4 | 3 | aucune |
| 4/4 | 4 | après la 2e unité |
| 5/4 | 5 | aucune |
| 6/4 | 6 | après la 3e unité |
| 7/4 | 7 | aucune |
| 3/8 | 3 | aucune |
| 6/8 | 6 | après la 3e unité |
| 9/8 | 9 | après les 3e et 6e unités |

Les dispositions alternatives globales ne sont pas encore exposées dans l’interface v1. Aucun regroupement non documenté n’est inventé.

## Règles temporelles et limites connues

Les positions et les durées utilisent des fractions entières exactes et un dénominateur commun conservé par unité. Les silences et les prolongations sont distingués des hauteurs dans le modèle. Les prolongations peuvent traverser les séparateurs d’unité et les barres de mesure.

La répartition implicite sans `.` ni `,` partage l’unité entre les notes et les prolongations ; elle ne permet pas d’insérer un silence. Les portions vides délimitées par une subdivision explicite représentent des silences.

La documentation n’a pas encore tranché toutes les combinaisons de groupes non binaires, subdivisions, silences et prolongations. Le prototype n’invente pas de règle générale pour ces cas ouverts.

## Lecteur audio

Un lecteur intégré permet d’écouter la partition. Il utilise l’API Web Audio, la bibliothèque audio native du navigateur ; aucune dépendance externe n’est ajoutée et le prototype reste autonome.

- **Transport** : lire / mettre en pause, arrêter, reprendre à la position en pause.
- **Tempo** : exprimé en noires par minute (30 à 208), conformément à la référence conventionnelle du tempo ; le changement est pris en compte immédiatement.
- **Volume** : réglage global de la lecture, sans effet sur les données du fichier.
- **Voix** : chaque voix peut être rendue muette individuellement pendant la lecture ; les timbres simples diffèrent légèrement par rang de voix pour distinguer les lignes.
- **Hauteurs** : la lecture suit l’axe chromatique entier validé. La valeur 0 de l’axe est placée sur MIDI 60 (do médium) selon la référence tonale déclarée ; les déplacements d’octave écrits (`d1`, `d_1`) s’appliquent tels quels. Ce placement d’octave de base est un choix de lecture provisoire : le rendu d’octave reste « à préciser » côté conception.
- **Modulations** : les changements de référence déclarés s’appliquent à partir de la mesure choisie, comme dans le rendu écrit.
- **Durées** : fractions exactes rapportées à l’unité native (en noires, une unité vaut 4/dénominateur de la signature) ; les prolongations sont fusionnées avec la note précédente, y compris à travers `:`, `!` et les barres de mesure ; les silences sont respectés.
- **Suivi visuel** : la note en cours est surlignée dans la partition et la progression indique la mesure et l’unité courantes.

Le lecteur interprète l’état de la partition au moment du démarrage de la lecture. Les réglages de lecture (tempo, volume, voix muettes) ne sont pas enregistrés dans le JSON : ils concernent l’interprétation, pas la notation. Les nuances, articulations et autres indications d’expression restent hors du périmètre du premier modèle rythmique.

## Structure de fichier

Le JSON enregistré conserve `document.format: "mrd"`, la version de travail `0.1`, les métadonnées, les voix, les mesures communes, les unités, les positions fractionnaires, les paroles, les annotations, la mise en page et `partition.notation.sourceByVoice`.

La source par voix reste la référence éditoriale pour l’ouverture en mode édition. Les événements analysés permettent au rendu et aux autres composants de travailler sur les positions sans perdre les graphies originales. Les propriétés calculées ne remplacent pas la notation écrite.

Le format natif `.mrd` n’est pas encore un schéma normatif. Toute évolution de la sérialisation doit rester conforme aux documents de référence du dépôt.

## Tests

Depuis ce dossier, exécuter `npm test`. La commande vérifie la syntaxe de tous les modules JavaScript puis lance les tests du parseur, des correspondances de hauteur et de la chronologie de lecture (hauteurs, durées, prolongations, modulations).

## Organisation du code

- `src/domain/notation.js` : lecture de la source, durées, octaves, séparateurs et reconstruction.
- `src/domain/model.js` : partition, voix, paroles, annotations et conversion JSON.
- `src/domain/pitch.js` : correspondances Sol-fa, codes numériques et rendu des octaves.
- `src/domain/timeline.js` : chronologie audible de la partition (hauteurs MIDI, durées en noires, modulations).
- `src/ui/render.js` : grille partagée, cellules, barres, crochet, notes et paroles.
- `src/services/json-files.js` : brouillon local, ouverture et enregistrement JSON.
- `src/services/player.js` : lecteur audio Web Audio (planification, tempo, voix, enveloppes).
- `src/app.js` : événements de l’interface et synchronisation du modèle.
- `styles/main.css` : style du compositeur, rendu de partition et barre du lecteur.
