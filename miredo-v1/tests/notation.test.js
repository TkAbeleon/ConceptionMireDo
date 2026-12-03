import test from 'node:test';
import assert from 'node:assert/strict';

import { eventCode, formatPitch, PITCH_LABELS } from '../src/domain/pitch.js';
import { defaultSeparatorForSignature, emptyMeasureNotation, parseVoiceNotation, replaceUnitSource, traditionalPitch } from '../src/domain/notation.js';

test('conserve les degrés et la référence chromatique de base', () => {
  const expected = [['d',0],['di',1],['r',2],['ri',3],['m',4],['f',5],['fi',6],['s',7],['si',8],['l',9],['te',10],['t',11],['ti',12]];
  for (const [label, code] of expected) assert.equal(eventCode(label), code);
});

test('conserve les graphies enharmoniques sans normaliser la source', () => {
  assert.equal(eventCode('mi'), eventCode('f'));
  assert.equal(eventCode('fa'), eventCode('m'));
  assert.equal(eventCode('de'), eventCode('t', -1));
  assert.equal(eventCode('se'), eventCode('fi'));
  assert.equal(eventCode('sa'), eventCode('fi'));
  assert.equal(eventCode('so'), eventCode('fi'));
  const parsed = parseVoiceNotation('|mi:fa|', 'soprano');
  assert.equal(parsed.measures[0].units[0].events['0/1'].written, 'mi');
  assert.equal(parsed.measures[0].units[1].events['0/1'].written, 'fa');
});

test('reconnaît les formes prises en charge par le parseur', () => {
  for (const label of PITCH_LABELS) {
    const parsed = parseVoiceNotation('|' + label + '|', 'soprano');
    assert.equal(parsed.diagnostics.length, 0, 'Forme non reconnue : ' + label);
    assert.equal(parsed.measures[0].units[0].events['0/1'].label, label);
  }
  assert.equal(parseVoiceNotation('|ta|', 'soprano').diagnostics.length, 0);
});

test('rend les suffixes numériques d’octave en exposant et indice', () => {
  assert.equal(formatPitch('d', 1), 'd¹');
  assert.equal(formatPitch('di', -1), 'di₁');
  assert.equal(formatPitch('s', 12), 's¹²');
  assert.equal(traditionalPitch({ label: 'r', octave: -2 }), 'r₂');
  assert.equal(eventCode('d', 1), 12);
  assert.equal(eventCode('d', -1), -14);
});

test('conserve le dénominateur commun exact des positions rythmiques', () => {
  const parsed = parseVoiceNotation('|d.d.d|', 'soprano');
  const slots = parsed.measures[0].units[0].slots;
  assert.deepEqual(slots.map((slot) => slot.position), ['0/3', '1/3', '2/3']);
  assert.ok(slots.every((slot) => slot.duration.denominator === 3));
});

test('applique uniquement les regroupements par défaut documentés', () => {
  assert.equal(defaultSeparatorForSignature({ numerator: 4, denominator: 4 }, 2), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 6, denominator: 4 }, 3), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 6, denominator: 8 }, 3), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 9, denominator: 8 }, 3), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 9, denominator: 8 }, 6), '!');
  assert.equal(defaultSeparatorForSignature({ numerator: 3, denominator: 4 }, 1), ':');
  assert.equal(defaultSeparatorForSignature({ numerator: 5, denominator: 4 }, 2), ':');
  assert.equal(defaultSeparatorForSignature({ numerator: 7, denominator: 4 }, 3), ':');
});

test('reconstruit le nombre exact d’unités des mesures vides', () => {
  const signatures = [{numerator:1,denominator:4},{numerator:2,denominator:4},{numerator:3,denominator:4},{numerator:4,denominator:4},{numerator:6,denominator:8},{numerator:9,denominator:8}];
  for (const signature of signatures) {
    const parsed = parseVoiceNotation(emptyMeasureNotation(signature), 'soprano');
    assert.equal(parsed.measures.length, 1);
    assert.equal(parsed.measures[0].units.length, signature.numerator, 'Nombre d’unités incorrect pour ' + signature.numerator + '/' + signature.denominator);
    assert.equal(parsed.diagnostics.length, 0);
  }
});

test('remplir la première unité conserve le séparateur initial source', () => {
  const source = emptyMeasureNotation({ numerator: 4, denominator: 4 });
  const updated = replaceUnitSource(source, 0, 0, 'd');
  const parsed = parseVoiceNotation(updated, 'soprano');
  assert.equal(parsed.measures[0].units.length, 4);
  assert.equal(parsed.measures[0].units[0].raw, 'd');
  assert.equal(parsed.measures[0].leadingColon, true);
});

test('accepte une prolongation traversant une barre et signale une prolongation orpheline', () => {
  assert.equal(parseVoiceNotation('|d|-|', 'soprano').diagnostics.length, 0);
  const invalid = parseVoiceNotation('|-|', 'soprano');
  assert.ok(invalid.diagnostics.some((item) => item.message.includes('sans note précédente')));
});

test('distingue les séparateurs d’unité et de groupe', () => {
  const parsed = parseVoiceNotation('|d:d!m:f|', 'soprano');
  assert.equal(parsed.measures[0].units.length, 4);
  assert.equal(parsed.measures[0].units[1].separatorBefore, ':');
  assert.equal(parsed.measures[0].units[2].separatorBefore, '!');
  assert.equal(parsed.measures[0].units[3].separatorBefore, ':');
});