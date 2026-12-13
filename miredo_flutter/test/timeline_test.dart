import 'package:flutter_test/flutter_test.dart';
import 'package:miredo_flutter/domain/model/partition.dart';
import 'package:miredo_flutter/domain/timeline/timeline.dart';

void main() {
  test('hauteurs calculées : référence C, portée 0 → MIDI 60 pour d', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d:r|m:f|';
    rebuildPartitionFromNotation(partition);
    final timeline = buildTimeline(partition);
    final notes = timeline.notes.where((n) => n.voiceId == 'soprano').toList();
    expect(notes.map((n) => n.midi).toList(), [60, 62, 64, 65]);
  });

  test('hauteurs graves : code ≤ -3 converti (+2)', () {
    final partition = createPartition();
    partition.sourceByVoice['bass'] = '|s_1:s_1|';
    rebuildPartitionFromNotation(partition);
    final timeline = buildTimeline(partition);
    final notes = timeline.notes.where((n) => n.voiceId == 'bass').toList();
    // s_1 : coordonnée -5, registre de la Basse (-1 octave) → MIDI 43
    expect(notes.map((n) => n.midi).toList(), [43.0, 43.0]);
  });

  test('référence de portée : -1 descend d\'une octave', () {
    final partition = createPartition();
    partition.sourceByVoice['tenor'] = '|d:d|';
    rebuildPartitionFromNotation(partition);
    final timeline = buildTimeline(partition);
    final notes = timeline.notes.where((n) => n.voiceId == 'tenor').toList();
    expect(notes.map((n) => n.midi).toList(), [48, 48]);
  });

  test('silence interrompt la chaîne de prolongation', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d.-d:|';
    rebuildPartitionFromNotation(partition);
    final timeline = buildTimeline(partition);
    final notes = timeline.notes.where((n) => n.voiceId == 'soprano').toList();
    expect(notes, hasLength(2));
  });

  test('durations exactes en 4/4 et 6/8', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d:d!d:d|';
    rebuildPartitionFromNotation(partition);
    final timeline = buildTimeline(partition);
    expect(timeline.notes.first.durationBeats, 1); // unité 4/4 = 1 noire

    // Le dénominateur de la signature détermine la valeur de l'unité :
    // en 6/8, une unité native vaut une croche (1/2 noire).
    final compound = createPartition();
    compound.metadata['timeSignature'] = {'numerator': 6, 'denominator': 8};
    // Un changement de signature met à jour la signature des mesures.
    compound.measures.first.signature = {'numerator': 6, 'denominator': 8, 'display': '6/8'};
    compound.sourceByVoice['soprano'] = '|d:d:d!d:d:d|';
    rebuildPartitionFromNotation(compound);
    final timeline68 = buildTimeline(compound);
    expect(timeline68.notes.first.durationBeats, 0.5); // unité 6/8 = 1/2 noire
  });

  test('tempo par défaut 80 noires/minute ; 4 unités 4/4 = 3 secondes', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d:d!d:d|';
    rebuildPartitionFromNotation(partition);
    final timeline = buildTimeline(partition);
    expect(timeline.initialTempo, 80);
    expect(timeline.secondsAtBeat(timeline.totalBeats), closeTo(3.0, 1e-6));
  });

  test('changement de référence dès le début de l\'unité indiquée', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d:d!d:d|:d:d!d:d|';
    rebuildPartitionFromNotation(partition);
    final measure = partition.measures[1];
    addModulation(partition, measure.id!, 0, 'Db');
    final timeline = buildTimeline(partition);
    final notes = timeline.notes.where((n) => n.voiceId == 'soprano').toList();
    // Mesure 2 : d = Db → 60 + 1 = 61
    expect(notes.where((n) => n.measureIndex == 1).map((n) => n.midi).first, 61);
  });

  test('anacrouse : la fenêtre audible démarre au point de levée', () {
    final partition = createPartition();
    partition.measures.first.isPickup = true;
    partition.measures.first.pickupPosition = '3/1';
    partition.sourceByVoice['soprano'] = ':d!d:d:d|:d:d!d:d|';
    rebuildPartitionFromNotation(partition);
    final timeline = buildTimeline(partition);
    // Une anacrouse à 3/1 ne garde qu'une noire audible dans la mesure 0.
    final measureBeats = timeline.measureStarts.first.beats;
    expect(measureBeats, closeTo(1.0, 1e-6));
  });

  test('D.C. : un seul saut, un segment de plus', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d:d!d:d|:d:d!d:d|';
    rebuildPartitionFromNotation(partition);
    final last = partition.measures.last;
    addReprise(partition, {'type': 'daCapo', 'measureId': last.id, 'unitIndex': 3, 'position': '1/1'});
    final timeline = buildTimeline(partition);
    expect(timeline.hasDaCapo, isTrue);
    expect(timeline.segments.length, 2);
    expect(timeline.jumps.length, 1);
    expect(timeline.repriseIssues, isEmpty);
  });

  test('S_x / D.S._x : le renvoi vise le Segno du même numéro', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d:d!d:d|:d:d!d:d|:d:d!d:d|';
    rebuildPartitionFromNotation(partition);
    addReprise(partition,
        {'type': 'segno', 'measureId': partition.measures[1].id, 'unitIndex': 0, 'position': '0/1', 'number': 1});
    addReprise(partition,
        {'type': 'dalSegno', 'measureId': partition.measures[2].id, 'unitIndex': 0, 'position': '0/1', 'number': 1});
    final timeline = buildTimeline(partition);
    expect(timeline.hasReprise, isTrue);
    expect(timeline.jumps.single.kind, 'dalSegno');
    expect(timeline.jumps.single.number, 1);
    // Le D.S. renvoie au S_1 : toBeat correspond au début de la mesure 2.
    expect(timeline.jumps.single.toBeat, closeTo(4.0, 1e-6));
  });

  test('répétition par couplets : toute la musique est rejouée', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d:d!d:d|';
    rebuildPartitionFromNotation(partition);
    final single = buildTimeline(partition, repeatCount: 1);
    final triple = buildTimeline(partition, repeatCount: 3);
    expect(triple.coupletCount, 3);
    expect(triple.notes.length, single.notes.length * 3);
    expect(triple.totalBeats, closeTo(single.totalBeats * 3, 1e-6));
    expect(triple.notes.map((n) => n.coupletPass).toSet(), {1, 2, 3});
  });

  test('second passage : passAtPlaybackBeat plafonné à 2', () {
    final partition = createPartition();
    partition.sourceByVoice['soprano'] = '|d:d!d:d|:d:d!d:d|';
    rebuildPartitionFromNotation(partition);
    addReprise(partition, {
      'type': 'daCapo',
      'measureId': partition.measures.last.id,
      'unitIndex': 3,
      'position': '1/1',
    });
    final timeline = buildTimeline(partition);
    expect(timeline.passAtPlaybackBeat(0), 1);
    // Le second passage commence là où le D.C. renvoie, soit après la
    // première lecture complète (8 noires ici).
    expect(timeline.passAtPlaybackBeat(5), 1);
    expect(timeline.passAtPlaybackBeat(9), 2);
  });
}
