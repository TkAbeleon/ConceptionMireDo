# MISSION : EXTRACTION DES PARTITIONS TONIC SOL-FA D'UN PDF VERS LE FORMAT MIREDo (.mrd)

## 1. Fichier source

Le PDF a déjà été ajouté et commité dans le dépôt GitHub :

`01 - Vision/main_repare.pdf`

Commit de référence : `b6d7f84`

Le dépôt contient également l'implémentation de MireDo v2, qui constitue la référence pour comprendre le format `.mrd` et les conventions de notation.

## 2. Objectif

Analyser intégralement le PDF et en extraire toutes les partitions écrites en Tonic Sol-fa.

Pour chaque partition identifiée, produire un fichier `.mrd` distinct, compatible avec MireDo v2.

**Règle fondamentale : une partition indépendante = un fichier `.mrd` indépendant.**

Ne regroupe pas plusieurs chants ou partitions dans un seul fichier.

Exemple de résultat :

```text
01 - Vision/
├── main_repare.pdf
└── partitions_mrd/
    ├── 001_titre_du_chant.mrd
    ├── 002_titre_du_chant.mrd
    ├── 003_titre_du_chant.mrd
    ├── 004_titre_du_chant.mrd
    └── ...
```

## 3. Première étape : comprendre MireDo

Avant de commencer l'extraction :

1. Examine `miredo-v2/` dans le dépôt.
2. Identifie le schéma JSON exact du format `.mrd`.
3. Examine plusieurs fichiers `.mrd` existants.
4. Étudie les règles de notation Tonic Sol-fa implémentées.
5. Identifie les structures utilisées pour les voix, les paroles, les mesures, le rythme et les indications musicales.
6. Examine les fonctions de lecture et de validation des fichiers `.mrd`.

Ne crée pas ton propre format JSON.

Ne suppose pas la structure du fichier `.mrd`.

**Chaque fichier produit doit respecter le véritable schéma attendu par MireDo v2.**

## 4. Analyse complète du PDF

Examine toutes les pages du document.

Il faut identifier :
- Chaque chant ou partition indépendante.
- Son titre.
- Son éventuel auteur et compositeur.
- Sa tonalité ou sa tonique, lorsqu'elle est indiquée.
- Sa métrique et son indication de mesure.
- Le nombre de voix.
- Les différentes parties musicales.
- Les paroles associées aux voix.
- Les éventuelles indications de répétition.

Attention : une partition peut se poursuivre sur plusieurs pages.

Ne considère pas automatiquement chaque page comme une nouvelle partition.

Inversement, une même page peut contenir plusieurs chants distincts.

Il faut déterminer les véritables limites musicales de chaque partition.

## 5. Extraction de la notation Tonic Sol-fa

Il faut lire et retranscrire fidèlement les symboles présents dans le document.

La Tonic Sol-fa repose notamment sur les sept degrés fondamentaux :

| Symbole | Syllabe |
|---|---|
| d | Do |
| r | Ré |
| m | Mi |
| f | Fa |
| s | Sol |
| l | La |
| t | Ti |

Ces symboles représentent les degrés de la gamme et non des notes absolues fixes.

Il faut également reconnaître et préserver les autres conventions :

- Les points et virgules indiquant les registres ou octaves.
- Les altérations chromatiques.
- Les prolongations.
- Les silences.
- Les mélismes.
- Les séparateurs rythmiques.
- Les barres de mesure.
- Les séparateurs de phrases.
- Les indications de reprise.
- Les éventuels signes particuliers utilisés dans le document.

Ne normalise pas les symboles en notation occidentale.

Ne transforme pas automatiquement les degrés en lettres C, D, E, F, G, A et B.

Utilise les conventions réellement reconnues par MireDo v2.

## 6. Respect absolu de la structure musicale

L'extraction ne doit pas se limiter à récupérer les caractères visibles.

Il faut reconstruire la structure musicale.

Pour chaque partition :

- Respecter l'ordre des unités musicales.
- Respecter les mesures.
- Respecter les fractions rythmiques.
- Préserver les silences et les prolongations.
- Conserver les liens entre notes et paroles.
- Conserver les différentes voix.
- Respecter l'alignement horizontal des voix.
- Préserver les indications de reprise et leur position exacte.
- Respecter les répétitions et les différentes parties du chant.

### Partitions polyphoniques

Lorsqu'une partition contient plusieurs voix, retranscris chacune séparément selon la structure prévue dans `.mrd`.

Par exemple :
- Soprano.
- Alto.
- Ténor.
- Basse.

Ne mélange jamais les notes de plusieurs voix.

Les voix doivent conserver leur chronologie et leur alignement musical.

### Paroles

Les paroles doivent être retranscrites intégralement.

Respecte :
- L'orthographe.
- Les accents.
- La ponctuation.
- Les séparations syllabiques lorsqu'elles sont indiquées.
- L'association entre les paroles et les notes.

Ne déplace pas arbitrairement les paroles d'une unité musicale à une autre.

## 7. Lecture visuelle et précision

Le PDF peut contenir des pages numérisées ou des partitions difficiles à lire.

Utilise le rendu visuel des pages pour analyser les partitions.

L'OCR peut servir d'assistance, mais il ne doit jamais être considéré comme une transcription musicale fiable sans vérification.

Vérifie visuellement les symboles particulièrement ambigus :
- `d` et `r`.
- `m` et `f`.
- Les points et virgules.
- Les altérations.
- Les signes de prolongation.
- Les silences.
- Les séparateurs.
- Les paroles peu lisibles.

**Ne devine jamais une note illisible.**

Lorsqu'une information est incertaine :
1. Identifie précisément sa page et sa position.
2. Vérifie si elle peut être comprise grâce au contexte musical.
3. Si elle reste ambiguë, signale-la dans un rapport.
4. Ne remplace pas silencieusement une note inconnue par une note supposée.

L'objectif est une transcription fidèle et vérifiable, pas une partition artificiellement complétée.

## 8. Génération des fichiers `.mrd`

Enregistre chaque partition dans un fichier individuel.

Noms de fichiers :
- Numérotation avec trois chiffres.
- Titre simplifié.
- Extension `.mrd`.

Exemple :

```text
001_nom_du_chant.mrd
002_nom_du_chant.mrd
003_nom_du_chant.mrd
```

Chaque fichier doit contenir toutes les informations nécessaires à l'ouverture et à la lecture de sa partition dans MireDo.

Conserve les métadonnées disponibles dans le PDF.

Ne crée pas de métadonnées fictives.

Les informations absentes doivent être traitées conformément au schéma `.mrd`.

## 9. Validation obligatoire

Après génération de chaque fichier :

1. Vérifie que le JSON est valide.
2. Vérifie que le fichier respecte le schéma `.mrd`.
3. Vérifie que toutes les voix sont présentes.
4. Vérifie que les paroles sont correctement associées.
5. Vérifie les mesures et les durées.
6. Vérifie les symboles Tonic Sol-fa.
7. Vérifie les reprises et répétitions.
8. Vérifie que le fichier peut être ouvert par le lecteur MireDo v2.

Lorsque c'est techniquement possible, utilise le lecteur ou les fonctions de lecture de MireDo v2 pour contrôler le rendu final.

Ne te contente pas de vérifier que les fichiers sont des JSON syntaxiquement valides.

Une transcription peut être un JSON valide tout en étant musicalement incorrecte.

## 10. Rapport final

Crée également un fichier `rapport_extraction.md` contenant :

- Le nombre total de pages analysées.
- Le nombre de partitions découvertes.
- La liste des partitions extraites.
- Le nom de chaque fichier `.mrd`.
- Les pages sources correspondantes.
- Les éventuelles partitions s'étendant sur plusieurs pages.
- Les difficultés rencontrées.
- Les symboles ou passages incertains.
- Le résultat des validations.

Présente un tableau récapitulatif :

| N° | Titre | Pages PDF | Fichier `.mrd` | Validation |
|---|---|---|---|---|

## 11. Contraintes

- Ne modifie pas le PDF original.
- Ne modifie pas le moteur MireDo.
- Ne modifie pas les règles de notation.
- Ne change pas le schéma `.mrd`.
- Ne développe pas de nouvelle interface.
- Ne transforme pas les partitions en notation traditionnelle.
- Ne fusionne pas plusieurs chants dans un même fichier.
- Ne supprime aucune information musicale.

Travaille uniquement sur l'extraction et la génération des fichiers `.mrd`.

## 12. Résultat attendu

À la fin, je dois disposer d'un dossier contenant un fichier `.mrd` indépendant pour chaque partition découverte dans le PDF, ainsi que d'un rapport d'extraction.

**Critère principal de réussite : les fichiers générés doivent pouvoir être ouverts dans MireDo v2 et restituer fidèlement les partitions Tonic Sol-fa présentes dans le PDF.**

La fidélité musicale est prioritaire sur la vitesse d'exécution. Ne déclare pas une partition terminée tant que sa transcription n'a pas été vérifiée.