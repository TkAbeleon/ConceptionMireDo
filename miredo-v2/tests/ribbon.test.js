import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { initRibbon, nextTabIndex, DEFAULT_TAB } from '../src/ui/ribbon.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appSource = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const idsOf = (text) => [...text.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);

// Inventaire des identifiants de l'interface avant la réorganisation en ruban :
// aucun ne doit disparaître (les contrats JavaScript reposent sur eux).
const LEGACY_IDS = [
  'add-couplet',
  'add-measure',
  'add-voice',
  'apply-lyric-layout',
  'close-preview',
  'couplet-select',
  'da-capo-current',
  'da-capo-measure',
  'da-capo-position',
  'da-capo-unit',
  'file-input',
  'information-list',
  'information-type',
  'information-value',
  'lyric-input',
  'lyric-layout-from',
  'lyric-layout-list',
  'lyric-layout-mode',
  'lyric-layout-position',
  'lyric-layout-position-row',
  'lyric-layout-voices',
  'lyric-layout-voices-row',
  'lyric-mode',
  'lyric-pass',
  'lyric-pass-row',
  'melisma-check',
  'mode-edit-lyrics',
  'mode-edit-notes',
  'mode-render',
  'modulation-list',
  'modulation-measure',
  'modulation-tone',
  'modulation-unit',
  'new-file',
  'notation-disposition',
  'open-file',
  'open-preview',
  'pickup-check',
  'pickup-position',
  'pickup-position-help',
  'pickup-position-row',
  'player-bpm',
  'player-play',
  'player-position',
  'player-progress-fill',
  'player-stop',
  'player-voices',
  'player-volume',
  'preview-host',
  'preview-overlay',
  'reference-tone',
  'remove-couplet',
  'remove-da-capo',
  'remove-measure',
  'save-file',
  'save-status',
  'score',
  'score-summary',
  'selection-details',
  'selection-empty',
  'selection-path',
  'set-da-capo',
  'set-information',
  'set-modulation',
  'show-bracket',
  'show-modulation-bar',
  'show-phrase-bars',
  'show-voice-names',
  'time-denominator',
  'time-numerator',
  'title-input',
  'tool-hint',
  'validation-message',
  'voice-name',
  'voice-reference',
  'voice-select',
];
// Outils (commandes, champs, listes) : tous accessibles depuis un onglet.
const TOOL_IDS = [
  'add-couplet',
  'add-measure',
  'add-voice',
  'apply-lyric-layout',
  'couplet-select',
  'da-capo-current',
  'da-capo-measure',
  'da-capo-position',
  'da-capo-unit',
  'file-input',
  'information-list',
  'information-type',
  'information-value',
  'lyric-input',
  'lyric-layout-from',
  'lyric-layout-list',
  'lyric-layout-mode',
  'lyric-layout-position',
  'lyric-layout-position-row',
  'lyric-layout-voices',
  'lyric-layout-voices-row',
  'lyric-mode',
  'lyric-pass',
  'lyric-pass-row',
  'melisma-check',
  'mode-edit-lyrics',
  'mode-edit-notes',
  'mode-render',
  'modulation-list',
  'modulation-measure',
  'modulation-tone',
  'modulation-unit',
  'new-file',
  'notation-disposition',
  'open-file',
  'open-preview',
  'pickup-check',
  'pickup-position',
  'pickup-position-help',
  'pickup-position-row',
  'player-bpm',
  'player-play',
  'player-position',
  'player-progress-fill',
  'player-stop',
  'player-voices',
  'player-volume',
  'reference-tone',
  'remove-couplet',
  'remove-da-capo',
  'remove-measure',
  'save-file',
  'selection-details',
  'selection-empty',
  'selection-path',
  'set-da-capo',
  'set-information',
  'set-modulation',
  'show-bracket',
  'show-modulation-bar',
  'show-phrase-bars',
  'show-voice-names',
  'time-denominator',
  'time-numerator',
  'title-input',
  'tool-hint',
  'voice-name',
  'voice-reference',
  'voice-select',
];

const headerStart = html.indexOf('<header class="app-header">');
const headerEnd = html.indexOf('</header>', html.indexOf('<div class="ribbon"'));
const header = html.slice(headerStart, headerEnd);
const panelBlocks = html.slice(html.indexOf('<div class="ribbon"'), headerEnd)
  .split(/(?=\n      <div id="ribbon-)/).slice(1)
  .map((block) => [block, block.match(/data-ribbon-panel="(\w+)"/)[1]]);

test('aucun identifiant HTML n’est dupliqué', () => {
  const all = idsOf(html);
  assert.deepEqual(all.filter((id, index) => all.indexOf(id) !== index), []);
});

test('tous les identifiants de l’ancienne interface existent toujours', () => {
  const present = new Set(idsOf(html));
  assert.deepEqual(LEGACY_IDS.filter((id) => !present.has(id)), []);
});

test('chaque identifiant lu par app.js existe dans la page', () => {
  const present = new Set(idsOf(html));
  const used = [...appSource.matchAll(/\$\('#([\w-]+)'\)/g)].map((match) => match[1]);
  assert.ok(used.length > 40);
  assert.deepEqual([...new Set(used)].filter((id) => !present.has(id)), []);
});

test('neuf onglets, chacun relié à son panneau', () => {
  const tabs = [...html.matchAll(/data-ribbon-tab="(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual(tabs, ['file', 'home', 'score', 'notes', 'lyrics', 'voices', 'structure', 'playback', 'view']);
  for (const tab of tabs) {
    assert.match(html, new RegExp(`id="tab-${tab}"[^>]*aria-controls="ribbon-${tab}"`));
    assert.match(html, new RegExp(`id="ribbon-${tab}"[^>]*aria-labelledby="tab-${tab}"`));
  }
  assert.equal(panelBlocks.length, 9);
  assert.ok(tabs.includes(DEFAULT_TAB));
});

test('tous les outils sont dans le ruban (en haut), la partition est seule dans la zone principale', () => {
  const outside = html.slice(0, headerStart) + html.slice(headerEnd);
  assert.deepEqual(TOOL_IDS.filter((id) => !header.includes(`id="${id}"`)), []);
  assert.deepEqual(TOOL_IDS.filter((id) => outside.includes(`id="${id}"`)), [], 'aucun outil hors du ruban');
  assert.doesNotMatch(outside, /inspector-column|<aside/);
  assert.match(html, /<section id="score"/);
});

test('chaque outil est dans un seul onglet et chaque groupe porte un titre', () => {
  for (const id of TOOL_IDS) {
    const owners = panelBlocks.filter((block) => block[0].includes(`id="${id}"`));
    assert.equal(owners.length, 1, `${id} doit apparaître dans exactement un onglet`);
  }
  const groups = [...html.matchAll(/<div class="ribbon-group[^"]*" role="group" aria-label="([^"]+)">[\s\S]*?<div class="ribbon-group-title">([^<]+)<\/div>/g)];
  assert.ok(groups.length >= 25, `${groups.length} groupes`);
  assert.ok(groups.every((group) => group[1] === group[2]));
});

test('répartition des fonctions par onglet', () => {
  const tabOf = (id) => panelBlocks.find((block) => block[0].includes(`id="${id}"`))?.[1];
  const expected = {
    file: ['new-file', 'open-file', 'save-file', 'open-preview'],
    home: ['mode-render', 'mode-edit-notes', 'mode-edit-lyrics', 'add-measure', 'remove-measure', 'title-input'],
    score: ['time-numerator', 'time-denominator', 'reference-tone', 'pickup-check', 'pickup-position', 'notation-disposition'],
    notes: ['selection-empty', 'selection-details', 'melisma-check'],
    lyrics: ['couplet-select', 'add-couplet', 'remove-couplet', 'lyric-input', 'lyric-pass', 'lyric-mode', 'lyric-layout-from', 'lyric-layout-mode', 'lyric-layout-position', 'lyric-layout-voices', 'apply-lyric-layout'],
    voices: ['add-voice', 'voice-select', 'voice-name', 'voice-reference'],
    structure: ['modulation-measure', 'modulation-unit', 'modulation-tone', 'show-modulation-bar', 'set-modulation', 'da-capo-measure', 'da-capo-unit', 'da-capo-position', 'set-da-capo', 'remove-da-capo', 'information-type', 'information-value', 'set-information'],
    playback: ['player-play', 'player-stop', 'player-bpm', 'player-volume', 'player-voices', 'player-position'],
    view: ['show-bracket', 'show-voice-names', 'show-phrase-bars'],
  };
  for (const [tab, ids] of Object.entries(expected)) for (const id of ids) assert.equal(tabOf(id), tab, `${id} → ${tab}`);
});

test('les identifiants de panneau et d’onglet ne sont pas utilisés par le JavaScript existant', () => {
  assert.doesNotMatch(appSource, /\$\('#(?:tab|ribbon)-/);
});

// ---- Logique du ruban ----
test('navigation clavier des onglets', () => {
  assert.equal(nextTabIndex(0, 'ArrowRight', 9), 1);
  assert.equal(nextTabIndex(8, 'ArrowRight', 9), 0);
  assert.equal(nextTabIndex(0, 'ArrowLeft', 9), 8);
  assert.equal(nextTabIndex(4, 'Home', 9), 0);
  assert.equal(nextTabIndex(4, 'End', 9), 8);
  assert.equal(nextTabIndex(4, 'x', 9), 4);
});

function fakeRibbon(ids, saved = null) {
  const tabs = ids.map((id) => {
    const handlers = {};
    return {
      dataset: { ribbonTab: id }, attrs: {}, tabIndex: -1, handlers,
      setAttribute(name, value) { this.attrs[name] = value; }, focus() { this.focused = true; },
      addEventListener(type, fn) { handlers[type] = fn; },
    };
  });
  const panels = ids.map((id) => ({ dataset: { ribbonPanel: id }, hidden: true }));
  const collapsed = new Set();
  const ribbon = {
    classList: {
      remove: (name) => collapsed.delete(name),
      toggle: (name) => (collapsed.has(name) ? (collapsed.delete(name), false) : (collapsed.add(name), true)),
    },
  };
  const root = {
    querySelector: (selector) => (selector === '#ribbon' ? ribbon : null),
    querySelectorAll: (selector) => (selector === '[data-ribbon-tab]' ? tabs : panels),
  };
  const store = new Map(saved ? [['miredo-v2.ribbonTab', saved]] : []);
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  return { root, tabs, panels, collapsed, storage, store };
}

test('ruban : un seul onglet actif, un seul panneau visible, mémorisation', () => {
  const env = fakeRibbon(['file', 'home', 'score']);
  const ribbon = initRibbon(env.root, env.storage);
  assert.equal(ribbon.active(), DEFAULT_TAB);
  assert.deepEqual(env.panels.map((panel) => !panel.hidden), [false, true, false]);
  env.tabs[2].handlers.click();
  assert.equal(ribbon.active(), 'score');
  assert.deepEqual(env.tabs.map((tab) => tab.attrs['aria-selected']), ['false', 'false', 'true']);
  assert.deepEqual(env.panels.map((panel) => !panel.hidden), [false, false, true]);
  assert.equal(env.store.get('miredo-v2.ribbonTab'), 'score');
  assert.deepEqual(env.tabs.map((tab) => tab.tabIndex), [-1, -1, 0]);
});

test('ruban : l’onglet mémorisé est restauré, un onglet inconnu est ignoré', () => {
  const env = fakeRibbon(['file', 'home', 'score'], 'score');
  const ribbon = initRibbon(env.root, env.storage);
  assert.equal(ribbon.active(), 'score');
  assert.equal(ribbon.activate('inconnu'), 'score');
  const other = fakeRibbon(['file', 'home'], 'disparu');
  assert.equal(initRibbon(other.root, other.storage).active(), DEFAULT_TAB);
});

test('ruban : clic sur l’onglet actif = réduire puis rouvrir ; flèches entre onglets', () => {
  const env = fakeRibbon(['file', 'home', 'score']);
  initRibbon(env.root, env.storage);
  env.tabs[1].handlers.click();
  assert.ok(env.collapsed.has('is-collapsed'));
  env.tabs[1].handlers.click();
  assert.ok(!env.collapsed.has('is-collapsed'));
  let prevented = false;
  env.tabs[1].handlers.keydown({ key: 'ArrowRight', preventDefault: () => { prevented = true; } });
  assert.ok(prevented);
  assert.equal(env.panels[2].hidden, false);
  assert.equal(env.tabs[2].focused, true);
});
