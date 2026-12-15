// Correspondances Sol-fa de MireDo — port fidèle de pitch.js.
//
// Règles du dépôt appliquées (02 - Notation Tonic Sol-fa) :
// - sept degrés fondamentaux : d r m f s l t ;
// - voyelle `i` : +1 demi-ton ; voyelles a/e/o : -1 demi-ton ;
// - axe chromatique entier : 0 = d de référence ; -1 silence, -2 prolongation ;
// - octaves : suffixe numérique `d1`, `d_1`, `m2` ou apostrophes `d'`, `d''`.
import 'package:flutter/foundation.dart';

const Map<String, int> baseOffsets = {'d': 0, 'r': 2, 'm': 4, 'f': 5, 's': 7, 'l': 9, 't': 11};

final RegExp pitchPattern = RegExp(r"^(d|r|m|f|s|l|t)(i|a|e|o)?((?:'+|_?\d+)?)$");

const List<String> references = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const Map<String, String> sharpToFlat = {
  'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb',
};

/// Décalage chromatique d'une référence tonale (index dans REFERENCES).
int referenceOffset(Object? tone) {
  final normalized = normalizeReferenceTone(tone);
  if (normalized == null) return 0;
  return references.indexOf(normalized);
}

String? normalizeReferenceTone(Object? tone) {
  final raw = '${tone ?? ''}'.trim();
  final normalized = sharpToFlat[raw] ?? raw;
  return references.contains(normalized) ? normalized : null;
}

@immutable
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
  if (suffix.startsWith('_')) return -int.parse(suffix.substring(1));
  if (suffix.startsWith("'")) return suffix.length;
  return int.parse(suffix);
}

ParsedPitch? parsePitch(String? source) {
  final match = pitchPattern.firstMatch((source ?? '').trim());
  if (match == null) return null;
  final degree = match.group(1)!;
  final vowel = match.group(2) ?? '';
  final suffix = match.group(3) ?? '';
  final octave = octaveFromSuffix(suffix);
  final shift = vowel == 'i' ? 1 : vowel.isNotEmpty ? -1 : 0;
  return ParsedPitch(
    degree,
    vowel.isEmpty ? null : vowel,
    '$degree$vowel',
    octave,
    baseOffsets[degree]! + shift + octave * 12,
  );
}

/// Code d'événement : -1 et -2 réservés ; les hauteurs graves sont décalées.
int eventCode(String label, [int octave = 0]) {
  final parsed = parsePitch(label);
  if (parsed == null) {
    throw FormatException('Syllabe Sol-fa non prise en charge : $label');
  }
  final shift = parsed.vowel == 'i' ? 1 : (parsed.vowel != null ? -1 : 0);
  final chromatic = baseOffsets[parsed.degree]! + shift + octave * 12;
  return chromatic < 0 ? chromatic - 2 : chromatic;
}

const String superscript = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const String subscript = '₀₁₂₃₄₅₆₇₈₉';

String _mapDigits(int value, String alphabet) {
  return value.abs().toString().split('').map((d) => alphabet[int.parse(d)]).join();
}

String formatPitch(String label, [int octave = 0]) {
  if (octave > 0) return '$label${_mapDigits(octave, superscript)}';
  if (octave < 0) return '$label${_mapDigits(octave, subscript)}';
  return label;
}

/// Table chromatique canonique documentée (graphie de référence par valeur).
const List<({String label, String degree, int chromatic})> canonicalPitches = [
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
