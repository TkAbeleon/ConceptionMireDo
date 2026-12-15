# Extraction FFPM — 865 partitions Tonic Sol-fa → MireDo v2

## Source

- PDF : `/mnt/MON/DUR/SOLFA/ffpm/*.pdf` (865 fichiers, partitions FFPM numérotées)
- Sortie : `01 - Vision/partitions_mrd/ffpm/*.mrd` (865 fichiers)
- Scripts : `scripts/ffpm/` (`extract_ffpm.py`, `gen.mrd.mjs`, `verify_ffpm.mjs`)

## Méthode

1. `pdftotext -bbox-layout` → lignes/mots avec positions (y, x)
2. Détection des systèmes musicaux : lignes à ≥90 % de caractères de notation
   (degrés `d r m f s l t`, voyelles `i a e o`, `,` `_` `'` `.` `-` `–`)
3. Tokenisation : les séparateurs `:`, `!`, `|` collés aux notes
   (ex. `m:`, `:-`, `:m|`) sont éclatés au niveau caractère
4. Normalisation des unités : `,`→`_1` (octave grave), `;`→`.,`,
   `–`→`-`, `&apos;`→`'`, `ta`→`te`, `(note)`→`note`
5. Segmentation en mesures : **une seule passe depuis la voix 0**
   (barres `|` = milieu de mesure, phase concordante ; sinon comptage
   `numérateur` par mesure), appliquée à toutes les voix → voix alignées
6. Silences : unités vides `''` comblent les écarts de longueur entre voix
7. Paroles : **premier couplet uniquement** ; lignes de paroles rattachées
   au dernier système musical qui les précède ; syllabes placées sur la
   première unité disponible puis sur les unités à note (repli :
   prolongation puis silence)

## Résultats

- **865/865 fichiers `.mrd`** générés
- **865/865 hydratent + `rebuildPartitionFromNotation` sans erreur**
- 0 double barre `||`, 0 section `notation`, `endBar: "|"` partout
- ~54 avertissements résiduels « prolongation sans note précédente »
  (formules tenues en tête de partition, extraits — non bloquants)
- Metriques rencontrées : 4/4 (563), 3/4 (166), 6/4 (83), 2/4 (40),
  9/4 (10), 7/4 (2), 12/4 (1)
- Voix : 4 voix (847), 3 voix (6), 2 voix (12)

## Correction du domaine MireDo (importante)

`reconstructSource()` (`miredo-v2/src/domain/model.js`) ne pouvait pas
représenter les **unités vides en tête de mesure** : sans `leadingColon`,
une mesure `|:-:|` perdait sa première unité vide au re-parse → erreurs
« X unités trouvées, Y attendues » dans l'UI.

Correctif : émission de `:` après chaque `|` (leadingColon canonique,
identique à la convention de référence `1.json`). Vérifié :
- 865/865 ffpm sans erreur, 44/44 partitions principales sans erreur
- 137/137 tests miredo-v2 passent
- `446_Atolotro…mrd` : 4 erreurs **pré-existantes** (inchangées)

## Limites connues

- Paroles : alignement « meilleur effort » par système ; les partitions
  sans couplet numéroté prennent toutes les lignes de paroles
- Les partitions à structure irrégulière (changements de métrique
  internes, reprises D.C./Fine, couplets multiples) ne sont pas gérées —
  le comptage suit la signature dominante
- Titres de couplets `N.` utilisés pour isoler le 1er couplet ; les
  couplets suivants sont ignorés (consigne)
