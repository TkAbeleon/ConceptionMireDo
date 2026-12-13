import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { createPartition, hydrate, setDaCapo, setLyric, setPickup } from '../src/domain/model.js';
import { setLyricLayout } from '../src/domain/lyrics-layout.js';
import { rebuildPartitionFromNotation } from '../src/domain/notation.js';
import { renderScore, scoreFontSize, voiceAbbreviation } from '../src/ui/render.js';

const sample = () => hydrate(JSON.parse(fs.readFileSync(new URL('../partition-446.mrd', import.meta.url), 'utf8')));

function render(partition, width, dataset = {}, couplet = 1) {
  const props = {};
  const score = { dataset: { mode: 'render', ...dataset }, clientWidth: width, innerHTML: '', style: { setProperty: (k, v) => { props[k] = v; } } };
  renderScore(partition, null, { score, summary: {}, modulationMeasure: {} }, couplet);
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

test('le rendu signale la mesure 0 et la dernière mesure compensée', () => {
  const partition = sample();
  partition.measures[0].isPickup = true;
  partition.measures[0].pickupPosition = '5/2';
  const html = render(partition, 1400, { mode: 'edit' }).html;
  assert.match(html, /anacrouse à 2,5/);
  assert.match(html, /fin à 2,5/);
  assert.match(html, /notation-major-bar[^"]*is-compensating-end/);
});

test('le rendu coupe le silence avant l’anacrouse et le contenu après la fin compensée', () => {
  const partition = createPartition();
  partition.metadata.timeSignature = { numerator: 3, denominator: 4 };
  partition.measures[0].signature = { numerator: 3, denominator: 4, display: '3/4' };
  for (const voice of partition.voices) {
    partition.sourceByVoice[voice.id] = voice.id === 'soprano'
      ? '|:.d:d|d:d:d|d:d:d.|'
      : '|:.:.|:::|:::|';
  }
  assert.equal(setPickup(partition, true, '2.5'), true);
  rebuildPartitionFromNotation(partition);
  const html = render(partition, 1400).html;
  // Les points qui appartiennent aux demi-temps exclus ne sont plus rendus.
  assert.doesNotMatch(html, /class="mrd-sub"/);
  assert.match(html, /is-compensating-end/);
});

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

test('trois lignes de paroles sont affichées pour quatre voix musicales', () => {
  const partition = withLyricsEverywhere('partial', { independent: ['soprano', 'alto'] });
  const { html } = render(partition, 1400, { mode: 'edit', editMode: 'lyrics' });
  const firstSystem = html.split('<article').slice(1)[0];
  const lyricRows = firstSystem.match(/class="notation-voice-label lyric-label/g) ?? [];
  assert.equal(lyricRows.length, 3);
  const lyricCells = firstSystem.match(/data-lyric-unit=""/g) ?? [];
  assert.ok(lyricCells.length >= 12, 'chaque ligne offre des cellules éditables dans les unités visibles');
});

test('trois couplets sont affichés simultanément sous les mêmes unités musicales', () => {
  const partition = sample();
  partition.lyrics.couplets = [];
  for (const id of [1, 2, 3]) {
    for (let unit = 0; unit < 4; unit += 1) {
      setLyric(partition, { measureIndex: 0, unitIndex: unit, voiceId: 'soprano' }, `c${id}-u${unit + 1}`, id);
    }
  }
  const { html } = render(partition, 1400, { mode: 'edit', editMode: 'lyrics' }, null);
  const firstSystem = html.split('<article').slice(1)[0];
  assert.equal((firstSystem.match(/class="notation-voice-label lyric-label lyric-couplet-label/g) ?? []).length, 3);
  assert.deepEqual([...firstSystem.matchAll(/data-couplet-row="(\d+)"/g)].map((match) => match[1]), ['1', '2', '3']);
  assert.equal((firstSystem.match(/data-lyric-unit="" data-couplet="/g) ?? []).length, 24);
  for (const id of [1, 2, 3]) assert.match(firstSystem, new RegExp(`data-couplet="${id}"[^>]*>c${id}-u1<`));
});

test('tous les couplets restent visibles quel que soit le mode de présentation', () => {
  for (const presentation of ['under_notes', 'under_notes_and_below', 'all_under_and_below']) {
    const partition = sample();
    partition.lyrics.mode = presentation;
    partition.lyrics.couplets = [];
    for (const id of [1, 2, 3]) {
      for (let unit = 0; unit < 4; unit += 1) {
        setLyric(partition, { measureIndex: 0, unitIndex: unit, voiceId: 'soprano' }, `mode-${presentation}-c${id}-u${unit + 1}`, id);
      }
    }
    const { html } = render(partition, 1400, { mode: 'render' }, null);
    const firstSystem = html.split('<article').slice(1)[0];
    assert.deepEqual([...firstSystem.matchAll(/data-couplet-row="(\d+)"/g)].map((match) => match[1]), ['1', '2', '3'], presentation);
    for (const id of [1, 2, 3]) assert.ok(firstSystem.includes(`mode-${presentation}-c${id}-u1`), `couplet ${id} présent en ${presentation}`);
  }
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

// ---- Dimensionnement automatique des unités ----
import { configureRender, renderConfig, textEm } from '../src/ui/render.js';

const unitTracks = (html) => [...html.split('<article')[1].matchAll(/minmax\(([\d.]+)em, ([\d.]+)fr\)/g)]
  .map((match) => Number(match[1]));

test('largeur minimale des unités respectée, et configurable', () => {
  const min = renderConfig.minUnitEm;
  assert.ok(unitTracks(render(sample(), 1400).html).every((em) => em >= min - 1e-9));
  const before = { ...renderConfig };
  try {
    configureRender({ minUnitEm: 3.4 });
    assert.ok(unitTracks(render(sample(), 1400).html).every((em) => em >= 3.4 - 1e-9));
  } finally { configureRender(before); }
});

test('une unité s\u2019agrandit quand un contenu est plus long, pour toutes les voix', () => {
  const base = unitTracks(render(sample(), 1400).html)[0];
  const partition = sample();
  setLyric(partition, { measureIndex: 0, unitIndex: 0, voiceId: 'soprano' }, 'Mpanjakan\u2019ny-mpanjaka');
  const widened = unitTracks(render(partition, 1400).html);
  assert.ok(widened[0] > base, `${widened[0]} > ${base}`);
  // Toutes les voix partagent la même colonne : une seule piste pour l'unité.
  const html = render(partition, 1400).html;
  const columnsByUnit = new Map();
  for (const match of html.matchAll(/style="grid-column:(\d+);grid-row:\d+" data-grid-unit="([^"]+)"/g)) {
    columnsByUnit.set(match[2], (columnsByUnit.get(match[2]) ?? new Set()).add(match[1]));
  }
  assert.ok(columnsByUnit.size > 0);
  assert.ok([...columnsByUnit.values()].every((columns) => columns.size === 1), 'colonne unique par unité pour toutes les voix');
});

test('les paroles longues sont comptées dans la largeur de l\u2019unité', () => {
  assert.ok(textEm('Tsy-mba-mi-tsangantsangana') > textEm('Tsy'));
  const partition = sample();
  setLyric(partition, { measureIndex: 0, unitIndex: 1, voiceId: 'soprano' }, 'Tsy-mba-mi-tsangantsangana');
  const tracks = unitTracks(render(partition, 1400).html);
  assert.ok(tracks[1] >= textEm('Tsy-mba-mi-tsangantsangana', 0.78), 'la colonne contient la syllabe entière');
});

test('une parole longue ne chevauche pas : les mesures se répartissent sur plus de systèmes', () => {
  const partition = sample();
  const count = (p) => (render(p, 700).html.match(/<article/g) ?? []).length;
  const before = count(partition);
  for (let m = 0; m < 4; m += 1) setLyric(partition, { measureIndex: m, unitIndex: 0, voiceId: 'soprano' }, 'Mpanjakan\u2019ny-mpanjaka-be');
  assert.ok(count(partition) >= before);
});

test('les barres et l’accolade s’arrêtent à la dernière voix, même avec plusieurs couplets', () => {
  const partition = sample();
  partition.lyrics.couplets = [];
  for (const id of [1, 2, 3]) {
    for (let unit = 0; unit < 4; unit += 1) {
      setLyric(partition, { measureIndex: 0, unitIndex: unit, voiceId: 'soprano' }, `c${id}-u${unit + 1}`, id);
    }
  }
  setLyricLayout(partition, 1, { mode: 'common', position: 'below' });
  const html = render(partition, 1400, { voiceNames: 'show' }, null).html;
  let foundLyricsBelowVoices = false;
  for (const system of html.split('<article').slice(1)) {
    const rows = Number(system.match(/grid-template-rows:repeat\((\d+), auto\)/)[1]);
    const labels = [...system.matchAll(/class="(notation-voice-label[^"]*)" style="grid-column:1;grid-row:(\d+)"/g)];
    const lastVoiceRow = Math.max(...labels
      .filter((match) => !match[1].includes('lyric-label'))
      .map((match) => Number(match[2])));
    const bars = [...system.matchAll(/notation-major-bar[^"]*" style="grid-column:(\d+);grid-row:1 \/ (\d+)"/g)];
    assert.ok(bars.length > 0);
    assert.ok(bars.every((bar) => Number(bar[2]) === lastVoiceRow + 1), 'chaque barre s’arrête à la dernière portée');
    const brace = system.match(/notation-brace" style="grid-column:2;grid-row:1 \/ (\d+)"/);
    assert.ok(brace);
    assert.equal(Number(brace[1]), lastVoiceRow + 1, 'l’accolade groupe uniquement les voix');
    if (rows > lastVoiceRow) foundLyricsBelowVoices = true;
    assert.ok(rows >= lastVoiceRow, 'les lignes de paroles ne précèdent pas la dernière voix');
    assert.equal(new Set(bars.map((bar) => bar[1])).size, bars.length, 'une barre par colonne');
  }
  assert.ok(foundLyricsBelowVoices, 'le scénario comporte des lignes de paroles sous la Basse');
});

test('la marque D.C. élargit son unité', () => {
  const plain = sample();
  const marked = sample();
  setDaCapo(marked, marked.measures[1].id, 1, '3/4');
  // Mesure 2 / unité 2 : première mesure rendue avec le D.C. après la mesure 1.
  const widest = (partition) => Math.max(...unitTracks(render(partition, 1400).html));
  assert.ok(widest(marked) >= widest(plain));
  // La marque est dans la rangée commune des indications, jamais dans une cellule de voix.
  assert.match(render(marked, 1400).html, /data-reprise-type="daCapo"[^>]*style="left:75\.00%"/);
});
