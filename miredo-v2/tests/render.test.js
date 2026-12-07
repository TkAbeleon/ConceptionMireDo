import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { hydrate, setLyric } from '../src/domain/model.js';
import { setLyricLayout } from '../src/domain/lyrics-layout.js';
import { renderScore, scoreFontSize, voiceAbbreviation } from '../src/ui/render.js';

const sample = () => hydrate(JSON.parse(fs.readFileSync(new URL('../partition-446.mrd', import.meta.url), 'utf8')));

function render(partition, width, dataset = {}) {
  const props = {};
  const score = { dataset: { mode: 'render', ...dataset }, clientWidth: width, innerHTML: '', style: { setProperty: (k, v) => { props[k] = v; } } };
  renderScore(partition, null, { score, summary: {}, modulationMeasure: {} }, 1);
  return { html: score.innerHTML, score, props };
}

// Ordre des lignes d'un système : étiquettes de voix et lignes de paroles.
function rowOrder(html) {
  const system = html.split('<article')[1];
  const rows = [];
  for (const match of system.matchAll(/class="(notation-voice-label[^"]*)" style="grid-column:1;grid-row:(\d+)"/g)) {
    rows.push([Number(match[2]), match[1].includes('lyric-label') ? 'paroles' : 'voix']);
  }
  return rows.sort((a, b) => a[0] - b[0]).map((row) => row[1]);
}

const withLyricsEverywhere = (mode, extra) => {
  const partition = sample();
  partition.lyrics.couplets = [{ id: 1, voice: 'soprano', entries: [] }];
  for (const voiceId of ['soprano', 'alto', 'tenor', 'bass']) {
    for (let unit = 0; unit < 4; unit += 1) setLyric(partition, { measureIndex: 0, unitIndex: unit, voiceId }, `x${unit}`);
  }
  setLyricLayout(partition, 1, { mode, ...extra });
  return partition;
};

test('paroles communes sous la basse : une seule ligne de paroles, après la dernière voix', () => {
  const partition = sample();
  assert.deepEqual(rowOrder(render(partition, 1400).html), ['voix', 'voix', 'voix', 'voix', 'paroles']);
});

test('paroles communes entre l\u2019alto et le ténor', () => {
  const partition = sample();
  setLyricLayout(partition, 1, { mode: 'common', position: 'between' });
  assert.deepEqual(rowOrder(render(partition, 1400).html), ['voix', 'voix', 'paroles', 'voix', 'voix']);
});

test('paroles indépendantes pour toutes les voix : une ligne sous chaque voix', () => {
  const partition = withLyricsEverywhere('independent');
  assert.deepEqual(rowOrder(render(partition, 1400).html),
    ['voix', 'paroles', 'voix', 'paroles', 'voix', 'paroles', 'voix', 'paroles']);
});

test('paroles propres au soprano, les autres voix en commun', () => {
  const partition = withLyricsEverywhere('partial', { independent: ['soprano'] });
  assert.deepEqual(rowOrder(render(partition, 1400).html),
    ['voix', 'paroles', 'voix', 'voix', 'voix', 'paroles']);
});

test('le texte d\u2019une ligne commune se saisit sous la voix propriétaire', () => {
  const partition = sample();
  setLyricLayout(partition, 1, { mode: 'common', position: 'between' });
  const { html } = render(partition, 1400, { mode: 'edit', editMode: 'lyrics' });
  const owners = new Set([...html.matchAll(/data-lyric-unit="" [^>]*data-voice="([^"]+)"/g)].map((match) => match[1]));
  assert.deepEqual([...owners], ['soprano']);
});

test('responsive : moins de mesures par système sur un petit écran, aucun système vide', () => {
  const systems = (width) => (render(sample(), width).html.match(/<article/g) ?? []).length;
  assert.ok(systems(375) > systems(1400), `${systems(375)} systèmes à 375 px, ${systems(1400)} à 1400 px`);
  assert.equal(systems(1400), 4, 'les sauts de ligne de la partition (4 mesures) sont respectés quand la largeur le permet');
  assert.ok(systems(375) >= 16, 'une mesure par système sur téléphone');
});

test('responsive : mesures réparties de façon équilibrée (2 + 2, pas 3 + 1)', () => {
  const html = render(sample(), 700).html;
  const spans = [...html.matchAll(/mesures (\d+)–(\d+)/g)].map((match) => Number(match[2]) - Number(match[1]) + 1);
  assert.ok(spans.every((count) => count >= 2), `systèmes : ${spans.join(', ')}`);
});

test('responsive : les colonnes sont fluides (em et fr), sans largeur fixe en pixels', () => {
  const { html, props, score } = render(sample(), 480);
  const template = html.match(/grid-template-columns:([^;"]+)/)[1];
  assert.match(template, /minmax\([\d.]+em, [\d.]+fr\)/);
  assert.doesNotMatch(template, /\dpx/);
  assert.equal(score.dataset.narrow, 'true');
  assert.ok(Number.parseFloat(props['--note-size']) >= 13);
});

test('taille de note bornée et abréviations des voix', () => {
  assert.equal(scoreFontSize(300), 13);
  assert.equal(scoreFontSize(5000), 16);
  assert.equal(voiceAbbreviation('Soprano'), 'S');
  assert.equal(voiceAbbreviation('Ténor'), 'T');
  assert.equal(voiceAbbreviation('Voix 1'), 'V1');
});

test('noms des voix masqués par défaut en Rendu, accolade conservée', () => {
  const { html } = render(sample(), 1400);
  assert.doesNotMatch(html, /voice-name-abbr|voice-name-full/);
  assert.match(html, /notation-brace/);
});

test('option « Noms des voix » : affichés à la demande, même alignement des colonnes', () => {
  const hidden = render(sample(), 1400).html;
  const shown = render(sample(), 1400, { voiceNames: 'show' }).html;
  assert.match(shown, /voice-name-abbr/);
  assert.match(shown, /notation-brace/);
  const columns = (html) => html.match(/grid-template-columns:([^;"]+)/)[1].split(' ').slice(1).join(' ');
  assert.equal(columns(hidden), columns(shown));
  assert.deepEqual(rowOrder(hidden), rowOrder(shown));
});

test('les noms des voix restent visibles en mode Édition', () => {
  assert.match(render(sample(), 1400, { mode: 'edit' }).html, /voice-name-abbr/);
});
