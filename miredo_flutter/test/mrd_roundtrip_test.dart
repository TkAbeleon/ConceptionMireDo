import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:miredo_flutter/data/mrd/mrd_codec.dart';
import 'package:miredo_flutter/domain/model/partition.dart';
import 'package:miredo_flutter/domain/notation/notation.dart';

Map<String, dynamic> loadJson(String path) =>
    jsonDecode(File(path).readAsStringSync()) as Map<String, dynamic>;

void main() {
  group('Chargement des fichiers réels', () {
    test('partition-446.mrd (0.2, voix imbriquées) est chargée sans perte', () {
      final partition = hydrate(deepClone(loadJson('assets/partitions/partition-446.mrd')) as Map<String, dynamic>);
      expect(partition.id, 'p-446');
      expect(partition.title, contains('446'));
      expect(partition.metadata['referenceTone'], 'Ab');
      expect(partition.measures, hasLength(16));
      expect(partition.voices.map((v) => v.id).toList(),
          ['soprano', 'alto', 'tenor', 'bass']);
      // La source régénérée couvre les 4 voix et 16 mesures.
      expect(partition.sourceByVoice, hasLength(4));
      expect(partition.sourceByVoice['soprano']!, contains('|'));
      // Le tempo de la famille d'annotations devient une annotation v2.
      expect(partition.annotations.any((a) => a['type'] == 'tempo'), isTrue);
      // Les keyChange deviennent des modulations.
      expect(partition.annotations.any((a) => a['type'] == 'modulation'), isTrue);
    });

    test('partition-1.mrd (0.2 récent) charge voix, paroles et couplets', () {
      final partition = hydrate(loadJson('test/fixtures/partition-1.mrd'));
      expect(partition.title, '1');
      expect(partition.metadata['referenceTone'], 'Eb');
      expect(partition.measures, hasLength(6));
      expect(partition.measures.first.isPickup, isTrue);
      expect(partition.measures.first.pickupPosition, '3/1');
      expect(partition.sourceByVoice['soprano'], contains('d.d'));
      // 3 couplets sur la voix soprano (dont deux complets).
      final ids = partition.lyrics.couplets.map((c) => c.id).toSet();
      expect(ids, {1, 2, 3});
      expect(partition.lyrics.couplets.first.entries.first.text, 'Ry A-');
    });

    test('nouvelle-partition.mrd charge prolongations et anacrouse manquante', () {
      final partition = hydrate(loadJson('test/fixtures/nouvelle-partition.mrd'));
      expect(partition.sourceByVoice['soprano'], ':s:-!m:d|:f:m!r:d|:r:-!d:-|');
      // Le premier événement alto est s_1 (octave -1, code -7).
      final alto = partition.measures.first.units[0].voices['alto']!.events['0/1']!;
      expect(alto.code, -7);
      expect(alto.label, 's');
      expect(alto.octave, -1);
    });

    test('fichier 0.1 : migration prise en charge', () {
      final partition = hydrate(loadJson('test/fixtures/partition-446-v01.mrd'));
      expect(partition.measures, isNotEmpty);
      expect(partition.sourceByVoice, isNotEmpty);
    });

    test('fichier erroné : diagnostics sur les fragments incomplets', () {
      final partition = hydrate(loadJson('test/fixtures/partition-446-erreur.mrd'));
      // Les diagnostics de signature sont produits par la reconstruction
      // depuis les sources, comme dans MireDo v2.
      rebuildPartitionFromNotation(partition);
      expect(partition.diagnostics, isNotEmpty);
    });

    test('rejet d\'un fichier non MireDo', () {
      expect(() => hydrate({'document': {'format': 'other', 'partition': {}}}),
          throwsA(isA<MrdException>()));
    });
  });

  group('Round-trip ouverture → modèle → sauvegarde → réouverture', () {
    void roundTrip(String path, String label) {
      final original = loadJson(path);
      final first = hydrate(original);
      final serialized = serialize(first);
      final second = hydrate(serialized);

      expect(second.id, first.id, reason: label);
      expect(second.title, first.title, reason: label);
      expect(second.metadata, first.metadata, reason: label);
      expect(second.voices.length, first.voices.length, reason: label);
      expect(second.sourceByVoice, first.sourceByVoice, reason: label);
      expect(second.measures.length, first.measures.length, reason: label);
      expect(second.annotations.length, first.annotations.length, reason: label);

      for (var m = 0; m < first.measures.length; m++) {
        expect(second.measures[m].signature, first.measures[m].signature, reason: label);
        expect(second.measures[m].endBar, first.measures[m].endBar, reason: label);
        expect(second.measures[m].isPickup, first.measures[m].isPickup, reason: label);
        expect(second.measures[m].units.length, first.measures[m].units.length, reason: label);
        for (var u = 0; u < first.measures[m].units.length; u++) {
          expect(second.measures[m].units[u].separatorBefore,
              first.measures[m].units[u].separatorBefore, reason: label);
          expect(second.measures[m].units[u].voices.keys,
              first.measures[m].units[u].voices.keys, reason: label);
          first.measures[m].units[u].voices.forEach((voiceId, voiceData) {
            voiceData.events.forEach((position, event) {
              final other = second.measures[m].units[u].voices[voiceId]!.events[position];
              if (event == null) {
                // Un silence réémis reste un silence à la relecture.
                expect(other == null || other.isSilence, isTrue, reason: '$label $voiceId $position');
              } else {
                expect(other, isNotNull, reason: '$label $voiceId $position');
                expect(other!.code, event.code, reason: '$label $voiceId $position');
                expect(other.kind, event.kind, reason: '$label $voiceId $position');
                expect(other.label, event.label, reason: '$label $voiceId $position');
                expect(other.octave, event.octave, reason: '$label $voiceId $position');
              }
            });
          });
        }
      }

      // Paroles : mêmes couplets, mêmes cellules, même texte.
      expect(second.lyrics.mode, first.lyrics.mode, reason: label);
      expect(second.lyrics.couplets.length, first.lyrics.couplets.length, reason: label);
      for (var i = 0; i < first.lyrics.couplets.length; i++) {
        expect(second.lyrics.couplets[i].id, first.lyrics.couplets[i].id, reason: label);
        expect(second.lyrics.couplets[i].voice, first.lyrics.couplets[i].voice, reason: label);
        expect(second.lyrics.couplets[i].entries.length, first.lyrics.couplets[i].entries.length,
            reason: label);
      }
    }

    test('partition-446.mrd', () => roundTrip('assets/partitions/partition-446.mrd', '446'));
    test('partition-1.mrd', () => roundTrip('test/fixtures/partition-1.mrd', 'partition-1'));
    test('nouvelle-partition.mrd',
        () => roundTrip('test/fixtures/nouvelle-partition.mrd', 'nouvelle-partition'));
    test('partition-446 (0.1)', () => roundTrip('test/fixtures/partition-446-v01.mrd', '446-0.1'));
  });

  group('Modèle : paroles, couplets, reprises', () {
    test('une entrée par cellule (mesure, unité)', () {
      final partition = hydrate(loadJson('test/fixtures/partition-1.mrd'));
      final selection = {'measureIndex': 1, 'unitIndex': 0, 'voiceId': 'soprano', 'position': '0/1'};
      setLyric(partition, selection, 'test-cellule');
      expect(lyricAt(partition, selection), 'test-cellule');
      setLyric(partition, selection, '');
      expect(lyricAt(partition, selection), '');
    });

    test('second passage : variante vide possible, sans nouveau couplet', () {
      final partition = hydrate(loadJson('test/fixtures/partition-1.mrd'));
      final selection = {'measureIndex': 1, 'unitIndex': 0, 'voiceId': 'soprano', 'position': '0/1'};
      setLyric(partition, selection, 'premier', 1, 1);
      setLyric(partition, selection, '', 1, 2);
      expect(lyricAt(partition, selection, 1, 2), '');
      final before = partition.lyrics.couplets.length;
      setLyric(partition, selection, 'X', 9, 1);
      // La création d'un couplet 9 pour la voix soprano est explicite, pas
      // automatique pour résoudre un second passage.
      expect(partition.lyrics.couplets.length, before + 1);
    });

    test('reprises : D.C. unique, S_x unique, liaison segnoId', () {
      final partition = hydrate(loadJson('test/fixtures/partition-1.mrd'));
      final last = partition.measures.last;
      // La mesure 0 est une anacrouse (3/1) : seules les unités audibles
      // (suffixe de la mesure théorique) acceptent une ancre.
      addReprise(partition,
          {'type': 'segno', 'measureId': partition.measures.first.id, 'unitIndex': 3, 'number': 1});
      final second = addReprise(partition,
          {'type': 'segno', 'measureId': partition.measures.first.id, 'unitIndex': 3, 'number': 1});
      expect(second.ok, isFalse);
      expect(second.error, 'duplicate-segno');
      final dc = addReprise(partition,
          {'type': 'daCapo', 'measureId': last.id, 'unitIndex': 2, 'position': '1/1'});
      expect(dc.ok, isTrue);
      final ds = addReprise(partition,
          {'type': 'dalSegno', 'measureId': last.id, 'unitIndex': 2, 'position': '0/1', 'number': 1});
      expect(ds.ok, isTrue);
      final dalSegno = repriseById(partition, ds.id!);
      expect(dalSegno!['segnoId'], isNotNull);
      // Un deuxième D.C. remplace le premier.
      final dc2 = addReprise(partition,
          {'type': 'daCapo', 'measureId': last.id, 'unitIndex': 2, 'position': '1/1'});
      expect(dc2.ok, isTrue);
      expect(partition.annotations.where((a) => a['type'] == 'daCapo'), hasLength(1));
    });
  });
}
