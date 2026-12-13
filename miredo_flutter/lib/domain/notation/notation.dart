/// Parseur Tonic Sol-fa de MireDo — portage fidèle de `notation.js`.
///
/// `:` sépare les unités natives ; `!` marque les regroupements ; `|`/`||`
/// ferment une mesure ; `.` divise l'unité en deux moitiés ; `,` subdivise
/// une moitié déjà créée ; `-` prolonge la note précédente (y compris à
/// travers `:`, `!` et les barres) ; `[ ]` délimitent un mélisme.
/// Les positions sont des fractions exactes avec un dénominateur commun
/// conservé par unité.
library;

import '../../core/fractions/fraction.dart';
import '../model/events.dart';
import '../model/partition.dart';
import '../pitch/pitch.dart';

final RegExp noteRe = RegExp(r"^([drmfslt](?:i|a|e|o)?)((?:'+|_?\d+)?)");

class NotationToken {
  final String type; // 'note' | 'hold' | 'dot' | 'comma'
  final String written;
  final String? label;
  final int octave;
  final int? code;
  final bool melisma;
  int index = 0;

  NotationToken.note({
    required this.written,
    required this.label,
    required this.octave,
    required this.code,
    required this.melisma,
  }) : type = 'note';

  NotationToken.simple(this.type, this.written)
      : label = null,
        octave = 0,
        code = null,
        melisma = false;
}

class NotationSlot {
  final int? tokenIndex;
  final String kind; // 'note' | 'prolongation' | 'rest'
  Fraction start;
  Fraction duration;
  String position = '0/1';

  NotationSlot(this.tokenIndex, this.kind, this.start, this.duration);
}

class ParsedUnit {
  final int index;
  String raw;
  String separatorBefore;
  final List<NotationToken> tokens;
  final List<NotationSlot> slots;
  final int? tuplet;
  final Map<String, Event> events;

  ParsedUnit({
    required this.index,
    required this.raw,
    required this.separatorBefore,
    required this.tokens,
    required this.slots,
    required this.tuplet,
    required this.events,
  });
}

class ParsedMeasure {
  final List<ParsedUnit> units = [];
  bool leadingColon = false;
  String? endBar;
}

class Diagnostic {
  final String? voiceId;
  final String? severity;
  final String message;
  final String? character;

  const Diagnostic({this.voiceId, this.severity, required this.message, this.character});

  Map<String, dynamic> toJson() => {
        if (voiceId != null) 'voiceId': voiceId,
        if (severity != null) 'severity': severity,
        'message': message,
        if (character != null) 'character': character,
      };
}

class ParsedVoice {
  final List<ParsedMeasure> measures;
  final List<Diagnostic> diagnostics;
  ParsedVoice(this.measures, this.diagnostics);
}

/// Lecture complète d'une source Tonic Sol-fa d'une voix.
ParsedVoice parseVoiceNotation(String source, String voiceId) {
  final measures = <ParsedMeasure>[];
  final diagnostics = <Diagnostic>[];
  var measure = ParsedMeasure();
  var unitSource = StringBuffer();
  var separatorBefore = 'start';
  var separatorPending = false;
  var hasPreviousNote = false;

  void flushUnit([bool force = false]) {
    if (!force && unitSource.toString().trim().isEmpty) return;
    final parsed = parseUnit(unitSource.toString().trim(), diagnostics, voiceId);
    for (final slot in parsed.slots) {
      final token = slot.tokenIndex == null ? null : parsed.tokens[slot.tokenIndex!];
      if (token == null || slot.kind == 'rest') {
        hasPreviousNote = false;
      } else if (token.type == 'note') {
        hasPreviousNote = true;
      } else if (token.type == 'hold' && !hasPreviousNote) {
        diagnostics.add(Diagnostic(
          voiceId: voiceId,
          message:
              'Prolongation « ${token.written} » sans note précédente à prolonger dans « ${unitSource.toString().trim()} ».',
        ));
      }
    }
    measure.units.add(ParsedUnit(
      index: measure.units.length + 1,
      raw: unitSource.toString().trim(),
      separatorBefore: separatorBefore,
      tokens: parsed.tokens,
      slots: parsed.slots,
      tuplet: parsed.tuplet,
      events: parsed.events,
    ));
    unitSource = StringBuffer();
    separatorPending = false;
  }

  void closeMeasure(String bar) {
    if (unitSource.toString().trim().isNotEmpty ||
        separatorPending ||
        (measure.leadingColon && measure.units.isEmpty)) {
      flushUnit(true);
    }
    if (measure.units.isNotEmpty) {
      measure.endBar = bar;
      measures.add(measure);
    }
    measure = ParsedMeasure();
    separatorBefore = 'start';
    separatorPending = false;
  }

  var i = 0;
  while (i < source.length) {
    final char = source[i];
    if (char == '|' && i + 1 < source.length && source[i + 1] == '|') {
      closeMeasure('||');
      i += 2;
      continue;
    }
    if (char == '|') {
      closeMeasure('|');
      i += 1;
      continue;
    }
    if (char == ':' || char == '!') {
      if (measure.units.isEmpty &&
          unitSource.toString().trim().isEmpty &&
          separatorBefore == 'start' &&
          !separatorPending &&
          !measure.leadingColon) {
        measure.leadingColon = true;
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
      (measure.leadingColon && measure.units.isEmpty)) {
    flushUnit(true);
  }
  if (measure.units.isNotEmpty) measures.add(measure);
  return ParsedVoice(measures, diagnostics);
}

class _UnitParseResult {
  final List<NotationToken> tokens;
  final List<NotationSlot> slots;
  final int? tuplet;
  final Map<String, Event> events;
  _UnitParseResult(this.tokens, this.slots, this.tuplet, this.events);
}

_UnitParseResult parseUnit(String raw, List<Diagnostic> diagnostics, String voiceId) {
  final tokens = <NotationToken>[];
  var melisma = false;
  String? pendingTransition;
  for (var i = 0; i < raw.length;) {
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
      tokens.add(NotationToken.simple('dot', char));
      i += 1;
      continue;
    }
    if (char == ',') {
      tokens.add(NotationToken.simple('comma', char));
      i += 1;
      continue;
    }
    if (char == '-' || char == '–') {
      tokens.add(NotationToken.simple('hold', char));
      i += 1;
      continue;
    }
    if (char == '(') {
      final close = raw.indexOf(')', i + 1);
      final marker = close == -1 ? '' : raw.substring(i + 1, close);
      if (marker.isNotEmpty && pitchPattern.hasMatch(marker)) {
        if (pendingTransition != null) {
          diagnostics.add(Diagnostic(
            voiceId: voiceId,
            message:
                'Indication de transition « ($pendingTransition) » sans note écrite à suivre dans « $raw ».',
          ));
        }
        pendingTransition = marker;
        diagnostics.add(Diagnostic(
          voiceId: voiceId,
          severity: 'error',
          message:
              'L’équivalence « ($marker) » doit venir d’un changement de tonalité sur la mesure et l’unité, pas être écrite dans la note.',
        ));
        i = close + 1;
        continue;
      }
      diagnostics.add(Diagnostic(
        voiceId: voiceId,
        character: char,
        message: 'Caractère « ( » non reconnu dans « $raw ».',
      ));
      i += 1;
      continue;
    }
    final match = noteRe.firstMatch(raw.substring(i));
    if (match != null && pitchPattern.hasMatch(match.group(1)!)) {
      final label = match.group(1)!;
      final suffix = match.group(2) ?? '';
      final octave = octaveFromSuffix(suffix);
      final start = i;
      i += match.group(0)!.length;
      tokens.add(NotationToken.note(
        written: raw.substring(start, i),
        label: label,
        octave: octave,
        code: eventCode(label, octave),
        melisma: melisma,
      ));
      if (pendingTransition != null) pendingTransition = null;
      continue;
    }
    diagnostics.add(Diagnostic(
      voiceId: voiceId,
      character: char,
      message: 'Caractère « $char » non reconnu dans « $raw ».',
    ));
    i += 1;
  }
  if (pendingTransition != null) {
    diagnostics.add(Diagnostic(
      voiceId: voiceId,
      message:
          'Indication de transition « ($pendingTransition) » sans note écrite à suivre dans « $raw ».',
    ));
    pendingTransition = null;
  }

  for (var index = 0; index < tokens.length; index++) {
    tokens[index].index = index;
  }
  final result = subdivide(tokens);
  // Dénominateur commun conservé par unité : un triolet garde 0/3.
  var common = 1;
  for (final slot in result.slots) {
    common = Fraction.lcm(common, slot.start.denominator);
    common = Fraction.lcm(common, slot.duration.denominator);
  }
  for (final slot in result.slots) {
    slot.start = slot.start.rescale(common);
    slot.duration = slot.duration.rescale(common);
    slot.position = '${slot.start.numerator}/${slot.start.denominator}';
  }
  final events = <String, Event>{};
  for (final slot in result.slots) {
    final token = slot.tokenIndex == null ? null : result.tokens[slot.tokenIndex!];
    if (token == null || slot.kind == 'rest') {
      events[slot.position] = const Event.silence();
    } else if (token.type == 'hold') {
      events[slot.position] = Event.prolongation(token.written);
    } else {
      events[slot.position] = Event(
        code: token.code!,
        kind: 'note',
        label: token.label,
        octave: token.octave,
        written: token.written,
        melisma: token.melisma ? {'start': true, 'continue': true} : null,
      );
    }
  }
  return _UnitParseResult(result.tokens, result.slots, result.tuplet, events);
}

class _SubdivideResult {
  final List<NotationToken> tokens;
  final List<NotationSlot> slots;
  final int? tuplet;
  _SubdivideResult(this.tokens, this.slots, this.tuplet);
}

_SubdivideResult subdivide(List<NotationToken> tokens) {
  final items = [for (var i = 0; i < tokens.length; i++) {'kind': tokens[i].type, 'tokenIndex': i}];
  final parts = splitBy(items, 'dot');
  final slots = <NotationSlot>[];
  final partCount = parts.length;
  for (var partIndex = 0; partIndex < parts.length; partIndex++) {
    final parentStart = Fraction(partIndex, partCount);
    final parentDuration = Fraction(1, partCount);
    final subparts = splitBy(parts[partIndex], 'comma');
    for (var subpartIndex = 0; subpartIndex < subparts.length; subpartIndex++) {
      final subDuration = Fraction(parentDuration.numerator, parentDuration.denominator * subparts.length);
      final start = parentStart.add(subDuration.multiply(subpartIndex));
      compact(subparts[subpartIndex], start, subDuration, slots);
    }
  }

  final hasComma = items.any((item) => item['kind'] == 'comma');
  int? tuplet;
  if (!hasComma && (partCount == 3 || partCount == 6) && parts.every((part) => part.length == 1)) {
    tuplet = partCount;
  }
  if (!hasComma && partCount == 1 && (items.length == 3 || items.length == 6)) tuplet = items.length;
  if (partCount == 2 && parts.every((part) => splitBy(part, 'comma').length == 3)) tuplet = 6;
  return _SubdivideResult(tokens, slots, tuplet);
}

List<List<Map<String, dynamic>>> splitBy(List<Map<String, dynamic>> items, String kind) {
  final parts = <List<Map<String, dynamic>>>[[]];
  for (final item in items) {
    if (item['kind'] == kind) {
      parts.add([]);
    } else {
      parts.last.add(item);
    }
  }
  return parts;
}

void compact(
    List<Map<String, dynamic>> items, Fraction start, Fraction duration, List<NotationSlot> slots) {
  final sounding = items.where((item) => item['kind'] == 'note' || item['kind'] == 'hold').toList();
  if (sounding.isEmpty) {
    slots.add(NotationSlot(null, 'rest', start, duration));
    return;
  }
  final piece = Fraction(duration.numerator, duration.denominator * sounding.length);
  for (var index = 0; index < sounding.length; index++) {
    final item = sounding[index];
    slots.add(NotationSlot(
      item['tokenIndex'] as int,
      item['kind'] == 'hold' ? 'prolongation' : 'note',
      start.add(piece.multiply(index)),
      piece,
    ));
  }
}

/// Points d'ancrage de reprise : frontières APRÈS l'événement rythmique.
/// Un silence final ne porte pas de reprise ; un silence intérieur délimite
/// bien le début suivant.
List<String> repriseAnchorPositions(Partition partition, String measureId, int unitIndex) {
  final measureIndex = partition.measures.indexWhere((item) => item.id == measureId);
  if (measureIndex < 0) return [];
  final measure = partition.measures[measureIndex];
  if (unitIndex < 0 || unitIndex >= measure.units.length) return [];
  final voiceId = partition.voices.isEmpty ? null : partition.voices.first.id;
  if (voiceId == null) return [];
  final parsedMeasure = parseVoiceNotation(partition.sourceByVoice[voiceId] ?? '', voiceId)
      .measures
      .elementAtOrNull(measureIndex);
  final parsedUnit = parsedMeasure?.units.elementAtOrNull(unitIndex);
  final modelUnit = measure.units.elementAtOrNull(unitIndex)?.voices[voiceId];
  final slots = parsedUnit?.slots ?? modelUnit?.slots ?? <NotationSlot>[];
  final positions = <String>{};
  for (var slotIndex = 0; slotIndex < slots.length; slotIndex++) {
    final slot = slots[slotIndex];
    if (slotIndex == slots.length - 1 && slot.kind == 'rest') continue;
    final end = slot.start.add(slot.duration);
    if (end.numerator <= 0 || end.numerator > end.denominator) continue;
    positions.add('${end.numerator}/${end.denominator}');
  }
  final list = positions.toList();
  list.sort((a, b) {
    final fa = Fraction.parse(a);
    final fb = Fraction.parse(b);
    return fa.compareTo(fb);
  });
  return list;
}

/// Graphie d'affichage d'une note : graphie écrite conservée.
String traditionalPitch(Event event) => formatPitch(event.label ?? 'd', event.octave);

/// Graphie de la note seule ; les équivalences ne sont pas stockées.
String noteDisplay(Event event) => traditionalPitch(event);

/// Équivalences de transition calculées pour le rendu (jamais stockées).
/// Clé : `voiceId:measureId:unitIndex:position` → graphie équivalente.
Map<String, String> automaticTransitions(Partition partition) {
  final changes = [
    for (final item in partition.annotations)
      if (item['type'] == 'modulation')
        {
          ...item,
          'measureIndex': partition.measures.indexWhere((m) => m.id == item['measureId']),
          'unitIndex': ((item['unitIndex'] as num?)?.toInt() ?? 0),
        }
  ].where((item) => item['measureIndex'] >= 0).toList()
    ..sort((a, b) {
      final c = (a['measureIndex'] as int).compareTo(b['measureIndex'] as int);
      if (c != 0) return c;
      return (a['unitIndex'] as int).compareTo(b['unitIndex'] as int);
    });
  final result = <String, String>{};
  var previousTone = (partition.metadata['referenceTone'] as String?) ?? 'C';

  for (var changeIndex = 0; changeIndex < changes.length; changeIndex++) {
    final change = changes[changeIndex];
    final oldOffset = referenceOffset(previousTone);
    final newTone = ((change['value'] as Map?)?['referenceTone']) as String?;
    final newOffset = referenceOffset(newTone);
    if (newTone != null) previousTone = newTone;
    final next = changeIndex + 1 < changes.length ? changes[changeIndex + 1] : null;
    for (final voice in partition.voices) {
      var found = false;
      for (var measureIndex = change['measureIndex'] as int;
          measureIndex < partition.measures.length && !found;
          measureIndex++) {
        if (next != null && measureIndex > next['measureIndex']) break;
        final measure = partition.measures[measureIndex];
        for (var unitIndex = 0; unitIndex < measure.units.length && !found; unitIndex++) {
          if ((measureIndex == change['measureIndex'] && unitIndex < change['unitIndex']) ||
              (next != null && measureIndex == next['measureIndex'] && unitIndex >= next['unitIndex'])) {
            continue;
          }
          final data = measure.units[unitIndex].voices[voice.id];
          for (final slot in data?.slots ?? const <NotationSlot>[]) {
            if (slot.kind != 'note' || slot.tokenIndex == null) continue;
            final token = data!.tokens?.elementAtOrNull(slot.tokenIndex!);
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
            final canonical = pitches.where((p) => p.chromatic == chromatic).firstOrNull?.label;
            if (canonical != null) {
              result['${voice.id}:${measure.id}:$unitIndex:${slot.position}'] = canonical +
                  (octave > 0
                      ? '$octave'
                      : octave < 0
                          ? '_${-octave}'
                          : '');
            }
            found = true;
            break;
          }
          if (found) break;
        }
        if (found) break;
      }
    }
  }
  return result;
}

/// Graphie source d'un événement (label + suffixe d'octave numérique).
String sourcePitch(Event event) {
  final octave = event.octave;
  return '${event.label ?? 'd'}${octave > 0 ? octave : octave < 0 ? '_${octave.abs()}' : ''}';
}

/// Séparateur par défaut selon la signature et la frontière d'unité.
String defaultSeparatorForSignature(dynamic signature, int boundary) {
  final int numerator;
  final int denominator;
  if (signature is Map) {
    numerator = (signature['numerator'] as num?)?.toInt() ?? 4;
    denominator = (signature['denominator'] as num?)?.toInt() ?? 4;
  } else if (signature is num) {
    numerator = signature.toInt();
    denominator = 4;
  } else {
    numerator = 4;
    denominator = 4;
  }
  const groupBoundaries = <String, List<int>>{
    '4/4': [2],
    '6/4': [3],
    '6/8': [3],
    '9/8': [3, 6],
  };
  return (groupBoundaries['$numerator/$denominator'] ?? const []).contains(boundary) ? '!' : ':';
}

String notationBar(String? endBar) =>
    endBar == 'final' ? '||' : (endBar == null || endBar.isEmpty ? '|' : endBar);

/// Notation d'une mesure vide : `:` + séparateurs par défaut + barre.
String emptyMeasureNotation(dynamic signature, [String endBar = '|']) {
  final metric = signature is Map
      ? signature
      : {'numerator': signature is num ? signature.toInt() : 4, 'denominator': 4};
  final count = metric['numerator'] as int;
  final separators = List.generate(
      count - 1 < 0 ? 0 : count - 1, (index) => defaultSeparatorForSignature(metric, index + 1));
  return ':${separators.join()}${notationBar(endBar)}';
}

/// Remplace la notation brute d'une unité dans la source d'une voix.
String replaceUnitSource(String source, int measureIndex, int unitIndex, String? raw) {
  final measures = parseVoiceNotation(source, '').measures;
  while (measures.length <= measureIndex) {
    measures.add(ParsedMeasure());
  }
  final measure = measures[measureIndex];
  while (measure.units.length <= unitIndex) {
    measure.units.add(ParsedUnit(
      index: measure.units.length + 1,
      raw: '',
      separatorBefore: measure.units.isEmpty ? 'start' : ':',
      tokens: [],
      slots: [],
      tuplet: null,
      events: {},
    ));
  }
  measure.units[unitIndex].raw = (raw ?? '').replaceAll(RegExp(r'\s+'), '');
  return serializeVoiceMeasures(measures);
}

/// Remplace le séparateur avant l'unité suivante ; commun à la mesure.
String replaceUnitSeparator(String source, int measureIndex, int unitIndex, String separator) {
  final measures = parseVoiceNotation(source, '').measures;
  if (measureIndex >= measures.length) return source;
  final measure = measures[measureIndex];
  while (measure.units.length <= unitIndex) {
    measure.units.add(ParsedUnit(
      index: measure.units.length + 1,
      raw: '',
      separatorBefore: measure.units.isEmpty ? 'start' : ':',
      tokens: [],
      slots: [],
      tuplet: null,
      events: {},
    ));
  }
  if (unitIndex + 1 >= measure.units.length) {
    measure.units.add(ParsedUnit(
      index: measure.units.length + 2,
      raw: '',
      separatorBefore: separator == '!' ? '!' : ':',
      tokens: [],
      slots: [],
      tuplet: null,
      events: {},
    ));
  } else {
    measure.units[unitIndex + 1].separatorBefore = separator == '!' ? '!' : ':';
  }
  return serializeVoiceMeasures(measures);
}

String serializeVoiceMeasures(List<ParsedMeasure> measures) {
  return measures.map((measure) {
    final body = StringBuffer();
    for (var index = 0; index < measure.units.length; index++) {
      final unit = measure.units[index];
      final separator =
          index + 1 < measure.units.length ? (measure.units[index + 1].separatorBefore == '!' ? '!' : ':') : '';
      body.write('${unit.raw ?? ''}$separator');
    }
    final emptyFirstUnit = measure.units.isNotEmpty && measure.units.first.raw == '';
    // Une mesure ouvre sur son marqueur de début : ':' conservé pour une
    // reprise de système (anacrouse) ou une première cellule vide, sinon la
    // barre d'ouverture '|' est rétablie pour un aller-retour fidèle.
    return '${measure.leadingColon || emptyFirstUnit ? ':' : '|'}${body.toString()}${notationBar(measure.endBar)}';
  }).join('');
}

ParsedUnit emptyUnit(int index) {
  return ParsedUnit(
    index: index,
    raw: '',
    separatorBefore: index != 0 ? ':' : 'start',
    tokens: [],
    slots: [NotationSlot(null, 'rest', Fraction(0), Fraction(1))],
    tuplet: null,
    events: {'0/1': const Event.silence()},
  );
}
