import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:miredo_flutter/mrd/model.dart';
import 'package:miredo_flutter/mrd/notation.dart';
import 'package:miredo_flutter/mrd/timeline.dart';

void _run(String source) {
  final partition = parsePartitionString(source);
  expect(partition.measures, isNotEmpty);
  final rebuilt = rebuildPartitionFromNotation(partition);
  expect(rebuilt.measures, isNotEmpty);
  // Chaque voix doit avoir des tokens pour les unités remplies
  final firstVoiced = rebuilt.measures.first.units
      .map((u) => u.voices.values.any((v) => v.tokens.isNotEmpty))
      .where((e) => e)
      .length;
  expect(firstVoiced, greaterThan(0));

  final timeline = buildTimeline(rebuilt);
  expect(timeline.notes, isNotEmpty);
  expect(timeline.totalBeats, greaterThan(0));
  expect(timeline.measureStarts, isNotEmpty);
  // Notes dans la plage MIDI
  for (final note in timeline.notes) {
    expect(note.midi, inInclusiveRange(0, 127));
    expect(note.durationBeats, greaterThan(0));
  }
  // Conversion tempo cohérente
  final seconds = timeline.secondsAtBeat(timeline.totalBeats);
  expect(seconds, greaterThan(0));
  final back = timeline.beatAtSeconds(seconds);
  expect(back, closeTo(timeline.totalBeats, 0.5));
}

void main() {
  test('hydrate + rebuild + timeline sur partition réelle 0.2', () {
    final file = File('../01 - Vision/partitions_mrd/001_hira_fitsinjovana_1.mrd');
    if (file.existsSync()) {
      _run(file.readAsStringSync());
      return;
    }
    final alt = File('/home/tsikynyantsa/Projets/ConceptionMireDo/01 - Vision/partitions_mrd/001_hira_fitsinjovana_1.mrd');
    expect(alt.existsSync(), isTrue, reason: 'partition de référence introuvable');
    _run(alt.readAsStringSync());
  });

  test('hydrate + timeline sur partition héritée partition-446.mrd', () {
    final file = File('/home/tsikynyantsa/Projets/ConceptionMireDo/miredo-v2/partition-446.mrd');
    if (!file.existsSync()) return;
    _run(file.readAsStringSync());
  });
}
