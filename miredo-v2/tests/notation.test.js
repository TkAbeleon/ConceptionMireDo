import test from 'node:test';
import assert from 'node:assert/strict';

import { eventCode, formatPitch, parsePitch, PITCHES, PITCH_LABELS } from '../src/domain/pitch.js';
import {
  defaultSeparatorForSignature, emptyMeasureNotation, noteDisplay, parseVoiceNotation,
  rebuildPartitionFromNotation, replaceUnitSeparator, replaceUnitSource, traditionalPitch,
} from '../src/domain/notation.js';
import { createPartition, hydrate } from '../src/domain/model.js';

test('table chromatique documentée : d=0 … t=11, d suivant=12', () => {
  const expected = [['d', 0], ['di', 1], ['r', 2], ['ri', 3], ['m', 4], ['f', 5], ['fi', 6], ['s', 7], ['si', 8], ['l', 9], ['te', 10], ['t', 11]];
  for (const [label, code] of expected) assert.equal(eventCode(label), code);
  for (const item of PITCHES) assert.equal(eventCode(item.label), item.chromatic);
});

test('normalise les anciennes notes avec octave dans label pour les afficher en indice', () => {
  const partition = hydrate({
    document: {
      format: 'mrd', version: '0.1',
      partition: {
        id: 'legacy-octave', title: 'Octave ancienne', metadata: { referenceTone: 'C' },
        measures: [{ index: 1, signature: { numerator: 4, denominator: 4 }, voices: [{
          id: 'alto', units: [{ subunits: [{ position: '0/1', event: {
            code: -7, kind: 'note', label: 's_1',
          } }] }],
        }] }],
      },
    },
  });
  const event = partition.measures[0].units[0].voices.alto.events['0/1'];
  assert.equal(event.label, 's');
  assert.equal(event.octave, -1);
  assert.equal(noteDisplay(event), 's₁');
});

test('accepte toutes les formes de la convention, y compris les rares', () => {
  // Voyelle i : élévation d'un demi-ton ; voyelles a/e/o : baisse d'un demi-ton.
  // Sur l'axe, les valeurs négatives sont décalées : -1 et -2 sont réservés
  // au silence et à la prolongation, donc de (chromatique -1) porte le code -3.
  const expected = {
    de: -3, ra: 1, ri: 3, ma: 3, me: 3, fe: 4, fa: 4, mi: 5,
    se: 6, sa: 6, so: 6, la: 8, le: 8, li: 10, ta: 10, te: 10, to: 10, ti: 12,
  };
  for (const [label, code] of Object.entries(expected)) assert.equal(eventCode(label), code, label);
  for (const label of PITCH_LABELS) {
    assert.doesNotThrow(() => eventCode(label), `Forme refusée : ${label}`);
  }
});

test('équivalences enharmoniques sans normalisation de la graphie', () => {
  assert.equal(eventCode('mi'), eventCode('f'));
  assert.equal(eventCode('fa'), eventCode('m'));
  assert.equal(eventCode('de'), eventCode('t', -1));
  assert.equal(eventCode('se'), eventCode('fi'));
  assert.equal(eventCode('li'), eventCode('te'));
  const parsed = parseVoiceNotation('|mi:fa|', 'soprano');
  assert.equal(parsed.measures[0].units[0].events['0/1'].written, 'mi');
  assert.equal(parsed.measures[0].units[1].events['0/1'].written, 'fa');
});

test('codes réservés : -1 silence et -2 prolongation restent libres', () => {
  assert.equal(eventCode('de'), -3);
  // de une octave plus haut rejoint la position chromatique de t : code 11.
  assert.equal(eventCode('de', 1), 11);
  const parsed = parseVoiceNotation('|d:-|', 'soprano');
  assert.equal(parsed.measures[0].units[0].events['0/1'].code, 0);
  assert.equal(parsed.measures[0].units[1].events['0/1'].code, -2);
});

test('suffixes d’octave documentés : d1, m2, d_1, di_1', () => {
  assert.equal(eventCode('d', 1), 12);
  assert.equal(eventCode('m', 2), 4 + 24);
  assert.equal(eventCode('d', -1), -14);
  // di_1 : di (1) une octave plus bas → 1 - 12 = -11.
  assert.equal(parsePitch('di_1').chromatic, -11);
  assert.equal(parseVoiceNotation('|s1:r_1|', 'soprano').measures[0].units[0].events['0/1'].octave, 1);
  assert.equal(parseVoiceNotation('|s1:r_1|', 'soprano').measures[0].units[1].events['0/1'].octave, -1);
});

test('rendu typographique des octaves : d1 → d¹, d_1 → d₁', () => {
  assert.equal(formatPitch('d', 1), 'd¹');
  assert.equal(formatPitch('d', -1), 'd₁');
  assert.equal(formatPitch('m', 2), 'm²');
  assert.equal(formatPitch('s', 12), 's¹²');
  const unit = parseVoiceNotation('|di1|', 'soprano').measures[0].units[0];
  assert.equal(traditionalPitch(unit.tokens[0]), 'di¹');
});

test('parseur : unités, séparateurs, barre de mesure et double barre', () => {
  const parsed = parseVoiceNotation('|d:r|m:f||', 'soprano');
  assert.equal(parsed.measures.length, 2);
  assert.equal(parsed.measures[0].units.length, 2);
  assert.equal(parsed.measures[0].endBar, '|');
  assert.equal(parsed.measures[1].units.length, 2);
  assert.equal(parsed.measures[1].endBar, '||');
  assert.equal(parsed.measures[0].units[1].separatorBefore, ':');
  assert.equal(parsed.diagnostics.length, 0);
});

test('regroupements documentés : petite barre après 2e unité en 4/4, après 3e en 6/8', () => {
  assert.equal(defaultSeparatorForSignature({ numerator: 4, denominator: 4 }, 2), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 6, denominator: 8 }, 3), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 6, denominator: 8 }, 1), ':');
  assert.equal(defaultSeparatorForSignature({ numerator: 9, denominator: 8 }, 3), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 9, denominator: 8 }, 6), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 9, denominator: 8 }, 4), ':');
  assert.equal(defaultSeparatorForSignature({ numerator: 2, denominator: 4 }, 1), ':');
});

test('point et virgule : fractions exactes avec dénominateur commun', () => {
  const unit = parseVoiceNotation('|d.mi|', 'soprano').measures[0].units[0];
  assert.equal(unit.events['0/2'].label, 'd');
  assert.equal(unit.events['1/2'].label, 'mi');
  const triple = parseVoiceNotation('|d.r.m|', 'soprano').measures[0].units[0];
  assert.equal(triple.tuplet, 3);
  assert.equal(triple.events['0/3'].label, 'd');
  assert.equal(triple.events['2/3'].label, 'm');
  // La virgule subdivise la seconde moitié créée par le point :
  // ri occupe la première moitié de cette moitié, mi la seconde.
  // Le dénominateur commun de l'unité reste conservé (ici 4).
  const nested = parseVoiceNotation('|d.ri,mi|', 'soprano').measures[0].units[0];
  assert.equal(nested.events['0/4'].label, 'd');
  assert.equal(nested.events['2/4'].label, 'ri');
  assert.equal(nested.events['3/4'].label, 'mi');
});

test('portions vides délimitées par une subdivision = silences', () => {
  const unit = parseVoiceNotation('|.d|', 'soprano').measures[0].units[0];
  assert.equal(unit.events['0/2'].kind, 'silence');
  assert.equal(unit.events['1/2'].label, 'd');
});

test('mélisme entre crochets porté par les notes, pas par le texte', () => {
  // [dri] = d et ri entre crochets, m à l'extérieur.
  const unit = parseVoiceNotation('|[dri]m|', 'soprano').measures[0].units[0];
  assert.equal(unit.events['0/3'].melisma.start, true);
  assert.equal(unit.events['1/3'].melisma.start, true);
  assert.equal(unit.events['2/3'].melisma, null);
  assert.equal(unit.events['0/3'].kind, 'note');
  assert.equal(unit.events['0/3'].code, 0);
});

test('prolongation sans note précédente signalée dans les diagnostics', () => {
  const parsed = parseVoiceNotation('|-:d|', 'soprano');
  assert.ok(parsed.diagnostics.some((item) => item.message.includes('Prolongation')));
});

test('remplacement d’une cellule et d’un séparateur dans la source', () => {
  const source = '|d:r:m:f|';
  assert.equal(replaceUnitSource(source, 0, 1, 's1'), '|d:s1:m:f|');
  const changed = replaceUnitSeparator(source, 0, 1, '!');
  assert.equal(changed, '|d:r!m:f|');
  const reparsed = parseVoiceNotation(changed, 'soprano');
  assert.equal(reparsed.measures[0].units[2].separatorBefore, '!');
});

test('mesure vide conforme à la signature', () => {
  // Le premier ':' est le marqueur de début, les N-1 suivants séparent les N
  // unités vides, la barre ferme la dernière unité.
  assert.equal(emptyMeasureNotation({ numerator: 4, denominator: 4 }), '::!:|');
  assert.equal(emptyMeasureNotation({ numerator: 2, denominator: 4 }), '::|');
  assert.equal(emptyMeasureNotation({ numerator: 9, denominator: 8 }), ':::!::!::|');
  const parsed = parseVoiceNotation(emptyMeasureNotation({ numerator: 4, denominator: 4 }), 'soprano');
  assert.equal(parsed.measures[0].units.length, 4);
});

test('reconstruction : mesure commune, séparateurs partagés et diagnostics', () => {
  const partition = createPartition();
  partition.sourceByVoice.soprano = '|d:r!m:f|';
  partition.sourceByVoice.alto = '|d:r:m:f|';
  rebuildPartitionFromNotation(partition);
  assert.equal(partition.measures[0].units.length, 4);
  assert.ok(partition.diagnostics.some((item) => item.message.includes('diffère')));
});

test('les anciennes transitions écrites sur une note sont rejetées et la note est normalisée', () => {
  const parsed = parseVoiceNotation('|(m)l:(d)s_1|', 'soprano');
  assert.equal(parsed.diagnostics.filter((item) => item.severity === 'error').length, 2);
  const first = parsed.measures[0].units[0].events['0/1'];
  assert.equal(first.label, 'l');
  assert.equal(first.code, 9);
  assert.equal(first.transition, undefined);
  assert.equal(first.written, 'l');
  const second = parsed.measures[0].units[1].events['0/1'];
  assert.equal(second.label, 's');
  assert.equal(second.octave, -1);
  // s_1 : coordonnée -5, code -7 (échelle ℤ, décalage de 2 pour les graves).
  assert.equal(second.code, -7);
  const reversed = parseVoiceNotation('|(s_1)d|', 'soprano').measures[0].units[0].events['0/1'];
  assert.equal(reversed.label, 'd');
  assert.equal(reversed.code, 0);
  assert.equal(reversed.transition, undefined);
  assert.equal(noteDisplay({ label: 'l', octave: 0, transition: 'm' }), 'l');
  assert.equal(noteDisplay({ label: 'd', octave: 0 }), 'd');
});

test('octave traditionnelle à apostrophe : d\' = d1, d\'\' = deux octaves', () => {
  // Table chromatique documentée (05 - Représentation numérique) : 12 = d'.
  const unit = parseVoiceNotation("|d':s|", 'soprano').measures[0].units[0];
  assert.equal(unit.events['0/1'].octave, 1);
  assert.equal(unit.events['0/1'].code, 12);
  assert.equal(unit.events['0/1'].written, "d'");
  assert.equal(parseVoiceNotation("|d'':s|", 'soprano').measures[0].units[0].events['0/1'].octave, 2);
  assert.equal(parsePitch("d'").chromatic, 12);
  assert.equal(parsePitch("d''").chromatic, 24);
  assert.equal(eventCode('d', 1), 12);
});

test('indication de transition orpheline ou parenthèse invalide : diagnostics', () => {
  const orphan = parseVoiceNotation('|(m):d|', 'soprano');
  assert.ok(orphan.diagnostics.some((item) => item.message.includes('sans note écrite à suivre')));
  const invalid = parseVoiceNotation('|(x)d|', 'soprano');
  assert.ok(invalid.diagnostics.some((item) => item.message.includes('« ( »')));
  // La note après une parenthèse invalide reste reconnue.
  assert.equal(invalid.measures[0].units[0].events['0/1'].label, 'd');
});
