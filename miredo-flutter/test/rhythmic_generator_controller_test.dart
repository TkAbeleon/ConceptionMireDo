import 'package:flutter_test/flutter_test.dart';
import 'package:miredo_flutter/models/measure.dart';
import 'package:miredo_flutter/models/rhythmic_templates.dart';
import 'package:miredo_flutter/state/rhythmic_generator_controller.dart';

void main() {
  group('Templates rythmiques', () {
    test('contiennent les 9 signatures du JS', () {
      expect(kRhythmicTemplates.keys.toSet(), kSignatureOptions.toSet());
    });

    test('nombre de cellules éditables = marqueurs + 1', () {
      // Comme dans script.js : cells = Array(template.length + 1)
      expect(templateForSignature('2/4').length, 1); // 2 cellules
      expect(templateForSignature('4/4').length, 3); // 4 cellules
      expect(templateForSignature('9/8').length, 8); // 9 cellules
    });

    test('4/4 a une petite barre après la 2e unité', () {
      expect(templateForSignature('4/4'), [':', '|', ':']);
    });

    test('9/8 forme trois groupes de trois avec deux petites barres', () {
      expect(
        templateForSignature('9/8'),
        [':', ':', '|', ':', ':', '|', ':', ':'],
      );
    });

    test('signature inconnue retombe sur 4/4', () {
      expect(templateForSignature('13/8'), templateForSignature('4/4'));
      expect(templateForSignature(null), templateForSignature('4/4'));
    });
  });

  group('RhythmicGeneratorController', () {
    test('état initial : 4 lignes, 5 mesures en 4/4', () {
      final c = RhythmicGeneratorController();
      expect(c.lineCount, 4);
      expect(c.measureCount, 5);
      for (final m in c.measures) {
        expect(m.signature, '4/4');
        expect(m.cells.length, 4);
        for (final row in m.cells) {
          expect(row.length, 4); // 4 cellules éditables pour 4/4
          expect(row.every((cell) => cell == ''), isTrue);
        }
      }
    });

    test('clampInteger reproduit la logique JS', () {
      expect(RhythmicGeneratorController.clampInteger('12', 1, 30, 4), 12);
      expect(RhythmicGeneratorController.clampInteger('abc', 1, 30, 4), 4);
      expect(RhythmicGeneratorController.clampInteger('99', 1, 30, 4), 30);
      expect(RhythmicGeneratorController.clampInteger('0', 1, 30, 4), 1);
      expect(RhythmicGeneratorController.clampInteger(7, 1, 30, 4), 7);
    });

    test('setLineCount borne entre 1 et 30', () {
      final c = RhythmicGeneratorController();
      c.setLineCount(0);
      expect(c.lineCount, 1);
      c.setLineCount(50);
      expect(c.lineCount, 30);
      c.setLineCount('7');
      expect(c.lineCount, 7);
    });

    test('setLineCount conserve les valeurs des lignes restantes', () {
      final c = RhythmicGeneratorController();
      c.updateCell(c.measures.first.id, 0, 0, 'd');
      c.updateCell(c.measures.first.id, 3, 1, 's');
      c.setLineCount(2);
      final m = c.measures.first;
      expect(m.cells.length, 2);
      expect(m.cells[0][0], 'd');
      c.setLineCount(4);
      expect(m.cells.length, 4);
      // Comme le JS : les lignes retirées sont perdues, les nouvelles sont vides.
      expect(m.cells[0][0], 'd');
      expect(m.cells[3].every((cell) => cell == ''), isTrue);
    });

    test('addMeasures respecte la quantité et les bornes', () {
      final c = RhythmicGeneratorController();
      c.addMeasures('3/8', 3);
      expect(c.measureCount, 8);
      for (final m in c.measures.skip(5)) {
        expect(m.signature, '3/8');
        expect(m.cells.first.length, 3); // 3 cellules éditables pour 3/8
      }
      c.clearMeasures();
      c.addMeasures('2/4', 100); // borné à 30
      expect(c.measureCount, 30);
    });

    test('changeMeasureSignature réinitialise les cellules', () {
      final c = RhythmicGeneratorController();
      final m = c.measures.first;
      c.updateCell(m.id, 0, 0, 'd');
      c.changeMeasureSignature(m.id, '9/8');
      expect(m.signature, '9/8');
      expect(m.cells.every((row) => row.every((cell) => cell == '')), isTrue);
      expect(m.cells.first.length, 9);
    });

    test('changeMeasureSignature refuse une signature inconnue', () {
      final c = RhythmicGeneratorController();
      final m = c.measures.first;
      final before = m.cells;
      c.changeMeasureSignature(m.id, '13/8');
      expect(m.signature, '4/4');
      expect(identical(m.cells, before), isTrue);
    });

    test('removeMeasure et clearMeasures', () {
      final c = RhythmicGeneratorController();
      final id = c.measures.first.id;
      c.removeMeasure(id);
      expect(c.measureCount, 4);
      c.clearMeasures();
      expect(c.measureCount, 0);
    });

    test('updateCell ignore les index hors limites', () {
      final c = RhythmicGeneratorController();
      final m = c.measures.first;
      c.updateCell(m.id, 99, 0, 'x');
      c.updateCell(m.id, 0, 99, 'x');
      c.updateCell(9999, 0, 0, 'x');
      expect(m.cells.every((row) => row.every((cell) => cell == '')), isTrue);
    });

    test('Measure.resizeLines ajuste la largeur selon la signature', () {
      final m = Measure.empty(id: 1, signature: '4/4', lineCount: 2);
      expect(m.cells[0].length, 4);
      final m2 = Measure.empty(id: 2, signature: '2/4', lineCount: 2);
      expect(m2.cells[0].length, 2);
    });
  });
}
