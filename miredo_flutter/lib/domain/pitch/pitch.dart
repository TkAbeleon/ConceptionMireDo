/// Hauteurs Tonic Sol-fa de MireDo — portage fidèle de `pitch.js`.
///
/// Règles appliquées (documents 01-05 du dossier Notation) :
/// - sept degrés `d r m f s l t` relatifs à la référence tonale ;
/// - voyelle `i` = +1 demi-ton ; voyelles `a/e/o` = -1 demi-ton, toutes
///   les formes valides acceptées, y compris rares ;
/// - octaves : `d1` (+1), `d_1` (-1), `d'` (+1 par apostrophe) ;
/// - axe chromatique ℤ, `d` = 0 ; `-1` silence et `-2` prolongation
///   réservés ; hauteurs graves : `code <= -3` → `coordonnée = code + 2` ;
/// - la graphie écrite n'est jamais normalisée (`mi` reste `mi`).
library;

import 'dart:math' as math;

const Map<String, int> baseOffsets = {
  'd': 0,
  'r': 2,
  'm': 4,
  'f': 5,
  's': 7,
  'l': 9,
  't': 11,
};

/// Forme générale : degré + voyelle chromatique facultative + suffixe d'octave.
final RegExp pitchPattern = RegExp(r"^(d|r|m|f|s|l|t)(i|a|e|o)?((?:'+|_?\d+)?)$");

/// Table chromatique canonique (graphie de référence par valeur).
const List<({String label, String degree, int chromatic})> pitches = [
  (label: 'd', degree: 'd', chromatic: 0),
  (label: 'di', degree: 'd', chromatic: 1),
  (label: 'r', degree: 'r', chromatic: 2),
  (label: 'ri', degree: 'r', chromatic: 3),
  (label: 'm', degree: 'm', chromatic: 4),
  (label: 'f', degree: 'f', chromatic: 5),
  (label: 'fi', degree: 'f', chromatic: 6),
  (label: 's', degree: 's', chromatic: 7),
  (label: 'si', degree: 's', chromatic: 8),
  (label: 'l', degree: 'l', chromatic: 9),
  (label: 'te', degree: 't', chromatic: 10),
  (label: 't', degree: 't', chromatic: 11),
];

/// Références tonales déclarables (04 - Référence tonale et mode).
const List<String> references = [
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B',
];

const Map<String, String> _sharpToFlat = {
  'C#': 'Db',
  'D#': 'Eb',
  'F#': 'Gb',
  'G#': 'Ab',
  'A#': 'Bb',
};

/// Normalise une référence tonale (dièses → bémols) ; null si inconnue.
String? normalizeReferenceTone(String? tone) {
  final raw = (tone ?? '').trim();
  final normalized = _sharpToFlat[raw] ?? raw;
  return references.contains(normalized) ? normalized : null;
}

class ParsedPitch {
  final String degree;
  final String? vowel;
  final String label;
  final int octave;
  final int chromatic;
  const ParsedPitch(this.degree, this.vowel, this.label, this.octave, this.chromatic);
}

int octaveFromSuffix(String suffix) {
  if (suffix.isEmpty) return 0;
  if (suffix.startsWith('_')) return -(int.parse(suffix.substring(1)));
  if (suffix.startsWith("'")) return suffix.length;
  return int.parse(suffix);
}

/// Degré + voyelle + octave → hauteur sur l'axe chromatique ℤ.
ParsedPitch? parsePitch(String? source) {
  final match = pitchPattern.firstMatch((source ?? '').trim());
  if (match == null) return null;
  final degree = match.group(1)!;
  final vowel = match.group(2) ?? '';
  final suffix = match.group(3) ?? '';
  final octave = octaveFromSuffix(suffix);
  final shift = vowel == 'i' ? 1 : (vowel.isEmpty ? 0 : -1);
  return ParsedPitch(degree, vowel.isEmpty ? null : vowel, '$degree$vowel', octave,
      baseOffsets[degree]! + shift + octave * 12);
}

/// Code d'événement : la graphie est sans suffixe d'octave, l'octave est un
/// paramètre. `-1` et `-2` sont réservés au silence et à la prolongation :
/// les hauteurs négatives sont décalées de 2.
int eventCode(String label, [int octave = 0]) {
  final parsed = parsePitch(label);
  if (parsed == null) {
    throw FormatException("Syllabe Sol-fa non prise en charge : $label");
  }
  final shift = parsed.vowel == 'i' ? 1 : (parsed.vowel == null ? 0 : -1);
  final chromatic = baseOffsets[parsed.degree]! + shift + octave * 12;
  return chromatic < 0 ? chromatic - 2 : chromatic;
}

const String _superscript = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const String _subscript = '₀₁₂₃₄₅₆₇₈₉';

String _mapDigits(int value, String alphabet) {
  final digits = value.abs().toString().split('');
  return digits.map((d) => alphabet[int.parse(d)]).join();
}

/// Rendu typographique : `d1` → d¹, `d_1` → d₁. Ne modifie jamais la donnée.
String formatPitch(String label, [int octave = 0]) {
  if (octave > 0) return '$label${_mapDigits(octave, _superscript)}';
  if (octave < 0) return '$label${_mapDigits(octave, _subscript)}';
  return label;
}

/// Coordonnée chromatique d'un code d'événement (06 - Échelle §2.2) :
/// codes ≤ -3 = hauteurs graves, décalage de 2 ; -1/-2 restent réservés.
int coordinateFromCode(num code) {
  final value = code is int ? code : code.toInt();
  if (value >= -2) return value;
  return value + 2;
}

/// Décalage chromatique de la référence tonale (indice dans `references`).
int referenceOffset(String? tone) {
  final normalized = normalizeReferenceTone(tone);
  return normalized == null ? 0 : references.indexOf(normalized);
}

/// Décalage d'octave défini par la référence numérique de portée : chaque
/// unité vaut 12 demi-tons ; les fichiers anciens sans propriété → 0.
int referencePorteeOffset(dynamic referencePortee) {
  if (referencePortee is Map && referencePortee['mode'] != null && referencePortee['mode'] != 'numeric') {
    return 0;
  }
  final raw = referencePortee is Map ? referencePortee['value'] : referencePortee;
  final value = raw is int ? raw : int.tryParse('$raw') ?? 0;
  return value * 12;
}

double midiToFrequency(double midi) => 440 * math.pow(2, (midi - 69) / 12).toDouble();
