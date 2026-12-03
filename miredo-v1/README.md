# MireDo v1 — prototype HTML/CSS/JS

Prototype autonome de saisie et de rendu de partitions en notation Tonic Sol-fa. Il reprend le système de fichier MireDo décrit dans la documentation du dépôt et conserve une source textuelle par voix dans le JSON.

## Utilisation

Ouvrir `index.html` dans un navigateur moderne. Le mode **Rendu** montre la partition en systèmes. En mode **Édition**, les mêmes cellules de la partition deviennent saisissables directement. Le curseur suit les conventions de la grille Solfamaxa: `Tab` passe à l’unité suivante et `Entrée` à la même unité de la voix suivante. La signature choisie dans « Nouvelle mesure » s’applique à la prochaine mesure ajoutée; chaque mesure garde ensuite sa propre signature et sa structure. Les données sont conservées comme brouillon local et peuvent être ouvertes ou enregistrées dans un fichier `.json` MireDo.

## Saisie clavier v1

Notes acceptées: `d di r ri m f fi s si l ta t`. Les syllabes sont reconnues avec `di`, `ri`, `fi`, `si` et `ta` avant les notes d’une lettre.

- `s1` écrit la note `s` à l’octave supérieure 1; le rendu affiche `s'`.
- `d_1` écrit la note `d` à l’octave inférieure 1; le rendu affiche `d,`.
- `.` divise l’unité en parts égales; `,` divise chaque part en sous-parts égales.
- `:` termine une unité; `!` termine une unité et sépare visuellement deux groupes par un petit trait vertical.
- `|` termine une mesure et `||` termine une mesure par une barre double.
- `-` représente une prolongation. Une suite entre `[` et `]` est marquée comme mélisme.
- Les espaces et retours à la ligne sont ignorés. Les caractères inconnus sont signalés sous l’éditeur.

Exemples de source:

```text
: d.r :
:r ,f .m ,s :
|d:d!d:d|
```

Le moteur répartit les événements à intervalles rationnels, afin que les positions restent stables dans le JSON. `.` et `,` changent la durée/position des événements selon la logique du parseur MireDo Studio; ils ne sont pas remplacés par une grille de notes indépendante.

## Organisation du code

- `src/domain/notation.js`: lecture de la source, durées, octaves et reconstruction des mesures.
- `src/domain/model.js`: modèle de partition, paroles, voix, tonalités et conversion JSON.
- `src/domain/pitch.js`: référence tonale et codes numériques d’événements.
- `src/ui/render.js`: rendu traditionnel des notes, séparateurs, mesures et paroles.
- `src/services/json-files.js`: brouillon local, ouverture et enregistrement JSON.
- `src/app.js`: événements de l’interface et synchronisation du modèle.
- `styles/main.css`: présentation de l’éditeur et de la feuille Sol-fa.

## Structure de fichier

Le fichier enregistré garde `document.format: "mrd"` et la version `0.1`. La partition conserve ses métadonnées, voix, mesures, paroles, annotations et mise en page. `partition.notation.sourceByVoice` contient le texte saisi pour chaque voix; les unités contiennent aussi les événements normalisés avec leurs positions fractionnaires.

La source par voix fait foi pour l’édition. Les événements normalisés sont conservés pour rendre la partition et permettre à d’autres outils MireDo de travailler sur les positions musicales sans reparcourir le texte. Pour une mesure vide, les unités vides restent présentes dans la source: leurs cellules peuvent être remplies indépendamment. En 4/4 et 6/4, le séparateur `!` est placé au milieu de la mesure; il se rend comme petite barre sur la voix concernée. Les grandes barres de fin de mesure traversent toutes les voix.

## Repères tirés de la plateforme de référence

La page Solfamaxa et le dossier `generateur-tableaux-rythmiques/` servent de références visuelles. Le générateur montre clairement le principe de colonnes fixes: les séparateurs occupent leurs propres colonnes et les grandes barres traversent les lignes. Solfamaxa montre les voix et les paroles alignées en systèmes. Ces références guident seulement la présentation et l’édition sur place; le générateur accepte du texte libre et son modèle de données n’est pas repris. MireDo conserve sa notation et son format de fichier, ainsi que ses séparateurs `.` et `,` définis par la documentation.
