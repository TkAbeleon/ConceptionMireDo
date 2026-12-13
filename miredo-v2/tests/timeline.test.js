import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createPartition, hydrate, serialize, setDaCapo, setLyric, lyricAt, setPickup, pickupPositionValue, unitDisplayNumber } from '../src/domain/model.js';
import { rebuildPartitionFromNotation } from '../src/domain/notation.js';
import { buildTimeline, coordinateFromCode, midiToFrequency, referenceOffset, referencePorteeOffset } from '../src/domain/timeline.js';

// Seule la voix soprano est écrite dans ces tests : les autres voix restent
// vides pour que la chronologie ne contienne que les notes de la source testée.
function isolateSoprano(partition) {
  for (const voice of partition.voices) partition.sourceByVoice[voice.id] = '';
}

test('anacrouse fractionnaire et compensation de la dernière mesure : 3/4 à 2,5 unités', () => {
  const partition = createPartition();
  partition.metadata.timeSignature = { numerator: 3, denominator: 4 };
  partition.measures[0].signature = { numerator: 3, denominator: 4, display: '3/4' };
  // Les trois autres voix conservent les mêmes mesures, entièrement en silence.
  for (const voice of partition.voices) {
    partition.sourceByVoice[voice.id] = voice.id === 'soprano'
      ? '|:.d:d|d:d:d|d:d:d.|'
      : '|:.:.|:::|:::|';
  }
  // La mesure 0 conserve le suffixe d'unités de la mesure théorique.
  // À 2,5, la coupure tombe au milieu de sa dernière unité.
  assert.equal(setPickup(partition, true, '2.5'), true);
  rebuildPartitionFromNotation(partition);

  assert.equal(partition.measures.length, 3);
  assert.equal(partition.measures[0].units.length, 2);
  assert.equal(partition.measures[2].units.length, 3);
  assert.equal(pickupPositionValue(partition.measures[0]), 2.5);
  assert.deepEqual(
    partition.diagnostics.filter((item) => item.severity === 'error'),
    [],
  );

  const timeline = buildTimeline(partition);
  assert.equal(timeline.measureStarts[0].beats, 0.5);
  assert.equal(timeline.measureStarts[1].beats, 3);
  assert.equal(timeline.measureStarts[2].beats, 2.5);
  assert.equal(timeline.measureStarts[1].startBeats, 0.5);
  assert.equal(timeline.measureStarts[2].startBeats, 3.5);
  assert.equal(timeline.totalBeats, 6);

  const pickupNote = timeline.notes.find((note) => note.measureIndex === 0);
  assert.equal(pickupNote.unitIndex, 1);
  assert.equal(pickupNote.startBeats, 0);
  assert.equal(pickupNote.durationBeats, 0.5);

  const lastMeasureThirdUnit = timeline.notes.find((note) => note.measureIndex === 2 && note.unitIndex === 2);
  assert.ok(lastMeasureThirdUnit);
  assert.equal(lastMeasureThirdUnit.startBeats, 5.5);
  assert.equal(lastMeasureThirdUnit.durationBeats, 0.5);
  assert.equal(timeline.notes.some((note) => note.startBeats >= 6), false);

  // Le premier D.C. audible est à 2,5 unités : une position située avant
  // l'anacrouse est refusée et le D.C. au départ réel vaut le temps zéro.
  assert.equal(setDaCapo(partition, partition.measures[0].id, 0, '0/1'), false);
  assert.equal(setDaCapo(partition, partition.measures[0].id, 1, '1/2'), true);
  assert.equal(buildTimeline(partition).daCapoBeat, 0);

  const reopened = hydrate(serialize(partition));
  assert.equal(reopened.measures[0].pickupPosition, '5/2');
  assert.equal(pickupPositionValue(reopened.measures[0]), 2.5);
  const reopenedTimeline = buildTimeline(reopened);
  assert.equal(reopenedTimeline.totalBeats, 6);
});

test('l’exemple Sol-fa 3/4 conserve le suffixe de la première mesure et ferme à 2,5', () => {
  const partition = createPartition();
  partition.metadata.timeSignature = { numerator: 3, denominator: 4 };
  partition.measures[0].signature = { numerator: 3, denominator: 4, display: '3/4' };
  for (const voice of partition.voices) {
    partition.sourceByVoice[voice.id] = voice.id === 'soprano'
      ? '|:.d:d|d:d:d|d:d.:|'
      : '|:.:.|:::|:::|';
  }
  assert.equal(setPickup(partition, true, '2.5'), true);
  rebuildPartitionFromNotation(partition);

  assert.equal(partition.measures[0].units.length, 2);
  assert.equal(partition.measures[2].units.length, 3);
  assert.equal(unitDisplayNumber(partition.measures[0], 0), 2);
  assert.equal(unitDisplayNumber(partition.measures[0], 1), 3);
  assert.equal(partition.diagnostics.filter((item) => item.severity === 'error').length, 0);

  const timeline = buildTimeline(partition);
  assert.deepEqual(timeline.measureStarts.map((measure) => measure.beats), [0.5, 3, 2.5]);
  assert.equal(timeline.totalBeats, 6);
  assert.equal(timeline.measureStarts[2].startBeats, 3.5);
});

test('place la valeur 0 de l’axe sur MIDI 60 selon la référence déclarée', () => {
  assert.equal(referenceOffset('C'), 0);
  assert.equal(referenceOffset('Db'), 1);
  assert.equal(midiToFrequency(69).toFixed(2), '440.00');
  const partition = createPartition();
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  assert.equal(timeline.notes[0].midi, 60);
});

test('la référence de portée règle le registre audio propre à chaque voix', () => {
  assert.equal(referencePorteeOffset({ mode: 'numeric', value: 0 }), 0);
  assert.equal(referencePorteeOffset({ mode: 'numeric', value: -1 }), -12);
  assert.equal(referencePorteeOffset({ mode: 'numeric', value: 1 }), 12);
  assert.equal(referencePorteeOffset({ mode: 'numeric', value: -2 }), -24);
  assert.equal(referencePorteeOffset(undefined), 0);
  assert.equal(referencePorteeOffset({ mode: 'numeric', value: 'invalide' }), 0);
  assert.equal(referencePorteeOffset({ mode: 'classical', value: -1 }), 0);

  const partition = createPartition();
  for (const voice of partition.voices) partition.sourceByVoice[voice.id] = '|d:d:d:d|';
  rebuildPartitionFromNotation(partition);
  const timeline = buildTimeline(partition);
  const midiOf = (voiceId) => timeline.notes.find((note) => note.voiceId === voiceId)?.midi;

  // SATB par défaut : Sol/0 pour soprano et alto, Fa/-1 pour ténor et basse.
  assert.equal(midiOf('soprano'), 60);
  assert.equal(midiOf('alto'), 60);
  assert.equal(midiOf('tenor'), 48);
  assert.equal(midiOf('bass'), 48);
});

test('D.C. déclenche un retour au début à une fraction exacte de l’unité', () => {
  const partition = createPartition();
  isolateSoprano(partition);
  partition.sourceByVoice.soprano = '|d.di:r:m:f|';
  rebuildPartitionFromNotation(partition);

  const measureId = partition.measures[0].id;
  assert.equal(setDaCapo(partition, measureId, 0, '1/2'), true);
  assert.equal(setDaCapo(partition, measureId, 0, '1/1'), true,
    'la fin de la première unité est une frontière de reprise valide');
  const timeline = buildTimeline(partition);
  const soprano = timeline.notes.filter((note) => note.voiceId === 'soprano');

  assert.equal(timeline.hasDaCapo, true);
  assert.equal(timeline.daCapoBeat, 1);
  assert.equal(timeline.scoreTotalBeats, 4);
  assert.equal(timeline.totalBeats, 5);
  assert.equal(timeline.passAtPlaybackBeat(0.49), 1);
  assert.equal(timeline.passAtPlaybackBeat(0.5), 2);
  assert.equal(timeline.scoreBeatAtPlaybackBeat(0.25), 0.25);
  assert.equal(timeline.scoreBeatAtPlaybackBeat(0.75), 0.25);

  const firstPassD = soprano.find((note) => note.passNumber === 1);
  assert.equal(firstPassD.label, 'd');
  assert.equal(firstPassD.startBeats, 0);
  assert.equal(firstPassD.durationBeats, 0.5);
  assert.equal(soprano.some((note) => note.passNumber === 1 && note.label === 'di'), false);

  const secondPassD = soprano.find((note) => note.passNumber === 2 && note.label === 'd');
  const secondPassDi = soprano.find((note) => note.passNumber === 2 && note.label === 'di');
  assert.equal(secondPassD.startBeats, 0.5);
  assert.equal(secondPassDi.startBeats, 1);
});

test('D.C. et paroles alternatives restent dans le même couplet après réouverture', () => {
  const partition = createPartition();
  const selection = { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' };
  setLyric(partition, selection, 'Texte du premier passage', 1, 1);
  setLyric(partition, selection, 'Texte après D.C.', 1, 2);
  assert.equal(partition.lyrics.couplets.length, 1);
  assert.equal(lyricAt(partition, selection, 1, 1), 'Texte du premier passage');
  assert.equal(lyricAt(partition, selection, 1, 2), 'Texte après D.C.');

  const restored = hydrate(JSON.parse(JSON.stringify(serialize(partition))));
  assert.equal(restored.lyrics.couplets.length, 1);
  assert.equal(lyricAt(restored, selection, 1, 1), 'Texte du premier passage');
  assert.equal(lyricAt(restored, selection, 1, 2), 'Texte après D.C.');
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
  partition.annotations.push({ type: 'modulation', measureId: partition.measures[1].id, unitIndex: 0,
    position: '0/1', scope: 'measure', value: { referenceTone: 'Eb' } });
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
    .map((item) => [partition.measures.findIndex((measure) => measure.id === item.measureId), item.unitIndex, item.value.referenceTone]);
  // sectionInfo F# est normalisé en Gb (préférence bémol documentée) ;
  // « Do dia Eb » est reconnu par son dernier mot.
  assert.deepEqual(modulations, [[0, 0, 'Gb'], [1, 0, 'Eb']]);
});

test('partition 446 corrigée : 16 mesures pleines, transitions et apostrophe d’octave', () => {
  const raw = JSON.parse(readFileSync(new URL('../partition-446.mrd', import.meta.url), 'utf8'));
  const partition = hydrate(raw);
  // Les annotations sont à base 0 et suivent les unités après regroupement.
  assert.deepEqual(
    partition.annotations
      .filter((item) => item.type === 'modulation')
      .map((item) => [partition.measures.findIndex((measure) => measure.id === item.measureId), item.unitIndex, item.value.referenceTone]),
    [[4, 0, 'Eb'], [7, 1, 'Ab']],
  );
  rebuildPartitionFromNotation(partition);
  assert.equal(partition.measures.length, 16);
  assert.ok(partition.measures.every((measure) => measure.units.length === 4));
  assert.equal(partition.diagnostics.filter((item) => item.severity === 'error').length, 0);
  // Plus aucun caractère « ( », « ) » ou « ' » non reconnu.
  assert.ok(!partition.diagnostics.some((item) => item.message.includes('non reconnu')),
    partition.diagnostics.map((item) => item.message).join('\n'));
  const timeline = buildTimeline(partition);
  const midiOf = (voiceId, measureIndex, unitIndex) =>
    timeline.notes.find((note) =>
      note.voiceId === voiceId && note.measureIndex === measureIndex && note.unitIndex === unitIndex
      && note.position === '0/1')?.midi;
  // La partition ne commence pas par une anacrouse : le premier bar est une mesure pleine.
  // Son premier s_1 → coordonnée -5 → MIDI 63 (Eb4).
  assert.equal(midiOf('soprano', 0, 0), 63);
  // L’ancien M2 U1 est maintenant le 2e temps de la première vraie mesure.
  // d_1 → coordonnée -12, puis référence de portée Fa (-12 demi-tons).
  assert.equal(midiOf('bass', 0, 1), 44);
  // L’ancien M6 U1 est maintenant M4 U1 en Eb : (m)l écrit dans la nouvelle tonalité →
  // l de Eb = 60+3+9 = 72, équivalent de m dans la tonalité précédente (60+8+4).
  assert.equal(midiOf('soprano', 4, 0), 72);
  // L’ancien M10 U1 devient M7 U2 en Ab : (d)s_1 → MIDI 63.
  assert.equal(midiOf('soprano', 7, 1), 63);
  // Même position pour le ténor : (m)t_1, avec référence de portée Fa.
  assert.equal(midiOf('tenor', 7, 1), 55);
  // d' à l'apostrophe : une octave au-dessus (code 12), dans la section en Eb.
  const apostrophe = timeline.notes.find((note) => note.label === 'd' && note.octave === 1);
  assert.ok(apostrophe, 'la note d’ doit être reconnue');
  assert.equal(apostrophe.midi, 60 + 3 + 12);
});

test('le fichier exemple erroné signale les fragments 4/4 incomplets', () => {
  const raw = JSON.parse(readFileSync(new URL('../partition-446-erreur.mrd', import.meta.url), 'utf8'));
  const partition = hydrate(raw);
  rebuildPartitionFromNotation(partition);
  const errors = partition.diagnostics.filter((item) => item.severity === 'error');
  assert.equal(errors.length, 8);
  assert.ok(errors.some((item) => item.message.includes('1 unité trouvée, 4 attendues')));
  assert.ok(errors.some((item) => item.message.includes('3 unités trouvées, 4 attendues')));
});
