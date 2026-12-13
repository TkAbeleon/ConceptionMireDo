/// Chronologie audible de la partition — portage de `timeline.js`.
///
/// Règles portées :
/// - l'axe chromatique ℤ ; la référence tonale donne le décalage ; la
///   référence de portée décale toute la voix (12 demi-tons par unité) ;
///   avec la référence `C` et la portée 0, la valeur 0 est ancrée sur MIDI 60 ;
/// - les codes d'événement sont convertis en coordonnée (≤ -3 : +2) ;
/// - les durées sont des fractions exactes ; une unité vaut `4/dénominateur`
///   noires ; le tempo est en noires par minute ;
/// - une prolongation étend la note précédente ; un silence interrompt la
///   chaîne ; une prolongation orpheline est ignorée ;
/// - D.C., S_x et D.S._x deviennent des segments de lecture, chaque saut pris
///   une seule fois ; la partition est rejouée `repeatCount` fois (couplets).
library;

import 'dart:math' as math;

import '../../core/fractions/fraction.dart';
import '../model/events.dart';
import '../model/partition.dart';
import '../pitch/pitch.dart';

class TimelineNote {
  final String voiceId;
  final int measureIndex;
  final int unitIndex;
  final String position;
  final double midi;
  final String? label;
  final int octave;
  final double startBeats;
  double durationBeats;
  double scoreStartBeats = 0;
  int passNumber = 1;
  int coupletPass = 1;

  TimelineNote({
    required this.voiceId,
    required this.measureIndex,
    required this.unitIndex,
    required this.position,
    required this.midi,
    required this.label,
    required this.octave,
    required this.startBeats,
    required this.durationBeats,
  });
}

class MeasureMeta {
  final int index;
  final double unitBeats;
  final int unitCount;
  final int unitNumberOffset;
  final double sourceStartUnit;
  final double sourceStartOffset;
  final double sourceEndOffset;
  double startBeats = 0;
  double beats = 0;
  final bool isPickup;
  final bool isCompensatingFinal;
  MeasureMeta({
    required this.index,
    required this.unitBeats,
    required this.unitCount,
    required this.unitNumberOffset,
    required this.sourceStartUnit,
    required this.sourceStartOffset,
    required this.sourceEndOffset,
    required this.isPickup,
    required this.isCompensatingFinal,
  });
}

class TimelineSegment {
  final double scoreFrom;
  final double scoreTo;
  final double playFrom;
  final int pass;
  int coupletPass = 1;
  TimelineSegment(this.scoreFrom, this.scoreTo, this.playFrom, this.pass);
}

class TimelineJump {
  final String? id;
  final String kind; // 'daCapo' | 'dalSegno'
  final int? number;
  final double fromBeat;
  final double toBeat;
  final Map<String, dynamic>? item;
  final double playbackBeat;
  TimelineJump(this.id, this.kind, this.number, this.fromBeat, this.toBeat, this.item,
      this.playbackBeat);
}

class RepriseIssue {
  final String code;
  final String? id;
  final String? type;
  final String message;
  RepriseIssue(this.code, this.id, this.type, this.message);
}

class TempoPoint {
  final double startBeats;
  double bpm;
  double startSeconds = 0;
  TempoPoint(this.startBeats, this.bpm);
}

double _fractionValue(String key) {
  final parts = key.split('/');
  final n = double.tryParse(parts[0]) ?? 0;
  final d = parts.length > 1 ? double.tryParse(parts[1]) ?? 1 : 1;
  if (d <= 0) return 0;
  return n / d;
}

double _pickupPosition(Measure? measure) {
  if (measure == null || !measure.isPickup) return 0;
  final raw = (measure.pickupPosition ?? '').trim();
  final slash = RegExp(r'^\d+\s*/\s*\d+$');
  if (slash.hasMatch(raw)) {
    final n = double.tryParse(raw.split('/')[0]);
    final d = double.tryParse(raw.split('/')[1]);
    if (n != null && d != null && d > 0 && n > 0) return n / d;
  }
  final numerator = measure.signature['numerator'] as int? ?? 4;
  final legacyUnits = measure.units.length;
  return math.max(0, numerator - legacyUnits).toDouble();
}

double _quarterLength(String? note) {
  final normalized = (note ?? 'quarter').toLowerCase().replaceAll(RegExp(r'[-_ ]'), '');
  const lengths = {
    'whole': 4.0,
    'breve': 8.0,
    'half': 2.0,
    'quarter': 1.0,
    'eighth': 0.5,
    'quaver': 0.5,
    'sixteenth': 0.25,
    'semiquaver': 0.25,
    'thirtysecond': 0.125,
  };
  final dotted = normalized.startsWith('dotted');
  final base = dotted ? normalized.substring(6) : normalized;
  final length = lengths[base] ?? 1.0;
  return dotted ? length * 1.5 : length;
}

class TimelineResult {
  final List<TimelineNote> notes;
  final List<MeasureMeta> measureStarts;
  final double totalBeats;
  final double scoreTotalBeats;
  final int coupletCount;
  final bool hasDaCapo;
  final bool hasReprise;
  final double? daCapoBeat;
  final List<TimelineSegment> segments;
  final List<TimelineJump> jumps;
  final List<RepriseIssue> repriseIssues;
  final String referenceTone;
  final double initialTempo;
  final List<TempoPoint> tempoMap;
  final double _playbackTotal;
  final double _cycleSeconds;
  final double Function(double) _localSecondsAtBeat;

  TimelineResult._({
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
    required double playbackTotal,
    required double cycleSeconds,
    required double Function(double) localSecondsAtBeat,
  })  : _playbackTotal = playbackTotal,
        _cycleSeconds = cycleSeconds,
        _localSecondsAtBeat = localSecondsAtBeat;

  double secondsAtBeat(double beat) {
    final target = math.max(0, beat);
    if (_playbackTotal <= 1e-9) return 0;
    final repetition = math.min(coupletCount - 1, (target / _playbackTotal).floor());
    final localBeat = math.min(
        _playbackTotal, math.max(0.0, target - repetition * _playbackTotal));
    return repetition * _cycleSeconds + _localSecondsAtBeat(localBeat);
  }

  double _secondsLookup(double beat) {
    final target = math.max(0, beat);
    var point = tempoMap.isNotEmpty ? tempoMap.first : TempoPoint(0, initialTempo);
    for (final candidate in tempoMap) {
      if (candidate.startBeats <= target + 1e-9) point = candidate;
      else break;
    }
    return point.startSeconds + (target - point.startBeats) * 60 / point.bpm;
  }

  double beatAtSeconds(double seconds) {
    final target = math.max(0, seconds);
    var point = tempoMap.isNotEmpty ? tempoMap.first : TempoPoint(0, initialTempo);
    for (final candidate in tempoMap) {
      if (candidate.startSeconds <= target + 1e-9) point = candidate;
      else break;
    }
    return point.startBeats + (target - point.startSeconds) * point.bpm / 60;
  }

  int passNumberAtPlaybackBeat(double beat) {
    final target = math.max(0, beat);
    if (_playbackTotal <= 1e-9) return segments.isNotEmpty ? segments.first.pass : 1;
    final local = target >= totalBeats - 1e-9 ? _playbackTotal : target % _playbackTotal;
    TimelineSegment? segment;
    for (final candidate in segments) {
      if (local >= candidate.playFrom - 1e-9) segment = candidate;
    }
    segment ??= segments.first;
    return segment.pass;
  }

  int coupletPassAtPlaybackBeat(double beat) {
    final target = math.max(0, beat);
    if (_playbackTotal <= 1e-9) return 1;
    final repetition = math.min(coupletCount - 1, (target / _playbackTotal).floor());
    return repetition + 1;
  }

  int passAtPlaybackBeat(double beat) => math.min(2, passNumberAtPlaybackBeat(beat));

  double scoreBeatAtPlaybackBeat(double beat) {
    final target = math.max(0, beat);
    final local = _playbackTotal <= 1e-9
        ? 0.0
        : (target >= totalBeats - 1e-9 ? _playbackTotal : target % _playbackTotal);
    TimelineSegment? segment;
    for (final candidate in segments) {
      if (local >= candidate.playFrom - 1e-9) segment = candidate;
    }
    segment ??= segments.first;
    return math.min(scoreTotalBeats, math.max(0, segment.scoreFrom + local - segment.playFrom));
  }
}

/// Construit la chronologie audible complète.
TimelineResult buildTimeline(Partition partition, {int repeatCount = 1}) {
  final modulations = [
    for (final item in partition.annotations)
      if (item['type'] == 'modulation')
        {
          ...item,
          'measureIndex': partition.measures.indexWhere((m) => m.id == item['measureId']),
          'unitIndex': (item['unitIndex'] as num?)?.toInt() ?? 0,
        }
  ].where((item) => (item['measureIndex'] as int) >= 0).toList()
    ..sort((a, b) {
      final c = (a['measureIndex'] as int).compareTo(b['measureIndex'] as int);
      if (c != 0) return c;
      return (a['unitIndex'] as int).compareTo(b['unitIndex'] as int);
    });

  final modulationsByPoint = <String, Map<String, dynamic>>{};
  for (final item in modulations) {
    modulationsByPoint['${item['measureIndex']}:${item['unitIndex']}'] = item;
  }

  final hasPickup = partition.measures.firstOrNull?.isPickup == true;
  final pickupAt = hasPickup ? _pickupPosition(partition.measures.first) : 0.0;
  final pickupIsValid = hasPickup &&
      partition.measures.length > 1 &&
      pickupAt.isFinite &&
      pickupAt > 0 &&
      pickupAt < (partition.measures.first.signature['numerator'] as int? ?? 4);

  final measureMeta = <MeasureMeta>[];
  for (var measureIndex = 0; measureIndex < partition.measures.length; measureIndex++) {
    final measure = partition.measures[measureIndex];
    final unitBeats = 4 / ((measure.signature['denominator'] as num?)?.toInt() ?? 4);
    final units = math.max(1, measure.units.length);
    final signatureUnits = (measure.signature['numerator'] as num?)?.toInt() ?? units;
    final isPickupMeasure = pickupIsValid && measureIndex == 0;
    final isCompensatingFinal = pickupIsValid && measureIndex == partition.measures.length - 1;
    // La première mesure conserve un suffixe des unités théoriques, aligné
    // à droite, indépendamment du point exact de levée.
    final pickupUnitOffset = isPickupMeasure ? math.max(0, signatureUnits - units) : 0;
    final startUnit = pickupUnitOffset;
    final endUnit = isPickupMeasure
        ? signatureUnits
        : isCompensatingFinal
            ? pickupAt
            : signatureUnits;
    final startOffset = isPickupMeasure ? pickupAt : 0.0;
    measureMeta.add(MeasureMeta(
      index: measureIndex,
      unitBeats: unitBeats,
      unitCount: units,
      unitNumberOffset: pickupUnitOffset,
      sourceStartUnit: startUnit.toDouble(),
      sourceStartOffset: startOffset.toDouble(),
      sourceEndOffset: endUnit.toDouble(),
      isPickup: isPickupMeasure,
      isCompensatingFinal: isCompensatingFinal,
    ));
  }
  var cursor = 0.0;
  for (final meta in measureMeta) {
    meta.startBeats = cursor;
    meta.beats = math.max(0, meta.sourceEndOffset - meta.sourceStartOffset) * meta.unitBeats;
    cursor += meta.beats;
  }

  final notes = <TimelineNote>[];
  for (final voice in partition.voices) {
    var currentTone = (partition.metadata['referenceTone'] as String?) ?? 'C';
    final staffOffset = referencePorteeOffset(voice.referencePortee);
    TimelineNote? lastNote;
    for (var measureIndex = 0; measureIndex < partition.measures.length; measureIndex++) {
      final measure = partition.measures[measureIndex];
      final meta = measureMeta[measureIndex];
      for (var unitIndex = 0; unitIndex < measure.units.length; unitIndex++) {
        final modulation = modulationsByPoint['$measureIndex:$unitIndex'];
        final modulationTone = (modulation?['value'] as Map?)?['referenceTone'];
        if (modulationTone != null) currentTone = '$modulationTone';
        final offset = referenceOffset(currentTone);
        final unit = measure.units[unitIndex];
        final voiceData = unit.voices[voice.id];
        final ordered = (voiceData?.events ?? <String, Event?>{})
            .entries
            .map((entry) => (position: entry.key, start: _fractionValue(entry.key), event: entry.value))
            .toList()
          ..sort((a, b) => a.start.compareTo(b.start));
        for (var slotIndex = 0; slotIndex < ordered.length; slotIndex++) {
          final slot = ordered[slotIndex];
          final nextStart = slotIndex + 1 < ordered.length ? ordered[slotIndex + 1].start : 1.0;
          final sourceUnit = meta.sourceStartUnit + unitIndex;
          final sourceStart = sourceUnit + slot.start;
          final sourceEnd = sourceUnit + nextStart;
          // Les unités écrites restent alignées sur la mesure théorique :
          // seule la fenêtre audible/rythmique est réduite (anacrouse et
          // durée complémentaire finale).
          final visibleStart = math.max(sourceStart, meta.sourceStartOffset);
          final visibleEnd = math.min(sourceEnd, meta.sourceEndOffset);
          if (visibleEnd <= visibleStart + 1e-9) continue;
          final startBeats = meta.startBeats + (visibleStart - meta.sourceStartOffset) * meta.unitBeats;
          final durationBeats = (visibleEnd - visibleStart) * meta.unitBeats;
          final event = slot.event;
          final kind = event == null || event.isSilence
              ? 'silence'
              : event.isProlongation
                  ? 'prolongation'
                  : 'note';
          if (kind == 'note') {
            lastNote = TimelineNote(
              voiceId: voice.id,
              measureIndex: measureIndex,
              unitIndex: unitIndex,
              position: slot.position,
              // Le code d'événement est converti en coordonnée chromatique.
              midi: (60 + offset + staffOffset + coordinateFromCode(event!.code)).toDouble(),
              label: event.label,
              octave: event.octave,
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

  // ---- Reprises : D.C., S_x et D.S._x → segments de lecture ----------------
  final repriseIssues = <RepriseIssue>[];
  double? anchorBeat(Map<String, dynamic> item) {
    final measureIndex =
        partition.measures.indexWhere((measure) => measure.id == item['measureId']);
    if (measureIndex < 0) return null;
    final meta = measureMeta[measureIndex];
    final unitIndex = (item['unitIndex'] as num?)?.toInt() ?? -1;
    final position = _fractionValue('${item['position'] ?? '0/1'}');
    final sourcePosition = meta.sourceStartUnit + unitIndex + position;
    final beat = meta.startBeats + (sourcePosition - meta.sourceStartOffset) * meta.unitBeats;
    final valid = unitIndex >= 0 &&
        unitIndex < meta.unitCount &&
        position.isFinite &&
        position >= 0 &&
        position <= 1 &&
        sourcePosition >= meta.sourceStartOffset - 1e-9 &&
        sourcePosition <= meta.sourceEndOffset + 1e-9 &&
        beat >= meta.startBeats - 1e-9 &&
        beat <= meta.startBeats + meta.beats + 1e-9;
    return valid ? math.max(0, beat) : null;
  }

  bool validNumber(dynamic value) {
    final n = value is num ? value : num.tryParse('${value ?? ''}');
    return n != null && n >= 1 && n == n.truncate();
  }

  void issue(String code, Map<String, dynamic> item, String message) =>
      repriseIssues.add(RepriseIssue(code, item['id'] as String?, item['type'] as String?, message));

  final repriseItems = partition.annotations
      .where((item) => ['daCapo', 'segno', 'dalSegno'].contains(item['type']))
      .toList();

  final segnoCandidates = <int, List<(Map<String, dynamic>, double)>>{};
  for (final item in repriseItems.where((entry) => entry['type'] == 'segno')) {
    if (!validNumber(item['number'])) {
      issue('segno-number-invalid', item, 'Numéro de Segno invalide : entier positif attendu.');
      continue;
    }
    final beat = anchorBeat(item);
    if (beat == null) {
      issue('position-invalid', item, 'S_${item['number']} : position invalide.');
      continue;
    }
    segnoCandidates
        .putIfAbsent((item['number'] as num).toInt(), () => [])
        .add((item, beat));
  }
  final segnos = <int, (Map<String, dynamic>, double)>{};
  segnoCandidates.forEach((number, list) {
    if (list.length > 1) {
      for (final (item, _) in list) {
        issue('segno-duplicate', item,
            'S_$number est défini plusieurs fois : renvoi ambigu, marqueur ignoré.');
      }
    } else {
      segnos[number] = list.first;
    }
  });

  final jumps = <(String? id, String kind, int? number, double fromBeat, double toBeat, Map<String, dynamic>? item)>[];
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
      jumps.add((item['id'] as String?, 'daCapo', null, beat, 0.0, item));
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
      final number = (item['number'] as num).toInt();
      final target = segnos[number];
      if (target == null) {
        issue(
            'segno-missing',
            item,
            segnoCandidates.containsKey(number)
                ? 'D.S._$number : S_$number est ambigu.'
                : 'D.S._$number renvoie à S_$number, qui n\'existe pas.');
        continue;
      }
      if (target.$2 >= beat - 1e-9) {
        issue('segno-after', item, 'D.S._$number doit se trouver après S_$number.');
        continue;
      }
      jumps.add((item['id'] as String?, 'dalSegno', number, beat, target.$2, item));
    }
  }
  jumps.sort((a, b) => a.$4.compareTo(b.$4));

  final segments = <TimelineSegment>[];
  final takenJumps = <TimelineJump>[];
  {
    final used = <int>{};
    var scoreCursor = 0.0;
    var playCursor = 0.0;
    var pass = 1;
    void pushSegment(double to) {
      final length = to - scoreCursor;
      if (length > 1e-9) {
        segments.add(TimelineSegment(scoreCursor, to, playCursor, pass));
        playCursor += length;
      }
    }

    for (;;) {
      var index = -1;
      for (var i = 0; i < jumps.length; i++) {
        if (used.contains(i)) continue;
        if (jumps[i].$4 >= scoreCursor - 1e-9) {
          index = i;
          break;
        }
      }
      if (index == -1) break;
      used.add(index);
      final jump = jumps[index];
      pushSegment(math.max(scoreCursor, jump.$4));
      takenJumps.add(TimelineJump(jump.$1, jump.$2, jump.$3, jump.$4, jump.$5, jump.$6, playCursor));
      scoreCursor = jump.$5;
      pass += 1;
    }
    pushSegment(cursor);
    if (segments.isEmpty) segments.add(TimelineSegment(0, cursor, 0, 1));
  }
  final lastSegment = segments.last;
  final playbackTotalBeats = lastSegment.playFrom + (lastSegment.scoreTo - lastSegment.scoreFrom);
  final daCapoJump = takenJumps.where((jump) => jump.kind == 'daCapo').firstOrNull;
  final hasDaCapo = daCapoJump != null;
  final hasReprise = takenJumps.isNotEmpty;
  final daCapoBeat = daCapoJump?.playbackBeat;

  final playbackNotes = <TimelineNote>[];
  for (final segment in segments) {
    for (final note in notes) {
      final end = note.startBeats + note.durationBeats;
      if (end <= segment.scoreFrom + 1e-9 || note.startBeats >= segment.scoreTo - 1e-9) continue;
      final start = math.max(note.startBeats, segment.scoreFrom);
      final whole = start == note.startBeats && end <= segment.scoreTo + 1e-9;
      final durationBeats = whole ? note.durationBeats : math.min(end, segment.scoreTo) - start;
      if (durationBeats <= 1e-9) continue;
      final copy = TimelineNote(
        voiceId: note.voiceId,
        measureIndex: note.measureIndex,
        unitIndex: note.unitIndex,
        position: note.position,
        midi: note.midi,
        label: note.label,
        octave: note.octave,
        startBeats: segment.playFrom + start - segment.scoreFrom,
        durationBeats: durationBeats,
      )..scoreStartBeats = start;
      copy.passNumber = segment.pass;
      playbackNotes.add(copy);
    }
  }
  playbackNotes.sort((a, b) => a.startBeats.compareTo(b.startBeats));

  final tempoPoints = <TempoPoint>[];
  for (final item in partition.annotations.where((item) => item['type'] == 'tempo')) {
    final measureIndex = item['measureId'] != null
        ? partition.measures.indexWhere((measure) => measure.id == item['measureId'])
        : -1;
    final storedBpm = ((item['interpretation'] as Map?)?['bpm'] ?? (item['value'] as Map?)?['bpm'])
            as num? ??
        0.0;
    final bpmValue = storedBpm.toDouble();
    if (bpmValue <= 0 || bpmValue.isNaN) continue;
    final bpm = (item['interpretation']?['bpm'] != null)
        ? bpmValue
        : bpmValue * _quarterLength((item['value'] as Map?)?['note'] as String?);
    if (measureIndex < 0) {
      tempoPoints.add(TempoPoint(0, bpm));
      continue;
    }
    final measure = measureMeta[measureIndex];
    final position = _fractionValue('${item['position'] ?? '0/1'}');
    final sourcePosition =
        measure.sourceStartUnit + ((item['unitIndex'] as num?)?.toInt() ?? 0) + position;
    final startBeats =
        measure.startBeats + (sourcePosition - measure.sourceStartOffset) * measure.unitBeats;
    if (sourcePosition < measure.sourceStartOffset - 1e-9 ||
        sourcePosition > measure.sourceEndOffset + 1e-9) {
      continue;
    }
    tempoPoints.add(TempoPoint(startBeats, bpm));
  }
  tempoPoints.sort((a, b) => a.startBeats.compareTo(b.startBeats));
  final metadataTempo = partition.metadata['tempo'] is Map
      ? (partition.metadata['tempo']['bpm'] as num?)?.toDouble()
      : partition.metadata['tempo'] is num
          ? (partition.metadata['tempo'] as num).toDouble()
          : null;
  final initialTempo = tempoPoints
          .where((point) => point.startBeats <= 1e-9)
          .firstOrNull?.bpm ??
      (metadataTempo != null && metadataTempo > 0 ? metadataTempo : 80.0);

  double tempoAtScoreBeat(double beat) {
    var bpm = initialTempo;
    for (final point in tempoPoints) {
      if (point.startBeats <= beat + 1e-9) bpm = point.bpm;
    }
    return bpm;
  }

  // Table de tempo construite séquentiellement : chaque startSeconds dépend
  // du point précédent ; deux points sur le même temps : le dernier l'emporte.
  final normalized = <TempoPoint>[TempoPoint(0, initialTempo)];
  final playbackTempoPoints = <TempoPoint>[];
  for (final segment in segments) {
    playbackTempoPoints.add(TempoPoint(segment.playFrom, tempoAtScoreBeat(segment.scoreFrom)));
    for (final point in tempoPoints) {
      if (point.startBeats > segment.scoreFrom + 1e-9 && point.startBeats < segment.scoreTo - 1e-9) {
        playbackTempoPoints.add(TempoPoint(
            segment.playFrom + point.startBeats - segment.scoreFrom, point.bpm));
      }
    }
  }
  for (final point in playbackTempoPoints) {
    if (point.startBeats <= 1e-9) {
      normalized[0].bpm = point.bpm;
    } else if (point.startBeats < playbackTotalBeats) {
      normalized.add(TempoPoint(point.startBeats, point.bpm));
    }
  }
  normalized.sort((a, b) => a.startBeats.compareTo(b.startBeats));
  final tempoMap = <TempoPoint>[];
  for (final point in normalized) {
    final previous = tempoMap.isEmpty ? null : tempoMap.last;
    if (previous != null && (point.startBeats - previous.startBeats).abs() <= 1e-9) {
      previous.bpm = point.bpm;
      continue;
    }
    point.startSeconds = previous != null
        ? previous.startSeconds + (point.startBeats - previous.startBeats) * 60 / previous.bpm
        : 0.0;
    tempoMap.add(point);
  }

  double secondsAtBeatLocal(double beat) {
    final target = math.max(0, beat);
    var point = tempoMap.isNotEmpty ? tempoMap.first : TempoPoint(0, initialTempo);
    for (final candidate in tempoMap) {
      if (candidate.startBeats <= target + 1e-9) point = candidate;
      else break;
    }
    return point.startSeconds + (target - point.startBeats) * 60 / point.bpm;
  }

  double beatAtSecondsLocal(double seconds) {
    final target = math.max(0, seconds);
    var point = tempoMap.isNotEmpty ? tempoMap.first : TempoPoint(0, initialTempo);
    for (final candidate in tempoMap) {
      if (candidate.startSeconds <= target + 1e-9) point = candidate;
      else break;
    }
    return point.startBeats + (target - point.startSeconds) * point.bpm / 60;
  }

  // Une lecture musicale peut être répétée une fois par couplet : toute la
  // chronologie (reprises comprises) est rejouée, sans modifier les paroles.
  final repetitions = repeatCount > 0 ? repeatCount : 1;
  final cycleSeconds = playbackTotalBeats <= 0 ? 0.0 : secondsAtBeatLocal(playbackTotalBeats);
  final repeatedNotes = <TimelineNote>[];
  final repeatedSegments = <TimelineSegment>[];
  final repeatedTempoMap = <TempoPoint>[];
  final secondsByBeat = <String, double>{};

  for (var repetition = 0; repetition < repetitions; repetition++) {
    final beatOffset = repetition * playbackTotalBeats;
    final secondOffset = repetition * cycleSeconds;
    for (final note in playbackNotes) {
      final copy = TimelineNote(
        voiceId: note.voiceId,
        measureIndex: note.measureIndex,
        unitIndex: note.unitIndex,
        position: note.position,
        midi: note.midi,
        label: note.label,
        octave: note.octave,
        startBeats: note.startBeats + beatOffset,
        durationBeats: note.durationBeats,
      )..scoreStartBeats = note.scoreStartBeats;
      copy.passNumber = note.passNumber;
      copy.coupletPass = repetition + 1;
      repeatedNotes.add(copy);
    }
    for (final segment in segments) {
      repeatedSegments.add(TimelineSegment(
          segment.scoreFrom, segment.scoreTo, segment.playFrom + beatOffset, segment.pass)
        ..coupletPass = repetition + 1);
    }
    for (final point in tempoMap) {
      if (playbackTotalBeats > 0 && point.startBeats >= playbackTotalBeats - 1e-9) continue;
      final offsetPoint =
          TempoPoint(point.startBeats + beatOffset, point.bpm)..startSeconds = point.startSeconds + secondOffset;
      repeatedTempoMap.add(offsetPoint);
      secondsByBeat['${point.startBeats + beatOffset}'] = offsetPoint.startSeconds;
    }
  }

  final repeatedTotalBeats = playbackTotalBeats * repetitions;


  return TimelineResult._(
    notes: repeatedNotes,
    measureStarts: measureMeta,
    totalBeats: repeatedTotalBeats,
    scoreTotalBeats: cursor,
    coupletCount: repetitions,
    hasDaCapo: hasDaCapo,
    hasReprise: hasReprise,
    daCapoBeat: daCapoBeat,
    segments: repeatedSegments,
    jumps: takenJumps,
    repriseIssues: repriseIssues,
    referenceTone: (partition.metadata['referenceTone'] as String?) ?? 'C',
    initialTempo: initialTempo,
    tempoMap: repeatedTempoMap.isEmpty ? tempoMap : repeatedTempoMap,
    playbackTotal: playbackTotalBeats,
    cycleSeconds: cycleSeconds,
    localSecondsAtBeat: secondsAtBeatLocal,
  );
}
