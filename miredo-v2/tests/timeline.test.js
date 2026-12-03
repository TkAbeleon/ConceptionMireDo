import test from 'node:test';
import assert from 'node:assert/strict';

import { createPartition, hydrate, serialize } from '../src/domain/model.js';
import { rebuildPartitionFromNotation } from '../src/domain/notation.js';
import { buildTimeline, midiToFrequency, referenceOffset } from '../src/domain/timeline.js';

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
