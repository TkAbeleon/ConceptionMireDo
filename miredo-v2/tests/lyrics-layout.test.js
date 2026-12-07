import test from 'node:test';
import assert from 'node:assert/strict';

import { createPartition, hydrate, serialize, setLyric } from '../src/domain/model.js';
import {
  buildLyricGroups, inferLyricSpec, lyricOwnerFor, removeLyricLayout, resolveLyricLayout, setLyricLayout,
} from '../src/domain/lyrics-layout.js';

// Trois modes de paroles confirmés par la documentation (06 - Voix et portées
// §7.1) et par les partitions réelles du dossier « 01 - Vision » :
// 1. communes (entre alto et ténor, ou sous la basse) ;
// 2. indépendantes pour certaines voix ;
// 3. indépendantes pour toutes les voix.

const SATB = [{ id: 'soprano' }, { id: 'alto' }, { id: 'tenor' }, { id: 'bass' }];
const shape = (groups) => groups.map((group) => `${group.voices.join('+')}@${group.after}`);

test('paroles communes sous la basse : une seule ligne après la dernière voix', () => {
  assert.deepEqual(shape(buildLyricGroups(SATB, { mode: 'common', position: 'below' })),
    ['soprano+alto+tenor+bass@bass']);
});

test('paroles communes entre l\u2019alto et le ténor', () => {
  assert.deepEqual(shape(buildLyricGroups(SATB, { mode: 'common', position: 'between' })),
    ['soprano+alto+tenor+bass@alto']);
});

test('voix hautes et voix basses : deux lignes communes (partition 451, système 1)', () => {
  assert.deepEqual(shape(buildLyricGroups(SATB, { mode: 'groups' })),
    ['soprano+alto@alto', 'tenor+bass@bass']);
});

test('paroles propres à certaines voix : les autres partagent une ligne (partition 445)', () => {
  assert.deepEqual(shape(buildLyricGroups(SATB, { mode: 'partial', independent: ['soprano'] })),
    ['soprano@soprano', 'alto+tenor+bass@bass']);
  // Soprano et ténor n'ont pas de paroles propres : chacun reste seul dans sa
  // course (non contiguës), donc une ligne commune chacun.
  assert.deepEqual(shape(buildLyricGroups(SATB, { mode: 'partial', independent: ['alto', 'bass'] })),
    ['soprano@soprano', 'alto@alto', 'tenor@tenor', 'bass@bass']);
});

test('voix indépendantes : les voix restantes non contiguës forment des lignes distinctes', () => {
  assert.deepEqual(shape(buildLyricGroups(SATB, { mode: 'partial', independent: ['alto'] })),
    ['soprano@soprano', 'alto@alto', 'tenor+bass@bass']);
});

test('paroles indépendantes pour toutes les voix : une ligne sous chaque voix (partition 451, suite)', () => {
  assert.deepEqual(shape(buildLyricGroups(SATB, { mode: 'independent' })),
    ['soprano@soprano', 'alto@alto', 'tenor@tenor', 'bass@bass']);
});

test('chaque voix appartient à exactement un groupe, quel que soit le mode', () => {
  for (const spec of [{ mode: 'common' }, { mode: 'groups' }, { mode: 'independent' },
    { mode: 'partial', independent: ['tenor'] }, { mode: 'partial', independent: [] }]) {
    const members = buildLyricGroups(SATB, spec).flatMap((group) => group.voices);
    assert.deepEqual([...members].sort(), ['alto', 'bass', 'soprano', 'tenor']);
  }
});

test('un fichier existant avec paroles sous une seule voix s\u2019affiche en paroles communes', () => {
  const partition = createPartition();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano' }, 'A-');
  assert.deepEqual(inferLyricSpec(partition), { mode: 'common', position: 'below' });
  const layout = resolveLyricLayout(partition, 1);
  assert.equal(layout.groups.length, 1);
  assert.equal(layout.groups[0].after, 'bass');
  assert.equal(layout.groups[0].owner, 'soprano');
});

test('paroles saisies sous plusieurs voix : indépendantes', () => {
  const partition = createPartition();
  for (const voiceId of ['soprano', 'alto', 'tenor', 'bass']) {
    setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId }, 'la');
  }
  assert.equal(inferLyricSpec(partition).mode, 'independent');
});

test('le texte d\u2019une ligne commune est écrit une seule fois, sous la voix propriétaire', () => {
  const partition = createPartition();
  setLyricLayout(partition, 1, { mode: 'common', position: 'between' });
  // Sélection sur le ténor : la ligne commune appartient au soprano.
  assert.equal(lyricOwnerFor(partition, 1, 'tenor'), 'soprano');
  assert.equal(lyricOwnerFor(partition, 1, 'bass'), 'soprano');
});

test('le mode change par passage : communes puis indépendantes à partir de la mesure 3', () => {
  const partition = createPartition();
  partition.measures.push({ ...partition.measures[0], id: 'm2', index: 2 }, { ...partition.measures[0], id: 'm3', index: 3 });
  setLyricLayout(partition, 1, { mode: 'groups' });
  setLyricLayout(partition, 3, { mode: 'independent' });
  assert.equal(resolveLyricLayout(partition, 1).groups.length, 2);
  assert.equal(resolveLyricLayout(partition, 2).groups.length, 2);
  assert.equal(resolveLyricLayout(partition, 3).groups.length, 4);
  assert.equal(resolveLyricLayout(partition, 2).to, 2);
  removeLyricLayout(partition, 3);
  assert.equal(resolveLyricLayout(partition, 3).groups.length, 2);
});

test('une disposition déclarée à partir de la mesure 3 conserve la disposition actuelle avant', () => {
  const partition = createPartition();
  partition.measures.push({ ...partition.measures[0], id: 'm2', index: 2 }, { ...partition.measures[0], id: 'm3', index: 3 });
  setLyricLayout(partition, 3, { mode: 'independent' });
  assert.equal(resolveLyricLayout(partition, 1).spec.mode, 'common');
  assert.equal(resolveLyricLayout(partition, 3).spec.mode, 'independent');
});

test('la disposition des paroles survit à l\u2019enregistrement et à la réouverture', () => {
  const partition = createPartition();
  setLyricLayout(partition, 1, { mode: 'partial', independent: ['soprano', 'ghost'] });
  const reopened = hydrate(JSON.parse(JSON.stringify(serialize(partition))));
  assert.deepEqual(reopened.lyrics.layouts, [{ from: 1, mode: 'partial', independent: ['soprano'] }]);
  assert.equal(resolveLyricLayout(reopened, 1).groups.length, 2);
});

test('un ancien fichier sans disposition s\u2019ouvre avec une liste vide de dispositions', () => {
  const reopened = hydrate(JSON.parse(JSON.stringify(serialize(createPartition()))));
  assert.deepEqual(reopened.lyrics.layouts, []);
});
