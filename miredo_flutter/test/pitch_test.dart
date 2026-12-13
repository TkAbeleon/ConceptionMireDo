import 'package:flutter_test/flutter_test.dart';
import 'package:miredo_flutter/domain/pitch/pitch.dart';

void main() {
  group('Hauteur et degrés', () {
    test('sept degrés fondamentaux', () {
      expect(parsePitch('d')!.chromatic, 0);
      expect(parsePitch('r')!.chromatic, 2);
      expect(parsePitch('m')!.chromatic, 4);
      expect(parsePitch('f')!.chromatic, 5);
      expect(parsePitch('s')!.chromatic, 7);
      expect(parsePitch('l')!.chromatic, 9);
      expect(parsePitch('t')!.chromatic, 11);
    });

    test('altérations ascendantes (i)', () {
      for (final pair in ['di:1', 'ri:3', 'mi:5', 'fi:6', 'si:8', 'li:10', 'ti:12']) {
        final parts = pair.split(':');
        expect(parsePitch(parts[0])!.chromatic, int.parse(parts[1]), reason: pair);
      }
    });

    test('formes descendantes valides, y compris rares', () {
      // de (t abaissé), ra, ma, fe, se, la, to — toutes -1 demi-ton
      expect(parsePitch('de')!.chromatic, -1); // de = t_1 (équivalence à l'octave)
      expect(parsePitch('ra')!.chromatic, 1);
      expect(parsePitch('ma')!.chromatic, 3);
      expect(parsePitch('fe')!.chromatic, 4);
      expect(parsePitch('se')!.chromatic, 6);
      expect(parsePitch('la')!.chromatic, 8);
      expect(parsePitch('to')!.chromatic, 10);
      expect(parsePitch('da')!.chromatic, -1);
      expect(parsePitch('re')!.chromatic, 1);
      expect(parsePitch('do')!.chromatic, -1);
    });

    test('équivalences enharmoniques sans perte de graphie', () {
      expect(parsePitch('mi')!.chromatic, parsePitch('f')!.chromatic);
      expect(parsePitch('se')!.chromatic, parsePitch('fi')!.chromatic);
      expect(parsePitch('de')!.chromatic, parsePitch('t_1')!.chromatic); // de = t à l'octave inférieure
      // La graphie reste distincte : aucune normalisation.
      expect(parsePitch('mi')!.label, 'mi');
      expect(parsePitch('f')!.label, 'f');
    });

    test('octaves numériques et apostrophes', () {
      expect(parsePitch('d1')!.chromatic, 12);
      expect(parsePitch('d_1')!.chromatic, -12);
      expect(parsePitch('m2')!.chromatic, 28);
      expect(parsePitch("d'")!.chromatic, 12);
      expect(parsePitch("d''")!.chromatic, 24);
      expect(parsePitch('di_1')!.chromatic, -11);
    });
  });

  group('Codes des événements', () {
    test('code = coordonnée pour 0 et positifs', () {
      expect(eventCode('d'), 0);
      expect(eventCode('s'), 7);
      expect(eventCode('d', 1), 12);
    });

    test('décalage de 2 pour les hauteurs graves (code ≤ -3)', () {
      expect(eventCode('t', -1), -3); // t_1, coordonnée -1
      expect(eventCode('s', -1), -7); // s_1, coordonnée -5
      expect(eventCode('d', -1), -14); // d_1, coordonnée -12
      expect(coordinateFromCode(-3), -1);
      expect(coordinateFromCode(-7), -5);
      expect(coordinateFromCode(-14), -12);
    });

    test('-1 et -2 ne sont jamais des notes graves', () {
      expect(coordinateFromCode(-1), -1);
      expect(coordinateFromCode(-2), -2);
    });

    test('références tonales : dièses normalisés en bémols', () {
      expect(normalizeReferenceTone('C#'), 'Db');
      expect(normalizeReferenceTone('F#'), 'Gb');
      expect(normalizeReferenceTone('Ab'), 'Ab');
      expect(normalizeReferenceTone('X'), null);
    });

    test('rendu typographique sans modification de la donnée', () {
      expect(formatPitch('d', 1), 'd¹');
      expect(formatPitch('d', -1), 'd₁');
      expect(formatPitch('m', 2), 'm²');
    });
  });
}
