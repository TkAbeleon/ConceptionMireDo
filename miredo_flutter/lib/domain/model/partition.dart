/// Modèle de partition MireDo — portage de `model.js`.
///
/// Règle des paroles : une entrée par cellule (mesure + unité), position
/// `0/1` ; les couplets sont indépendants de la musique ; `secondPassText`
/// porte la variante du second passage d'un D.C. Les indications de reprise
/// sont communes à toute la partition, jamais répétées par voix.
library;

import 'dart:math' show Random, max;

import 'dart:math' show Random, max;

import '../../core/fractions/fraction.dart';
import '../lyrics/lyrics_layout.dart';
import '../notation/notation.dart';
import '../pitch/pitch.dart';
import 'events.dart';

final Random _uuidRandom = Random();

String miredoUuid() {
  String block(int n) =>
      List.generate(n, (_) => _uuidRandom.nextInt(16).toRadixString(16)).join();
  final v = block(16);
  return '${block(8)}-${v.substring(0, 4)}-4${v.substring(4, 7)}'
      '-a${v.substring(8, 11)}-${block(12)}';
}

class Voice {
  String id;
  String name;
  Map<String, dynamic>? referencePortee;
  Map<String, dynamic>? extra;

  Voice({required this.id, required this.name, this.referencePortee, this.extra});

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'referencePortee': referencePortee ?? {'mode': 'numeric', 'value': 0},
        ...?extra,
      };

  static Voice fromJson(Map<String, dynamic> json) {
    final extra = <String, dynamic>{
      for (final entry in json.entries)
        if (!['id', 'name', 'referencePortee'].contains(entry.key)) entry.key: entry.value,
    };
    return Voice(
      id: json['id'] as String,
      name: json['name'] as String? ?? json['id'] as String,
      referencePortee: json['referencePortee'] is Map
          ? Map<String, dynamic>.from(json['referencePortee'] as Map)
          : null,
      extra: extra.isEmpty ? null : extra,
    );
  }
}

/// Données d'une voix dans une unité : division et événements par position
/// exacte `"n/d"`. Le parseur peut aussi attacher la source brute, les
/// tokens et les slots (comme le modèle JS).
class VoiceData {
  int division;
  Map<String, Event?> events;
  String? raw;
  int? index;
  String? separatorBefore;
  List<NotationToken>? tokens;
  List<NotationSlot>? slots;
  int? tuplet;
  Map<String, dynamic>? extra;

  VoiceData({
    required this.division,
    required this.events,
    this.raw,
    this.index,
    this.separatorBefore,
    this.tokens,
    this.slots,
    this.tuplet,
    this.extra,
  });

  factory VoiceData.fromParsed(ParsedUnit unit) {
    return VoiceData(
      division: _divisionFromEvents(unit.events),
      events: Map<String, Event?>.from(unit.events),
      raw: unit.raw,
      index: unit.index,
      separatorBefore: unit.separatorBefore,
      tokens: unit.tokens,
      slots: unit.slots,
      tuplet: unit.tuplet,
    );
  }

  static int _divisionFromEvents(Map<String, Event?> events) {
    var maxDen = 1;
    for (final key in events.keys) {
      final d = int.tryParse(key.split('/').length > 1 ? key.split('/')[1] : '1') ?? 1;
      if (d > maxDen) maxDen = d;
    }
    return maxDen;
  }
}

class Unit {
  int index;
  String separatorBefore;
  bool phraseBarBefore;
  Map<String, VoiceData> voices;
  Map<String, dynamic>? extra;

  Unit({
    required this.index,
    required this.separatorBefore,
    this.phraseBarBefore = false,
    required this.voices,
    this.extra,
  });
}

class Measure {
  String? id;
  int index;
  bool isPickup;
  String? pickupPosition;
  Map<String, dynamic> signature;
  bool leadingColon;
  bool syntheticLeadingColon;
  Map<String, bool> syntheticLeadingColonByVoice;
  String endBar;
  List<Unit> units;
  Map<String, dynamic>? extra;

  Measure({
    required this.index,
    this.id,
    this.isPickup = false,
    this.pickupPosition,
    required this.signature,
    this.leadingColon = false,
    this.syntheticLeadingColon = false,
    Map<String, bool>? syntheticLeadingColonByVoice,
    this.endBar = '|',
    required this.units,
    this.extra,
  }) : syntheticLeadingColonByVoice = syntheticLeadingColonByVoice ?? {};

  int get numerator => (signature['numerator'] as num?)?.toInt() ?? 4;
  int get denominator => (signature['denominator'] as num?)?.toInt() ?? 4;
}

class LyricEntry {
  int measure;
  int unit;
  String position;
  String text;
  String? secondPassText;
  bool hasSecondPassText;

  LyricEntry({
    required this.measure,
    required this.unit,
    this.position = '0/1',
    required this.text,
    this.secondPassText,
    bool? hasSecondPass,
  }) : hasSecondPassText = hasSecondPass ?? secondPassText != null;

  Map<String, dynamic> toJson() => {
        'measure': measure,
        'unit': unit,
        'position': position,
        'text': text,
        if (hasSecondPassText) 'secondPassText': secondPassText ?? '',
      };
}

class Couplet {
  int id;
  String voice;
  List<LyricEntry> entries;
  Couplet({required this.id, required this.voice, required this.entries});
}

class Lyrics {
  String mode;
  List<Couplet> couplets;
  dynamic shared;
  List<Map<String, dynamic>> layouts;
  Lyrics({
    required this.mode,
    required this.couplets,
    this.shared,
    List<Map<String, dynamic>>? layouts,
  }) : layouts = layouts ?? [];
}

class Partition {
  String id;
  String title;
  Map<String, dynamic> metadata;
  List<Voice> voices;
  Map<String, String> sourceByVoice;
  List<Measure> measures;
  Lyrics lyrics;
  List<Map<String, dynamic>> annotations;
  Map<String, dynamic> layout;
  List<Diagnostic> diagnostics;

  Partition({
    required this.id,
    required this.title,
    required this.metadata,
    required this.voices,
    required this.sourceByVoice,
    required this.measures,
    required this.lyrics,
    required this.annotations,
    required this.layout,
    List<Diagnostic>? diagnostics,
  }) : diagnostics = diagnostics ?? [];

  Voice? voiceById(String id) => voices.where((v) => v.id == id).firstOrNull;
}

final List<Voice> defaultVoices = [
  Voice(id: 'soprano', name: 'Soprano', referencePortee: {'mode': 'numeric', 'value': 0}),
  Voice(id: 'alto', name: 'Alto', referencePortee: {'mode': 'numeric', 'value': 0}),
  Voice(id: 'tenor', name: 'Ténor', referencePortee: {'mode': 'numeric', 'value': -1}),
  Voice(id: 'bass', name: 'Basse', referencePortee: {'mode': 'numeric', 'value': -1}),
];

Partition createPartition() {
  final voices = [
    for (final v in defaultVoices)
      Voice(id: v.id, name: v.name, referencePortee: Map<String, dynamic>.from(v.referencePortee!))
  ];
  final partition = Partition(
    id: miredoUuid(),
    title: 'Nouvelle partition',
    metadata: {'referenceTone': 'C', 'timeSignature': {'numerator': 4, 'denominator': 4}},
    voices: voices,
    sourceByVoice: {for (final v in voices) v.id: '|d:d!d:d|'},
    measures: [],
    lyrics: Lyrics(mode: 'under_notes', couplets: [
      Couplet(id: 1, voice: 'soprano', entries: []),
    ], shared: null, layouts: []),
    annotations: [],
    layout: {
      'barline': {
        'style': 'single',
        'start': '|',
        'end': '|',
        'showBracket': true,
        'showModulation': true,
        'showPhraseBars': true,
      },
    },
  );
  partition.measures.add(createMeasure(1, 4, 4, partition.voices));
  return partition;
}

Measure createMeasure(int index, int numerator, int denominator, List<Voice> voices) {
  final units = List.generate(numerator, (unitIndex) {
    return Unit(
      index: unitIndex,
      separatorBefore: unitIndex == 0 ? 'start' : ':',
      voices: {for (final v in voices) v.id: VoiceData(division: 1, events: {'0/1': null})},
    );
  });
  return Measure(
    id: miredoUuid(),
    index: index,
    signature: {
      'numerator': numerator,
      'denominator': denominator,
      'display': '$numerator/$denominator',
    },
    units: units,
  );
}

void setDivision(Partition partition, int measureIndex, int unitIndex, String voiceId, dynamic division) {
  final voiceData = partition.measures
      .elementAtOrNull(measureIndex)
      ?.units
      .elementAtOrNull(unitIndex)
      ?.voices[voiceId];
  if (voiceData == null) return;
  final next = ((division is num ? division.toInt() : int.tryParse('$division') ?? 1) < 1)
      ? 1
      : (division is num ? division.toInt() : int.tryParse('$division') ?? 1);
  final bounded = next > 128 ? 128 : next;
  final old = voiceData.events;
  final events = <String, Event?>{};
  for (var position = 0; position < bounded; position++) {
    final key = '$position/$bounded';
    final mapped = position * voiceData.division / bounded;
    events[key] = mapped == mapped.truncateToDouble()
        ? (old['${mapped.toInt()}/${voiceData.division}'] ?? null)
        : null;
  }
  voiceData.division = bounded;
  voiceData.events = events;
}

void setEvent(
    Partition partition, int measureIndex, int unitIndex, String voiceId, String position, dynamic draft) {
  final eventMap = partition.measures
      .elementAtOrNull(measureIndex)
      ?.units
      .elementAtOrNull(unitIndex)
      ?.voices[voiceId]
      ?.events;
  if (eventMap == null) return;
  final kind = draft is Map ? draft['kind'] : draft;
  if (kind == 'clear') {
    eventMap[position] = null;
  } else if (kind == 'rest') {
    eventMap[position] = const Event.silence();
  } else if (kind == 'tie') {
    eventMap[position] = const Event.prolongation();
  } else {
    final existing = eventMap[position];
    final label = draft is Map ? (draft['label'] as String? ?? 'd') : 'd';
    final octave = draft is Map ? ((draft['octave'] as num?)?.toInt() ?? 0) : 0;
    eventMap[position] = Event(
      code: eventCode(label, octave),
      kind: 'note',
      label: label,
      octave: octave,
      melisma: existing?.melisma,
    );
  }
}

Event? eventAt(Partition partition, Map<String, dynamic>? selection) {
  if (selection == null) return null;
  return partition.measures
      .elementAtOrNull(selection['measureIndex'] as int)
      ?.units
      .elementAtOrNull(selection['unitIndex'] as int)
      ?.voices[selection['voiceId'] as String]
      ?.events[selection['position'] as String];
}

void setMelisma(Partition partition, Map<String, dynamic>? selection, bool enabled) {
  final event = eventAt(partition, selection);
  if (event == null || !event.isNote) return;
  final target = partition.measures
      .elementAtOrNull(selection!['measureIndex'] as int)!
      .units
      .elementAtOrNull(selection['unitIndex'] as int)!
      .voices[selection['voiceId'] as String]!
      .events;
  target[selection['position'] as String] =
      event.copyWith(melisma: enabled ? {'start': false, 'continue': true} : null);
}

// ---- Paroles : texte aligné dans la cellule de chaque unité ----------------

void setLyric(Partition partition, Map<String, dynamic>? selection, String? text,
    [int coupletId = 1, int pass = 1]) {
  if (selection == null) return;
  final voiceId = selection['voiceId'] as String;
  Couplet? couplet = partition.lyrics.couplets
      .where((item) => item.id == coupletId && item.voice == voiceId)
      .firstOrNull;
  if (couplet == null) {
    couplet = Couplet(id: coupletId, voice: voiceId, entries: []);
    partition.lyrics.couplets.add(couplet);
  }
  final measure = (selection['measureIndex'] as int) + 1;
  final unit = (selection['unitIndex'] as int) + 1;
  LyricEntry? entry =
      couplet.entries.where((item) => item.measure == measure && item.unit == unit).firstOrNull;
  if (entry == null) {
    entry = LyricEntry(measure: measure, unit: unit, text: '');
    couplet.entries.add(entry);
  }
  final value = (text ?? '').trim();
  if (pass == 2) {
    entry.secondPassText = value;
    entry.hasSecondPassText = true;
  } else {
    entry.text = value;
  }
  if (entry.text.isEmpty && !entry.hasSecondPassText) {
    couplet.entries.remove(entry);
  } else if (entry.text.isEmpty && entry.hasSecondPassText && (entry.secondPassText ?? '').isEmpty) {
    couplet.entries.remove(entry);
  }
}

String lyricAt(Partition partition, Map<String, dynamic>? selection, [int coupletId = 1, int pass = 1]) {
  if (selection == null) return '';
  final voiceId = selection['voiceId'] as String;
  final entry = partition.lyrics.couplets
      .where((item) => item.id == coupletId && item.voice == voiceId)
      .firstOrNull
      ?.entries
      .where((item) =>
          item.measure == (selection['measureIndex'] as int) + 1 &&
          item.unit == (selection['unitIndex'] as int) + 1)
      .firstOrNull;
  if (entry == null) return '';
  if (pass == 2 && entry.hasSecondPassText) return entry.secondPassText ?? '';
  return entry.text;
}

int addCouplet(Partition partition) {
  var maxId = 0;
  for (final item in partition.lyrics.couplets) {
    if (item.id > maxId) maxId = item.id;
  }
  final id = maxId + 1;
  for (final voice in partition.voices) {
    partition.lyrics.couplets.add(Couplet(id: id, voice: voice.id, entries: []));
  }
  return id;
}

bool removeCouplet(Partition partition, int id) {
  final ids = partition.lyrics.couplets.map((item) => item.id).toSet();
  if (ids.length <= 1) return false;
  partition.lyrics.couplets.removeWhere((item) => item.id == id);
  return true;
}

void addMeasure(Partition partition, int numerator, int denominator) {
  partition.measures
      .add(createMeasure(partition.measures.length + 1, numerator, denominator, partition.voices));
}

void removeMeasure(Partition partition, int index) {
  if (partition.measures.length <= 1) return;
  final removedMeasureId = partition.measures.elementAtOrNull(index)?.id;
  partition.measures.removeAt(index);
  for (var i = 0; i < partition.measures.length; i++) {
    partition.measures[i].index = i + 1;
  }
  partition.annotations.removeWhere((item) => item['measureId'] == removedMeasureId);
  // Les paroles restent rattachées à leur cellule : les cellules suivantes
  // remontent d'une mesure, sans dupliquer la musique.
  for (final couplet in partition.lyrics.couplets) {
    couplet.entries.removeWhere((item) => item.measure == index + 1);
    couplet.entries = [
      for (final item in couplet.entries)
        if (item.measure > index + 1)
          LyricEntry(
              measure: item.measure - 1,
              unit: item.unit,
              position: item.position,
              text: item.text,
              secondPassText: item.secondPassText,
              hasSecondPass: item.hasSecondPassText)
        else
          item
    ];
  }
}

Fraction? parsePickupPosition(dynamic value) {
  final raw = ('${value ?? ''}').trim().replaceAll(',', '.');
  var numerator = 0;
  var denominator = 1;
  final slash = RegExp(r'^\d+\s*/\s*\d+$');
  if (slash.hasMatch(raw)) {
    final parts = raw.split('/');
    numerator = int.tryParse(parts[0].trim()) ?? 0;
    denominator = int.tryParse(parts[1].trim()) ?? 0;
  } else if (RegExp(r'^\d+(?:\.\d+)?$').hasMatch(raw) && raw.isNotEmpty) {
    final decimals = raw.contains('.') ? raw.split('.')[1].length : 0;
    denominator = 1;
    for (var i = 0; i < decimals; i++) {
      denominator *= 10;
    }
    numerator = ((double.parse(raw)) * denominator).round();
  } else {
    return null;
  }
  if (denominator <= 0) return null;
  return Fraction(numerator, denominator);
}

double pickupPositionValue(Measure? measure) {
  if (measure == null || !measure.isPickup) return 0;
  final parsed = parsePickupPosition(measure.pickupPosition);
  if (parsed != null) return parsed.value;
  final units = measure.units.length;
  return (measure.numerator - units) > 0 ? (measure.numerator - units).toDouble() : 0;
}

bool setPickup(Partition partition, bool enabled, [dynamic position]) {
  final first = partition.measures.firstOrNull;
  if (first == null) return false;
  if (!enabled) {
    first.isPickup = false;
    first.pickupPosition = null;
    return true;
  }
  final numerator = first.signature['numerator'] as int? ?? 4;
  final fallback = first.pickupPosition ?? '${(numerator - 0.5) > 0 ? numerator - 0.5 : 0}';
  final parsed = parsePickupPosition(
      position == null || '$position'.trim().isEmpty ? fallback : position);
  if (parsed == null) return false;
  final value = parsed.value;
  if (!(value > 0 && value < numerator)) return false;
  first.isPickup = true;
  first.pickupPosition = '${parsed.numerator}/${parsed.denominator}';
  return true;
}

void setVoiceProperties(Partition partition, String voiceId, Map<String, dynamic> properties) {
  final voice = partition.voices.where((item) => item.id == voiceId).firstOrNull;
  if (voice == null) return;
  final name = properties['name'];
  if (name is String && name.trim().isNotEmpty) voice.name = name.trim();
  final ref = properties['referencePortee'];
  final refInt = ref is num ? ref.toInt() : int.tryParse('$ref');
  if (refInt != null) {
    voice.referencePortee = {'mode': 'numeric', 'value': refInt};
  }
}

void setLyricPresentation(Partition partition, String mode) {
  const allowed = {'under_notes', 'under_notes_and_below', 'all_under_and_below'};
  partition.lyrics.mode = allowed.contains(mode) ? mode : 'under_notes';
}

void setNotationDisposition(Partition partition, String disposition) {
  partition.layout['notationDisposition'] = disposition == 'linear' ? 'linear' : 'default';
}

void addInformation(
    Partition partition, String type, int measureIndex, int unitIndex, String value) {
  final measure = partition.measures.elementAtOrNull(measureIndex);
  if (measure == null || value.trim().isEmpty) return;
  final normalizedValue = value.trim();
  const allowed = {'dynamic', 'tempo', 'articulation', 'chordSymbol', 'romanDegree', 'rehearsalMark'};
  if (!allowed.contains(type)) return;
  partition.annotations.removeWhere((item) =>
      item['family'] == 'information' &&
      item['measureId'] == measure.id &&
      ((item['unitIndex'] as num?)?.toInt() ?? 0) == unitIndex &&
      (item['type'] == type ||
          (item['value'] is Map && (item['value'] as Map)['type'] == type)));
  if (type == 'tempo') {
    final bpm = int.tryParse(RegExp(r'\d+').firstMatch(normalizedValue)?.group(0) ?? '');
    if (bpm != null && bpm > 0) {
      partition.annotations.add({
        'type': 'tempo',
        'measureId': measure.id,
        'unitIndex': unitIndex,
        'position': '0/1',
        'scope': 'unit',
        'value': {'bpm': bpm},
        'interpretation': {'bpm': bpm},
      });
    }
  }
  partition.annotations.add({
    'type': 'information',
    'category': 'information',
    'family': type,
    'measureId': measure.id,
    'unitIndex': unitIndex,
    'position': '0/1',
    'scope': 'unit',
    'value': {'type': type, 'text': normalizedValue},
  });
}

void addVoice(Partition partition) {
  final number = partition.voices.length + 1;
  final voice = Voice(
    id: 'voice-${miredoUuid().substring(0, 8)}',
    name: 'Voix $number',
    referencePortee: {'mode': 'numeric', 'value': 0},
  );
  partition.voices.add(voice);
  partition.sourceByVoice[voice.id] = partition.measures
      .map((measure) => emptyMeasureNotation(
          measure.signature.isNotEmpty ? measure.signature : {'numerator': 4, 'denominator': 4},
          measure.endBar))
      .join();
  for (final measure in partition.measures) {
    measure.syntheticLeadingColonByVoice[voice.id] = true;
    for (final unit in measure.units) {
      unit.voices[voice.id] = VoiceData(division: 1, events: {'0/1': null});
    }
  }
}

void removeVoice(Partition partition, String voiceId) {
  if (partition.voices.length <= 1) return;
  partition.voices.removeWhere((voice) => voice.id == voiceId);
  partition.sourceByVoice.remove(voiceId);
  for (final measure in partition.measures) {
    for (final unit in measure.units) {
      unit.voices.remove(voiceId);
    }
  }
  partition.lyrics.couplets.removeWhere((couplet) => couplet.voice == voiceId);
}

bool hasMeasureContent(Partition partition, int measureIndex) {
  final measure = partition.measures.elementAtOrNull(measureIndex);
  final hasEvents = measure?.units.any((unit) => unit.voices.values
      .any((voice) => voice.events.values.any((event) => event != null))) ?? false;
  final hasLyrics = partition.lyrics.couplets
      .any((couplet) => couplet.entries.any((entry) => entry.measure == measureIndex + 1));
  return hasEvents || hasLyrics;
}

bool hasVoiceContent(Partition partition, String voiceId) {
  final hasNotes = partition.measures.any((measure) => measure.units.any((unit) =>
      unit.voices[voiceId]?.events.values.any((event) => event != null) == true));
  final hasLyrics = partition.lyrics.couplets
      .any((couplet) => couplet.voice == voiceId && couplet.entries.isNotEmpty);
  return hasNotes || hasLyrics;
}

void addModulation(Partition partition, String measureId, int unitIndex, String tone) {
  final normalized = normalizeReferenceTone(tone);
  final normalizedUnitIndex = unitIndex < 0 ? 0 : unitIndex;
  partition.annotations.removeWhere((item) =>
      item['type'] == 'modulation' &&
      item['measureId'] == measureId &&
      ((item['unitIndex'] as num?)?.toInt() ?? 0) == normalizedUnitIndex);
  if (normalized == null) return;
  // Un retour à la tonalité d'origine est un changement légitime : il reste
  // enregistré.
  partition.annotations.add({
    'type': 'modulation',
    'measureId': measureId,
    'unitIndex': normalizedUnitIndex,
    'position': '0/1',
    'scope': normalizedUnitIndex == 0 ? 'measure' : 'unit',
    'value': {'referenceTone': normalized},
  });
}

String? modulationAt(Partition partition, String measureId, [int? unitIndex]) {
  final item = partition.annotations.firstWhere(
    (item) =>
        item['type'] == 'modulation' &&
        item['measureId'] == measureId &&
        (unitIndex == null || ((item['unitIndex'] as num?)?.toInt() ?? 0) == unitIndex),
    orElse: () => <String, dynamic>{},
  );
  if (item.isEmpty) return null;
  return (item['value'] as Map?)?['referenceTone'] as String?;
}

// ---- Indications de reprise : D.C., S_x (Segno) et D.S._x (Dal Segno) ----

const List<String> repriseTypes = ['daCapo', 'segno', 'dalSegno'];

bool isRepriseType(String? type) => repriseTypes.contains(type);

String repriseLabel(Map<String, dynamic> item) {
  if (item['type'] == 'daCapo') return 'D.C.';
  if (item['type'] == 'segno') return 'S_${item['number']}';
  if (item['type'] == 'dalSegno') return 'D.S._${item['number']}';
  return '';
}

String _nextRepriseId(Partition partition, String type) {
  final used = partition.annotations.map((item) => item['id']).toSet();
  var index = 1;
  while (used.contains('$type-$index')) {
    index += 1;
  }
  return '$type-$index';
}

bool _isPositiveInteger(dynamic value) {
  if (value == null || value == '') return false;
  final n = value is num ? value : num.tryParse('$value');
  if (n == null) return false;
  return n >= 1 && n == n.truncate();
}

({bool ok, String? error, Map<String, dynamic>? anchor}) checkAnchor(
    Partition partition, String measureId, dynamic unitIndex, String position) {
  final measure = partition.measures.where((item) => item.id == measureId).firstOrNull;
  final index = unitIndex is num ? unitIndex.toInt() : int.tryParse('$unitIndex') ?? -1;
  final match = RegExp(r'^(\d+)/(\d+)$').firstMatch('$position');
  if (measure == null ||
      index < 0 ||
      index >= measure.units.length ||
      match == null) {
    return (ok: false, error: 'position-invalid', anchor: null);
  }
  final numerator = int.parse(match.group(1)!);
  final denominator = int.parse(match.group(2)!);
  final isUnitEnd = numerator == denominator;
  if (denominator <= 0 ||
      numerator < 0 ||
      numerator > denominator ||
      (isUnitEnd && !(denominator == 1 && numerator == 1))) {
    return (ok: false, error: 'position-invalid', anchor: null);
  }

  // L'indication ne peut être placée dans la partie théorique masquée par la
  // levée ni après la fin raccourcie de la dernière mesure.
  final pickupMeasure = partition.measures.firstOrNull;
  if (pickupMeasure != null && pickupMeasure.isPickup && partition.measures.length > 1) {
    final pickupAt = pickupPositionValue(pickupMeasure);
    final pickupUnitOffset = (pickupMeasure.signature['numerator'] as int? ?? 4) - pickupMeasure.units.length;
    final sourcePosition = (identical(measure, pickupMeasure) ? pickupUnitOffset : 0) +
        index +
        numerator / denominator;
    if (identical(measure, pickupMeasure) && sourcePosition < pickupAt - 1e-9) {
      return (ok: false, error: 'position-invalid', anchor: null);
    }
    if (identical(measure, partition.measures.last) && sourcePosition > pickupAt + 1e-9) {
      return (ok: false, error: 'position-invalid', anchor: null);
    }
  }
  return (
    ok: true,
    error: null,
    anchor: {
      'measureId': measureId,
      'unitIndex': index,
      'position': isUnitEnd ? '1/1' : '$numerator/$denominator',
    }
  );
}

void linkSegnos(Partition partition) {
  final segnos = <int, String?>{};
  for (final item in partition.annotations) {
    if (item['type'] != 'segno' || !_isPositiveInteger(item['number'])) continue;
    final key = (item['number'] as num).toInt();
    segnos[key] = segnos.containsKey(key) ? null : item['id'] as String?;
  }
  for (final item in partition.annotations) {
    if (item['type'] != 'dalSegno') continue;
    item['segnoId'] = _isPositiveInteger(item['number'])
        ? (segnos[(item['number'] as num).toInt()] ?? null)
        : null;
  }
}

({bool ok, String? error, String? id}) addReprise(
    Partition partition, Map<String, dynamic> params) {
  final type = params['type'] as String?;
  if (!isRepriseType(type)) return (ok: false, error: 'type-invalid', id: null);
  final checked = checkAnchor(partition, params['measureId'] as String,
      params['unitIndex'], params['position'] ?? '0/1');
  if (!checked.ok) return (ok: false, error: checked.error, id: null);
  final item = <String, dynamic>{
    'id': _nextRepriseId(partition, type!),
    'type': type,
    ...checked.anchor!,
    'scope': 'position',
  };
  if (type != 'daCapo') {
    if (!_isPositiveInteger(params['number'])) {
      return (ok: false, error: 'number-invalid', id: null);
    }
    item['number'] = (params['number'] as num).toInt();
    if (type == 'segno' &&
        partition.annotations.any((other) =>
            other['type'] == 'segno' && other['number'] == item['number'])) {
      return (ok: false, error: 'duplicate-segno', id: null);
    }
  }
  if (type == 'daCapo') {
    partition.annotations.removeWhere((other) => other['type'] == 'daCapo');
  }
  partition.annotations.add(item);
  linkSegnos(partition);
  return (ok: true, error: null, id: item['id'] as String);
}

({bool ok, String? error, String? id}) updateReprise(
    Partition partition, String id, Map<String, dynamic> patch) {
  final item = partition.annotations
      .where((entry) => entry['id'] == id && isRepriseType(entry['type'] as String?))
      .firstOrNull;
  if (item == null) return (ok: false, error: 'not-found', id: null);
  final checked = checkAnchor(
    partition,
    (patch['measureId'] ?? item['measureId']) as String,
    patch['unitIndex'] ?? item['unitIndex'],
    patch['position'] ?? item['position'] ?? '0/1',
  );
  if (!checked.ok) return (ok: false, error: checked.error, id: null);
  var number = item['number'];
  if (item['type'] != 'daCapo' && patch.containsKey('number')) {
    if (!_isPositiveInteger(patch['number'])) {
      return (ok: false, error: 'number-invalid', id: null);
    }
    number = (patch['number'] as num).toInt();
    if (partition.annotations.any((other) =>
        !identical(other, item) &&
        other['type'] == 'segno' &&
        other['number'] == number)) {
      return (ok: false, error: 'duplicate-segno', id: null);
    }
  }
  item.addAll(checked.anchor!);
  if (item['type'] != 'daCapo') item['number'] = number;
  linkSegnos(partition);
  return (ok: true, error: null, id: id);
}

bool removeReprise(Partition partition, String id) {
  final before = partition.annotations.length;
  partition.annotations.removeWhere((item) => item['id'] == id && isRepriseType(item['type'] as String?));
  linkSegnos(partition);
  return partition.annotations.length != before;
}

List<Map<String, dynamic>> listReprises(Partition partition) {
  double order(Map<String, dynamic> item) {
    final measureIndex = partition.measures.indexWhere((m) => m.id == item['measureId']);
    final parts = '${item['position'] ?? '0/1'}'.split('/');
    final n = double.tryParse(parts[0]) ?? 0;
    final d = parts.length > 1 ? double.tryParse(parts[1]) ?? 1 : 1;
    return measureIndex * 1e6 + ((item['unitIndex'] as num?)?.toInt() ?? 0) * 1e3 + (d != 0 ? n / d : 0);
  }

  final items = partition.annotations
      .where((item) => isRepriseType(item['type'] as String?))
      .toList()
    ..sort((a, b) => order(a).compareTo(order(b)));
  return items;
}

Map<String, dynamic>? repriseById(Partition partition, String id) {
  return partition.annotations
      .where((item) => item['id'] == id && isRepriseType(item['type'] as String?))
      .firstOrNull;
}

bool setDaCapo(Partition partition, String measureId, int unitIndex, [String position = '0/1']) {
  final checked = checkAnchor(partition, measureId, unitIndex, position);
  if (!checked.ok) return false;
  return addReprise(partition, {
    'type': 'daCapo',
    ...checked.anchor!,
  }).ok;
}

bool removeDaCapo(Partition partition) {
  final before = partition.annotations.length;
  partition.annotations.removeWhere((item) => item['type'] == 'daCapo');
  return partition.annotations.length != before;
}

Map<String, dynamic>? daCapoAt(Partition partition) {
  return partition.annotations.where((item) => item['type'] == 'daCapo').firstOrNull;
}

int measureDisplayNumber(Partition partition, int arrayIndex) {
  final hasAnacrusis = partition.measures.firstOrNull?.isPickup == true;
  return hasAnacrusis ? arrayIndex : arrayIndex + 1;
}

int unitDisplayNumber(Measure? measure, int unitIndex) {
  final pickupOffset = measure != null && measure.isPickup
      ? ((measure.signature['numerator'] as int? ?? 4) - measure.units.length)
      : 0;
  return pickupOffset + unitIndex + 1;
}

// ---- Reconstruction du modèle commun depuis les sources par voix ----------

Partition rebuildPartitionFromNotation(Partition partition) {
  final previousMeasures = partition.measures;
  final parsedVoices = <String, List<ParsedMeasure>>{};
  final diagnostics = <Diagnostic>[];
  for (final voice in partition.voices) {
    final parsed = parseVoiceNotation(partition.sourceByVoice[voice.id] ?? '', voice.id);
    parsedVoices[voice.id] = parsed.measures;
    diagnostics.addAll(parsed.diagnostics);
  }
  final measureCount = [1, ...parsedVoices.values.map((items) => items.length)].reduce((a, b) => a > b ? a : b);
  int displayMeasureNumber(int measureIndex) =>
      previousMeasures.firstOrNull?.isPickup == true ? measureIndex : measureIndex + 1;
  final priorPickup =
      previousMeasures.firstOrNull?.isPickup == true ? previousMeasures.firstOrNull : null;
  final pickupNumerator = priorPickup?.signature['numerator'] as int? ??
      (partition.metadata['timeSignature']?['numerator'] as int? ?? 4);
  final pickupRaw = priorPickup?.pickupPosition ??
      '${pickupNumerator - (priorPickup?.units.length ?? 1)}';
  final pickupPosition = priorPickup != null
      ? (RegExp(r'^\d+\s*/\s*\d+$').hasMatch(pickupRaw.trim())
          ? Fraction.parse(pickupRaw.trim()).value
          : double.tryParse(pickupRaw) ?? 0)
      : 0.0;

  for (var measureIndex = 0; measureIndex < measureCount; measureIndex++) {
    final prior = previousMeasures.elementAtOrNull(measureIndex);
    final signature = prior?.signature ??
        (partition.metadata['timeSignature'] as Map<String, dynamic>?) ??
        {'numerator': 4, 'denominator': 4};
    final expectedUnits = (signature['numerator'] as num?)?.toInt() ?? 4;
    final isPickupFirst = priorPickup != null && measureIndex == 0;
    final isPickupFinal = priorPickup != null && measureCount > 1 && measureIndex == measureCount - 1;
    final minimumUnits = isPickupFirst
        ? (expectedUnits - pickupPosition).ceil().clamp(1, 1 << 31)
        : isPickupFinal
            ? pickupPosition.ceil().clamp(1, 1 << 31)
            : expectedUnits;
    final counts = [
      for (final voice in partition.voices)
        {'voice': voice, 'units': parsedVoices[voice.id]?.elementAtOrNull(measureIndex)?.units.length ?? 0}
    ];
    // La première mesure peut conserver plus d'unités que le strict suffixe
    // requis : elles sont alignées à droite. La dernière peut aussi conserver
    // des unités au-delà de la coupure, ignorées au rendu et à la lecture.
    final countsDiffer = counts.map((item) => item['units']).toSet().length > 1;
    bool isValidCount(int count) => (isPickupFirst || isPickupFinal)
        ? count >= minimumUnits && count <= expectedUnits
        : count == expectedUnits;
    final mismatches = counts.where((item) => !isValidCount(item['units'] as int) || countsDiffer).toList();
    final sameCount = mismatches.map((item) => item['units']).toSet().length <= 1;
    final entries = sameCount && mismatches.length == counts.length
        ? [
            {'voiceId': 'Mesure $measureIndex', 'units': mismatches.first['units']}
          ]
        : [
            for (final item in mismatches)
              {
                'voiceId':
                    '${(item['voice'] as Voice).name}, mesure ${displayMeasureNumber(measureIndex)}',
                'units': item['units'],
              }
          ];
    final expectation = (isPickupFirst || isPickupFinal)
        ? '$minimumUnits à $expectedUnits unités possibles'
        : '$expectedUnits attendues';
    for (final item in entries) {
      final units = item['units'] as int;
      diagnostics.add(Diagnostic(
        voiceId: item['voiceId'] == 'Mesure $measureIndex'
            ? 'Mesure ${displayMeasureNumber(measureIndex)}'
            : item['voiceId'] as String?,
        severity: 'error',
        message:
            'Signature ${(signature['display'] ?? '${signature['numerator']}/${signature['denominator']}')} : '
            '$units unité${units == 1 ? '' : 's'} trouvée${units == 1 ? '' : 's'}, $expectation.',
      ));
    }
  }

  final measures = <Measure>[];
  for (var measureIndex = 0; measureIndex < measureCount; measureIndex++) {
    final parsedMeasureList = [
      for (final items in parsedVoices.values) items.elementAtOrNull(measureIndex)
    ];
    final parsedUnitCount = parsedMeasureList
        .map((item) => item?.units.length ?? 0)
        .fold(0, (a, b) => a > b ? a : b);
    final prior = previousMeasures.elementAtOrNull(measureIndex);
    final endingBars = <String>{...parsedMeasureList.whereType<ParsedMeasure>().map((item) => item.endBar ?? '|')};
    if (endingBars.length > 1) {
      diagnostics.add(Diagnostic(
        voiceId: 'Mesure ${displayMeasureNumber(measureIndex)}',
        message:
            'La barre de fin diffère entre les voix. La barre de mesure est commune à toute la partition.',
      ));
    }
    final signature = prior?.signature ??
        (partition.metadata['timeSignature'] as Map<String, dynamic>?) ??
        {'numerator': 4, 'denominator': 4};
    final unitCount = parsedUnitCount > 0 ? parsedUnitCount : ((signature['numerator'] as num?)?.toInt() ?? 1);
    final units = List.generate(
      unitCount,
      (unitIndex) => Unit(
        index: unitIndex,
        separatorBefore: unitIndex == 0 ? 'start' : ':',
        phraseBarBefore: prior?.units.elementAtOrNull(unitIndex)?.phraseBarBefore == true,
        voices: {},
      ),
    );

    for (var boundary = 1; boundary < unitCount; boundary++) {
      final explicit = [
        for (final voice in partition.voices)
          parsedVoices[voice.id]
                  ?.elementAtOrNull(measureIndex)
                  ?.units
                  .elementAtOrNull(boundary)
                  ?.separatorBefore ??
              ''
      ]
          .map((value) => (value == '!' || value == ':')
              ? value
              : defaultSeparatorForSignature(signature, boundary))
          .toList();
      if (explicit.toSet().length > 1) {
        diagnostics.add(Diagnostic(
          voiceId: 'Mesure ${displayMeasureNumber(measureIndex)}',
          message:
              'Le séparateur avant l’unité ${boundary + 1} diffère entre les voix. Les séparateurs : et ! doivent être communs à la mesure.',
        ));
      }
    }

    for (final voice in partition.voices) {
      final parsedMeasure = parsedVoices[voice.id]?.elementAtOrNull(measureIndex);
      for (var unitIndex = 0; unitIndex < unitCount; unitIndex++) {
        final parsedUnit = parsedMeasure?.units.elementAtOrNull(unitIndex) ?? emptyUnit(unitIndex);
        final oldEvents = previousMeasures
                .elementAtOrNull(measureIndex)
                ?.units
                .elementAtOrNull(unitIndex)
                ?.voices[voice.id]
                ?.events ??
            <String, Event?>{};
        // Les propriétés fonctionnelles (mélisme) restent attachées à la
        // position lorsque la source textuelle ne les décrit pas.
        for (final key in List<String>.from(parsedUnit.events.keys)) {
          final event = parsedUnit.events[key]!;
          final previous = oldEvents[key];
          if (previous == null) continue;
          final melisma = previous.melisma;
          if (melisma != null && event.kind == 'note' && event.melisma == null) {
            parsedUnit.events[key] = event.copyWith(melisma: Map<String, dynamic>.from(melisma));
          }
        }
        units[unitIndex].voices[voice.id] = VoiceData.fromParsed(parsedUnit);
      }
    }

    for (var unitIndex = 0; unitIndex < units.length; unitIndex++) {
      if (unitIndex == 0) {
        units[unitIndex].separatorBefore = 'start';
        continue;
      }
      final candidates = partition.voices
          .map((voice) =>
              parsedVoices[voice.id]?.elementAtOrNull(measureIndex)?.units.elementAtOrNull(unitIndex)?.separatorBefore)
          .where((value) => value == ':' || value == '!')
          .toList();
      units[unitIndex].separatorBefore = candidates.isNotEmpty
          ? candidates.first!
          : defaultSeparatorForSignature(signature, unitIndex);
    }

    final firstParsed = parsedMeasureList.firstOrNull;
    measures.add(Measure(
      id: prior?.id ?? '${partition.id}:measure:$measureIndex',
      index: measureIndex + 1,
      isPickup: prior?.isPickup == true,
      pickupPosition: measureIndex == 0 && prior?.isPickup == true
          ? (prior?.pickupPosition ??
              '${max(0, (signature['numerator'] as int? ?? 4) - (prior?.units.length ?? parsedUnitCount))}/1')
          : null,
      signature: signature['display'] != null
          ? signature
          : {
              ...signature,
              'display':
                  '${signature['numerator']}/${signature['denominator']}',
            },
      units: units,
      leadingColon: firstParsed?.leadingColon ?? false,
      syntheticLeadingColon: prior?.syntheticLeadingColon == true,
      syntheticLeadingColonByVoice: Map<String, bool>.from(prior?.syntheticLeadingColonByVoice ?? {}),
      endBar: firstParsed?.endBar ?? '|',
    ));
  }
  partition.measures = measures;
  partition.diagnostics = diagnostics;
  return partition;
}
