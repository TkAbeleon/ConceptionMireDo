import test from 'node:test';
import assert from 'node:assert/strict';

import { addReprise, createPartition } from '../domain/model.js';
import { rebuildPartitionFromNotation } from '../domain/notation.js';
import { renderScore } from './render.js';

test('les indications D.C./S_x/D.S._x restent sur une rangée dédiée au-dessus de S en édition des notes', () => {
  const partition = createPartition();
  rebuildPartitionFromNotation(partition);

  const firstMeasure = partition.measures[0];
  assert.ok(firstMeasure, 'la partition de test doit contenir une mesure');

  const added = addReprise(partition, {
    type: 'segno',
    number: 1,
    measureId: firstMeasure.id,
    unitIndex: 0,
    position: '1/2',
  });
  assert.equal(added.ok, true, 'le Segno de test doit être accepté');

  const score = {
    dataset: { mode: 'edit', editMode: 'notes', readonly: 'false', voiceNames: 'show' },
    clientWidth: 1000,
    style: { setProperty() {} },
    innerHTML: '',
  };
  const elements = {
    score,
    summary: { textContent: '' },
    modulationMeasure: { innerHTML: '' },
  };

  renderScore(partition, null, elements);
  const markup = score.innerHTML;

  assert.match(
    markup,
    /<div class="notation-reprise-cell" style="grid-column:\d+;grid-row:1"/,
    'l’indication doit être rendue sur la première rangée commune',
  );
  assert.match(
    markup,
    /<div class="notation-unit-cell is-editing" style="grid-column:\d+;grid-row:2"/,
    'la portée de la première voix (S) doit commencer sur la rangée suivante',
  );
  assert.match(markup, /class="reprise-mark reprise-segno"/, 'le Segno doit rester visible pendant l’édition de S');
  assert.match(
    markup,
    /class="reprise-mark reprise-segno"[^>]*style="left:50\\.00%"/,
    'le Segno doit rester aligné sur son point rythmique dans l’unité concernée',
  );
});
