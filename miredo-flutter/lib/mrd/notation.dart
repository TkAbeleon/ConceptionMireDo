// Lecture de la source Tonic Sol-fa (MireDo v2) — port de notation.js.
//
// `:` sépare les unités natives ; `!` marque les regroupements (petite barre) ;
// `|` termine une mesure ; `||` double barre. `.` divise l'unité en deux
// moitiés, `,` subdivise une moitié ; `-` prolonge la note précédente ;
// `[` `]` marquent un mélisme. Les positions sont des fractions exactes.
import 'package:collection/collection.dart';

import 'frac.dart';
import 'model.dart';
import 'pitch.dart';

final RegExp _noteRe = RegExp(r"^([drmfslt](?:i|a|e|o)?)((?:'+|_?\d+)?)");

class ParsedMeasure {
  final List<UnitVoiceData> units;
  bool leadingColon;
  String? endBar;
  ParsedMeasure({required this.units, this.leadingColon = false, this.endBar});
}

class ParseResult {
  final List<ParsedMeasure> measures;
  final List<Map<String, dynamic>> diagnostics;
  ParseResult(this.measures, this.diagnostics);
}

/// Parse la source Tonic Sol-fa d'une voix en mesures/unités.
ParseResult parseVoiceNotation(String source, String voiceId) {
  final measures = <ParsedMeasure>[];
  final diagnostics = <Map<String, dynamic>>[];
  var measureUnits = <UnitVoiceData>[];
  var leadingColon = false;
  var endBar = '';
  var unitSource = StringBuffer();
  var separatorBefore = 'start';
  var separatorPending = false;
  var hasPreviousNote = false;

  void flushUnit([bool force = false]) {
    final raw = unitSource.toString().trim();
    if (!force && raw.isEmpty) return;
    final parsed = _parseUnit(raw, diagnostics, voiceId);
    for (final slot in parsed.slots) {
      final token =
          slot.tokenIndex != null && slot.tokenIndex! < parsed.tokens.length
          ? parsed.tokens[slot.tokenIndex!]
          : null;
      if (token == null || slot.kind == 'rest') {
        hasPreviousNote = false;
      } else if (token.type == 'note') {
        hasPreviousNote = true;
      } else if (token.type == 'hold' && !hasPreviousNote) {
        diagnostics.add({
          'voiceId': voiceId,
          'message':
              'Prolongation « ${token.written} » sans note précédente à prolonger dans « $raw ».',
        });
      }
    }
    measureUnits.add(
      UnitVoiceData(
        division: 1,
        raw: raw,
        separatorBefore: separatorBefore,
        tokens: parsed.tokens,
        slots: parsed.slots,
        tuplet: parsed.tuplet,
        events: parsed.events,
      ),
    );
    unitSource = StringBuffer();
    separatorPending = false;
  }

  void closeMeasure(String bar) {
    if (unitSource.toString().trim().isNotEmpty ||
        separatorPending ||
        (leadingColon && measureUnits.isEmpty)) {
      flushUnit(true);
    }
    if (measureUnits.isNotEmpty) {
      endBar = bar;
      measures.add(
        ParsedMeasure(
          units: measureUnits,
          leadingColon: leadingColon,
          endBar: endBar,
        ),
      );
    }
    measureUnits = <UnitVoiceData>[];
    leadingColon = false;
    endBar = '';
    separatorBefore = 'start';
    separatorPending = false;
  }

  var i = 0;
  while (i < source.length) {
    final char = source[i];
    if (char == '|' && i + 1 < source.length && source[i + 1] == '|') {
      closeMeasure('|');
      i += 2;
      continue;
    }
    if (char == '|') {
      closeMeasure('|');
      i += 1;
      continue;
    }
    if (char == ':' || char == '!') {
      if (measureUnits.isEmpty &&
          unitSource.toString().trim().isEmpty &&
          separatorBefore == 'start' &&
          !separatorPending &&
          !leadingColon) {
        leadingColon = true;
      } else {
        flushUnit(true);
        separatorBefore = char;
        separatorPending = true;
      }
      i += 1;
      continue;
    }
    unitSource.write(char);
    i += 1;
  }

  if (unitSource.toString().trim().isNotEmpty ||
      separatorPending ||
      (leadingColon && measureUnits.isEmpty)) {
    flushUnit(true);
  }
  if (measureUnits.isNotEmpty) {
    measures.add(
      ParsedMeasure(
        units: measureUnits,
        leadingColon: leadingColon,
        endBar: endBar,
      ),
    );
  }
  return ParseResult(measures, diagnostics);
}

class _ParsedUnit {
  final List<RhythmicToken> tokens;
  final List<RhythmicSlot> slots;
  final int? tuplet;
  final Map<String, Map<String, dynamic>> events;
  _ParsedUnit(this.tokens, this.slots, this.tuplet, this.events);
}

int _octaveFromSuffix(String suffix) => octaveFromSuffix(suffix);

_ParsedUnit _parseUnit(
  String raw,
  List<Map<String, dynamic>> diagnostics,
  String voiceId,
) {
  final tokens = <RhythmicToken>[];
  var melisma = false;
  String? pendingTransition;

  var i = 0;
  while (i < raw.length) {
    final char = raw[i];
    if (RegExp(r'\s').hasMatch(char)) {
      i += 1;
      continue;
    }
    if (char == '[') {
      melisma = true;
      i += 1;
      continue;
    }
    if (char == ']') {
      melisma = false;
      i += 1;
      continue;
    }
    if (char == '.') {
      tokens.add(RhythmicToken(type: 'dot', written: char));
      i += 1;
      continue;
    }
    if (char == ',') {
      tokens.add(RhythmicToken(type: 'comma', written: char));
      i += 1;
      continue;
    }
    if (char == '-' || char == '–') {
      tokens.add(RhythmicToken(type: 'hold', written: char));
      i += 1;
      continue;
    }
    if (char == '(') {
      final close = raw.indexOf(')', i + 1);
      final marker = close == -1 ? '' : raw.substring(i + 1, close);
      if (marker.isNotEmpty && pitchPattern.hasMatch(marker)) {
        if (pendingTransition != null) {
          diagnostics.add({
            'voiceId': voiceId,
            'message':
                'Indication de transition « ($pendingTransition) » sans note écrite à suivre dans « $raw ».',
          });
        }
        pendingTransition = marker;
        diagnostics.add({
          'voiceId': voiceId,
          'severity': 'error',
          'message':
              'L’équivalence « ($marker) » doit venir d’un changement de tonalité sur la mesure et l’unité, pas être écrite dans la note.',
        });
        i = close + 1;
        continue;
      }
      diagnostics.add({
        'voiceId': voiceId,
        'character': char,
        'message': 'Caractère « ( » non reconnu dans « $raw ».',
      });
      i += 1;
      continue;
    }
    final match = _noteRe.firstMatch(raw.substring(i));
    if (match != null && pitchPattern.hasMatch(match.group(1)!)) {
      final label = match.group(1)!;
      final suffix = match.group(2) ?? '';
      final octave = _octaveFromSuffix(suffix);
      final start = i;
      i += match.group(0)!.length;
      if (pendingTransition != null) pendingTransition = null;
      tokens.add(
        RhythmicToken(
          type: 'note',
          written: raw.substring(start, i),
          label: label,
          octave: octave,
          code: eventCode(label, octave),
          melisma: melisma,
        ),
      );
      continue;
    }
    diagnostics.add({
      'voiceId': voiceId,
      'character': char,
      'message': 'Caractère « $char » non reconnu dans « $raw ».',
    });
    i += 1;
  }
  if (pendingTransition != null) {
    diagnostics.add({
      'voiceId': voiceId,
      'message':
          'Indication de transition « ($pendingTransition) » sans note écrite à suivre dans « $raw ».',
    });
  }

  final indexed = <RhythmicToken>[
    for (var idx = 0; idx < tokens.length; idx++)
      RhythmicToken(
        type: tokens[idx].type,
        written: tokens[idx].written,
        label: tokens[idx].label,
        octave: tokens[idx].octave,
        code: tokens[idx].code,
        melisma: tokens[idx].melisma,
        index: idx,
      ),
  ];
  final subdivided = _subdivide(indexed);
  final slots = subdivided.slots;
  final commonDenominator = slots.fold<int>(
    1,
    (common, slot) => Frac.lcm(
      common,
      Frac.lcm(slot.start.denominator, slot.duration.denominator),
    ),
  );
  final events = <String, Map<String, dynamic>>{};
  // Positions « n/d » NON simplifiées, comme fraction() du JS : le
  // dénominateur commun est conservé (ex. 2/4 plutôt que 1/2).
  final normalizedSlots = <RhythmicSlot>[];
  for (final slot in slots) {
    final token = slot.tokenIndex != null && slot.tokenIndex! < indexed.length
        ? indexed[slot.tokenIndex!]
        : null;
    final startN =
        slot.start.numerator * (commonDenominator ~/ slot.start.denominator);
    final durN =
        slot.duration.numerator *
        (commonDenominator ~/ slot.duration.denominator);
    final position = '$startN/$commonDenominator';
    if (token == null || slot.kind == 'rest') {
      events[position] = {'code': -1, 'kind': 'silence'};
    } else if (token.type == 'hold') {
      events[position] = {
        'code': -2,
        'kind': 'prolongation',
        'written': token.written,
      };
    } else {
      events[position] = {
        'code': token.code,
        'kind': 'note',
        'label': token.label,
        'octave': token.octave,
        'written': token.written,
        'melisma': token.melisma ? {'start': true, 'continue': true} : null,
      };
    }
    normalizedSlots.add(
      RhythmicSlot(
        tokenIndex: slot.tokenIndex,
        kind: slot.kind,
        start: Frac(startN, commonDenominator),
        duration: Frac(durN, commonDenominator),
        position: position,
      ),
    );
  }
  return _ParsedUnit(indexed, normalizedSlots, subdivided.tuplet, events);
}

/// Slot intermédiaire de subdivision (avant normalisation des positions).
class _RawSlot {
  final int? tokenIndex;
  final String kind;
  final Frac start;
  final Frac duration;
  const _RawSlot({
    this.tokenIndex,
    required this.kind,
    required this.start,
    required this.duration,
  });
}

class _Subdivided {
  final List<_RawSlot> slots;
  final int? tuplet;
  _Subdivided(this.slots, this.tuplet);
}

_Subdivided _subdivide(List<RhythmicToken> tokens) {
  final items = <Map<String, Object?>>[
    for (var i = 0; i < tokens.length; i++)
      {'kind': tokens[i].type, 'tokenIndex': i},
  ];
  final parts = _splitBy(items, 'dot');
  final slots = <_RawSlot>[];
  final partCount = parts.length;
  for (var partIndex = 0; partIndex < partCount; partIndex++) {
    final parentStart = Frac(partIndex, partCount);
    final parentDuration = Frac(1, partCount);
    final subparts = _splitBy(parts[partIndex], 'comma');
    for (var subIndex = 0; subIndex < subparts.length; subIndex++) {
      final subDuration = Frac(
        parentDuration.numerator,
        parentDuration.denominator * subparts.length,
      );
      final start = (parentStart + subDuration * subIndex);
      _compact(subparts[subIndex], start, subDuration, slots);
    }
  }

  final hasComma = items.any((item) => item['kind'] == 'comma');
  int? tuplet;
  if (!hasComma &&
      (partCount == 3 || partCount == 6) &&
      parts.every((part) => part.length == 1)) {
    tuplet = partCount;
  }
  if (!hasComma && partCount == 1 && (items.length == 3 || items.length == 6)) {
    tuplet = items.length;
  }
  if (partCount == 2 &&
      parts.every((part) => _splitBy(part, 'comma').length == 3)) {
    tuplet = 6;
  }
  return _Subdivided(slots, tuplet);
}

List<List<Map<String, Object?>>> _splitBy(
  List<Map<String, Object?>> items,
  String kind,
) {
  final parts = <List<Map<String, Object?>>>[[]];
  for (final item in items) {
    if (item['kind'] == kind) {
      parts.add([]);
    } else {
      parts.last.add(item);
    }
  }
  return parts;
}

void _compact(
  List<Map<String, Object?>> items,
  Frac start,
  Frac duration,
  List<_RawSlot> slots,
) {
  final sounding = items
      .where((item) => item['kind'] == 'note' || item['kind'] == 'hold')
      .toList();
  if (sounding.isEmpty) {
    slots.add(
      _RawSlot(
        tokenIndex: null,
        kind: 'rest',
        start: start,
        duration: duration,
      ),
    );
    return;
  }
  final piece = Frac(
    duration.numerator,
    duration.denominator * sounding.length,
  );
  for (var index = 0; index < sounding.length; index++) {
    final item = sounding[index];
    slots.add(
      _RawSlot(
        tokenIndex: item['tokenIndex'] as int?,
        kind: item['kind'] == 'hold' ? 'prolongation' : 'note',
        start: start + piece * index,
        duration: piece,
      ),
    );
  }
}

// ---- Rebuild du modèle commun depuis les sources par voix -------------------

/// Reconstruit partition.measures depuis `sourceByVoice` (tokens, slots,
/// événements, séparateurs communs). Port de rebuildPartitionFromNotation.
Partition rebuildPartitionFromNotation(Partition partition) {
  final previousMeasures = partition.measures;
  final parsedVoices = <String, List<ParsedMeasure>>{};
  final diagnostics = <Map<String, dynamic>>[];
  for (final voice in partition.voices) {
    final parsed = parseVoiceNotation(
      partition.sourceByVoice[voice.id] ?? '',
      voice.id,
    );
    parsedVoices[voice.id] = parsed.measures;
    diagnostics.addAll(parsed.diagnostics);
  }
  final measureCount = parsedVoices.values.fold<int>(
    1,
    (m, items) => items.length > m ? items.length : m,
  );
  int displayMeasureNumber(int measureIndex) =>
      previousMeasures.isNotEmpty && previousMeasures[0].isPickup
      ? measureIndex
      : measureIndex + 1;
  final priorPickup =
      previousMeasures.isNotEmpty && previousMeasures[0].isPickup
      ? previousMeasures[0]
      : null;
  final pickupNumerator =
      priorPickup?.signature.numerator ??
      ((partition.metadata['timeSignature'] as Map?)?['numerator'] as num?)
          ?.toInt() ??
      4;
  final pickupRaw =
      priorPickup?.pickupPosition ??
      '${pickupNumerator - (priorPickup?.units.length ?? 1)}';
  final pickupMatch = RegExp(r'^(\d+)\s*/\s*(\d+)$')
      .firstMatch(pickupRaw.trim());
  final pickupPosition = priorPickup != null
      ? (pickupMatch != null
            ? (int.parse(pickupMatch.group(1)!) /
                  int.parse(pickupMatch.group(2)!))
            : double.tryParse(pickupRaw) ?? 0)
      : 0.0;

  // Diagnostics de nombre d'unités (comme le JS).
  for (var measureIndex = 0; measureIndex < measureCount; measureIndex++) {
    final prior = measureIndex < previousMeasures.length
        ? previousMeasures[measureIndex]
        : null;
    final signature =
        prior?.signature ??
        _signatureFromJson(partition.metadata['timeSignature']) ??
        const ScoreSignature(4, 4, '4/4');
    final expectedUnits = signature.numerator == 0 ? 4 : signature.numerator;
    final isPickupFirst = priorPickup != null && measureIndex == 0;
    final isPickupFinal =
        priorPickup != null &&
        measureCount > 1 &&
        measureIndex == measureCount - 1;
    final minimumUnits = isPickupFirst
        ? (expectedUnits - pickupPosition).ceil().clamp(1, 1 << 30)
        : isPickupFinal
        ? pickupPosition.ceil().clamp(1, 1 << 30)
        : expectedUnits;
    final counts = [
      for (final voice in partition.voices)
        (
          voice: voice,
          units: measureIndex < (parsedVoices[voice.id]?.length ?? 0)
              ? parsedVoices[voice.id]![measureIndex].units.length
              : 0,
        ),
    ];
    bool isValidCount(int count) => (isPickupFirst || isPickupFinal)
        ? count >= minimumUnits && count <= expectedUnits
        : count == expectedUnits;
    final mismatches = counts
        .where((item) => !isValidCount(item.units))
        .toList();
    final distinctCounts = mismatches.map((item) => item.units).toSet();
    // (Le JS signale aussi les comptes différents entre voix ; on garde les
    // erreurs bloquantes principales.)
    if (distinctCounts.length == 1 && mismatches.length == counts.length) {
      diagnostics.add({
        'voiceId': 'Mesure ${displayMeasureNumber(measureIndex)}',
        'severity': 'error',
        'message':
            'Signature ${signature.display}: ${mismatches.first.units} unité(s) trouvée(s), ${isPickupFirst || isPickupFinal ? '$minimumUnits à $expectedUnits unités possibles' : '$expectedUnits attendues'}.',
      });
    } else {
      for (final item in mismatches) {
        diagnostics.add({
          'voiceId':
              '${item.voice.name}, mesure ${displayMeasureNumber(measureIndex)}',
          'severity': 'error',
          'message':
              'Signature ${signature.display}: ${item.units} unité(s) trouvée(s), ${isPickupFirst || isPickupFinal ? '$minimumUnits à $expectedUnits unités possibles' : '$expectedUnits attendues'}.',
        });
      }
    }
  }

  final newMeasures = <ScoreMeasure>[];
  for (var measureIndex = 0; measureIndex < measureCount; measureIndex++) {
    final parsedMeasureList = [
      for (final voice in partition.voices)
        measureIndex < (parsedVoices[voice.id]?.length ?? 0)
            ? parsedVoices[voice.id]![measureIndex]
            : null,
    ];
    final parsedUnitCount = parsedMeasureList.fold<int>(
      0,
      (m, item) => (item?.units.length ?? 0) > m ? item!.units.length : m,
    );
    final prior = measureIndex < previousMeasures.length
        ? previousMeasures[measureIndex]
        : null;
    final endingBars = parsedMeasureList
        .whereType<ParsedMeasure>()
        .map((item) => item.endBar ?? '|')
        .toSet();
    if (endingBars.length > 1) {
      diagnostics.add({
        'voiceId': 'Mesure ${displayMeasureNumber(measureIndex)}',
        'message': 'La barre de fin diffère entre les voix. La barre de mesure est commune à toute la partition.',
      });
    }
    final signature =
        prior?.signature ??
        _signatureFromJson(partition.metadata['timeSignature']) ??
        const ScoreSignature(4, 4, '4/4');
    final unitCount = parsedUnitCount > 0
        ? parsedUnitCount
        : (signature.numerator == 0 ? 1 : signature.numerator);
    final units = <ScoreUnit>[
      for (var ui = 0; ui < unitCount; ui++)
        ScoreUnit(
          index: ui,
          phraseBarBefore:
              prior != null &&
              ui < prior.units.length &&
              prior.units[ui].phraseBarBefore,
        ),
    ];

    for (var boundary = 1; boundary < unitCount; boundary++) {
      final explicit = <String>{
        for (final voice in partition.voices)
          () {
            final actual = measureIndex < (parsedVoices[voice.id]?.length ?? 0)
                ? (boundary < parsedVoices[voice.id]![measureIndex].units.length
                      ? parsedVoices[voice.id]![measureIndex]
                            .units[boundary]
                            .separatorBefore
                      : null)
                : null;
            return (actual == '!' || actual == ':')
                ? actual!
                : defaultSeparatorForSignature(signature, boundary);
          }(),
      };
      if (explicit.length > 1) {
        diagnostics.add({
          'voiceId': 'Mesure ${displayMeasureNumber(measureIndex)}',
          'message':
              'Le séparateur avant l’unité ${boundary + 1} diffère entre les voix. Les séparateurs : et ! doivent être communs à la mesure.',
        });
      }
    }

    for (final voice in partition.voices) {
      final parsedMeasure = measureIndex < (parsedVoices[voice.id]?.length ?? 0)
          ? parsedVoices[voice.id]![measureIndex]
          : null;
      for (var unitIndex = 0; unitIndex < unitCount; unitIndex++) {
        final parsedUnit = unitIndex < (parsedMeasure?.units.length ?? 0)
            ? parsedMeasure!.units[unitIndex]
            : _emptyUnit(unitIndex);
        // Fusion des propriétés fonctionnelles (mélisme) depuis l'ancien modèle.
        final oldEvents = prior != null && unitIndex < prior.units.length
            ? (prior.units[unitIndex].voices[voice.id]?.events ??
                  const <String, Map<String, dynamic>?>{})
            : const <String, Map<String, dynamic>?>{};
        final mergedEvents = <String, Map<String, dynamic>?>{};
        for (final entry in parsedUnit.events.entries) {
          final position = entry.key;
          final event = entry.value;
          final previous = oldEvents[position];
          if (previous == null || event == null) {
            mergedEvents[position] = event;
            continue;
          }
          final merged = Map<String, dynamic>.from(event);
          for (final pe in previous.entries) {
            final key = pe.key;
            if (['code', 'kind', 'label', 'octave', 'written'].contains(key))
              continue;
            if (key == 'melisma' &&
                event['kind'] == 'note' &&
                event['melisma'] != null)
              continue;
            if (merged[key] == null && pe.value != null) {
              merged[key] = pe.value;
            }
          }
          mergedEvents[position] = merged;
        }
        units[unitIndex].voices[voice.id] = UnitVoiceData(
          division: _divisionOf(mergedEvents),
          events: mergedEvents,
          tokens: parsedUnit.tokens,
          slots: parsedUnit.slots,
          tuplet: parsedUnit.tuplet,
          raw: parsedUnit.raw,
          separatorBefore: parsedUnit.separatorBefore.isNotEmpty
              ? parsedUnit.separatorBefore
              : (unitIndex == 0 ? 'start' : ':'),
        );
      }
    }

    for (var unitIndex = 0; unitIndex < units.length; unitIndex++) {
      if (unitIndex == 0) {
        units[unitIndex].separatorBefore = 'start';
        continue;
      }
      final candidates = <String>[
        for (final voice in partition.voices)
          if (measureIndex < (parsedVoices[voice.id]?.length ?? 0) &&
              unitIndex < parsedVoices[voice.id]![measureIndex].units.length)
            parsedVoices[voice.id]![measureIndex]
                .units[unitIndex]
                .separatorBefore,
      ].where((v) => v == ':' || v == '!').toList();
      units[unitIndex].separatorBefore = candidates.isNotEmpty
          ? candidates.first
          : defaultSeparatorForSignature(signature, unitIndex);
    }

    final firstParsed = parsedMeasureList
        .whereType<ParsedMeasure>()
        .firstOrNull;
    final leadingByVoice = <String, bool>{
      for (final voice in partition.voices)
        voice.id:
            measureIndex < (parsedVoices[voice.id]?.length ?? 0) &&
            parsedVoices[voice.id]![measureIndex].leadingColon,
    };
    newMeasures.add(
      ScoreMeasure(
        id: prior?.id ?? '${partition.id}:measure:$measureIndex',
        index: measureIndex + 1,
        isPickup: prior?.isPickup ?? false,
        pickupPosition: measureIndex == 0 && (prior?.isPickup ?? false)
            ? (prior!.pickupPosition ??
                  '${(signature.numerator - (prior.units.isEmpty ? parsedUnitCount : prior.units.length)).clamp(0, 1 << 30)}/1')
            : null,
        signature: ScoreSignature(
          signature.numerator,
          signature.denominator,
          signature.display.isEmpty
              ? '${signature.numerator}/${signature.denominator}'
              : signature.display,
        ),
        units: units,
        leadingColon: firstParsed?.leadingColon ?? false,
        leadingColonByVoice: leadingByVoice,
        syntheticLeadingColon: prior?.syntheticLeadingColon ?? false,
        syntheticLeadingColonByVoice: Map<String, bool>.from(
          prior?.syntheticLeadingColonByVoice ?? {},
        ),
        endBar: firstParsed?.endBar ?? '|',
      ),
    );
  }
  partition.measures = newMeasures;
  partition.diagnostics = diagnostics;
  return partition;
}

ScoreSignature? _signatureFromJson(Object? json) {
  if (json is! Map) return null;
  final numerator = (json['numerator'] as num?)?.toInt() ?? 4;
  final denominator = (json['denominator'] as num?)?.toInt() ?? 4;
  final display = json['display']?.toString() ?? '';
  return ScoreSignature(
    numerator,
    denominator,
    display.isEmpty ? '$numerator/$denominator' : display,
  );
}

UnitVoiceData _emptyUnit(int index) {
  return UnitVoiceData(
    division: 1,
    raw: '',
    separatorBefore: index == 0 ? 'start' : ':',
    tokens: const [],
    slots: [
      RhythmicSlot(
        tokenIndex: null,
        kind: 'rest',
        start: Frac.zero,
        duration: Frac.one,
        position: '0/1',
      ),
    ],
    events: {
      '0/1': {'code': -1, 'kind': 'silence'},
    },
  );
}

int _divisionOf(Map<String, Map<String, dynamic>?> events) {
  var max = 1;
  for (final key in events.keys) {
    final den =
        int.tryParse(key.split('/').length > 1 ? key.split('/')[1] : '1') ?? 1;
    if (den > max) max = den;
  }
  return max;
}

// ---- Helpers d'affichage ----------------------------------------------------

String defaultSeparatorForSignature(ScoreSignature signature, int boundary) {
  final key = signature.key;
  const groupBoundaries = {
    '4/4': [2],
    '6/4': [3],
    '6/8': [3],
    '9/8': [3, 6],
  };
  return (groupBoundaries[key] ?? const []).contains(boundary) ? '!' : ':';
}

/// Indications de transition automatiques (équivalences après modulation).
Map<String, String> automaticTransitions(Partition partition) {
  final changes =
      <Map<String, dynamic>>[
        for (final item in partition.annotations)
          if (item['type'] == 'modulation')
            {
              ...item,
              'measureIndex': partition.measures.indexWhere(
                (m) => m.id == item['measureId'],
              ),
              'unitIndex': (item['unitIndex'] as num?)?.toInt() ?? 0,
            },
      ]..sort((a, b) {
        final c = (a['measureIndex'] as int).compareTo(
          b['measureIndex'] as int,
        );
        return c != 0
            ? c
            : (a['unitIndex'] as int).compareTo(b['unitIndex'] as int);
      });
  final result = <String, String>{};
  var previousTone = partition.metadata['referenceTone']?.toString() ?? 'C';

  for (var changeIndex = 0; changeIndex < changes.length; changeIndex++) {
    final change = changes[changeIndex];
    final oldOffset = referenceOffset(previousTone);
    final newTone = (change['value'] as Map?)?['referenceTone']?.toString();
    final newOffset = referenceOffset(newTone);
    previousTone = newTone ?? previousTone;
    final next = changeIndex + 1 < changes.length
        ? changes[changeIndex + 1]
        : null;
    for (final voice in partition.voices) {
      var found = false;
      for (
        var measureIndex = 0;
        measureIndex < partition.measures.length;
        measureIndex++
      ) {
        if (measureIndex < (change['measureIndex'] as int) ||
            (next != null && measureIndex > (next['measureIndex'] as int))) {
          continue;
        }
        final measure = partition.measures[measureIndex];
        for (var unitIndex = 0; unitIndex < measure.units.length; unitIndex++) {
          if ((measureIndex == change['measureIndex'] &&
                  unitIndex < (change['unitIndex'] as int)) ||
              (next != null &&
                  measureIndex == (next['measureIndex'] as int) &&
                  unitIndex >= (next['unitIndex'] as int))) {
            continue;
          }
          final data = measure.units[unitIndex].voices[voice.id];
          for (final slot in data?.slots ?? const <RhythmicSlot>[]) {
            if (slot.kind != 'note') continue;
            final token =
                slot.tokenIndex != null &&
                    slot.tokenIndex! < (data?.tokens.length ?? 0)
                ? data!.tokens[slot.tokenIndex!]
                : null;
            if (token == null || token.type != 'note') continue;
            final sourceOctave = token.octave;
            final octaveSuffix = sourceOctave < 0
                ? '_${sourceOctave.abs()}'
                : sourceOctave > 0
                ? '$sourceOctave'
                : '';
            final parsed = parsePitch('${token.label ?? 'd'}$octaveSuffix');
            if (parsed == null) continue;
            final equivalent = newOffset + parsed.chromatic - oldOffset;
            final octave = (equivalent / 12).floor();
            final chromatic = ((equivalent % 12) + 12) % 12;
            final canonical = canonicalPitches
                .where((p) => p.chromatic == chromatic)
                .map((p) => p.label)
                .firstOrNull;
            if (canonical != null) {
              result['${voice.id}:${measure.id}:$unitIndex:${slot.position}'] =
                  '$canonical${octave > 0
                      ? octave
                      : octave < 0
                      ? '_${-octave}'
                      : ''}';
            }
            found = true;
            break;
          }
          if (found) break;
        }
        if (found) break;
      }
      if (found) break;
    }
  }
  return result;
}

/// Graphie de la note seule (label + octave typographique).
String traditionalPitch(Map<String, dynamic> event) => formatPitch(
  event['label']?.toString() ?? 'd',
  (event['octave'] as num?)?.toInt() ?? 0,
);

String noteDisplay(Map<String, dynamic> event) => traditionalPitch(event);
