/// Sérialisation et lecture du format `.mrd` — portage de
/// `model.js` (`serialize`, `hydrate`) et `json-files.js`.
///
/// Le `.mrd` est du JSON avec l'extension `.mrd`. Versions prises en charge :
/// 0.2 (modèle de travail) et 0.1 (ancien modèle à sous-unités, mesures avec
/// voix imbriquées, annotations par famille). Aucune propriété inconnue n'est
/// supprimée : elles sont réémises telles quelles.
library;

import '../../domain/model/events.dart';
import '../../domain/model/partition.dart';
import '../../domain/notation/notation.dart';
import '../../domain/pitch/pitch.dart';
import '../../domain/lyrics/lyrics_layout.dart';

class MrdException implements Exception {
  final String message;
  MrdException(this.message);
  @override
  String toString() => message;
}

Map<String, dynamic> serialize(Partition partition) {
  return {
    'document': {
      'format': 'mrd',
      'version': '0.2',
      'partition': {
        'id': partition.id,
        'title': partition.title,
        'metadata': partition.metadata,
        'voices': [for (final v in partition.voices) v.toJson()],
        'notation': {'sourceByVoice': partition.sourceByVoice},
        'measures': [
          for (final measure in partition.measures)
            {
              'id': measure.id,
              'index': measure.index,
              'isPickup': measure.isPickup,
              if (measure.isPickup)
                'pickupPosition': measure.pickupPosition ??
                    '${((measure.signature['numerator'] as int? ?? 4) - measure.units.length) < 0 ? 0 : (measure.signature['numerator'] as int? ?? 4) - measure.units.length}/1',
              'signature': measure.signature,
              'leadingColon': measure.leadingColon,
              'syntheticLeadingColon': measure.syntheticLeadingColon,
              'syntheticLeadingColonByVoice': measure.syntheticLeadingColonByVoice,
              'endBar': measure.endBar,
              ...?measure.extra,
              'units': [
                for (final unit in measure.units)
                  {
                    'index': unit.index,
                    'separatorBefore': unit.separatorBefore,
                    'phraseBarBefore': unit.phraseBarBefore,
                    ...?unit.extra,
                    'voices': {
                      for (final entry in unit.voices.entries)
                        entry.key: {
                          for (final event in entry.value.events.entries)
                            event.key: event.value?.toJson() ??
                                const Event.silence().toJson(),
                        },
                    },
                  },
              ],
            },
        ],
        'lyrics': serializeLyrics(partition.lyrics),
        'annotations': [
          for (final item in partition.annotations) deepClone(item),
        ],
        'layout': deepClone(partition.layout),
      },
    },
  };
}

Map<String, dynamic> serializeLyrics(Lyrics lyrics) {
  return {
    'mode': lyrics.mode,
    'couplets': [
      for (final couplet in lyrics.couplets)
        {'id': couplet.id, 'voice': couplet.voice, 'entries': [for (final e in couplet.entries) e.toJson()]},
    ],
    'shared': lyrics.shared,
    if (lyrics.layouts.isNotEmpty) 'layouts': lyrics.layouts,
  };
}

dynamic deepClone(dynamic value) {
  if (value is Map) {
    return <String, dynamic>{
      for (final e in value.entries) '${e.key}': deepClone(e.value),
    };
  }
  if (value is List) {
    return [for (final e in value) deepClone(e)];
  }
  return value;
}

/// Ouverture d'une partition `.mrd` (0.2 ou 0.1).
Map<String, dynamic> _asJsonMap(dynamic value) => value is Map
    ? {for (final entry in value.entries) '${entry.key}': entry.value}
    : <String, dynamic>{};

Partition hydrate(Map<String, dynamic> json) {
  final document = _asJsonMap(json['document']);
  final source = _asJsonMap(document['partition']);
  if (document?['format'] != 'mrd' || source == null || source['measures'] is! List) {
    throw MrdException('Ce fichier ne contient pas une partition MireDo valide.');
  }
  final version = '${document!['version']}';
  final rawVoices = source['voices'] as List?;
  final voices = (rawVoices != null && rawVoices.isNotEmpty)
      ? rawVoices.map((v) => Voice.fromJson(Map<String, dynamic>.from(v as Map))).toList()
      : [
          for (final v in defaultVoices)
            Voice(id: v.id, name: v.name, referencePortee: Map<String, dynamic>.from(v.referencePortee!))
        ];
  final partitionId = source['id'] as String? ?? miredoUuid();
  final rawMeasures = source['measures'] as List;
  final measures = <Measure>[];
  for (var measureIndex = 0; measureIndex < rawMeasures.length; measureIndex++) {
    final measure = Map<String, dynamic>.from(rawMeasures[measureIndex] as Map);
    final id = measure['id'] as String? ?? '$partitionId:measure:$measureIndex';
    final units = measure['units'] as List?;
    if (units != null && units.isNotEmpty && (units.first as Map)['voices'] != null) {
      measures.add(_modernMeasure(measure, measureIndex, id, voices));
    } else {
      measures.add(_legacyMeasure(measure, measureIndex, voices, id));
    }
  }

  final layout = deepClone(source['layout'] ?? {
        'barline': {'style': 'single', 'start': '|', 'end': '|', 'showBracket': true},
      }) as Map<String, dynamic>;
  layout['barline'] ??= <String, dynamic>{};
  (layout['barline'] as Map)['showPhraseBars'] ??= source['layout']?['showDoubleBarline'] != false;
  (layout['barline'] as Map)['showModulation'] ??= true;

  final partition = Partition(
    id: partitionId,
    title: source['title'] as String? ?? 'Partition importée',
    metadata: source['metadata'] is Map
        ? Map<String, dynamic>.from(source['metadata'] as Map)
        : {'referenceTone': 'C'},
    voices: voices,
    measures: measures,
    sourceByVoice: deepClone((source['notation'] as Map?)?['sourceByVoice'] ?? {}) is Map<String, dynamic>
        ? Map<String, String>.from(
            ((source['notation'] as Map?)?['sourceByVoice'] ?? {}).map((k, v) => MapEntry('$k', '$v')))
        : <String, String>{},
    lyrics: normalizeLyrics(source['lyrics'], voices),
    annotations: normalizeAnnotations(source['annotations'], measures, version),
    layout: layout,
  );
  if (partition.sourceByVoice.isEmpty) {
    partition.sourceByVoice = reconstructSource(partition);
  }
  importKeyChanges(partition, source, version);
  linkSegnos(partition);
  return partition;
}

Measure _modernMeasure(Map<String, dynamic> measure, int measureIndex, String id, List<Voice> voices) {
  final extra = <String, dynamic>{
    for (final entry in measure.entries)
      if (!['id', 'index', 'isPickup', 'pickupPosition', 'signature', 'leadingColon',
          'syntheticLeadingColon', 'syntheticLeadingColonByVoice', 'endBar', 'units', 'sectionInfo']
          .contains(entry.key))
        entry.key: deepClone(entry.value),
  };
  final units = <Unit>[];
  final rawUnits = measure['units'] as List;
  for (var unitIndex = 0; unitIndex < rawUnits.length; unitIndex++) {
    final unit = Map<String, dynamic>.from(rawUnits[unitIndex] as Map);
    final rawVoices = Map<String, dynamic>.from(unit['voices'] as Map);
    final voiceMap = <String, VoiceData>{};
    rawVoices.forEach((voiceId, eventsRaw) {
      // Deux formes acceptées : {division, events} ou la carte d'événements
      // directement (fichiers réels récents).
      Map<String, dynamic> eventsMap;
      if (eventsRaw is Map && (eventsRaw['events'] is Map || eventsRaw.containsKey('division'))) {
        eventsMap = Map<String, dynamic>.from((eventsRaw['events'] as Map?) ?? {});
      } else {
        eventsMap = Map<String, dynamic>.from(eventsRaw as Map);
      }
      var maxDen = 1;
      final events = <String, Event?>{};
      (eventsMap).forEach((position, event) {
        // Un silence chargé redevient null (modèle interne), comme en JS.
        final map = event is Map ? Map<String, dynamic>.from(event) : null;
        if (map == null || (map['code'] == -1 && (map['kind'] == 'silence' || map['kind'] == null))) {
          events[position] = null;
        } else {
          events[position] = Event.normalize(map);
        }
        final d = int.tryParse(position.split('/')[1]) ?? 1;
        if (d > maxDen) maxDen = d;
      });
      voiceMap[voiceId] = VoiceData(division: maxDen, events: events);
    });
    final unitExtra = <String, dynamic>{
      for (final entry in unit.entries)
        if (!['index', 'separatorBefore', 'phraseBarBefore', 'voices'].contains(entry.key))
          entry.key: deepClone(entry.value),
    };
    units.add(Unit(
      index: unitIndex,
      separatorBefore: unit['separatorBefore'] as String? ?? (unitIndex == 0 ? 'start' : ':'),
      phraseBarBefore: unit['phraseBarBefore'] == true,
      voices: voiceMap,
      extra: unitExtra.isEmpty ? null : unitExtra,
    ));
  }
  final sectionInfo = measure['sectionInfo'];
  final endBar = measure['endBar'] as String? ??
      (sectionInfo is Map && sectionInfo['barline'] == 'double'
          ? '||'
          : sectionInfo is Map && sectionInfo['barline'] == 'final'
              ? 'final'
              : '|');
  return Measure(
    id: id,
    index: measureIndex + 1,
    isPickup: measure['isPickup'] == true,
    pickupPosition: measure['pickupPosition'] as String?,
    signature: measure['signature'] is Map
        ? Map<String, dynamic>.from(measure['signature'] as Map)
        : {'numerator': 4, 'denominator': 4, 'display': '4/4'},
    leadingColon: measure['leadingColon'] == true,
    syntheticLeadingColon: measure['syntheticLeadingColon'] == true,
    syntheticLeadingColonByVoice: measure['syntheticLeadingColonByVoice'] is Map
        ? Map<String, bool>.from(measure['syntheticLeadingColonByVoice'] as Map)
        : {},
    endBar: endBar,
    units: units,
    extra: extra.isEmpty ? null : extra,
  );
}

Measure _legacyMeasure(Map<String, dynamic> measure, int measureIndex, List<Voice> voices, String id) {
  final measureVoices = (measure['voices'] as List?)?.map((v) => Voice.fromJson(Map<String, dynamic>.from(v as Map))).toList() ?? voices;
  var count = 1;
  for (final voice in measureVoices) {
    final rawUnits = measure['voices'] is List
        ? (((measure['voices'] as List).firstWhere((v) => (v as Map)['id'] == voice.id,
                    orElse: () => <String, dynamic>{}) as Map)['units'] as List?)
            ?.length ?? 0
        : 0;
    if (rawUnits > count) count = rawUnits;
  }
  final units = <Unit>[];
  for (var unitIndex = 0; unitIndex < count; unitIndex++) {
    final voiceMap = <String, VoiceData>{};
    for (final voice in measureVoices) {
      Map<String, dynamic>? legacyUnit;
      if (measure['voices'] is List) {
        final v = (measure['voices'] as List)
            .whereType<Map>()
            .firstWhere((v) => v['id'] == voice.id, orElse: () => {});
        final rawUnits = v['units'] as List?;
        legacyUnit = rawUnits != null && unitIndex < rawUnits.length
            ? Map<String, dynamic>.from(rawUnits[unitIndex] as Map)
            : null;
      }
      final events = <String, Event?>{};
      var maxDen = 1;
      for (final subunit in (legacyUnit?['subunits'] as List?) ?? const []) {
        final position = (subunit as Map)['position'] as String;
        events[position] = Event.normalize(Map<String, dynamic>.from((subunit)['event'] as Map));
        final d = int.tryParse(position.split('/')[1]) ?? 1;
        if (d > maxDen) maxDen = d;
      }
      if (events.isEmpty && legacyUnit?['event'] is Map) {
        events['0/1'] = Event.normalize(Map<String, dynamic>.from(legacyUnit!['event'] as Map));
      }
      voiceMap[voice.id] = VoiceData(division: maxDen, events: events);
    }
    units.add(Unit(index: unitIndex, separatorBefore: unitIndex == 0 ? 'start' : ':', voices: voiceMap));
  }
  final sectionBarline = (measure['sectionInfo'] as Map?)?['barline'];
  final endBar = measure['endBar'] as String? ??
      (sectionBarline == 'double'
          ? '||'
          : sectionBarline == 'final'
              ? 'final'
              : '|');
  final extra = <String, dynamic>{
    for (final entry in measure.entries)
      if (!['id', 'index', 'isPickup', 'pickupPosition', 'signature', 'endBar', 'units', 'voices', 'sectionInfo', 'tempo', 'leadingColon', 'syntheticLeadingColon', 'syntheticLeadingColonByVoice']
          .contains(entry.key))
        entry.key: deepClone(entry.value),
  };
  if (measure['tempo'] is Map && !(extra.containsKey('measureTempo'))) {
    extra['measureTempo'] = deepClone(measure['tempo']);
  }
  return Measure(
    id: id,
    index: measureIndex + 1,
    isPickup: measure['isPickup'] == true,
    pickupPosition: measure['pickupPosition'] as String?,
    signature: measure['signature'] is Map
        ? Map<String, dynamic>.from(measure['signature'] as Map)
        : {'numerator': 4, 'denominator': 4, 'display': '4/4'},
    units: units,
    endBar: endBar,
    extra: extra.isEmpty ? null : extra,
  );
}

/// Annotations : familles (objet) → tableau plat ; reprises complétées ;
/// modulations indexées par mesure.
List<Map<String, dynamic>> normalizeAnnotations(
    dynamic sourceAnnotations, List<Measure> measures, String version) {
  List items;
  if (sourceAnnotations is List) {
    items = sourceAnnotations;
  } else if (sourceAnnotations is Map) {
    items = [
      for (final family in sourceAnnotations.values)
        if (family is List) ...family,
    ];
  } else {
    items = [];
  }
  final used = <String>{
    for (final item in items)
      if (item is Map && item['id'] != null) item['id'] as String,
  };
  String mintId(String type) {
    var index = 1;
    while (used.contains('$type-$index')) {
      index += 1;
    }
    used.add('$type-$index');
    return '$type-$index';
  }

  return [
    for (final raw in items)
      if (raw is Map) _normalizeAnnotation(Map<String, dynamic>.from(raw), measures, version, mintId),
  ];
}

Map<String, dynamic> _normalizeAnnotation(Map<String, dynamic> item, List<Measure> measures,
    String version, String Function(String) mintId) {
  if (isRepriseType(item['type'] as String?)) {
    return {
      ...item,
      'id': item['id'] ?? mintId(item['type'] as String),
      'unitIndex': ((item['unitIndex'] as num?)?.toInt() ?? int.tryParse('${item['unitIndex']}') ?? 0),
      'position': item['position'] ?? '0/1',
      'scope': item['scope'] ?? 'position',
    };
  }
  if (item['type'] != 'modulation') return item;
  final oldMeasure = (item['measure'] as num?)?.toInt();
  final measureIndex = item['measureId'] != null
      ? measures.indexWhere((measure) => measure.id == item['measureId'])
      : oldMeasure != null
          ? oldMeasure - (version == '0.1' ? 1 : 0) - 1
          : -1;
  final unitIndex = (item['unitIndex'] as num?)?.toInt() ??
      (((item['unit'] as num?)?.toInt() ?? 1) - 1).clamp(0, 1 << 30);
  final rest = <String, dynamic>{
    for (final entry in item.entries)
      if (!['measure', 'unit'].contains(entry.key)) entry.key: entry.value,
  };
  rest['measureId'] = measureIndex >= 0 && measureIndex < measures.length
      ? measures[measureIndex].id
      : item['measureId'];
  rest['unitIndex'] = unitIndex;
  return rest;
}

/// Les changements de tonalité déclarés par le format d'échange deviennent
/// des annotations de modulation v2, pour la lecture et le rendu.
void importKeyChanges(Partition partition, Map<String, dynamic> source, String version) {
  final declared = <String>{
    for (final item in partition.annotations)
      if (item['type'] == 'modulation')
        '${item['measureId']}:${(item['unitIndex'] as num?)?.toInt() ?? 0}',
  };
  final additions = <({String measureId, int measureIndex, int unitIndex, String tone})>[];
  final textItems = source['text'] is List
      ? source['text'] as List
      : source['annotations'] is Map && (source['annotations'] as Map)['text'] is List
          ? (source['annotations'] as Map)['text'] as List
          : const [];
  for (final raw in textItems) {
    if (raw is! Map || raw['type'] != 'keyChange') continue;
    final item = Map<String, dynamic>.from(raw);
    final measureIndex = item['measureId'] != null
        ? partition.measures.indexWhere((measure) => measure.id == item['measureId'])
        : ((item['measure'] as num?)?.toInt() ?? 0) - (version == '0.1' ? 1 : 0) - 1;
    final unitIndex = (item['unitIndex'] as num?)?.toInt() ??
        (((item['unit'] as num?)?.toInt() ?? 1) - 1);
    final id = partition.measures.elementAtOrNull(measureIndex)?.id;
    final tone = toneFromKeyChangeValue(item['value']);
    final point = '$id:$unitIndex';
    if (id != null && tone != null && !declared.contains(point)) {
      additions.add((measureId: id, measureIndex: measureIndex, unitIndex: unitIndex, tone: tone));
      declared.add(point);
    }
  }
  for (var measureIndex = 0; measureIndex < partition.measures.length; measureIndex++) {
    final sectionInfo = partition.measures[measureIndex].extra?['sectionInfo'];
    if (sectionInfo is! Map) continue;
    final tone = toneFromKeyChangeValue(sectionInfo['keyChange']);
    final unitIndex = (sectionInfo['keyChangeUnitIndex'] as num?)?.toInt() ??
        (((sectionInfo['keyChangeUnit'] as num?)?.toInt() ?? 1) - 1);
    final point = '${partition.measures[measureIndex].id}:$unitIndex';
    if (tone != null && !declared.contains(point)) {
      additions.add((
        measureId: partition.measures[measureIndex].id!,
        measureIndex: measureIndex,
        unitIndex: unitIndex,
        tone: tone,
      ));
      declared.add(point);
    }
  }
  additions.sort((a, b) {
    final c = a.measureIndex.compareTo(b.measureIndex);
    if (c != 0) return c;
    return a.unitIndex.compareTo(b.unitIndex);
  });
  for (final addition in additions) {
    partition.annotations.add({
      'type': 'modulation',
      'measureId': addition.measureId,
      'unitIndex': addition.unitIndex,
      'position': '0/1',
      'scope': addition.unitIndex == 0 ? 'measure' : 'unit',
      'value': {'referenceTone': addition.tone},
    });
  }
}

/// Valeur déclarée : référence simple (« Eb ») ou formule locale
/// (« Do dia Eb ») ; la référence est le dernier mot reconnu.
String? toneFromKeyChangeValue(dynamic value) {
  final words = '${value ?? ''}'.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  for (var index = words.length - 1; index >= 0; index--) {
    final tone = normalizeReferenceTone(words[index]);
    if (tone != null) return tone;
  }
  return null;
}

/// Règle des paroles à l'ouverture : une entrée par cellule (mesure + unité,
/// position "0/1"). Les anciennes entrées par sous-position sont fusionnées
/// dans la cellule de leur unité, dans l'ordre chronologique.
Lyrics normalizeLyrics(dynamic source, List<Voice> voices) {
  final rawCouplets = source is Map && source['couplets'] is List && (source['couplets'] as List).isNotEmpty
      ? source['couplets'] as List
      : [
          {'id': 1, 'voice': voices.firstOrNull?.id ?? 'soprano', 'entries': []}
        ];
  final couplets = <Couplet>[];
  for (final rawCouplet in rawCouplets) {
    if (rawCouplet is! Map) continue;
    final couplet = Map<String, dynamic>.from(rawCouplet);
    final merged = <String, Map<String, dynamic>>{};
    for (final rawEntry in couplet['entries'] as List? ?? const []) {
      if (rawEntry is! Map) continue;
      final entry = Map<String, dynamic>.from(rawEntry);
      final measure = (entry['measure'] as num?)?.toInt();
      final unit = (entry['unit'] as num?)?.toInt();
      final text = '${entry['text'] ?? ''}'.trim();
      final hasSecondPassText = entry.containsKey('secondPassText');
      final secondPassText = '${entry['secondPassText'] ?? ''}'.trim();
      if (measure == null || unit == null || (text.isEmpty && !hasSecondPassText)) continue;
      final key = '$measure:$unit';
      if (merged.containsKey(key)) {
        if (text.isNotEmpty) (merged[key]!['texts'] as List).add(text);
        if (hasSecondPassText && secondPassText.isNotEmpty) {
          (merged[key]!['secondPassTexts'] as List).add(secondPassText);
        }
        if (hasSecondPassText) merged[key]!['hasSecondPassText'] = true;
      } else {
        merged[key] = {
          'measure': measure,
          'unit': unit,
          'order': _fractionValue('${entry['position'] ?? '0/1'}'),
          'texts': text.isNotEmpty ? [text] : <String>[],
          'secondPassTexts': secondPassText.isNotEmpty ? [secondPassText] : <String>[],
          'hasSecondPassText': hasSecondPassText,
        };
      }
    }
    final sorted = merged.values.toList()
      ..sort((a, b) {
        final c = (a['measure'] as int).compareTo(b['measure'] as int);
        if (c != 0) return c;
        final d = (a['unit'] as int).compareTo(b['unit'] as int);
        if (d != 0) return d;
        return (a['order'] as double).compareTo(b['order'] as double);
      });
    couplets.add(Couplet(
      id: (couplet['id'] as num?)?.toInt() ?? 1,
      voice: couplet['voice'] as String? ?? voices.firstOrNull?.id ?? 'soprano',
      entries: [
        for (final item in sorted)
          LyricEntry(
            measure: item['measure'] as int,
            unit: item['unit'] as int,
            position: '0/1',
            text: (item['texts'] as List).join(' '),
            secondPassText: (item['secondPassTexts'] as List).join(' '),
            hasSecondPass: item['hasSecondPassText'] == true,
          ),
      ],
    ));
  }
  return Lyrics(
    mode: source is Map ? source['mode'] as String? ?? 'under_notes' : 'under_notes',
    couplets: couplets,
    shared: source is Map ? source['shared'] : null,
    layouts: normalizeLyricLayouts(source is Map ? source['layouts'] : null, voices),
  );
}

double _fractionValue(String value) {
  final parts = value.split('/');
  final n = double.tryParse(parts[0]) ?? 0;
  final d = parts.length > 1 ? double.tryParse(parts[1]) ?? 1 : 1;
  return d == 0 ? 0 : n / d;
}

/// Reconstruction de la source Tonic Sol-fa depuis les événements
/// (`reconstructSource`) : dernière ressource quand `sourceByVoice` absent.
Map<String, String> reconstructSource(Partition partition) {
  return {
    for (final voice in partition.voices)
      voice.id: partition.measures.map((measure) {
        final unitTexts = <String>[];
        for (final unit in measure.units) {
          final data = unit.voices[voice.id];
          final events = data?.events ?? <String, Event?>{};
          final sortedKeys = events.keys.toList()
            ..sort((a, b) => _fractionValue(a).compareTo(_fractionValue(b)));
          final text = sortedKeys.map((key) {
            final event = events[key];
            if (event == null || event.code == -1 || event.kind == 'silence') return '';
            if (event.code == -2 || event.kind == 'prolongation') return '-';
            return event.written ?? sourcePitch(event);
          }).join('.');
          unitTexts.add(text);
        }
        final body = StringBuffer();
        for (var index = 0; index < unitTexts.length; index++) {
          final separator = index > 0
              ? (measure.units[index].separatorBefore.isNotEmpty
                  ? measure.units[index].separatorBefore
                  : defaultSeparatorForSignature(
                      measure.signature.isNotEmpty
                          ? measure.signature
                          : {'numerator': unitTexts.length, 'denominator': 4},
                      index))
              : '';
          body.write('$separator${unitTexts[index]}');
        }
        return '|${body.toString()}|';
      }).join(),
  };
}
