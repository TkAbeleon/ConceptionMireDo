// Chronologie audible de la partition (MireDo v2) — port de timeline.js.
//
// - hauteurs sur l'axe chromatique ℤ ; référence tonale + référence de portée
//   (0 = octave de base, -1 = octave en dessous ; chaque unité = 12 demi-tons) ;
//   avec référence C et portée 0, la coordonnée 0 est ancrée sur MIDI 60 ;
// - codes d'événement : -1 silence, -2 prolongation, ≤ -3 → coordonnée = code + 2 ;
// - les durées sont des fractions exactes en noires (unité native = 4/dénominateur) ;
// - une prolongation étend la note précédente, y compris à travers `:`, `!` et
//   les barres ; un silence interrompt ; une prolongation orpheline est ignorée ;
// - reprises D.C., S_x, D.S._x converties en segments (chaque saut une fois) ;
// - répétition des couplets sur toute la chronologie.
import 'dart:math' as math;

import 'package:collection/collection.dart';

import 'model.dart';
import 'pitch.dart';

int _referencePorteeOffset(Object? referencePortee) {
  if (referencePortee is Map &&
      referencePortee['mode'] != null &&
      referencePortee['mode'] != 'numeric') {
    return 0;
  }
  final rawValue = referencePortee is Map ? referencePortee['value'] : referencePortee;
  final value = (rawValue as num?)?.toInt() ?? int.tryParse('$rawValue') ?? 0;
  return value * 12;
}

/// Coordonnée chromatique d'un code d'événement (doc 06 §2.2).
int coordinateFromCode(num code) {
  final value = code.toInt();
  if (value >= -2) return value;
  return value + 2;
}

double midiToFrequency(int midi) => 440 * math.pow(2, (midi - 69) / 12).toDouble();

class _MeasureMeta {
  double unitBeats;
  int unitCount;
  int unitNumberOffset;
  int sourceStartUnit;
  double sourceStartOffset;
  double sourceEndOffset;
  double startBeats;
  double beats;
  int measureIndex;
  bool isPickup;
  bool isCompensatingFinal;
  _MeasureMeta({
    required this.unitBeats,
    required this.unitCount,
    required this.unitNumberOffset,
    required this.sourceStartUnit,
    required this.sourceStartOffset,
    required this.sourceEndOffset,
    required this.startBeats,
    required this.beats,
    required this.measureIndex,
    required this.isPickup,
    required this.isCompensatingFinal,
  });
}

class TimelineNote {
  final String voiceId;
  final int measureIndex;
  final int unitIndex;
  final String position;
  final int midi;
  final String? label;
  final int octave;
  double startBeats;
  double durationBeats;
  double scoreStartBeats;
  int passNumber;
  int? coupletPass;
  TimelineNote({
    required this.voiceId,
    required this.measureIndex,
    required this.unitIndex,
    required this.position,
    required this.midi,
    this.label,
    required this.octave,
    required this.startBeats,
    required this.durationBeats,
    this.scoreStartBeats = 0,
    this.passNumber = 1,
    this.coupletPass,
  });
}

class MeasureStart {
  final int index;
  final double startBeats;
  final double beats;
  final double unitBeats;
  final int unitCount;
  final int unitNumberOffset;
  final bool isPickup;
  final bool isCompensatingFinal;
  const MeasureStart({
    required this.index,
    required this.startBeats,
    required this.beats,
    required this.unitBeats,
    required this.unitCount,
    required this.unitNumberOffset,
    required this.isPickup,
    required this.isCompensatingFinal,
  });
}

class RepriseIssue {
  final String code;
  final String? id;
  final String type;
  final String message;
  const RepriseIssue({required this.code, this.id, required this.type, required this.message});
}

class PlaybackSegment {
  final double scoreFrom;
  final double scoreTo;
  final double playFrom;
  final int pass;
  final int coupletPass;
  const PlaybackSegment({
    required this.scoreFrom,
    required this.scoreTo,
    required this.playFrom,
    required this.pass,
    this.coupletPass = 1,
  });
}

class TempoPoint {
  final double startBeats;
  final double bpm;
  final double startSeconds;
  const TempoPoint({required this.startBeats, required this.bpm, this.startSeconds = 0});
}

// NOTE : la structure ci-dessus est remplacée par une implémentation plus
// directe ci-dessous (ScoreTimelineImpl) pour éviter la complexité des
// closures ; voir buildTimeline.

class _Segment {
  final double scoreFrom, scoreTo, playFrom;
  final int pass;
  _Segment(this.scoreFrom, this.scoreTo, this.playFrom, this.pass);
}

class _TempoPointRaw {
  double startBeats;
  final double bpm;
  double startSeconds = 0;
  _TempoPointRaw(this.startBeats, this.bpm);
}

class _Jump {
  final String? id;
  final String kind;
  final double fromBeat;
  final double toBeat;
  final int? number;
  _Jump({this.id, required this.kind, required this.fromBeat, required this.toBeat, this.number});
}

class BuiltTimeline {
  final List<TimelineNote> notes;
  final List<MeasureStart> measureStarts;
  final double totalBeats;
  final double scoreTotalBeats;
  final int coupletCount;
  final bool hasDaCapo;
  final bool hasReprise;
  final double? daCapoBeat;
  final List<PlaybackSegment> segments;
  final List<Map<String, dynamic>> jumps;
  final List<RepriseIssue> repriseIssues;
  final String referenceTone;
  final double initialTempo;
  final List<TempoPoint> tempoMap;
  final double Function(double beat) secondsAtBeat;
  final double Function(double seconds) beatAtSeconds;
  final double Function(double beat) passNumberAtPlaybackBeat;
  final double Function(double beat) passAtPlaybackBeat;
  final double Function(double beat) scoreBeatAtPlaybackBeat;

  BuiltTimeline({
    required this.notes,
    required this.measureStarts,
    required this.totalBeats,
    required this.scoreTotalBeats,
    required this.coupletCount,
    required this.hasDaCapo,
    required this.hasReprise,
    required this.daCapoBeat,
    required this.segments,
    required this.jumps,
    required this.repriseIssues,
    required this.referenceTone,
    required this.initialTempo,
    required this.tempoMap,
    required this.secondsAtBeat,
    required this.beatAtSeconds,
    required this.passNumberAtPlaybackBeat,
    required this.passAtPlaybackBeat,
    required this.scoreBeatAtPlaybackBeat,
  });
}

/// Construit la chronologie complète (notes, segments de reprise, tempo).
BuiltTimeline buildTimeline(Partition partition, {int repeatCount = 1}) {
  final annotations = partition.annotations;
  final modulations = <Map<String, dynamic>>[
    for (final item in annotations)
      if (item['type'] == 'modulation')
        {
          ...item,
          'measureIndex': partition.measures.indexWhere((m) => m.id == item['measureId']),
          'unitIndex': (item['unitIndex'] as num?)?.toInt() ?? 0,
        },
  ]
    ..sort((a, b) {
      final c = (a['measureIndex'] as int).compareTo(b['measureIndex'] as int);
      return c != 0 ? c : (a['unitIndex'] as int).compareTo(b['unitIndex'] as int);
    });
  final modulationsByPoint = <String, Map<String, dynamic>>{};
  for (final item in modulations) {
    if ((item['measureIndex'] as int) < 0) continue;
    modulationsByPoint['${item['measureIndex']}:${item['unitIndex']}'] = item;
  }

  final hasPickup = partition.measures.isNotEmpty && partition.measures[0].isPickup;
  final pickupAt = hasPickup ? pickupPositionValue(partition.measures[0]) : 0.0;
  final firstSignatureNumerator = partition.measures.isNotEmpty
      ? partition.measures[0].signature.numerator.toDouble()
      : 4.0;
  final pickupIsValid = hasPickup &&
      partition.measures.length > 1 &&
      pickupAt.isFinite &&
      pickupAt > 0 &&
      pickupAt < firstSignatureNumerator;

  final measureMeta = <_MeasureMeta>[];
  for (var measureIndex = 0; measureIndex < partition.measures.length; measureIndex++) {
    final measure = partition.measures[measureIndex];
    final unitBeats = 4 / (measure.signature.denominator == 0 ? 4 : measure.signature.denominator);
    final units = measure.units.isEmpty ? 1 : measure.units.length;
    final signatureUnits = measure.signature.numerator == 0 ? units.toDouble() : measure.signature.numerator.toDouble();
    final isPickupMeasure = pickupIsValid && measureIndex == 0;
    final isCompensatingFinalMeasure = pickupIsValid && measureIndex == partition.measures.length - 1;
    final pickupUnitOffset = isPickupMeasure
        ? (signatureUnits - units).clamp(0, 1 << 30).toInt()
        : 0;
    final startUnit = pickupUnitOffset;
    // sourceEndOffset est une position en unités (double pour l'anacrouse) :
    // début du morceau à l'anacrouse, fin à la durée complémentaire.
    final sourceEndOffset = isPickupMeasure
        ? signatureUnits
        : isCompensatingFinalMeasure
            ? pickupAt
            : signatureUnits;
    final startOffset = isPickupMeasure ? pickupAt : 0.0;
    measureMeta.add(_MeasureMeta(
      unitBeats: unitBeats,
      unitCount: units,
      unitNumberOffset: pickupUnitOffset,
      sourceStartUnit: startUnit,
      sourceStartOffset: startOffset,
      sourceEndOffset: sourceEndOffset.toDouble(),
      startBeats: 0,
      beats: math.max(0.0, (sourceEndOffset - startOffset) * unitBeats),
      measureIndex: measureIndex,
      isPickup: isPickupMeasure,
      isCompensatingFinal: isCompensatingFinalMeasure,
    ));
  }
  var cursor = 0.0;
  for (final meta in measureMeta) {
    meta.startBeats = cursor;
    cursor += meta.beats;
  }

  final notes = <TimelineNote>[];
  for (final voice in partition.voices) {
    var currentTone = partition.metadata['referenceTone']?.toString() ?? 'C';
    final staffOffset = _referencePorteeOffset(voice.referencePortee);
    TimelineNote? lastNote;
    for (var measureIndex = 0; measureIndex < partition.measures.length; measureIndex++) {
      final measure = partition.measures[measureIndex];
      final meta = measureMeta[measureIndex];
      for (var unitIndex = 0; unitIndex < measure.units.length; unitIndex++) {
        final unit = measure.units[unitIndex];
        final modulation = modulationsByPoint['$measureIndex:$unitIndex'];
        if (modulation != null && (modulation['value'] as Map?)?['referenceTone'] != null) {
          currentTone = '${(modulation['value'] as Map)['referenceTone']}';
        }
        final offset = referenceOffset(currentTone);
        final voiceEvents = unit.voices[voice.id]?.events ?? const <String, Map<String, dynamic>?>{};
        final ordered = voiceEvents.entries
            .map((e) => (position: e.key, start: fractionValue(e.key), event: e.value))
            .toList()
          ..sort((a, b) => a.start.compareTo(b.start));
        for (var slotIndex = 0; slotIndex < ordered.length; slotIndex++) {
          final slot = ordered[slotIndex];
          final nextStart = slotIndex + 1 < ordered.length ? ordered[slotIndex + 1].start : 1.0;
          final sourceUnit = meta.sourceStartUnit + unitIndex;
          final sourceStart = sourceUnit + slot.start;
          final sourceEnd = sourceUnit + nextStart;
          final visibleStart = sourceStart > meta.sourceStartOffset ? sourceStart : meta.sourceStartOffset;
          final visibleEnd = sourceEnd < meta.sourceEndOffset ? sourceEnd : meta.sourceEndOffset;
          if (visibleEnd <= visibleStart + 1e-9) continue;
          final startBeats = meta.startBeats + (visibleStart - meta.sourceStartOffset) * meta.unitBeats;
          final durationBeats = (visibleEnd - visibleStart) * meta.unitBeats;
          final event = slot.event;
          final kind = event == null ||
                  event['kind'] == 'silence' ||
                  event['code'] == -1
              ? 'silence'
              : (event['kind'] == 'prolongation' || event['code'] == -2)
                  ? 'prolongation'
                  : 'note';
          if (kind == 'note') {
            lastNote = TimelineNote(
              voiceId: voice.id,
              measureIndex: measureIndex,
              unitIndex: unitIndex,
              position: slot.position,
              midi: 60 + offset + staffOffset + coordinateFromCode((event!['code'] as num).toInt()),
              label: event['label']?.toString(),
              octave: (event['octave'] as num?)?.toInt() ?? 0,
              startBeats: startBeats,
              durationBeats: durationBeats,
            );
            notes.add(lastNote);
          } else if (kind == 'prolongation') {
            if (lastNote != null) lastNote.durationBeats += durationBeats;
          } else {
            lastNote = null;
          }
        }
      }
    }
  }
  notes.sort((a, b) => a.startBeats.compareTo(b.startBeats));

  // ---- Reprises : D.C., S_x, D.S._x -----------------------------------------
  final repriseIssues = <RepriseIssue>[];
  double? anchorBeat(Map<String, dynamic> item) {
    final measureId = item['measureId'];
    final measureIndex = partition.measures.indexWhere((m) => m.id == measureId);
    if (measureIndex < 0) return null;
    final meta = measureMeta[measureIndex];
    final unitIndex = (item['unitIndex'] as num?)?.toInt() ?? 0;
    final position = fractionValue(item['position'] ?? '0/1');
    final sourcePosition = meta.sourceStartUnit + unitIndex + position;
    final beat = meta.startBeats + (sourcePosition - meta.sourceStartOffset) * meta.unitBeats;
    final valid = unitIndex >= 0 &&
        unitIndex < meta.unitCount &&
        position >= 0 &&
        position <= 1 &&
        sourcePosition >= meta.sourceStartOffset - 1e-9 &&
        sourcePosition <= meta.sourceEndOffset + 1e-9 &&
        beat >= meta.startBeats - 1e-9 &&
        beat <= meta.startBeats + meta.beats + 1e-9;
    return valid ? (beat < 0 ? 0 : beat) : null;
  }

  bool validNumber(Object? value) =>
      value != null &&
      '$value'.isNotEmpty &&
      int.tryParse('$value') != null &&
      int.parse('$value') >= 1;

  void issue(String code, Map<String, dynamic> item, String message) {
    repriseIssues.add(RepriseIssue(
      code: code,
      id: item['id']?.toString(),
      type: item['type']?.toString() ?? '',
      message: message,
    ));
  }

  final repriseItems = [
    for (final item in annotations)
      if (['daCapo', 'segno', 'dalSegno'].contains(item['type'])) item,
  ];

  final segnoCandidates = <int, List<({Map<String, dynamic> item, double beat})>>{};
  for (final item in repriseItems) {
    if (item['type'] != 'segno') continue;
    if (!validNumber(item['number'])) {
      issue('segno-number-invalid', item, 'Numéro de Segno invalide : entier positif attendu.');
      continue;
    }
    final beat = anchorBeat(item);
    if (beat == null) {
      issue('position-invalid', item, 'S_${item['number']} : position invalide.');
      continue;
    }
    segnoCandidates.putIfAbsent(int.parse('${item['number']}'), () => []).add((item: item, beat: beat));
  }
  final segnos = <int, ({Map<String, dynamic> item, double beat})>{};
  for (final entry in segnoCandidates.entries) {
    if (entry.value.length > 1) {
      for (final c in entry.value) {
        issue('segno-duplicate', c.item, 'S_${entry.key} est défini plusieurs fois : renvoi ambigu, marqueur ignoré.');
      }
    } else {
      segnos[entry.key] = entry.value.first;
    }
  }
  final jumps = <_Jump>[];
  var daCapoSeen = false;
  for (final item in repriseItems) {
    if (item['type'] == 'daCapo') {
      final beat = anchorBeat(item);
      if (daCapoSeen) {
        issue('dc-duplicate', item, 'Un seul D.C. est pris en compte.');
        continue;
      }
      if (beat == null) {
        issue('position-invalid', item, 'D.C. : position invalide.');
        continue;
      }
      daCapoSeen = true;
      jumps.add(_Jump(id: item['id']?.toString(), kind: 'daCapo', fromBeat: beat, toBeat: 0));
    } else if (item['type'] == 'dalSegno') {
      if (!validNumber(item['number'])) {
        issue('ds-number-invalid', item, 'Numéro de D.S. invalide : entier positif attendu.');
        continue;
      }
      final beat = anchorBeat(item);
      if (beat == null) {
        issue('position-invalid', item, 'D.S._${item['number']} : position invalide.');
        continue;
      }
      final number = int.parse('${item['number']}');
      final target = segnos[number];
      if (target == null) {
        issue(
          'segno-missing',
          item,
          segnoCandidates.containsKey(number)
              ? 'D.S._$number : S_$number est ambigu.'
              : 'D.S._$number renvoie à S_$number, qui n’existe pas.',
        );
        continue;
      }
      if (target.beat >= beat - 1e-9) {
        issue('segno-after', item, 'D.S._$number doit se trouver après S_$number.');
        continue;
      }
      jumps.add(_Jump(
        id: item['id']?.toString(),
        kind: 'dalSegno',
        number: number,
        fromBeat: beat,
        toBeat: target.beat,
      ));
    }
  }
  jumps.sort((a, b) => a.fromBeat.compareTo(b.fromBeat));

  final segments = <_Segment>[];
  final takenJumps = <Map<String, dynamic>>[];
  {
    final used = <_Jump>{};
    var scoreCursor = 0.0;
    var playCursor = 0.0;
    var pass = 1;
    void pushSegment(double to) {
      final length = to - scoreCursor;
      if (length > 1e-9) {
        segments.add(_Segment(scoreCursor, to, playCursor, pass));
        playCursor += length;
      }
    }

    for (;;) {
      _Jump? jump;
      for (final candidate in jumps) {
        if (!used.contains(candidate) && candidate.fromBeat >= scoreCursor - 1e-9) {
          jump = candidate;
          break;
        }
      }
      if (jump == null) break;
      used.add(jump);
      pushSegment(scoreCursor > jump.fromBeat ? scoreCursor : jump.fromBeat);
      takenJumps.add({
        'id': jump.id,
        'kind': jump.kind,
        'number': jump.number,
        'fromBeat': jump.fromBeat,
        'toBeat': jump.toBeat,
        'playbackBeat': playCursor,
      });
      scoreCursor = jump.toBeat;
      pass += 1;
    }
    pushSegment(cursor);
    if (segments.isEmpty) {
      segments.add(_Segment(0, cursor, 0, 1));
    }
  }
  final lastSegment = segments.last;
  final playbackTotalBeats = lastSegment.playFrom + (lastSegment.scoreTo - lastSegment.scoreFrom);
  final daCapoJump = takenJumps.where((j) => j['kind'] == 'daCapo').firstOrNull;
  final hasDaCapo = daCapoJump != null;
  final hasReprise = takenJumps.isNotEmpty;
  final daCapoBeat = hasDaCapo ? (daCapoJump['playbackBeat'] as double) : null;

  final playbackNotes = <TimelineNote>[];
  for (final segment in segments) {
    for (final note in notes) {
      final end = note.startBeats + note.durationBeats;
      if (end <= segment.scoreFrom + 1e-9 || note.startBeats >= segment.scoreTo - 1e-9) continue;
      final start = note.startBeats > segment.scoreFrom ? note.startBeats : segment.scoreFrom;
      final whole = start == note.startBeats && end <= segment.scoreTo + 1e-9;
      final durationBeats = whole
          ? note.durationBeats
          : (end < segment.scoreTo ? end : segment.scoreTo) - start;
      if (durationBeats <= 1e-9) continue;
      playbackNotes.add(TimelineNote(
        voiceId: note.voiceId,
        measureIndex: note.measureIndex,
        unitIndex: note.unitIndex,
        position: note.position,
        midi: note.midi,
        label: note.label,
        octave: note.octave,
        startBeats: segment.playFrom + start - segment.scoreFrom,
        durationBeats: durationBeats,
        scoreStartBeats: start,
        passNumber: segment.pass,
      ));
    }
  }
  playbackNotes.sort((a, b) => a.startBeats.compareTo(b.startBeats));

  _Segment segmentAtPlaybackBeat(double beat) {
    final target = beat < 0 ? 0.0 : beat;
    for (var index = segments.length - 1; index >= 0; index--) {
      if (target >= segments[index].playFrom - 1e-9) return segments[index];
    }
    return segments.first;
  }

  // ---- Tempo -----------------------------------------------------------------
  double quarterLength(Object? note) {
    var normalized = '${note ?? 'quarter'}'.toLowerCase().replaceAll(RegExp(r'[-_ ]'), '');
    const lengths = {
      'whole': 4.0, 'breve': 8.0, 'half': 2.0, 'quarter': 1.0,
      'eighth': 0.5, 'quaver': 0.5, 'sixteenth': 0.25, 'semiquaver': 0.25,
      'thirtysecond': 0.125,
    };
    var dotted = false;
    if (normalized.startsWith('dotted')) {
      dotted = true;
      normalized = normalized.substring(6);
    }
    final length = lengths[normalized] ?? 1.0;
    return dotted ? length * 1.5 : length;
  }

  final tempoPoints = <({double startBeats, double bpm})>[];
  for (final item in annotations) {
    if (item['type'] != 'tempo') continue;
    final measureId = item['measureId'];
    final measureIndex = measureId != null
        ? partition.measures.indexWhere((m) => m.id == measureId)
        : -1;
    final interp = item['interpretation'] as Map?;
    final value = item['value'] as Map?;
    final storedBpm = (interp?['bpm'] as num?)?.toDouble() ?? (value?['bpm'] as num?)?.toDouble();
    if (storedBpm == null || !storedBpm.isFinite || storedBpm <= 0) continue;
    final bpm = interp?['bpm'] != null ? storedBpm : storedBpm * quarterLength(value?['note']);
    _MeasureMeta? measure;
    if (measureIndex >= 0 && measureIndex < measureMeta.length) {
      measure = measureMeta[measureIndex];
    }
    final position = fractionValue(item['position'] ?? '0/1');
    final sourcePosition = measure != null
        ? measure.sourceStartUnit + ((item['unitIndex'] as num?)?.toInt() ?? 0) + position
        : 0.0;
    final startBeats = measure != null
        ? measure.startBeats + (sourcePosition - measure.sourceStartOffset) * measure.unitBeats
        : 0.0;
    if (measure != null &&
        (sourcePosition < measure.sourceStartOffset - 1e-9 ||
            sourcePosition > measure.sourceEndOffset + 1e-9)) {
      continue;
    }
    tempoPoints.add((startBeats: startBeats, bpm: bpm));
  }
  tempoPoints.sort((a, b) => a.startBeats.compareTo(b.startBeats));

  final metadataTempoRaw = partition.metadata['tempo'];
  final metadataTempo = metadataTempoRaw is Map
      ? (metadataTempoRaw['bpm'] as num?)?.toDouble()
      : (metadataTempoRaw as num?)?.toDouble();
  final initialTempo = tempoPoints
          .where((p) => p.startBeats <= 1e-9)
          .map((p) => p.bpm)
          .firstOrNull ??
      (metadataTempo != null && metadataTempo.isFinite && metadataTempo > 0 ? metadataTempo : 80.0);

  double tempoAtScoreBeat(double beat) {
    var bpm = initialTempo;
    for (final point in tempoPoints) {
      if (point.startBeats <= beat + 1e-9) bpm = point.bpm;
    }
    return bpm;
  }

  final playbackTempoPoints = <({double startBeats, double bpm})>[];
  for (final segment in segments) {
    playbackTempoPoints.add((startBeats: segment.playFrom, bpm: tempoAtScoreBeat(segment.scoreFrom)));
    for (final point in tempoPoints) {
      if (point.startBeats > segment.scoreFrom + 1e-9 && point.startBeats < segment.scoreTo - 1e-9) {
        playbackTempoPoints.add((
          startBeats: segment.playFrom + point.startBeats - segment.scoreFrom,
          bpm: point.bpm,
        ));
      }
    }
  }
  final normalizedTempoPoints = <({double startBeats, double bpm})>[(startBeats: 0, bpm: initialTempo)];
  for (final point in playbackTempoPoints) {
    if (point.startBeats <= 1e-9) {
      normalizedTempoPoints[0] = (startBeats: 0, bpm: point.bpm);
    } else if (point.startBeats < playbackTotalBeats) {
      normalizedTempoPoints.add(point);
    }
  }
  normalizedTempoPoints.sort((a, b) => a.startBeats.compareTo(b.startBeats));

  // Table tempo → secondes, calculée séquentiellement.
  final tempoMap = <_TempoPointRaw>[];
  for (final point in normalizedTempoPoints) {
    final previous = tempoMap.isEmpty ? null : tempoMap.last;
    if (previous != null && (point.startBeats - previous.startBeats).abs() <= 1e-9) {
      // dernier l'emporte : on remplace bpm en gardant startBeats/startSeconds
      tempoMap.removeLast();
      tempoMap.add(_TempoPointRaw(previous.startBeats, point.bpm)..startSeconds = previous.startSeconds);
      continue;
    }
    final tp = _TempoPointRaw(point.startBeats, point.bpm);
    tp.startSeconds = previous == null
        ? 0
        : previous.startSeconds + (point.startBeats - previous.startBeats) * 60 / previous.bpm;
    tempoMap.add(tp);
  }

  double secondsAtBeatBase(double beat) {
    final target = beat < 0 ? 0.0 : beat;
    var point = tempoMap.first;
    for (final candidate in tempoMap) {
      if (candidate.startBeats <= target + 1e-9) {
        point = candidate;
      } else {
        break;
      }
    }
    return point.startSeconds + (target - point.startBeats) * 60 / point.bpm;
  }

  double beatAtSecondsBase(double seconds) {
    final target = seconds < 0 ? 0.0 : seconds;
    var point = tempoMap.first;
    for (final candidate in tempoMap) {
      if (candidate.startSeconds <= target + 1e-9) {
        point = candidate;
      } else {
        break;
      }
    }
    return point.startBeats + (target - point.startSeconds) * point.bpm / 60;
  }

  // ---- Répétition des couplets ------------------------------------------------
  final repetitions = repeatCount > 0 ? repeatCount : 1;
  final cycleSeconds = secondsAtBeatBase(playbackTotalBeats);
  final repeatedNotes = <TimelineNote>[];
  final repeatedSegments = <PlaybackSegment>[];
  final repeatedTempoMap = <TempoPoint>[];

  for (var repetition = 0; repetition < repetitions; repetition++) {
    final beatOffset = repetition * playbackTotalBeats;
    final secondOffset = repetition * cycleSeconds;
    for (final note in playbackNotes) {
      repeatedNotes.add(TimelineNote(
        voiceId: note.voiceId,
        measureIndex: note.measureIndex,
        unitIndex: note.unitIndex,
        position: note.position,
        midi: note.midi,
        label: note.label,
        octave: note.octave,
        startBeats: note.startBeats + beatOffset,
        durationBeats: note.durationBeats,
        scoreStartBeats: note.scoreStartBeats,
        passNumber: note.passNumber,
        coupletPass: repetition + 1,
      ));
    }
    for (final segment in segments) {
      repeatedSegments.add(PlaybackSegment(
        scoreFrom: segment.scoreFrom,
        scoreTo: segment.scoreTo,
        playFrom: segment.playFrom + beatOffset,
        pass: segment.pass,
        coupletPass: repetition + 1,
      ));
    }
    for (final point in tempoMap) {
      if (playbackTotalBeats > 0 && point.startBeats >= playbackTotalBeats - 1e-9) continue;
      repeatedTempoMap.add(TempoPoint(
        startBeats: point.startBeats + beatOffset,
        bpm: point.bpm,
        startSeconds: point.startSeconds + secondOffset,
      ));
    }
  }

  final repeatedTotalBeats = playbackTotalBeats * repetitions;

  double localPlaybackBeat(double beat) {
    final target = beat < 0 ? 0.0 : beat;
    if (playbackTotalBeats <= 1e-9 || target >= repeatedTotalBeats - 1e-9) {
      return playbackTotalBeats;
    }
    return target % playbackTotalBeats;
  }

  double repeatedSecondsAtBeat(double beat) {
    final target = beat < 0 ? 0.0 : beat;
    if (playbackTotalBeats <= 1e-9) return 0;
    final repetition = (target / playbackTotalBeats).floor().clamp(0, repetitions - 1);
    final localBeat = (target - repetition * playbackTotalBeats).clamp(0.0, playbackTotalBeats);
    return repetition * cycleSeconds + secondsAtBeatBase(localBeat);
  }

  double repeatedBeatAtSeconds(double seconds) {
    final target = seconds < 0 ? 0.0 : seconds;
    if (cycleSeconds <= 1e-9) return 0;
    final repetition = (target / cycleSeconds).floor().clamp(0, repetitions - 1);
    final localSeconds = (target - repetition * cycleSeconds).clamp(0.0, cycleSeconds);
    return repetition * playbackTotalBeats + beatAtSecondsBase(localSeconds);
  }

  // segmentAtPlaybackBeat sur les segments répétés (playFrom décalés).
  PlaybackSegment repeatedSegmentAt(double beat) {
    final target = beat < 0 ? 0.0 : beat;
    for (var index = repeatedSegments.length - 1; index >= 0; index--) {
      if (target >= repeatedSegments[index].playFrom - 1e-9) return repeatedSegments[index];
    }
    return repeatedSegments.first;
  }

  double repeatedPassNumberAtPlaybackBeat(double beat) =>
      repeatedSegmentAt(localPlaybackBeat(beat)).pass.toDouble();
  double repeatedPassAtPlaybackBeat(double beat) =>
      repeatedPassNumberAtPlaybackBeat(beat) < 2 ? repeatedPassNumberAtPlaybackBeat(beat) : 2;
  double repeatedScoreBeatAtPlaybackBeat(double beat) {
    final localBeat = localPlaybackBeat(beat);
    // retrouve le segment de base correspondant
    final base = segmentAtPlaybackBeat(localBeat);
    final value = base.scoreFrom + localBeat - base.playFrom;
    return value < cursor ? value : cursor;
  }

  return BuiltTimeline(
    notes: repeatedNotes,
    measureStarts: [
      for (var i = 0; i < measureMeta.length; i++)
        MeasureStart(
          index: hasPickup ? i : i + 1,
          startBeats: measureMeta[i].startBeats,
          beats: measureMeta[i].beats,
          unitBeats: measureMeta[i].unitBeats,
          unitCount: measureMeta[i].unitCount,
          unitNumberOffset: measureMeta[i].unitNumberOffset,
          isPickup: measureMeta[i].isPickup,
          isCompensatingFinal: measureMeta[i].isCompensatingFinal,
        ),
    ],
    totalBeats: repeatedTotalBeats,
    scoreTotalBeats: cursor,
    coupletCount: repetitions,
    hasDaCapo: hasDaCapo,
    hasReprise: hasReprise,
    daCapoBeat: daCapoBeat,
    segments: repeatedSegments,
    jumps: takenJumps,
    repriseIssues: repriseIssues,
    referenceTone: partition.metadata['referenceTone']?.toString() ?? 'C',
    initialTempo: initialTempo,
    tempoMap: repeatedTempoMap,
    secondsAtBeat: repeatedSecondsAtBeat,
    beatAtSeconds: repeatedBeatAtSeconds,
    passNumberAtPlaybackBeat: repeatedPassNumberAtPlaybackBeat,
    passAtPlaybackBeat: repeatedPassAtPlaybackBeat,
    scoreBeatAtPlaybackBeat: repeatedScoreBeatAtPlaybackBeat,
  );
}
