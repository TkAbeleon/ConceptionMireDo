/// Modèles rythmiques du générateur de tableaux.
///
/// Port fidèle de `TEMPLATES` dans `generateur-tableaux-rythmiques/script.js`.
///
/// Chaque tableau décrit les séparateurs FIXES entre les cellules de texte :
/// - `':'` = séparateur d'unité Sol-fa.
/// - `'|'` = petite barre de groupe, correspondant au séparateur source `'!'`
///   dans la convention de discussion : elle est dessinée dans une seule
///   ligne, contrairement à la grande barre qui traverse toutes les lignes.
///
/// Les modèles suivent les regroupements explicitement documentés dans
/// « 05 - Rythme et durée » du dépôt ConceptionMireDo.
library;

const Map<String, List<String>> kRhythmicTemplates = {
  '2/4': [':'],
  '3/4': [':', ':'],
  '4/4': [':', '|', ':'],
  '5/4': [':', ':', ':', ':'],
  '6/4': [':', ':', '|', ':', ':'],
  '7/4': [':', ':', ':', ':', ':', ':'],
  '3/8': [':', ':'],
  '6/8': [':', ':', '|', ':', ':'],
  '9/8': [':', ':', '|', ':', ':', '|', ':', ':'],
};

/// Signature utilisée par le JS quand une signature inconnue est demandée
/// (`TEMPLATES[signature] || TEMPLATES['4/4']`).
const String kDefaultSignature = '4/4';

/// Signatures proposées dans le sélecteur de l'interface JS, dans l'ordre.
const List<String> kSignatureOptions = [
  '2/4',
  '3/4',
  '4/4',
  '5/4',
  '6/4',
  '7/4',
  '3/8',
  '6/8',
  '9/8',
];

/// Marqueur interne représentant une petite barre de groupe.
/// Rendu visuel : `|` (le `!` n'est qu'une convention de discussion).
const String kSmallBarMarker = '|';

/// Séparateur d'unité Sol-fa.
const String kColonMarker = ':';

/// Modèle d'une signature : retourne celui de la signature si connu,
/// sinon celui de `kDefaultSignature` (comme le `||` du JS).
List<String> templateForSignature(String? signature) =>
    kRhythmicTemplates[signature] ?? kRhythmicTemplates[kDefaultSignature]!;

/// Vrai si la signature possède un modèle dédié
/// (utilisé par `changeMeasureSignature` qui refuse les inconnues).
bool hasRhythmicTemplate(String signature) =>
    kRhythmicTemplates.containsKey(signature);
