import test from 'node:test';
import assert from 'node:assert/strict';
import { adjacentLyricUnitCell, adjacentLyricVoiceCell } from '../src/ui/lyric-navigation.js';

function makeSystem() {
  const system = {
    cells: [],
    querySelectorAll(selector) { return selector === '[data-lyric-unit]' ? this.cells : []; },
  };
  return system;
}

function addCell(system, measure, unit, voice, row) {
  const wrapper = { style: { gridRow: String(row) } };
  const cell = {
    dataset: { measure: String(measure), unit: String(unit), voice },
    closest(selector) {
      if (selector === '.notation-lyric-cell') return wrapper;
      if (selector === '.notation-system-rows') return system;
      return null;
    },
  };
  system.cells.push(cell);
  return cell;
}

function makeScore(systems) {
  return { querySelectorAll(selector) { return selector === '.notation-system-rows' ? systems : []; } };
}

test('haut et bas parcourent les rangées de paroles visibles, pas les identifiants des voix', () => {
  const system = makeSystem();
  const top = addCell(system, 1, 0, 'soprano', 5);
  const middle = addCell(system, 1, 0, 'bass', 7);
  const bottom = addCell(system, 1, 0, 'alto', 9);
  assert.equal(adjacentLyricVoiceCell(top, 1), middle);
  assert.equal(adjacentLyricVoiceCell(bottom, -1), middle);
  assert.equal(adjacentLyricVoiceCell(top, -1), null);
  assert.equal(adjacentLyricVoiceCell(bottom, 1), null);
});

test('droite et gauche restent sur la même rangée et avancent par unité', () => {
  const system = makeSystem();
  const second = addCell(system, 1, 1, 'soprano', 4);
  const lower = addCell(system, 1, 0, 'tenor', 6);
  const first = addCell(system, 1, 0, 'soprano', 4);
  const third = addCell(system, 1, 2, 'soprano', 4);
  const score = makeScore([system]);
  assert.equal(adjacentLyricUnitCell(first, 1, score), second);
  assert.equal(adjacentLyricUnitCell(second, 1, score), third);
  assert.equal(adjacentLyricUnitCell(second, -1, score), first);
  assert.equal(adjacentLyricUnitCell(lower, 1, score), null);
});

test('droite passe au système suivant même si la voix propriétaire change', () => {
  const firstSystem = makeSystem();
  const lastFirst = addCell(firstSystem, 1, 3, 'soprano', 5);
  addCell(firstSystem, 1, 3, 'tenor', 7);
  const nextSystem = makeSystem();
  const firstNext = addCell(nextSystem, 2, 0, 'alto', 5);
  addCell(nextSystem, 2, 0, 'bass', 7);
  const score = makeScore([firstSystem, nextSystem]);
  assert.equal(adjacentLyricUnitCell(lastFirst, 1, score), firstNext);
});

test('la voix propriétaire est conservée en priorité si les groupes changent', () => {
  const firstSystem = makeSystem();
  const current = addCell(firstSystem, 1, 3, 'tenor', 7);
  const nextSystem = makeSystem();
  addCell(nextSystem, 2, 0, 'soprano', 5);
  const sameOwner = addCell(nextSystem, 2, 0, 'tenor', 9);
  const score = makeScore([firstSystem, nextSystem]);
  assert.equal(adjacentLyricUnitCell(current, 1, score), sameOwner);
});
