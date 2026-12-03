import test from 'node:test';
import assert from 'node:assert/strict';

import { buildTimeline, midiToFrequency, referenceOffset } from '../src/domain/timeline.js';
import { createPartition, addModulation, hydrate, serialize } from '../src/domain/model.js';
import { rebuildPartitionFromNotation } from '../src/domain/notation.js';

function partitionWithSource(source) {
  const partition = createPartition();
  for (const voice of partition.voices) partition.sourceByVoice[voice.id] = source;
  rebuildPartitionFromNotation(partition);
  return partition;
}

function sopranoNotes(timeline) {
  return timeline.notes.filter((note) => note.voiceId === 'soprano');
}

test('place la valeur 0 de l’axe sur la référence tonale à MIDI 60', () => {
  assert.equal(referenceOffset('C'), 0);
  assert.equal(referenceOffset('Ab'), 8);
  assert.equal(referenceOffset('G'), 7);
  assert.equal(midiToFrequency(69), 440);
  const timeline = buildTimeline(partitionWithSource('|d:m:s|'));
  const notes = sopranoNotes(timeline).map((note) => note.midi);
  assert.deepEqual(notes, [60, 64, 67]);
});

test('fusionne la prolongation avec la note précédente dans l’unité', () => {
  const timeline = buildTimeline(partitionWithSource('|d:m:s:-|'));
  const notes = sopranoNotes(timeline);
  assert.equal(notes.length, 3);
  assert.deepEqual(notes.map((note) => note.durationBeats), [1, 1, 2]);
  assert.equal(timeline.totalBeats, 4);
});

test('la prolongation traverse les barres de mesure', () => {
  // La barre | sépare les mesures : la prolongation s'écrit dans la mesure suivante.
  const timeline = buildTimeline(partitionWithSource('|d|:-|m:s|'));
  const notes = sopranoNotes(timeline);
  assert.deepEqual(notes.map((note) => note.startBeats), [0, 2, 3]);
  assert.deepEqual(notes.map((note) => note.durationBeats), [2, 1, 1]);
});

test('un silence interrompt la chaîne de prolongation', () => {
  // Mesure 1 : d puis deux unités silencieuses ; mesure 2 : '-' orphelin puis m.
  const timeline = buildTimeline(partitionWithSource('|d::|-:m|'));
  const notes = sopranoNotes(timeline);
  assert.equal(notes.length, 2);
  assert.equal(notes[0].durationBeats, 1);
  assert.equal(notes[1].midi, 64);
  assert.equal(notes[1].startBeats, 4);
  assert.equal(timeline.totalBeats, 5);
});

test('applique le changement de référence à partir de la mesure choisie', () => {
  const partition = partitionWithSource('|d:d|d:d|');
  addModulation(partition, 2, 'G');
  const timeline = buildTimeline(partition);
  const notes = sopranoNotes(timeline);
  assert.deepEqual(notes.map((note) => note.midi), [60, 60, 67, 67]);
});

test('exprime les durées en noires selon la signature', () => {
  const partition = partitionWithSource('|d:d:d:d:d:s|');
  partition.measures[0].signature = { numerator: 6, denominator: 8, display: '6/8' };
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  assert.equal(timeline.measureStarts[0].unitBeats, 0.5);
  assert.equal(timeline.totalBeats, 3);
  const notes = sopranoNotes(timeline);
  assert.equal(notes[5].startBeats, 2.5);
  assert.equal(notes[5].midi, 67);
});

test('conserve les hauteurs et durées après un aller-retour JSON', () => {
  const partition = partitionWithSource('|d:m:s:-|');
  addModulation(partition, 1, 'Ab');
  const reopened = hydrate(JSON.parse(JSON.stringify(serialize(partition))));
  const before = buildTimeline(partition);
  const after = buildTimeline(reopened);
  const pick = (timeline) => sopranoNotes(timeline).map(({ midi, startBeats, durationBeats }) => ({ midi, startBeats, durationBeats }));
  assert.deepEqual(pick(before), pick(after));
  assert.deepEqual(pick(after).map((note) => note.midi), [68, 72, 75]);
});
