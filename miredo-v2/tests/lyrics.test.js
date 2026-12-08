import test from 'node:test';
import assert from 'node:assert/strict';

import { addCouplet, addInformation, createPartition, hydrate, lyricAt, removeCouplet, serialize, setLyric,
  setLyricPresentation, setNotationDisposition, setVoiceProperties } from '../src/domain/model.js';

// Règle du dépôt : les paroles restent organisées au niveau des unités
// musicales et leur texte est aligné dans la cellule de chaque unité
// (05 - Organisation temporelle §8.4 ; 06 - Voix et portées §7.5 ;
// exemple réel partition-446.json : une entrée par mesure + unité,
// position "0/1").

test('la parole se rattache à la cellule de l\u2019unité, pas à la sous-position', () => {
  const partition = createPartition();
  // Sélection d'une sous-position (unité subdivisée) : la parole reste au
  // niveau de la cellule (mesure 1, unité 1).
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '1/2' }, 'A-');
  const couplet = partition.lyrics.couplets.find((item) => item.voice === 'soprano');
  assert.deepEqual(couplet.entries, [{ measure: 1, unit: 1, position: '0/1', text: 'A-' }]);
});

test('un seul texte par cellule : ressaisir remplace, sans dupliquer', () => {
  const partition = createPartition();
  const selection = { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' };
  setLyric(partition, selection, 'A-');
  setLyric(partition, selection, 'to');
  const couplet = partition.lyrics.couplets.find((item) => item.voice === 'soprano');
  assert.equal(couplet.entries.length, 1);
  assert.equal(couplet.entries[0].text, 'to');
});

test('chaque cellule d\u2019unité porte son propre texte', () => {
  const partition = createPartition();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, 'A-');
  setLyric(partition, { measureIndex: 0, unitIndex: 1, voiceId: 'soprano', position: '0/1' }, 'to-');
  setLyric(partition, { measureIndex: 1, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, 'lo-');
  const read = (measureIndex, unitIndex) => lyricAt(partition, {
    measureIndex, unitIndex, voiceId: 'soprano', position: '0/1',
  });
  assert.equal(read(0, 0), 'A-');
  assert.equal(read(0, 1), 'to-');
  assert.equal(read(1, 0), 'lo-');
  assert.equal(read(2, 0), '');
});

test('les sous-positions d\u2019une même unité écrivent dans la même cellule', () => {
  const partition = createPartition();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/2' }, 'pre');
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '1/2' }, 'mière');
  const couplet = partition.lyrics.couplets.find((item) => item.voice === 'soprano');
  assert.equal(couplet.entries.length, 1);
  assert.equal(couplet.entries[0].text, 'mière');
});

test('vidoir une cellule supprime l\u2019entrée sans toucher aux autres', () => {
  const partition = createPartition();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, 'A-');
  setLyric(partition, { measureIndex: 0, unitIndex: 1, voiceId: 'soprano', position: '0/1' }, 'to-');
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, '   ');
  const couplet = partition.lyrics.couplets.find((item) => item.voice === 'soprano');
  assert.deepEqual(couplet.entries, [{ measure: 1, unit: 2, position: '0/1', text: 'to-' }]);
});

test('les paroles sont propres à chaque voix et aux couplets identifiés', () => {
  const partition = createPartition();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, 'A-');
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'alto', position: '0/1' }, 'I-');
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, 'Nous', 2);
  assert.equal(lyricAt(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }), 'A-');
  assert.equal(lyricAt(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'alto', position: '0/1' }), 'I-');
  assert.equal(lyricAt(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, 2), 'Nous');
  assert.equal(lyricAt(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'bass', position: '0/1' }), '');
});

test('ajouter un nouveau couplet le rend disponible pour toutes les voix', () => {
  const partition = createPartition();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano' }, 'Texte initial');

  const newId = addCouplet(partition);
  assert.equal(newId, 2);

  const newEntries = partition.lyrics.couplets.filter((item) => item.id === newId);
  assert.deepEqual(newEntries.map((item) => item.voice), partition.voices.map((voice) => voice.id));
  assert.ok(newEntries.every((item) => item.entries.length === 0));

  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'tenor' }, 'Nouveau texte', newId);
  assert.equal(lyricAt(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'tenor' }, newId), 'Nouveau texte');
  assert.equal(lyricAt(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano' }, 1), 'Texte initial');
  assert.equal(lyricAt(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano' }, newId), '');

  assert.equal(removeCouplet(partition, newId), true);
  assert.equal(partition.lyrics.couplets.some((item) => item.id === newId), false);
  assert.equal(removeCouplet(partition, 1), false, 'le dernier couplet ne peut pas être supprimé');
});

test('la sérialisation suit l\u2019exemple réel du dépôt (position "0/1")', () => {
  const partition = createPartition();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, 'A-');
  setLyric(partition, { measureIndex: 1, unitIndex: 2, voiceId: 'soprano', position: '1/3' }, 'lo-');
  const json = JSON.parse(JSON.stringify(serialize(partition)));
  const entries = json.document.partition.lyrics.couplets.find((item) => item.voice === 'soprano').entries;
  assert.deepEqual(entries, [
    { measure: 1, unit: 1, position: '0/1', text: 'A-' },
    { measure: 2, unit: 3, position: '0/1', text: 'lo-' },
  ]);
});

test('aller-retour JSON : les textes restent alignés sur leurs cellules', () => {
  const partition = createPartition();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }, 'A-');
  setLyric(partition, { measureIndex: 0, unitIndex: 3, voiceId: 'soprano', position: '0/1' }, 'tro');
  const restored = hydrate(JSON.parse(JSON.stringify(serialize(partition))));
  assert.equal(lyricAt(restored, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano', position: '0/1' }), 'A-');
  assert.equal(lyricAt(restored, { measureIndex: 0, unitIndex: 3, voiceId: 'soprano', position: '0/1' }), 'tro');
});

test('ouverture d\u2019un ancien brouillon : les sous-positions sont fusionnées par cellule', () => {
  const json = {
    document: {
      format: 'mrd', version: '0.1',
      partition: {
        title: 'Ancien brouillon',
        voices: [{ id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } }],
        measures: [{
          index: 1,
          signature: { numerator: 4, denominator: 4, display: '4/4' },
          units: [{ index: 1, voices: { soprano: { division: 2, events: { '0/2': { code: 0, kind: 'note', label: 'd', octave: 0, written: 'd' }, '1/2': { code: 2, kind: 'note', label: 'r', octave: 0, written: 'r' } } } } }],
        }],
        lyrics: {
          mode: 'under_notes',
          couplets: [{
            id: 1, voice: 'soprano',
            entries: [
              { measure: 1, unit: 1, position: '0/2', text: 'pre' },
              { measure: 1, unit: 1, position: '1/2', text: 'mière' },
            ],
          }],
          shared: null,
        },
      },
    },
  };
  const partition = hydrate(json);
  const couplet = partition.lyrics.couplets.find((item) => item.voice === 'soprano');
  assert.deepEqual(couplet.entries, [{ measure: 1, unit: 1, position: '0/1', text: 'pre mière' }]);
});

test('l\u2019exemple réel partition-446.json s\u2019ouvre sans modifier les cellules', () => {
  // Échantillon de la séquence documentée dans 07 - Exemple de rendu JSON.
  const entries = [
    { measure: 1, unit: 1, position: '0/1', text: 'A-' },
    { measure: 2, unit: 1, position: '0/1', text: 'to-' },
    { measure: 2, unit: 2, position: '0/1', text: 'lo-' },
    { measure: 2, unit: 3, position: '0/1', text: 'tro' },
  ];
  const json = {
    document: {
      format: 'mrd', version: '0.1',
      partition: {
        title: '446',
        voices: [{ id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } }],
        measures: [1, 2].map((index) => ({
          index,
          signature: { numerator: 4, denominator: 4, display: '4/4' },
          units: [1, 2, 3, 4].map((unit) => ({ index: unit, voices: { soprano: { division: 1, events: { '0/1': { code: 0, kind: 'note', label: 'd', octave: 0, written: 'd' } } } } })),
        })),
        lyrics: { mode: 'under_notes', couplets: [{ id: 1, voice: 'soprano', entries }], shared: null },
      },
    },
  };
  const partition = hydrate(json);
  const couplet = partition.lyrics.couplets.find((item) => item.voice === 'soprano');
  assert.deepEqual(couplet.entries, entries);
  // Mesure 2, unité 2 → index (1, 1) porte « lo- ».
  assert.equal(lyricAt(partition, { measureIndex: 1, unitIndex: 1, voiceId: 'soprano', position: '0/1' }), 'lo-');
  assert.equal(lyricAt(partition, { measureIndex: 1, unitIndex: 2, voiceId: 'soprano', position: '0/1' }), 'tro');
});

test('configuration des voix, disposition et présentation des couplets', () => {
  const partition = createPartition();
  setVoiceProperties(partition, 'soprano', { name: 'Voix 1', referencePortee: -2 });
  setNotationDisposition(partition, 'linear');
  setLyricPresentation(partition, 'all_under_and_below');
  assert.equal(partition.voices[0].name, 'Voix 1');
  assert.equal(partition.voices[0].referencePortee.value, -2);
  assert.equal(partition.layout.notationDisposition, 'linear');
  assert.equal(partition.lyrics.mode, 'all_under_and_below');
});

test('annotations musicales ponctuelles et tempo interprétable', () => {
  const partition = createPartition();
  addInformation(partition, 'chordSymbol', 0, 0, 'Gm7');
  addInformation(partition, 'tempo', 0, 0, '96');
  const symbols = partition.annotations.filter((item) => item.category === 'information');
  assert.equal(symbols.find((item) => item.family === 'chordSymbol').value.text, 'Gm7');
  const tempo = partition.annotations.find((item) => item.type === 'tempo');
  assert.equal(tempo.interpretation.bpm, 96);
});
