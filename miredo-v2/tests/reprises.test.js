import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  addCouplet, addReprise, createPartition, hydrate, linkSegnos, listReprises, removeReprise,
  repriseById, serialize, setDaCapo, updateReprise,
} from '../src/domain/model.js';
import { rebuildPartitionFromNotation } from '../src/domain/notation.js';
import { buildTimeline } from '../src/domain/timeline.js';
import { createMireDoPlayer } from '../src/services/player.js';
import { renderScore } from '../src/ui/render.js';
import { subunitOptions } from '../src/ui/reprise-ui.js';

// Partition de quatre voix, quatre mesures 4/4 (16 unités), notes distinctes
// par mesure pour identifier précisément ce qui est joué.
function score() {
  const p = createPartition();
  p.sourceByVoice.soprano = '|d:r:m:f|s:l:t:d\'|m:m:m:m|r:r:r:r|';
  p.sourceByVoice.alto = '|d:d:d:d|m:m:m:m|s:s:s:s|d:d:d:d|';
  p.sourceByVoice.tenor = '|s_1:s_1:s_1:s_1|d:d:d:d|d:d:d:d|s_1:s_1:s_1:s_1|';
  p.sourceByVoice.bass = '|d_1:d_1:d_1:d_1|d_1:d_1:d_1:d_1|d_1:d_1:d_1:d_1|d_1:d_1:d_1:d_1|';
  rebuildPartitionFromNotation(p);
  return p;
}
const mid = (p, index) => p.measures[index].id;
const labels = (timeline, voice) => timeline.notes.filter((n) => n.voiceId === voice).map((n) => `${n.passNumber}:${n.label}`);
const startsOf = (timeline, voice, pass) => timeline.notes
  .filter((n) => n.voiceId === voice && n.passNumber === pass).map((n) => n.scoreStartBeats);

// ---- Faux AudioContext : vérifie la programmation réelle des oscillateurs -----
function audioHarness(partition) {
  let now = 0;
  const oscillators = [];
  class FakeContext {
    constructor() { this.state = 'running'; this.destination = {}; }
    get currentTime() { return now; }
    createGain() { return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} }, connect() {} }; }
    createBiquadFilter() { return { frequency: {}, connect() {} }; }
    createOscillator() {
      const osc = { frequency: { value: 0 }, connect() {}, start(t) { osc.startTime = t; }, stop(t) { osc.stopTime = t; } };
      oscillators.push(osc);
      return osc;
    }
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
  }
  let tick = null;
  const saved = { window: globalThis.window, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };
  globalThis.window = { AudioContext: FakeContext };
  globalThis.setInterval = (fn) => { tick = fn; return 1; };
  globalThis.clearInterval = () => {};
  const player = createMireDoPlayer({ getPartition: () => partition });
  return {
    player, oscillators,
    async run(seconds) {
      player.play();
      await new Promise((resolve) => setTimeout(resolve, 5));
      for (now = 0; now < seconds; now += 0.02) tick?.();
    },
    restore() {
      player.stop();
      Object.assign(globalThis, saved);
      if (saved.window === undefined) delete globalThis.window;
    },
  };
}

// ---------------------------------------------------------------- D.C.

test('D.C. : retour au début, toutes les voix rejouées sur la durée complète', () => {
  const p = score();
  assert.equal(setDaCapo(p, mid(p, 1), 2, '0/1'), true); // début de l'unité 3 de la mesure 2
  const t = buildTimeline(p);
  assert.equal(t.scoreTotalBeats, 16);
  assert.equal(t.daCapoBeat, 6);
  assert.equal(t.totalBeats, 22);
  for (const voice of ['soprano', 'alto', 'tenor', 'bass']) {
    assert.deepEqual(startsOf(t, voice, 1), [0, 1, 2, 3, 4, 5], `${voice} : 1er passage jusqu'au D.C.`);
    assert.equal(startsOf(t, voice, 2).length, 16, `${voice} : tout le morceau au 2e passage`);
  }
  // Synchronisation : toutes les voix partagent les mêmes instants.
  assert.deepEqual(startsOf(t, 'soprano', 2), startsOf(t, 'alto', 2));
  assert.deepEqual(startsOf(t, 'soprano', 2), startsOf(t, 'bass', 2));
  const second = t.notes.filter((n) => n.passNumber === 2);
  assert.equal(Math.min(...second.map((n) => n.startBeats)), 6);
  assert.equal(Math.max(...second.map((n) => n.startBeats + n.durationBeats)), 22);
});

test('D.C. sur une sous-unité : le 1er passage est tronqué à la position exacte', () => {
  const p = createPartition();
  for (const v of p.voices) p.sourceByVoice[v.id] = v.id === 'soprano' ? '|d.di:r:m:f|' : '|:::|';
  rebuildPartitionFromNotation(p);
  assert.equal(setDaCapo(p, mid(p, 0), 0, '1/2'), true);
  const t = buildTimeline(p);
  assert.equal(t.daCapoBeat, 0.5);
  assert.equal(t.totalBeats, 4.5);
  assert.equal(t.segments.length, 2);
});

test('D.C. : une ancre à la fin de toute unité est jouée à la frontière suivante', () => {
  const p = score();
  assert.equal(setDaCapo(p, mid(p, 0), 0, '1/1'), true);
  const t = buildTimeline(p);
  assert.equal(t.daCapoBeat, 1);
  assert.deepEqual(t.repriseIssues, []);
});

test('D.C. : une ancre à la fin de la dernière unité est jouée au temps exact', () => {
  const p = score();
  assert.equal(setDaCapo(p, mid(p, 0), 3, '1/1'), true);
  const t = buildTimeline(p);
  assert.equal(t.daCapoBeat, 4);
  assert.equal(t.totalBeats, 20);
  assert.deepEqual(t.repriseIssues, []);
});

test('D.C. : le lecteur programme réellement toutes les voix au 2e passage', async () => {
  const p = score();
  setDaCapo(p, mid(p, 1), 0, '0/1');
  const h = audioHarness(p);
  try {
    await h.run(40);
    const t = h.player.snapshot();
    assert.equal(h.oscillators.length, t.notes.length, 'une note programmée par événement');
    // Au 2e passage, chaque voix a ses oscillateurs aux instants attendus (80 noires/min).
    const secondPass = t.notes.filter((n) => n.passNumber === 2);
    for (const voice of ['soprano', 'alto', 'tenor', 'bass']) {
      const times = secondPass.filter((n) => n.voiceId === voice).map((n) => n.startBeats * 60 / 80 + 0.08);
      for (const when of times) {
        assert.ok(h.oscillators.some((o) => Math.abs(o.startTime - when) < 1e-6), `${voice} audible à ${when.toFixed(2)} s`);
      }
    }
    // Au même instant, les quatre voix sonnent ensemble.
    const atSecondPassStart = h.oscillators.filter((o) => Math.abs(o.startTime - (4 * 60 / 80 + 0.08)) < 1e-6);
    assert.equal(atSecondPassStart.length, 4);
  } finally { h.restore(); }
});

test('D.C. : durée totale, progression et position du curseur incluent la reprise', () => {
  const p = score();
  setDaCapo(p, mid(p, 1), 0, '0/1');
  const t = buildTimeline(p);
  assert.equal(t.totalBeats, 20);
  assert.equal(t.passAtPlaybackBeat(3.9), 1);
  assert.equal(t.passAtPlaybackBeat(4), 2);
  assert.equal(t.scoreBeatAtPlaybackBeat(4), 0);
  assert.equal(t.scoreBeatAtPlaybackBeat(6.5), 2.5);
  assert.equal(t.scoreBeatAtPlaybackBeat(20), 16);
  assert.equal(t.secondsAtBeat(20), 20 * 60 / 80);
});

test('le lecteur rejoue toute la partition une fois par couplet, sans changer les paroles', async () => {
  const p = score();
  addCouplet(p);
  addCouplet(p);
  const oneReading = buildTimeline(p);
  const h = audioHarness(p);
  try {
    await h.run(40);
    const t = h.player.snapshot();
    assert.equal(t.coupletCount, 3);
    assert.equal(t.totalBeats, oneReading.totalBeats * 3);
    assert.equal(t.notes.length, oneReading.notes.length * 3);
    assert.equal(h.oscillators.length, t.notes.length, 'toutes les notes des trois lectures sont programmées');

    for (let repetition = 1; repetition <= 3; repetition += 1) {
      const notes = t.notes.filter((note) => note.coupletPass === repetition);
      assert.equal(notes.length, oneReading.notes.length);
      assert.deepEqual(
        notes.filter((note) => note.voiceId === 'soprano').map((note) => note.label),
        oneReading.notes.filter((note) => note.voiceId === 'soprano').map((note) => note.label),
        `les notes du couplet musical ${repetition} sont identiques`,
      );
    }
    assert.equal(t.scoreBeatAtPlaybackBeat(oneReading.totalBeats), 0,
      'à la fin d’une lecture, la position musicale revient au début');
    assert.equal(t.scoreBeatAtPlaybackBeat(oneReading.totalBeats * 2), 0);
    assert.equal(t.passAtPlaybackBeat(oneReading.totalBeats), 1,
      'la répétition d’un couplet ne change pas le passage de paroles');
  } finally { h.restore(); }
});

// ---------------------------------------------------------------- Segno

test('S_1 + D.S._1 : saut vers le bon marqueur puis lecture jusqu’à la fin', () => {
  const p = score();
  assert.ok(addReprise(p, { type: 'segno', measureId: mid(p, 1), unitIndex: 0, number: 1 }).ok);
  assert.ok(addReprise(p, { type: 'dalSegno', measureId: mid(p, 2), unitIndex: 0, number: 1 }).ok);
  const t = buildTimeline(p);
  assert.deepEqual(t.repriseIssues, []);
  assert.deepEqual(t.segments.map((s) => [s.scoreFrom, s.scoreTo]), [[0, 8], [4, 16]]);
  assert.equal(t.totalBeats, 20);
  assert.equal(t.jumps[0].kind, 'dalSegno');
  const second = t.notes.filter((n) => n.passNumber === 2 && n.voiceId === 'soprano');
  assert.equal(second[0].label, 's'); // début de la mesure 2 (4e noire = 's')
  assert.equal(second[0].scoreStartBeats, 4);
  assert.equal(second[0].startBeats, 8);
  for (const voice of ['alto', 'tenor', 'bass']) {
    assert.equal(t.notes.filter((n) => n.passNumber === 2 && n.voiceId === voice)[0].startBeats, 8);
  }
});

test('S_1/D.S._1 et S_2/D.S._2 : chaque D.S._x renvoie à son propre S_x', () => {
  const p = score();
  addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 2, number: 1 });
  addReprise(p, { type: 'segno', measureId: mid(p, 1), unitIndex: 1, number: 2 });
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 3), unitIndex: 0, number: 2 });
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 2), unitIndex: 3, number: 1 });
  const t = buildTimeline(p);
  assert.deepEqual(t.repriseIssues, []);
  assert.equal(listReprises(p).length, 4);
  // D.S._1 (beat 11) → S_1 (beat 2) ; D.S._2 (beat 12) rencontré au 2e passage → S_2 (beat 5).
  assert.deepEqual(t.segments.map((s) => [s.scoreFrom, s.scoreTo]), [[0, 11], [2, 12], [5, 16]]);
  assert.equal(t.totalBeats, 11 + 10 + 11);
  assert.deepEqual(t.jumps.map((j) => j.number), [1, 2]);
  const segno1Id = p.annotations.find((a) => a.type === 'segno' && a.number === 1).id;
  const segno2Id = p.annotations.find((a) => a.type === 'segno' && a.number === 2).id;
  // L'ordre de création est D.S._2 (dalSegno-1), puis D.S._1 (dalSegno-2).
  assert.equal(repriseById(p, 'dalSegno-1').segnoId, segno2Id);
  assert.equal(repriseById(p, 'dalSegno-2').segnoId, segno1Id);
});

test('S_x sur une sous-unité : le saut atterrit à la position fractionnaire exacte', () => {
  const p = createPartition();
  for (const v of p.voices) p.sourceByVoice[v.id] = v.id === 'soprano' ? '|d:r.m:f|d:r:m:f|' : '|:::|:::|';
  rebuildPartitionFromNotation(p);
  assert.ok(addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 1, position: '1/2', number: 1 }).ok);
  assert.ok(addReprise(p, { type: 'dalSegno', measureId: mid(p, 1), unitIndex: 0, number: 1 }).ok);
  const t = buildTimeline(p);
  assert.deepEqual(t.segments.map((s) => [s.scoreFrom, s.scoreTo]), [[0, 4], [1.5, 8]]);
  const first = t.notes.filter((n) => n.voiceId === 'soprano' && n.passNumber === 2)[0];
  assert.equal(first.label, 'm');
  assert.equal(first.startBeats, 4);
});

test('références Segno manquantes, numéros invalides ou dupliqués : signalés et sans saut', () => {
  const p = score();
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 2), unitIndex: 0, number: 3 });
  let t = buildTimeline(p);
  assert.deepEqual(t.repriseIssues.map((i) => i.code), ['segno-missing']);
  assert.equal(t.hasReprise, false);
  assert.equal(t.totalBeats, 16);

  assert.equal(addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 0, number: 0 }).error, 'number-invalid');
  assert.equal(addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 0, number: 1.5 }).error, 'number-invalid');
  assert.equal(addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 0, number: 'x' }).error, 'number-invalid');
  assert.ok(addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 0, number: 3 }).ok);
  assert.equal(addReprise(p, { type: 'segno', measureId: mid(p, 1), unitIndex: 0, number: 3 }).error, 'duplicate-segno');

  // Des fichiers écrits à la main peuvent contenir des doublons ou des numéros invalides.
  p.annotations.push({ id: 'segno-x', type: 'segno', number: 3, measureId: mid(p, 1), unitIndex: 0, position: '0/1' });
  p.annotations.push({ id: 'segno-bad', type: 'segno', number: -2, measureId: mid(p, 1), unitIndex: 1, position: '0/1' });
  linkSegnos(p);
  t = buildTimeline(p);
  const codes = t.repriseIssues.map((i) => i.code).sort();
  assert.deepEqual(codes, ['segno-duplicate', 'segno-duplicate', 'segno-missing', 'segno-number-invalid']);
  assert.equal(t.hasReprise, false, 'aucun saut ambigu n’est exécuté');
});

test('D.S._x situé avant S_x ou sur S_x : refusé, aucune boucle', () => {
  const p = score();
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 0), unitIndex: 0, number: 1 });
  addReprise(p, { type: 'segno', measureId: mid(p, 2), unitIndex: 0, number: 1 });
  let t = buildTimeline(p);
  assert.deepEqual(t.repriseIssues.map((i) => i.code), ['segno-after']);
  assert.equal(t.totalBeats, 16);
  removeReprise(p, 'dalSegno-1');
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 2), unitIndex: 0, number: 1 }); // même position
  t = buildTimeline(p);
  assert.deepEqual(t.repriseIssues.map((i) => i.code), ['segno-after']);
  assert.equal(t.totalBeats, 16);
});

test('D.C. + D.S._x combinés : chaque saut une seule fois, parcours fini', () => {
  const p = score();
  addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 1, number: 1 });
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 1), unitIndex: 0, number: 1 });
  addReprise(p, { type: 'daCapo', measureId: mid(p, 2), unitIndex: 0 });
  const t = buildTimeline(p);
  assert.deepEqual(t.segments.map((s) => [s.scoreFrom, s.scoreTo]), [[0, 4], [1, 8], [0, 16]]);
  assert.equal(t.totalBeats, 4 + 7 + 16);
  assert.equal(t.passAtPlaybackBeat(26), 2, 'paroles : passage 2 plafonné');
  assert.equal(t.passNumberAtPlaybackBeat(26), 3);
});

test('Segno : lecteur audio programme toutes les voix après le saut', async () => {
  const p = score();
  addReprise(p, { type: 'segno', measureId: mid(p, 1), unitIndex: 0, number: 1 });
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 2), unitIndex: 0, number: 1 });
  const h = audioHarness(p);
  try {
    await h.run(40);
    const t = h.player.snapshot();
    assert.equal(h.oscillators.length, t.notes.length);
    const afterJump = h.oscillators.filter((o) => Math.abs(o.startTime - (8 * 60 / 80 + 0.08)) < 1e-6);
    assert.equal(afterJump.length, 4, 'les quatre voix reprennent ensemble au marqueur');
  } finally { h.restore(); }
});

// -------------------------------------------------------- Modèle et fichiers

test('modifier, déplacer et supprimer une indication', () => {
  const p = score();
  const { id } = addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 0, number: 1 });
  assert.ok(updateReprise(p, id, { measureId: mid(p, 2), unitIndex: 3, position: '1/2' }).ok);
  assert.deepEqual([repriseById(p, id).measureId, repriseById(p, id).unitIndex, repriseById(p, id).position], [mid(p, 2), 3, '1/2']);
  assert.equal(updateReprise(p, id, { unitIndex: 9 }).error, 'position-invalid');
  assert.equal(updateReprise(p, id, { position: '2/2' }).error, 'position-invalid');
  assert.ok(updateReprise(p, id, { number: 4 }).ok);
  assert.equal(repriseById(p, id).number, 4);
  assert.equal(removeReprise(p, id), true);
  assert.equal(repriseById(p, id), null);
  assert.equal(addReprise(p, { type: 'daCapo', measureId: mid(p, 0), unitIndex: 0, position: '1/1' }).ok, true,
    'la fin d’une unité est une frontière valide même si une autre unité suit');
});

test('sauvegarde et réouverture sans perte, relation D.S._x → S_x conservée', () => {
  const p = score();
  addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 1, position: '0/1', number: 2 });
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 3), unitIndex: 2, number: 2 });
  addReprise(p, { type: 'daCapo', measureId: mid(p, 3), unitIndex: 3 });
  const before = structuredClone(p.annotations);
  const reopened = hydrate(JSON.parse(JSON.stringify(serialize(p))));
  assert.deepEqual(reopened.annotations, before);
  assert.equal(reopened.annotations.find((a) => a.type === 'dalSegno').segnoId, reopened.annotations.find((a) => a.type === 'segno').id);
  assert.equal(buildTimeline(reopened).totalBeats, buildTimeline(p).totalBeats);
});

test('anciens fichiers : D.C. sans identifiant reçoit un id, aucune donnée perdue', () => {
  const p = score();
  const json = JSON.parse(JSON.stringify(serialize(p)));
  json.document.partition.annotations = [
    { type: 'daCapo', measureId: mid(p, 1), unitIndex: 1, position: '1/2', scope: 'position' },
    { type: 'tempo', id: 'tempo-1', position: '0/1', scope: 'partition', presentation: { text: '♩ = 76' } },
  ];
  const reopened = hydrate(json);
  const dc = reopened.annotations.find((a) => a.type === 'daCapo');
  assert.equal(dc.id, 'daCapo-1');
  assert.equal(dc.position, '1/2');
  assert.equal(reopened.annotations.find((a) => a.type === 'tempo').presentation.text, '♩ = 76');
});

test('le fichier 446 existant se rouvre avec ses voix, couplets et modulations intacts', () => {
  const source = JSON.parse(fs.readFileSync(new URL('../partition-446.mrd', import.meta.url), 'utf8'));
  const p = hydrate(source);
  const again = hydrate(JSON.parse(JSON.stringify(serialize(p))));
  assert.equal(again.measures.length, p.measures.length);
  assert.deepEqual(again.lyrics, p.lyrics);
  assert.equal(buildTimeline(again).totalBeats, buildTimeline(p).totalBeats);
});

// --------------------------------------------------------- Interface et rendu

test('ancrages Tonic Sol-fa : fins d’événements, prolongations et frontières d’unité', () => {
  const p = createPartition();
  p.measures[0].signature = { numerator: 3, denominator: 4, display: '3/4' };
  p.metadata.timeSignature = { numerator: 3, denominator: 4 };
  for (const v of p.voices) p.sourceByVoice[v.id] = '|d:d:d.|';
  rebuildPartitionFromNotation(p);
  assert.deepEqual(subunitOptions(p, mid(p, 0), 2), ['1/2'],
    'd. : l’ancre est à la fin de la note, avant le silence final');
  assert.deepEqual(subunitOptions(p, mid(p, 0), 1), ['1/1'],
    'une unité simple applique l’indication à la fin de son événement');

  const first = createPartition();
  for (const v of first.voices) first.sourceByVoice[v.id] = '|d.: : |';
  rebuildPartitionFromNotation(first);
  assert.deepEqual(subunitOptions(first, mid(first, 0), 0), ['1/2'],
    'dans la première unité, l’ancre se place à la fin de la note, pas au début ni après le silence final');

  const ending = createPartition();
  for (const v of ending.voices) ending.sourceByVoice[v.id] = '|d!-|';
  rebuildPartitionFromNotation(ending);
  assert.deepEqual(subunitOptions(ending, mid(ending, 0), 1), ['1/1'],
    'dans |d!-|, l’indication de la dernière unité est après la prolongation « - »');

  const last = createPartition();
  for (const v of last.voices) last.sourceByVoice[v.id] = '|d:d:d:d,.d|';
  rebuildPartitionFromNotation(last);
  assert.deepEqual(subunitOptions(last, mid(last, 0), 3), ['1/4', '1/2', '1/1'],
    'd,.d : fins des sous-unités rythmiques, et non attaques des événements');
});

function rendered(p, dataset = {}) {
  const score = { dataset: { mode: 'render', ...dataset }, clientWidth: 1200, innerHTML: '', style: { setProperty() {} } };
  renderScore(p, null, { score, summary: {}, modulationMeasure: {} }, 1, 1);
  return score.innerHTML;
}

test('rendu : indications dans une rangée commune alignée, jamais dans les cellules de voix', () => {
  const p = score();
  addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 1, number: 1 });
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 1), unitIndex: 2, number: 1 });
  addReprise(p, { type: 'daCapo', measureId: mid(p, 3), unitIndex: 3 });
  const out = rendered(p);
  assert.equal((out.match(/data-reprise-id=/g) ?? []).length, 3, 'une seule occurrence par indication (pas une par voix)');
  assert.match(out, /reprise-segno[^>]*style="left:0\.00%"[^>]*>S<sub>1<\/sub>/);
  assert.match(out, /reprise-dalSegno[^>]*>D\.S\.<sub>1<\/sub>/);
  assert.match(out, /reprise-daCapo[^>]*>D\.C\./);
  const voiceCells = out.match(/<div class="notation-unit-cell[\s\S]*?<\/div>/g) ?? [];
  assert.ok(voiceCells.every((cell) => !cell.includes('reprise-mark')), 'rien dans les cellules des voix');
  // La rangée des indications précède la première voix ; les grandes barres commencent sous elle.
  assert.match(out, /notation-reprise-cell" style="grid-column:\d+;grid-row:1"/);
  assert.match(out, /notation-major-bar[^"]*" style="grid-column:\d+;grid-row:2 \//);
});

test('rendu : ancre 1/1 de la dernière unité alignée au bord droit de la cellule', () => {
  const p = score();
  assert.ok(addReprise(p, {
    type: 'segno', measureId: mid(p, 0), unitIndex: 3, position: '1/1', number: 1,
  }).ok);
  assert.match(rendered(p), /reprise-segno[^>]*style="left:100\.00%"/);
});

test('rendu : sous-position fractionnaire alignée, indication invalide signalée, aperçu en lecture seule', () => {
  const p = score();
  addReprise(p, { type: 'segno', measureId: mid(p, 0), unitIndex: 0, position: '1/2', number: 1 });
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 1), unitIndex: 0, number: 7 });
  const out = rendered(p, { readonly: 'true' });
  assert.match(out, /reprise-segno[^>]*style="left:50\.00%"/);
  assert.match(out, /reprise-dalSegno has-issue/);
  const without = score();
  assert.doesNotMatch(rendered(without), /notation-reprise-cell/);
});

// ---------------------------------------------- Régression : tempo + reprise

test('régression : partition avec tempo et D.C. — le 2e passage est planifié (tempoMap sans NaN)', async () => {
  const p = score();
  p.annotations.push({ id: 'tempo-1', type: 'tempo', measureId: mid(p, 0), unitIndex: 0, position: '0/1', scope: 'partition', interpretation: { bpm: 100 } });
  setDaCapo(p, mid(p, 1), 0, '0/1');
  const t = buildTimeline(p);
  assert.ok(t.tempoMap.every((point) => Number.isFinite(point.startSeconds)), 'aucune date NaN');
  assert.equal(t.secondsAtBeat(20), 20 * 60 / 100);
  assert.equal(t.beatAtSeconds(t.secondsAtBeat(13)), 13);
  const h = audioHarness(p);
  try {
    await h.run(40);
    assert.equal(h.oscillators.length, t.notes.length, 'toutes les voix des deux passages sont programmées');
    const second = h.oscillators.filter((o) => o.startTime >= 4 * 60 / 100 + 0.08 - 1e-6);
    assert.equal(second.length, 64, '4 voix × 16 notes au 2e passage');
  } finally { h.restore(); }
});

test('tempo changeant au milieu avec reprise : durées cohérentes dans les deux passages', () => {
  const p = score();
  p.annotations.push({ id: 'tempo-1', type: 'tempo', measureId: mid(p, 0), unitIndex: 0, position: '0/1', scope: 'partition', interpretation: { bpm: 60 } });
  p.annotations.push({ id: 'tempo-2', type: 'tempo', measureId: mid(p, 2), unitIndex: 0, position: '0/1', scope: 'partition', interpretation: { bpm: 120 } });
  addReprise(p, { type: 'segno', measureId: mid(p, 1), unitIndex: 0, number: 1 });
  addReprise(p, { type: 'dalSegno', measureId: mid(p, 3), unitIndex: 0, number: 1 });
  const t = buildTimeline(p);
  // 1er passage : 8 noires à 60 + 4 à 120 ; 2e : 4 noires à 60 (mesure 2) + 8 à 120.
  assert.ok(t.tempoMap.every((point) => Number.isFinite(point.startSeconds)));
  assert.equal(t.totalBeats, 24);
  assert.equal(t.secondsAtBeat(24), 8 + 2 + 4 + 4);
  for (let beat = 1; beat <= 24; beat += 1) assert.ok(t.secondsAtBeat(beat) > t.secondsAtBeat(beat - 1));
});
