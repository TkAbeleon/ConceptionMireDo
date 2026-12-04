import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createPartition, hydrate, serialize } from '../src/domain/model.js';
import { rebuildPartitionFromNotation } from '../src/domain/notation.js';
import { buildTimeline, coordinateFromCode, midiToFrequency, referenceOffset } from '../src/domain/timeline.js';

// Seule la voix soprano est écrite dans ces tests : les autres voix restent
// vides pour que la chronologie ne contienne que les notes de la source testée.
function isolateSoprano(partition) {
  for (const voice of partition.voices) partition.sourceByVoice[voice.id] = '';
}

test('place la valeur 0 de l’axe sur MIDI 60 selon la référence déclarée', () => {
  assert.equal(referenceOffset('C'), 0);
  assert.equal(referenceOffset('Db'), 1);
  assert.equal(midiToFrequency(69).toFixed(2), '440.00');
  const partition = createPartition();
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  assert.equal(timeline.notes[0].midi, 60);
});

test('exprime les durées en noires selon la signature : 4/4 → 1 noire par unité', () => {
  const partition = createPartition();
  isolateSoprano(partition);
  partition.sourceByVoice.soprano = '|d:r:m:f|';
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  assert.equal(timeline.totalBeats, 4);
  for (const note of timeline.notes) {
    assert.equal(note.durationBeats, 1);
    assert.equal(note.startBeats, note.unitIndex);
  }
});

test('6/8 : l’unité native vaut une demi-noire', () => {
  const partition = createPartition();
  isolateSoprano(partition);
  partition.sourceByVoice.soprano = '|d:r:m:f:s:l|';
  rebuildPartitionFromNotation(partition);
  partition.measures[0].signature = { numerator: 6, denominator: 8, display: '6/8' };
  const timeline = buildTimeline(partition);
  assert.equal(timeline.totalBeats, 3);
  for (const note of timeline.notes) assert.equal(note.durationBeats, 0.5);
});

test('fusionne la prolongation avec la note précédente dans l’unité', () => {
  const partition = createPartition();
  isolateSoprano(partition);
  partition.sourceByVoice.soprano = '|d.-:r:m:f|';
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  const first = timeline.notes.find((note) => note.unitIndex === 0 && note.position === '0/2');
  const hold = timeline.notes.find((note) => note.unitIndex === 0 && note.position === '1/2');
  assert.ok(first);
  assert.equal(hold, undefined);
  assert.equal(first.durationBeats, 1);
});

test('la prolongation traverse les barres de mesure', () => {
  const partition = createPartition();
  isolateSoprano(partition);
  // La prolongation en tête de mesure 2 étend la dernière note de la mesure 1,
  // y compris à travers la barre de mesure.
  partition.sourceByVoice.soprano = '|d:r:m:f|-:d:m:f||';
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  const tied = timeline.notes.filter((note) => note.measureIndex === 0 && note.unitIndex === 3);
  assert.equal(tied.length, 1);
  assert.equal(tied[0].durationBeats, 2);
  const afterTie = timeline.notes.find((note) => note.measureIndex === 1 && note.unitIndex === 1);
  assert.equal(afterTie.startBeats, 5);
});

test('un silence interrompt la chaîne de prolongation', () => {
  const partition = createPartition();
  isolateSoprano(partition);
  // |d.:-:d| : d sur la première moitié, silence sur la seconde, puis une
  // prolongation orpheline (après silence) et une nouvelle note d.
  partition.sourceByVoice.soprano = '|d.:-:d|';
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  const notes = timeline.notes.filter((note) => note.voiceId === 'soprano');
  assert.equal(notes.length, 2);
  assert.equal(notes[0].durationBeats, 0.5);
  assert.equal(notes[1].startBeats, 2);
  assert.equal(notes[1].durationBeats, 1);
});

test('applique le changement de référence à partir de la mesure choisie', () => {
  const partition = createPartition();
  isolateSoprano(partition);
  partition.sourceByVoice.soprano = '|d:d||d:d||';
  rebuildPartitionFromNotation(partition);
  partition.annotations.push({ type: 'modulation', measure: 2, position: '0/1', scope: 'measure', value: { referenceTone: 'Eb' } });
  const timeline = buildTimeline(partition);
  const first = timeline.notes.find((note) => note.measureIndex === 0);
  const second = timeline.notes.find((note) => note.measureIndex === 1);
  assert.equal(first.midi, 60);
  assert.equal(second.midi, 63);
});

test('conserve les hauteurs et durées après un aller-retour JSON', () => {
  const partition = createPartition();
  isolateSoprano(partition);
  partition.sourceByVoice.soprano = '|d.di:r:m:f|';
  rebuildPartitionFromNotation(partition);
  const restored = hydrate(JSON.parse(JSON.stringify(serialize(partition))));
  rebuildPartitionFromNotation(restored);
  const before = buildTimeline(partition);
  const after = buildTimeline(restored);
  assert.deepEqual(
    after.notes.map(({ voiceId, midi, startBeats, durationBeats }) => ({ voiceId, midi, startBeats, durationBeats })),
    before.notes.map(({ voiceId, midi, startBeats, durationBeats }) => ({ voiceId, midi, startBeats, durationBeats })),
  );
});

test('échelle ℤ : coordonnée = code + 2 pour les hauteurs graves (codes ≤ -3)', () => {
  assert.equal(coordinateFromCode(0), 0);
  assert.equal(coordinateFromCode(11), 11);
  assert.equal(coordinateFromCode(12), 12);
  // Exemples documentés (06 - Échelle numérique des événements §2.2) :
  assert.equal(coordinateFromCode(-3), -1); // t_1
  assert.equal(coordinateFromCode(-4), -2); // te_1
  assert.equal(coordinateFromCode(-7), -5); // s_1
  assert.equal(coordinateFromCode(-14), -12); // d_1
  const partition = createPartition();
  isolateSoprano(partition);
  partition.sourceByVoice.soprano = '|d:s_1|';
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  // s (code -7, coordonnée -5) sonne une octave sous s : G3 = MIDI 55.
  assert.equal(timeline.notes[1].midi, 55);
});

test('références tonales écrites avec un dièse : normalisées vers le bémol', () => {
  assert.equal(referenceOffset('F#'), 6);
  assert.equal(referenceOffset('C#'), 1);
  assert.equal(referenceOffset('Gb'), 6);
});

test('ouverture : les changements de tonalité du JSON deviennent des annotations', () => {
  const json = {
    document: {
      format: 'mrd', version: '0.1',
      partition: {
        title: 'Test modulations',
        metadata: { referenceTone: 'C' },
        voices: [{ id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } }],
        measures: [
          { index: 1, signature: { numerator: 2, denominator: 4, display: '2/4' }, sectionInfo: { keyChange: 'F#' }, voices: [{ id: 'soprano', units: [] }] },
          { index: 2, signature: { numerator: 2, denominator: 4, display: '2/4' }, voices: [{ id: 'soprano', units: [] }] },
        ],
        text: [
          { id: 'k1', type: 'keyChange', measure: 2, position: '0/1', scope: 'partition', value: 'Do dia Eb' },
        ],
      },
    },
  };
  const partition = hydrate(json);
  const modulations = partition.annotations
    .filter((item) => item.type === 'modulation')
    .map((item) => [item.measure, item.value.referenceTone]);
  // sectionInfo F# est normalisé en Gb (préférence bémol documentée) ;
  // « Do dia Eb » est reconnu par son dernier mot.
  assert.deepEqual(modulations, [[1, 'Gb'], [2, 'Eb']]);
});

test('partition 446 réelle : transitions, apostrophe d’octave et changements de tonalité', () => {
  const raw = JSON.parse(readFileSync(new URL('../partition-446.mrd', import.meta.url), 'utf8'));
  const partition = hydrate(raw);
  // Les deux changements de tonalité déclarés (text + sectionInfo concordants).
  assert.deepEqual(
    partition.annotations
      .filter((item) => item.type === 'modulation')
      .map((item) => [item.measure, item.value.referenceTone]),
    [[6, 'Eb'], [10, 'Ab']],
  );
  rebuildPartitionFromNotation(partition);
  // Plus aucun caractère « ( », « ) » ou « ' » non reconnu.
  assert.ok(!partition.diagnostics.some((item) => item.message.includes('non reconnu')),
    partition.diagnostics.map((item) => item.message).join('\n'));
  const timeline = buildTimeline(partition);
  const midiOf = (voiceId, measureIndex, unitIndex) =>
    timeline.notes.find((note) =>
      note.voiceId === voiceId && note.measureIndex === measureIndex && note.unitIndex === unitIndex
      && note.position === '0/1')?.midi;
  // Anacrouse (mesure 1, référence Ab) : s_1 → coordonnée -5 → MIDI 63 (Eb4).
  assert.equal(midiOf('soprano', 0, 0), 63);
  // Mesure 2, basse : d_1 → coordonnée -12 → MIDI 56 (Ab3).
  assert.equal(midiOf('bass', 1, 0), 56);
  // Mesure 6 (anacrouse en Eb) : (m)l écrit dans la nouvelle tonalité →
  // l de Eb = 60+3+9 = 72, équivalent de m dans la tonalité précédente (60+8+4).
  assert.equal(midiOf('soprano', 5, 0), 72);
  // Mesure 10 (retour en Ab) : (d)s_1 → 60+8-5 = 63, équivalent de d en Eb (60+3).
  assert.equal(midiOf('soprano', 9, 0), 63);
  // Ténor mesure 10 : (m)t_1 → coordonnée -1 → 67, équivalent de m en Eb (60+3+4).
  assert.equal(midiOf('tenor', 9, 0), 67);
  // d' à l'apostrophe : une octave au-dessus (code 12), dans la section en Eb.
  const apostrophe = timeline.notes.find((note) => note.label === 'd' && note.octave === 1);
  assert.ok(apostrophe, 'la note d’ doit être reconnue');
  assert.equal(apostrophe.midi, 60 + 3 + 12);
});
