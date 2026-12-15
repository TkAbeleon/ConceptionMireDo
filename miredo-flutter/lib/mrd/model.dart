// Modèle de partition MireDo et hydratation des fichiers .mrd —
// port fidèle de model.js (lecture seule : aucune fonction d'édition).
import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'frac.dart';
import 'lyrics_layout.dart';
import 'notation.dart';
import 'pitch.dart';

const List<Map<String, Object>> defaultVoices = [
  {'id': 'soprano', 'name': 'Soprano', 'referencePortee': {'mode': 'numeric', 'value': 0}},
  {'id': 'alto', 'name': 'Alto', 'referencePortee': {'mode': 'numeric', 'value': 0}},
  {'id': 'tenor', 'name': 'Ténor', 'referencePortee': {'mode': 'numeric', 'value': -1}},
  {'id': 'bass', 'name': 'Basse', 'referencePortee': {'mode': 'numeric', 'value': -1}},
];

@immutable
class MrdVoice {
  final String id;
  final String name;
  final Object? referencePortee;
  const MrdVoice({required this.id, required this.name, this.referencePortee});
}

@immutable
class ScoreSignature {
  final int numerator;
  final int denominator;
  final String display;
  const ScoreSignature(this.numerator, this.denominator, [this.display = '']);

  factory ScoreSignature.fromJson(Object? json) {
    if (json is Map) {
      final numerator = (json['numerator'] as num?)?.toInt() ?? 4;
      final denominator = (json['denominator'] as num?)?.toInt() ?? 4;
      final display = json['display']?.toString() ?? '';
      return ScoreSignature(numerator, denominator, display.isEmpty ? '$numerator/$denominator' : display);
    }
    final numerator = (json as num?)?.toInt() ?? 4;
    return ScoreSignature(numerator, 4, '$numerator/4');
  }

  String get key => '$numerator/$denominator';
}

/// Slot rythmique issu de la décomposition d'une unité (subdivision).
@immutable
class RhythmicSlot {
  final int? tokenIndex;
  final String kind; // 'note' | 'prolongation' | 'rest'
  final Frac start;
  final Frac duration;
  final String position;
  const RhythmicSlot({
    this.tokenIndex,
    required this.kind,
    required this.start,
    required this.duration,
    required this.position,
  });
}

@immutable
class RhythmicToken {
  final String type; // 'note' | 'hold' | 'dot' | 'comma'
  final String written;
  final String? label;
  final int octave;
  final int? code;
  final bool melisma;
  final int index;
  const RhythmicToken({
    required this.type,
    required this.written,
    this.label,
    this.octave = 0,
    this.code,
    this.melisma = false,
    this.index = -1,
  });
}

/// Données d'une voix dans une unité : événements + décomposition rythmique.
class UnitVoiceData {
  int division;
  /// position ('n/d') → événement (null = silence explicite).
  Map<String, Map<String, dynamic>?> events;
  List<RhythmicToken> tokens;
  List<RhythmicSlot> slots;
  int? tuplet;
  String raw;
  String separatorBefore;

  UnitVoiceData({
    this.division = 1,
    Map<String, Map<String, dynamic>?>? events,
    this.tokens = const [],
    this.slots = const [],
    this.tuplet,
    this.raw = '',
    this.separatorBefore = 'start',
  }) : events = events ?? {};
}

class ScoreUnit {
  int index;
  String separatorBefore;
  bool phraseBarBefore;
  Map<String, UnitVoiceData> voices;

  ScoreUnit({
    this.index = 0,
    this.separatorBefore = 'start',
    this.phraseBarBefore = false,
    Map<String, UnitVoiceData>? voices,
  }) : voices = voices ?? {};
}

class ScoreMeasure {
  String id;
  int index;
  bool isPickup;
  String? pickupPosition;
  ScoreSignature signature;
  bool leadingColon;
  Map<String, bool> leadingColonByVoice;
  bool syntheticLeadingColon;
  Map<String, bool> syntheticLeadingColonByVoice;
  String endBar;
  List<ScoreUnit> units;

  ScoreMeasure({
    required this.id,
    this.index = 0,
    this.isPickup = false,
    this.pickupPosition,
    required this.signature,
    this.leadingColon = false,
    Map<String, bool>? leadingColonByVoice,
    this.syntheticLeadingColon = false,
    Map<String, bool>? syntheticLeadingColonByVoice,
    this.endBar = '|',
    List<ScoreUnit>? units,
  })  : leadingColonByVoice = leadingColonByVoice ?? {},
        syntheticLeadingColonByVoice = syntheticLeadingColonByVoice ?? {},
        units = units ?? [];
}

class Partition {
  String id;
  String title;
  Map<String, dynamic> metadata;
  List<MrdVoice> voices;
  List<ScoreMeasure> measures;
  Map<String, String> sourceByVoice;
  Map<String, dynamic> lyrics;
  List<Map<String, dynamic>> annotations;
  Map<String, dynamic> layout;
  List<Map<String, dynamic>> diagnostics;

  Partition({
    required this.id,
    this.title = 'Partition importée',
    Map<String, dynamic>? metadata,
    List<MrdVoice>? voices,
    List<ScoreMeasure>? measures,
    Map<String, String>? sourceByVoice,
    Map<String, dynamic>? lyrics,
    List<Map<String, dynamic>>? annotations,
    Map<String, dynamic>? layout,
    this.diagnostics = const [],
  })  : metadata = metadata ?? {'referenceTone': 'C'},
        voices = voices ?? [],
        measures = measures ?? [],
        sourceByVoice = sourceByVoice ?? {},
        lyrics = lyrics ?? {'mode': 'under_notes', 'couplets': []},
        annotations = annotations ?? [],
        layout = layout ?? {};
}

// ---- Helpers partagés -------------------------------------------------------

const Set<String> repriseTypes = {'daCapo', 'segno', 'dalSegno'};
bool isRepriseType(Object? type) => type is String && repriseTypes.contains(type);

double fractionValue(Object? key) {
  final parts = '${key ?? '0/1'}'.split('/');
  final n = double.tryParse(parts[0]) ?? 0;
  final d = parts.length > 1 ? (double.tryParse(parts[1]) ?? 1) : 1.0;
  return d == 0 ? 0 : n / d;
}

int measureDisplayNumber(Partition partition, int arrayIndex) =>
    partition.measures.isNotEmpty && partition.measures[0].isPickup
        ? arrayIndex
        : arrayIndex + 1;

int unitDisplayNumber(ScoreMeasure measure, int unitIndex) {
  final pickupOffset = measure.isPickup
      ? (measure.signature.numerator - measure.units.length).clamp(0, 1 << 30)
      : 0;
  return pickupOffset + unitIndex + 1;
}

double pickupPositionValue(ScoreMeasure? measure) {
  if (measure == null || !measure.isPickup) return 0;
  final raw = (measure.pickupPosition ?? '').trim();
  final match = RegExp(r'^(\d+)\s*/\s*(\d+)$').firstMatch(raw);
  if (match != null) {
    final n = int.tryParse(match.group(1)!) ?? 0;
    final d = int.tryParse(match.group(2)!) ?? 0;
    if (d > 0 && n > 0) return n / d;
  }
  final numerator = measure.signature.numerator;
  final legacyUnits = measure.units.isEmpty ? numerator : measure.units.length;
  return (numerator - legacyUnits).clamp(0, 1 << 30).toDouble();
}

// ---- Hydratation ------------------------------------------------------------

/// Parse un document .mrd (JSON déjà décodé) en [Partition].
Partition hydrateMrd(Map<String, dynamic> json) {
  final doc = json['document'];
  if (doc is! Map || doc['format'] != 'mrd') {
    throw const FormatException('Ce fichier ne contient pas une partition MireDo valide.');
  }
  final source = doc['partition'];
  if (source is! Map || source['measures'] is! List) {
    throw const FormatException('Ce fichier ne contient pas une partition MireDo valide.');
  }
  final src = Map<String, dynamic>.from(source);
  final version = doc['version']?.toString() ?? '';

  final voices = (src['voices'] as List?)
          ?.map((v) => MrdVoice(
                id: '${(v as Map)['id']}',
                name: '${v['name'] ?? v['id']}',
                referencePortee: v['referencePortee'],
              ))
          .toList() ??
      [
        for (final v in defaultVoices)
          MrdVoice(
            id: v['id'] as String,
            name: v['name'] as String,
            referencePortee: v['referencePortee'],
          )
      ];

  final partitionId = src['id']?.toString() ?? 'imported';
  final rawMeasures = src['measures'] as List;

  final measures = <ScoreMeasure>[];
  for (var measureIndex = 0; measureIndex < rawMeasures.length; measureIndex++) {
    final m = Map<String, dynamic>.from(rawMeasures[measureIndex] as Map);
    final id = m['id']?.toString() ?? '$partitionId:measure:$measureIndex';
    final unitsJson = m['units'];
    if (unitsJson is List && unitsJson.isNotEmpty && unitsJson.first is Map && (unitsJson.first as Map)['voices'] is Map) {
      // Format 0.2 : units[].voices[voiceId] = {position: event}
      final units = <ScoreUnit>[];
      for (var ui = 0; ui < unitsJson.length; ui++) {
        final u = Map<String, dynamic>.from(unitsJson[ui] as Map);
        final voicesMap = <String, UnitVoiceData>{};
        final voicesJson = u['voices'] as Map? ?? {};
        for (final entry in voicesJson.entries) {
          final voiceId = entry.key.toString();
          final eventsJson = entry.value;
          final events = <String, Map<String, dynamic>?>{};
          int maxDen = 1;
          if (eventsJson is Map) {
            for (final e in eventsJson.entries) {
              final pos = e.key.toString();
              final ev = e.value;
              if (ev == null) {
                events[pos] = null;
                continue;
              }
              final evMap = Map<String, dynamic>.from(ev as Map);
              final code = (evMap['code'] as num?)?.toInt();
              final kind = evMap['kind']?.toString();
              if (code == -1 && (kind == 'silence' || kind == null)) {
                events[pos] = null;
              } else {
                events[pos] = normalizeEvent(evMap);
              }
              final den = int.tryParse(pos.split('/').length > 1 ? pos.split('/')[1] : '1') ?? 1;
              if (den > maxDen) maxDen = den;
            }
          }
          voicesMap[voiceId] = UnitVoiceData(
            division: maxDen,
            events: events,
            separatorBefore: u['separatorBefore']?.toString() ?? (ui == 0 ? 'start' : ':'),
          );
        }
        units.add(ScoreUnit(
          index: ui,
          separatorBefore: u['separatorBefore']?.toString() ?? (ui == 0 ? 'start' : ':'),
          phraseBarBefore: u['phraseBarBefore'] == true,
          voices: voicesMap,
        ));
      }
      final sigJson = m['signature'];
      final sig = sigJson is Map
          ? ScoreSignature(
              (sigJson['numerator'] as num?)?.toInt() ?? 4,
              (sigJson['denominator'] as num?)?.toInt() ?? 4,
              sigJson['display']?.toString() ?? '',
            )
          : ScoreSignature(4, 4);
      measures.add(ScoreMeasure(
        id: id,
        index: measureIndex + 1,
        isPickup: m['isPickup'] == true,
        pickupPosition: m['pickupPosition']?.toString(),
        signature: ScoreSignature(sig.numerator, sig.denominator,
            sig.display.isEmpty ? '${sig.numerator}/${sig.denominator}' : sig.display),
        leadingColon: m['leadingColon'] == true,
        leadingColonByVoice: _boolMap(m['leadingColonByVoice']),
        syntheticLeadingColon: m['syntheticLeadingColon'] == true,
        syntheticLeadingColonByVoice: _boolMap(m['syntheticLeadingColonByVoice']),
        endBar: _endBar(m),
        units: units,
      ));
      attachSectionInfo(measures.last, m['sectionInfo']);
    } else {
      final legacy = _legacyMeasureToUnits(m, measureIndex, voices, id);
      measures.add(legacy);
      attachSectionInfo(legacy, m['sectionInfo']);
    }
  }

  final layout = Map<String, dynamic>.from(src['layout'] as Map? ?? {});
  final barline = Map<String, dynamic>.from(layout['barline'] as Map? ?? {});
  barline['showPhraseBars'] ??= layout['showDoubleBarline'] != false;
  barline['showModulation'] ??= true;
  layout['barline'] = barline;

  final partition = Partition(
    id: partitionId,
    title: src['title']?.toString() ?? 'Partition importée',
    metadata: Map<String, dynamic>.from(src['metadata'] as Map? ?? {'referenceTone': 'C'}),
    voices: voices,
    measures: measures,
    sourceByVoice: Map<String, String>.from(
      ((src['notation'] as Map?)?['sourceByVoice'] as Map? ?? {}).map(
        (k, v) => MapEntry(k.toString(), '$v'),
      ),
    ),
    lyrics: normalizeLyrics(src['lyrics'], voices),
    annotations: normalizeAnnotations(src['annotations'], measures, version),
    layout: layout,
  );

  if (partition.sourceByVoice.isEmpty) {
    partition.sourceByVoice = reconstructSource(partition);
  }
  importKeyChanges(partition, src, version);
  return partition;
}

Map<String, bool> _boolMap(Object? json) {
  if (json is! Map) return {};
  return {
    for (final e in json.entries) e.key.toString(): e.value == true,
  };
}

String _endBar(Map<String, dynamic> measure) {
  final direct = measure['endBar']?.toString();
  if (direct != null && direct.isNotEmpty) return direct;
  final barline = (measure['sectionInfo'] as Map?)?['barline']?.toString();
  return switch (barline) {
    'double' => '||',
    'final' => 'final',
    _ => '|',
  };
}

/// Conversion d'une mesure au format hérité (measures[].voices[].units[].subunits[]).
ScoreMeasure _legacyMeasureToUnits(
  Map<String, dynamic> measure,
  int measureIndex,
  List<MrdVoice> voices,
  String id,
) {
  final measureVoices = measure['voices'];
  final voiceList = measureVoices is List && measureVoices.isNotEmpty
      ? measureVoices.cast<Map>()
      : voices.map((v) => {'id': v.id}).toList();
  var count = 1;
  for (final v in voiceList) {
    final units = (v['units'] as List?)?.length ?? 0;
    if (units > count) count = units;
  }
  final units = <ScoreUnit>[];
  for (var ui = 0; ui < count; ui++) {
    final unitVoices = <String, UnitVoiceData>{};
    for (final v in voiceList) {
      final voiceId = '${v['id']}';
      final legacyUnits = v['units'] as List? ?? [];
      final legacyUnit = ui < legacyUnits.length ? legacyUnits[ui] as Map? : null;
      final events = <String, Map<String, dynamic>?>{};
      int maxDen = 1;
      for (final sub in (legacyUnit?['subunits'] as List? ?? [])) {
        final s = sub as Map;
        final pos = s['position']?.toString() ?? '0/1';
        final ev = normalizeEvent(Map<String, dynamic>.from(s['event'] as Map? ?? {}));
        final code = ev['code'] as int?;
        if (code == -1 && (ev['kind'] == 'silence' || ev['kind'] == null)) {
          events[pos] = null;
        } else {
          events[pos] = ev;
        }
        final den = int.tryParse(pos.split('/').length > 1 ? pos.split('/')[1] : '1') ?? 1;
        if (den > maxDen) maxDen = den;
      }
      if (events.isEmpty && legacyUnit?['event'] is Map) {
        events['0/1'] = normalizeEvent(Map<String, dynamic>.from(legacyUnit!['event'] as Map));
        maxDen = 1;
      }
      unitVoices[voiceId] = UnitVoiceData(division: maxDen, events: events);
    }
    units.add(ScoreUnit(index: ui, voices: unitVoices));
  }
  final sigJson = measure['signature'];
  final sig = sigJson is Map
      ? ScoreSignature(
          (sigJson['numerator'] as num?)?.toInt() ?? 4,
          (sigJson['denominator'] as num?)?.toInt() ?? 4,
          sigJson['display']?.toString() ?? '',
        )
      : ScoreSignature(4, 4);
  return ScoreMeasure(
    id: id,
    index: measureIndex + 1,
    isPickup: measure['isPickup'] == true,
    pickupPosition: measure['pickupPosition']?.toString(),
    signature: ScoreSignature(sig.numerator, sig.denominator,
        sig.display.isEmpty ? '${sig.numerator}/${sig.denominator}' : sig.display),
    endBar: _endBar(measure),
    units: units,
  );
}

/// Normalise un événement (extrait de model.js normalizeEvent).
Map<String, dynamic> normalizeEvent(Map<String, dynamic> event) {
  if (event.isEmpty) return event;
  final code = event['code'];
  var kind = event['kind']?.toString() ??
      (code == -1 ? 'silence' : code == -2 ? 'prolongation' : 'note');
  if (kind == 'note' && event['label'] != null) {
    final labelRaw = '${event['label']}';
    final legacyTransition = RegExp(r"^\([^)]*\)([drmfslt](?:i|a|e|o)?(?:_?\d+|'+)?)$")
        .firstMatch(labelRaw);
    final writtenLabel = legacyTransition?.group(1) ?? labelRaw;
    final parsedPitch = parsePitch(writtenLabel);
    var label = parsedPitch?.label ?? writtenLabel;
    var octave = (event['octave'] as num?)?.toInt() ?? 0;
    if (parsedPitch != null && parsedPitch.octave != 0) octave = parsedPitch.octave;
    final out = Map<String, dynamic>.from(event);
    out['kind'] = kind;
    out['label'] = label;
    out['octave'] = octave;
    out.remove('variant');
    final variant = event['variant'];
    if (variant is Map && variant.isNotEmpty) {
      final cleaned = Map<String, dynamic>.from(variant)..remove('transition');
      if (cleaned.isNotEmpty) out['variant'] = cleaned;
    }
    out.remove('transition');
    return out;
  }
  if (kind != 'note') {
    return {...event, 'kind': kind};
  }
  // Note sans label : dériver la graphie depuis le code.
  final chromatic = (code is num && code < 0) ? code.toInt() + 2 : (code is num ? code.toInt() : 0);
  final octave = (chromatic / 12).floor();
  final pitchIndex = ((chromatic % 12) + 12) % 12;
  final label = pitchIndex >= 0 && pitchIndex < canonicalPitches.length
      ? canonicalPitches[pitchIndex].label
      : 'd';
  return {...event, 'kind': kind, 'label': label, 'octave': octave};
}

// ---- Annotations ------------------------------------------------------------

List<Map<String, dynamic>> normalizeAnnotations(
  Object? sourceAnnotations,
  List<ScoreMeasure> measures,
  String version,
) {
  List items;
  if (sourceAnnotations is List) {
    items = sourceAnnotations;
  } else if (sourceAnnotations is Map) {
    items = sourceAnnotations.values
        .whereType<List>()
        .expand((e) => e)
        .toList();
  } else {
    items = [];
  }
  final used = <String>{};
  for (final item in items) {
    if (item is Map && item['id'] != null) used.add('${item['id']}');
  }
  String mintId(String type) {
    var index = 1;
    while (used.contains('$type-$index')) {
      index++;
    }
    used.add('$type-$index');
    return '$type-$index';
  }

  return items.whereType<Map>().map((raw) {
    final item = Map<String, dynamic>.from(raw);
    final type = item['type']?.toString();
    if (type != null && repriseTypes.contains(type)) {
      item['id'] ??= mintId(type);
      item['unitIndex'] = item['unitIndex'] is num
          ? (item['unitIndex'] as num).toInt()
          : (int.tryParse('${item['unitIndex']}') ?? 0);
      item['position'] ??= '0/1';
      item['scope'] ??= 'position';
      return item;
    }
    if (type != 'modulation') return item;
    final oldMeasure = (item['measure'] as num?)?.toInt() ??
        int.tryParse('${item['measure']}') ??
        -1;
    int measureIndex;
    if (item['measureId'] != null) {
      measureIndex = measures.indexWhere((m) => m.id == item['measureId']);
    } else {
      measureIndex = oldMeasure - (version == '0.1' ? 1 : 0);
    }
    int unitIndex;
    if (item['unitIndex'] is num) {
      unitIndex = (item['unitIndex'] as num).toInt();
    } else {
      unitIndex = (int.tryParse('${item['unit']}') ?? 1) - 1;
      if (unitIndex < 0) unitIndex = 0;
    }
    item.remove('measure');
    item.remove('unit');
    item['measureId'] = measureIndex >= 0 && measureIndex < measures.length
        ? measures[measureIndex].id
        : item['measureId'];
    item['unitIndex'] = unitIndex;
    return item;
  }).toList();
}

/// Import des changements de tonalité hérités (keyChange texte / sectionInfo).
void importKeyChanges(Partition partition, Map<String, dynamic> source, String version) {
  final declared = <String>{
    for (final item in partition.annotations)
      if (item['type'] == 'modulation')
        '${item['measureId']}:${(item['unitIndex'] as num?)?.toInt() ?? 0}',
  };
  final additions = <({String measureId, int measureIndex, int unitIndex, String tone})>[];

  void consider(String? measureIdRaw, Object? measureRaw, Object? unitIndexRaw,
      Object? unitRaw, Object? value) {
    final tone = toneFromKeyChangeValue(value);
    if (tone == null) return;
    int measureIndex;
    String? measureId;
    if (measureIdRaw != null) {
      measureIndex = partition.measures.indexWhere((m) => m.id == measureIdRaw);
      measureId = measureIdRaw;
    } else {
      final old = (measureRaw as num?)?.toInt() ?? int.tryParse('$measureRaw') ?? -1;
      measureIndex = old - (version == '0.1' ? 1 : 0);
      measureId = measureIndex >= 0 && measureIndex < partition.measures.length
          ? partition.measures[measureIndex].id
          : null;
    }
    if (measureId == null) return;
    int unitIndex;
    if (unitIndexRaw is num) {
      unitIndex = unitIndexRaw.toInt();
    } else if (unitIndexRaw != null) {
      unitIndex = int.tryParse('$unitIndexRaw') ?? 0;
    } else {
      unitIndex = ((unitRaw as num?)?.toInt() ?? int.tryParse('$unitRaw') ?? 1) - 1;
      if (unitIndex < 0) unitIndex = 0;
    }
    final point = '$measureId:$unitIndex';
    if (!declared.contains(point)) {
      additions.add((measureId: measureId, measureIndex: measureIndex, unitIndex: unitIndex, tone: tone));
      declared.add(point);
    }
  }

  final annotations = source['annotations'];
  final textItems = source['text'] is List
      ? source['text'] as List
      : annotations is Map && annotations['text'] is List
          ? annotations['text'] as List
          : const [];
  for (final raw in textItems) {
    if (raw is! Map || raw['type'] != 'keyChange') continue;
    consider(raw['measureId']?.toString(), raw['measure'], raw['unitIndex'], raw['unit'], raw['value']);
  }
  for (final measure in partition.measures) {
    final info = measureInfo(measure);
    if (info == null) continue;
    final measureId = measure.id;
    final tone = toneFromKeyChangeValue(info['keyChange']);
    if (tone == null) continue;
    int unitIndex;
    final uidx = info['keyChangeUnitIndex'];
    if (uidx is num) {
      unitIndex = uidx.toInt();
    } else {
      unitIndex = ((info['keyChangeUnit'] as num?)?.toInt() ??
              int.tryParse('${info['keyChangeUnit']}') ??
              1) -
          1;
      if (unitIndex < 0) unitIndex = 0;
    }
    final point = '$measureId:$unitIndex';
    if (!declared.contains(point)) {
      additions.add((
        measureId: measureId,
        measureIndex: partition.measures.indexOf(measure),
        unitIndex: unitIndex,
        tone: tone,
      ));
      declared.add(point);
    }
  }

  additions.sort((a, b) => a.measureIndex != b.measureIndex
      ? a.measureIndex.compareTo(b.measureIndex)
      : a.unitIndex.compareTo(b.unitIndex));
  for (final a in additions) {
    partition.annotations.add({
      'type': 'modulation',
      'measureId': a.measureId,
      'unitIndex': a.unitIndex,
      'position': '0/1',
      'scope': a.unitIndex == 0 ? 'measure' : 'unit',
      'value': {'referenceTone': a.tone},
    });
  }
}

// sectionInfo est perdu après conversion legacy ; hydrateMrd le conserve dans
// une map parallèle pour importKeyChanges.
final Expando<Map<String, dynamic>> _sectionInfo = Expando('mrdSectionInfo');
Map<String, dynamic>? measureInfo(ScoreMeasure measure) => _sectionInfo[measure];

void attachSectionInfo(ScoreMeasure measure, Object? sectionInfo) {
  if (sectionInfo is Map && sectionInfo.isNotEmpty) {
    _sectionInfo[measure] = Map<String, dynamic>.from(sectionInfo);
  }
}

/// La valeur déclarée peut être une référence simple (« Eb ») ou une formule
/// locale (« Do dia Eb ») : la référence est le dernier mot reconnu.
String? toneFromKeyChangeValue(Object? value) {
  final words = '${value ?? ''}'.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  for (var index = words.length - 1; index >= 0; index--) {
    final tone = normalizeReferenceTone(words[index]);
    if (tone != null) return tone;
  }
  return null;
}

// ---- Paroles ----------------------------------------------------------------

Map<String, dynamic> normalizeLyrics(Object? source, List<MrdVoice> voices) {
  List couplets;
  if (source is Map && source['couplets'] is List && (source['couplets'] as List).isNotEmpty) {
    couplets = source['couplets'] as List;
  } else {
    couplets = [
      {'id': 1, 'voice': voices.isNotEmpty ? voices.first.id : 'soprano', 'entries': <dynamic>[]},
    ];
  }
  return {
    'mode': source is Map ? (source['mode'] ?? 'under_notes') : 'under_notes',
    'couplets': [
      for (final raw in couplets)
        if (raw is Map) _normalizeCouplet(Map<String, dynamic>.from(raw)),
    ],
    'shared': source is Map ? source['shared'] : null,
    'layouts': normalizeLyricLayouts(source is Map ? source['layouts'] : null, voices),
  };
}

Map<String, dynamic> _normalizeCouplet(Map<String, dynamic> couplet) {
  final merged = <String, Map<String, dynamic>>{};
  final order = <String>[];
  for (final raw in (couplet['entries'] as List? ?? [])) {
    if (raw is! Map) continue;
    final entry = Map<String, dynamic>.from(raw);
    final measure = (entry['measure'] as num?)?.toInt() ?? int.tryParse('${entry['measure']}');
    final unit = (entry['unit'] as num?)?.toInt() ?? int.tryParse('${entry['unit']}');
    final text = '${entry['text'] ?? ''}'.trim();
    final hasSecond = entry.containsKey('secondPassText');
    final second = '${entry['secondPassText'] ?? ''}'.trim();
    if (measure == null || unit == null || (text.isEmpty && !hasSecond)) continue;
    final key = '$measure:$unit';
    final existing = merged[key];
    if (existing != null) {
      if (text.isNotEmpty) (existing['texts'] as List).add(text);
      if (hasSecond && second.isNotEmpty) (existing['secondPassTexts'] as List).add(second);
      existing['hasSecondPassText'] = existing['hasSecondPassText'] == true || hasSecond;
    } else {
      merged[key] = {
        'measure': measure,
        'unit': unit,
        'order': fractionValue(entry['position'] ?? '0/1'),
        'texts': text.isNotEmpty ? [text] : <String>[],
        'secondPassTexts': second.isNotEmpty ? [second] : <String>[],
        'hasSecondPassText': hasSecond,
      };
      order.add(key);
    }
  }
  final sorted = merged.values.toList()
    ..sort((a, b) {
      final c = (a['measure'] as int).compareTo(b['measure'] as int);
      if (c != 0) return c;
      final u = (a['unit'] as int).compareTo(b['unit'] as int);
      return u != 0 ? u : (a['order'] as double).compareTo(b['order'] as double);
    });
  return {
    ...couplet,
    'entries': [
      for (final item in sorted)
        {
          'measure': item['measure'],
          'unit': item['unit'],
          'position': '0/1',
          'text': (item['texts'] as List).join(' '),
          if (item['hasSecondPassText'] == true)
            'secondPassText': (item['secondPassTexts'] as List).join(' '),
        },
    ],
  };
}

// ---- Reconstruction de la source notation (fichiers sans sourceByVoice) -----

/// Reconstruit `sourceByVoice` : voiceId → source Tonic Sol-fa de la voix.
Map<String, String> reconstructSource(Partition partition) {
  final result = <String, String>{};
  for (final voice in partition.voices) {
    result[voice.id] = partition.measures.map((measure) {
      final units = measure.units.map((unit) {
        final data = unit.voices[voice.id];
        final events = data?.events ?? const <String, Map<String, dynamic>?>{};
        final entries = events.entries.toList()
          ..sort((a, b) => fractionValue(a.key).compareTo(fractionValue(b.key)));
        return entries.map((e) {
          final event = e.value;
          if (event == null || event['code'] == -1 || event['kind'] == 'silence') {
            return '';
          }
          if (event['code'] == -2 || event['kind'] == 'prolongation') return '-';
          return '${event['written'] ?? sourcePitch(event)}';
        }).join('.');
      }).toList();
      final separators = <String>[
        for (var i = 0; i < units.length; i++)
          i > 0
              ? (measure.units[i].separatorBefore.isNotEmpty && measure.units[i].separatorBefore != 'start'
                  ? measure.units[i].separatorBefore
                  : defaultSeparatorForSignature(measure.signature, i))
              : '',
      ];
      return '|:${[for (var i = 0; i < units.length; i++) '${separators[i]}${units[i]}'].join('')}|';
    }).join();
  }
  return result;
}

String sourcePitch(Map<String, dynamic> event) {
  final octave = (event['octave'] as num?)?.toInt() ?? 0;
  final label = event['label']?.toString() ?? 'd';
  return '$label${octave > 0 ? octave : octave < 0 ? '_${octave.abs()}' : ''}';
}
/// Décodage JSON texte → Partition (format .mrd document).
Partition parsePartitionString(String text) {
  final decoded = jsonDecode(text);
  if (decoded is! Map) {
    throw const FormatException('Aucune partition MireDo valide n’a été fournie.');
  }
  if (decoded['document'] is Map && (decoded['document'] as Map)['format'] == 'mrd') {
    return hydrateMrd(Map<String, dynamic>.from(decoded));
  }
  throw const FormatException('Ce fichier ne contient pas une partition MireDo valide.');
}
