import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:miredo_flutter/mrd/frac.dart';
import 'package:miredo_flutter/mrd/model.dart';
import 'package:miredo_flutter/score/score_layout.dart';

Partition _loadPartition() {
  final candidates = [
    File('/home/tsikynyantsa/Projets/ConceptionMireDo/miredo-v2/partition-446.mrd'),
    File('/home/tsikynyantsa/Projets/ConceptionMireDo/01 - Vision/partitions_mrd/001_hira_fitsinjovana_1.mrd'),
    File('../01 - Vision/partitions_mrd/001_hira_fitsinjovana_1.mrd'),
  ];
  for (final file in candidates) {
    if (file.existsSync()) return parsePartitionString(file.readAsStringSync());
  }
  fail('partition de référence introuvable');
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('scoreFontSize reste dans les bornes 13–16', () {
    expect(scoreFontSize(300), 13);
    expect(scoreFontSize(5000), 16);
    expect(scoreFontSize(800), closeTo(9 + 800 * 0.008, 0.001));
    expect(scoreFontSize(1200), 16);
  });

  test('voiceAbbreviation produit des initiales courtes', () {
    expect(voiceAbbreviation('Soprano'), 'S');
    expect(voiceAbbreviation('Voix 1'), 'V1');
    expect(voiceAbbreviation(''), '·');
  });

  test('la largeur musicale tient compte des marques de transition', () {
    final voice = UnitVoiceData(
      tokens: const [
        RhythmicToken(type: 'note', written: 'd', label: 'd', index: 0),
        RhythmicToken(type: 'hold', written: '–', index: 1),
        RhythmicToken(type: 'note', written: 'm', label: 'm', index: 2),
      ],
      slots: [
        RhythmicSlot(
          tokenIndex: 0,
          kind: 'note',
          start: Frac.zero,
          duration: Frac(1, 2),
          position: '0/1',
        ),
      ],
    );
    final plainWidth = noteEm(voice, 0, 1);
    final markedWidth = noteEm(
      voice,
      0,
      1,
      transitions: const {'voice:measure:0:0/1': '♯'},
      transitionPrefix: 'voice:measure:0:',
    );
    expect(markedWidth, greaterThan(plainWidth));
  });

  test('buildScoreSystems produit des systèmes cohérents', () {
    final partition = _loadPartition();
    final systems = buildScoreSystems(partition, width: 1200);
    expect(systems, isNotEmpty);

    var covered = 0;
    for (final system in systems) {
      // Au plus 4 mesures par système.
      expect(system.endMeasure - system.startMeasure,
          lessThanOrEqualTo(kMaxSystemMeasures));
      covered += system.endMeasure - system.startMeasure;
      // Chaque système a des colonnes et des rangées de voix.
      expect(system.columns.where((c) => c.kind == ScoreColumnKind.unit),
          isNotEmpty);
      expect(
          system.rows.where((r) => r.kind == ScoreRowKind.voice).length,
          partition.voices.length);
      // Les barres de fin de mesure existent.
      expect(system.columns.where((c) => c.kind == ScoreColumnKind.bar),
          isNotEmpty);
      // Largeurs positives et somme ≈ largeur de grille.
      expect(system.columnWidths.every((w) => w >= 0), isTrue);
      expect(system.columnWidths.fold<double>(0, (a, b) => a + b),
          closeTo(system.columns.fold<double>(
              0,
              (s, c) =>
                  s +
                  (c.kind == ScoreColumnKind.unit
                      ? system.columnWidths[system.columns.indexOf(c)]
                      : c.em * system.fontSize)),
              0.001));
    }
    expect(covered, partition.measures.length);
  });

  test('les systèmes se resserrent sur écran étroit', () {
    final partition = _loadPartition();
    final wide = buildScoreSystems(partition, width: 1400);
    final narrow = buildScoreSystems(partition, width: 380);
    expect(narrow.length, greaterThanOrEqualTo(wide.length));
  });

  test('unitClipWindow gère l’anacrouse', () {
    final partition = _loadPartition();
    if (!partition.measures.first.isPickup) return;
    // La première mesure est une anacrouse : certaines unités sont masquées.
    final clips = [
      for (var i = 0; i < partition.measures.first.units.length; i++)
        unitClipWindow(partition, 0, i),
    ];
    expect(clips.any((c) => c[1] <= c[0]), isTrue,
        reason: 'au moins une unité d’anacrouse doit être masquée');
  });

  test('lyricTextAt retrouve le texte d’une syllabe', () {
    final partition = _loadPartition();
    final couplets = (partition.lyrics['couplets'] as List? ?? []);
    if (couplets.isEmpty) return;
    final couplet = couplets.first as Map;
    final voice = '${couplet['voice']}';
    Map? entry;
    for (final e in (couplet['entries'] as List? ?? [])) {
      if (e is Map && '${e['text'] ?? ''}'.trim().isNotEmpty) {
        entry = e;
        break;
      }
    }
    if (entry == null) return;
    final text = lyricTextAt(
      partition,
      voice,
      (couplet['id'] as num).toInt(),
      (entry['measure'] as num).toInt(),
      (entry['unit'] as num).toInt(),
    );
    expect(text, isNotEmpty);
    expect(text, contains('${entry['text']}'));
  });

  test('repriseIssueIds ne plante pas sur partition avec D.C.', () {
    final partition = _loadPartition();
    final issues = repriseIssueIds(partition);
    expect(issues, isA<Set<String>>());
  });
}
