import 'package:flutter_test/flutter_test.dart';
import 'package:miredo_flutter/domain/model/events.dart';
import 'package:miredo_flutter/domain/model/partition.dart';
import 'package:miredo_flutter/domain/notation/notation.dart';

Event? unitEvent(ParsedUnit unit, String position) => unit.events[position];

void main() {
  group('Séparateurs et mesures', () {
    test('|d:d:d| — trois unités natives', () {
      final parsed = parseVoiceNotation('|d:d:d|', 'v');
      expect(parsed.measures, hasLength(1));
      expect(parsed.measures.first.units, hasLength(3));
      expect(parsed.diagnostics, isEmpty);
    });

    test('|d:d!d:d| — regroupement 4/4', () {
      final parsed = parseVoiceNotation('|d:d!d:d|', 'v');
      expect(parsed.measures.first.units[2].separatorBefore, '!');
    });

    test('|| représente une double barre', () {
      final parsed = parseVoiceNotation('|d:d||', 'v');
      expect(parsed.measures.first.endBar, '||');
    });

    test('séparateurs par défaut selon la signature', () {
      expect(defaultSeparatorForSignature({'numerator': 4, 'denominator': 4}, 2), '!');
      expect(defaultSeparatorForSignature({'numerator': 4, 'denominator': 4}, 1), ':');
      expect(defaultSeparatorForSignature({'numerator': 6, 'denominator': 8}, 3), '!');
      expect(defaultSeparatorForSignature({'numerator': 9, 'denominator': 8}, 6), '!');
      expect(defaultSeparatorForSignature({'numerator': 3, 'denominator': 4}, 2), ':');
    });

    test('mesure vide : emptyMeasureNotation', () {
      expect(emptyMeasureNotation({'numerator': 4, 'denominator': 4, 'display': '4/4'}),
          '::!:|');
      expect(emptyMeasureNotation({'numerator': 3, 'denominator': 4}), ':::|');
      expect(emptyMeasureNotation({'numerator': 9, 'denominator': 8}), ':::!::!::|');
    });
  });

  group('Subdivisions binaires', () {
    test('d.d — deux moitiés', () {
      final unit = parseVoiceNotation('|d.d|', 'v').measures.first.units.first;
      expect(unit.slots, hasLength(2));
      expect(unit.slots[0].position, '0/2');
      expect(unit.slots[1].position, '1/2');
    });

    test('d.,d — note 1/2, silence 1/4, note 1/4', () {
      final unit = parseVoiceNotation('|d.,d|', 'v').measures.first.units.first;
      expect(unitEvent(unit, '0/4')!.kind, 'note');
      expect(unitEvent(unit, '2/4')!.isSilence, isTrue);
      expect(unitEvent(unit, '3/4')!.kind, 'note');
    });

    test('.d — contretemps', () {
      final unit = parseVoiceNotation('|.d|', 'v').measures.first.units.first;
      expect(unitEvent(unit, '0/2')!.isSilence, isTrue);
      expect(unitEvent(unit, '1/2')!.kind, 'note');
    });

    test('d,d .d ,d — quatre quarts', () {
      final unit = parseVoiceNotation('|d,d .d ,d|', 'v').measures.first.units.first;
      expect(unit.slots, hasLength(4));
      expect(unit.slots.every((s) => s.duration.toString() == '1/4'), isTrue);
    });

    test('d,-.d — note 1/4, prolongation 1/4, note 1/2', () {
      final unit = parseVoiceNotation('|d,-.d|', 'v').measures.first.units.first;
      expect(unitEvent(unit, '0/4')!.kind, 'note');
      expect(unitEvent(unit, '1/4')!.kind, 'prolongation');
      expect(unitEvent(unit, '2/4')!.kind, 'note');
    });
  });

  group('Répartition implicite', () {
    test('ddd — trois tiers (dénominateur conservé)', () {
      final unit = parseVoiceNotation('|ddd|', 'v').measures.first.units.first;
      expect(unit.slots[0].position, '0/3');
      expect(unit.slots[1].position, '1/3');
      expect(unit.slots[2].position, '2/3');
    });

    test('d-d — 2/3 puis 1/3', () {
      final unit = parseVoiceNotation('|d-d|', 'v').measures.first.units.first;
      expect(unitEvent(unit, '0/3')!.kind, 'note');
      expect(unitEvent(unit, '1/3')!.kind, 'prolongation');
      expect(unitEvent(unit, '2/3')!.kind, 'note');
    });

    test('triolet et sextolet détectés', () {
      expect(parseVoiceNotation('|d.d.d|', 'v').measures.first.units.first.tuplet, 3);
      expect(parseVoiceNotation('|d.d.d.d.d.d|', 'v').measures.first.units.first.tuplet, 6);
    });

    test('prolongation orpheline : diagnostic', () {
      final parsed = parseVoiceNotation('|-d|', 'v');
      expect(parsed.diagnostics, isNotEmpty);
    });
  });

  group('Mélismes et transitions', () {
    test('[dri]m — mélisme sur les notes intérieures (d et ri)', () {
      final unit = parseVoiceNotation('|[dri]m|', 'v').measures.first.units.first;
      expect(unitEvent(unit, '0/3')!.melisma?['start'], true);
      expect(unitEvent(unit, '1/3')!.melisma?['start'], true);
      expect(unitEvent(unit, '2/3')!.melisma, isNull);
    });

    test('(X) écrit dans la note : diagnostic d\'erreur', () {
      final parsed = parseVoiceNotation('|(l_1)s|', 'v');
      expect(parsed.diagnostics.any((d) => d.severity == 'error'), isTrue);
    });
  });

  group('Reconstruction du modèle', () {
    test('les séparateurs communs et les voix sont alignés', () {
      final partition = createPartition();
      partition.voices
        ..clear()
        ..addAll([Voice(id: 's1', name: 'V1'), Voice(id: 's2', name: 'V2')]);
      partition.sourceByVoice
        ..clear()
        ..addAll({'s1': '|d:d:d:d|', 's2': '|d:d!d:d|'});
      rebuildPartitionFromNotation(partition);
      expect(partition.measures.first.units, hasLength(4));
      // Le séparateur est commun à la mesure : pris sur la première voix.
      expect(partition.measures.first.units[2].separatorBefore, ':');
    });

    test('mesures incomplètes : diagnostic de signature', () {
      final partition = createPartition();
      partition.sourceByVoice['soprano'] = '|d:d|';
      rebuildPartitionFromNotation(partition);
      expect(partition.diagnostics.any((d) => d.message.contains('4 attendues')), isTrue);
    });

    test('anacrouse conservée (isPickup, pickupPosition)', () {
      final partition = createPartition();
      partition.measures.first.isPickup = true;
      partition.measures.first.pickupPosition = '3/1';
      partition.sourceByVoice['soprano'] = ':d!d:d:d|:d:d!d:d|';
      rebuildPartitionFromNotation(partition);
      expect(partition.measures.first.isPickup, isTrue);
      expect(partition.measures.first.units.length, inInclusiveRange(1, 4));
    });

    test('les propriétés fonctionnelles (mélisme) survivent à l\'édition', () {
      final partition = createPartition();
      partition.sourceByVoice['soprano'] = '|[dri]m:d:d:d|';
      rebuildPartitionFromNotation(partition);
      expect(
          partition.measures.first.units[0].voices['soprano']!.events['0/3']!.melisma,
          isNotNull);
      partition.sourceByVoice['soprano'] = '|[dri]m:f:d:s|';
      rebuildPartitionFromNotation(partition);
      expect(
          partition.measures.first.units[0].voices['soprano']!.events['0/3']!.melisma,
          isNotNull);
    });

    test('replaceUnitSource et replaceUnitSeparator', () {
      final source = '|d:d!d:d|';
      expect(replaceUnitSource(source, 0, 1, 'm.f'), '|d:m.f!d:d|');
      expect(replaceUnitSeparator(source, 0, 1, '!'), '|d:d!d:d|');
    });

    test('reprise d\'anacrouse : le marqueur de début est conservé', () {
      final source = ':d:d|';
      // La mesure vide ajoutée ouvre sur '|' : la barre se lit comme double
      // barre, comportement de référence du portage JavaScript.
      expect(replaceUnitSource(source, 1, 0, 'm'), ':d:d||m|');
    });
  });

  group('Graphie', () {
    test('traditionalPitch conserve la graphie écrite', () {
      final unit = parseVoiceNotation('|mi|', 'v').measures.first.units.first;
      expect(traditionalPitch(unitEvent(unit, '0/1')!), 'mi');
    });
  });
}
