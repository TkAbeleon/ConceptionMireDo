// Test navigateur de l'éditeur : navigation clavier, indications de reprise,
// sauvegarde / rechargement et lecture. Playwright n'est pas une dépendance :
//   npm install --no-save --package-lock=false playwright && npx playwright install chromium
//   node scripts/e2e-editor.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (request, response) => {
  try {
    const path = normalize(new URL(request.url, 'http://x').pathname);
    const body = await readFile(join(root, path));
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    response.end(body);
  } catch { response.writeHead(404); response.end(); }
});
await new Promise((resolve) => server.listen(0, resolve));
const url = `http://localhost:${server.address().port}/index.html`;

const ok = (condition, message) => {
  console.log(`${condition ? 'OK  ' : 'FAIL'} ${message}`);
  if (!condition) process.exitCode = 1;
};
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];

async function open(width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, acceptDownloads: true });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    delete window.showSaveFilePicker; delete window.showOpenFilePicker;
    window.notesPlayed = [];
    const create = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function createSpied() {
      const node = create.call(this);
      const start = node.start.bind(node);
      node.start = (time) => { window.notesPlayed.push([node.type, node.frequency.value]); start(time); };
      return node;
    };
  });
  await page.goto(url);
  return page;
}
async function load(page, json) {
  await page.locator('#file-input').setInputFiles({ name: 't.mrd', mimeType: 'application/json', buffer: Buffer.from(json) });
  await page.waitForTimeout(300);
}
async function mode(page, id) {
  const button = page.locator(`#${id}`);
  if (!await button.isVisible()) await page.getByRole('tab', { name: 'Accueil' }).click();
  await button.click();
  await page.waitForTimeout(150);
}
const cell = (page, voice, measure, unit) =>
  page.locator(`[data-edit-unit][data-voice="${voice}"][data-measure="${measure}"][data-unit="${unit}"]`);
const focused = (page) => page.evaluate(() => {
  const { voice, measure, unit } = document.activeElement.dataset;
  return `${voice}:${measure}.${unit}`;
});
// Écart (px) entre le trait de chaque indication et son ancre, débordements et
// recouvrements de textes.
const geometry = (page) => page.evaluate(() => {
  const marks = [...document.querySelectorAll('.reprise-mark')];
  const boxes = marks.map((mark) => mark.getBoundingClientRect());
  return {
    count: marks.length,
    drift: Math.max(...marks.map((mark, i) => {
      const host = mark.parentElement.getBoundingClientRect();
      const anchor = host.left + host.width * parseFloat(mark.style.left) / 100;
      return Math.abs((mark.classList.contains('is-before') ? boxes[i].right : boxes[i].left) - anchor);
    })),
    outside: marks.filter((mark, i) => boxes[i].right > mark.closest('.notation-system').getBoundingClientRect().right).length,
    overlaps: boxes.filter((a, i) => boxes.some((b, j) => j > i
      && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length,
    insideEditable: document.querySelectorAll('[contenteditable="true"] .reprise-mark').length,
    aboveSoprano: marks.every((mark, i) => boxes[i].bottom <= mark.closest('.notation-system')
      .querySelector('[data-voice="soprano"], .notation-unit-cell').getBoundingClientRect().top + 1),
  };
});
const checkMarks = async (page, label) => {
  const g = await geometry(page);
  ok(g.count === 5 && g.aboveSoprano && g.drift <= 1.5 && !g.outside && !g.overlaps && !g.insideEditable,
    `${label} : 5 indications ancrées, sans débordement ni recouvrement ${JSON.stringify(g)}`);
};

const page = await open(1300);
const score = await page.evaluate(async () => {
  const model = await import('/src/domain/model.js');
  const { rebuildPartitionFromNotation } = await import('/src/domain/notation.js');
  const partition = model.createPartition();
  for (const voice of partition.voices) {
    partition.sourceByVoice[voice.id] = voice.id === 'soprano' ? '|d:r:m:f|s:l:t:d|' : '|d:d:d:d|d:d:d:d|';
  }
  rebuildPartitionFromNotation(partition);
  const add = (type, measure, unitIndex, number) => model.addReprise(partition,
    { type, number, unitIndex, position: '1/1', measureId: partition.measures[measure].id });
  add('segno', 0, 0, 1); add('segno', 0, 1, 2);
  add('dalSegno', 1, 0, 1); add('dalSegno', 1, 3, 2); add('daCapo', 1, 3);
  return model.serialize(partition);
});
await load(page, typeof score === 'string' ? score : JSON.stringify(score));
await mode(page, 'mode-edit-notes');
await checkMarks(page, 'édition');

await cell(page, 'soprano', 0, 0).click();
const popover = await page.locator('#reprise-popover').boundingBox();
const system = await page.locator('.notation-system').first().boundingBox();
ok(popover && popover.y >= system.y + system.height, 'la commande de reprise ne masque aucune cellule');
for (const [key, expected] of [
  ['Tab', 'soprano:0.1'], ['ArrowRight', 'soprano:0.2'], ['ArrowDown', 'alto:0.2'], ['ArrowDown', 'tenor:0.2'],
  ['ArrowDown', 'bass:0.2'], ['ArrowUp', 'tenor:0.2'], ['ArrowLeft', 'tenor:0.1'], ['Shift+Tab', 'tenor:0.0'],
]) {
  await page.keyboard.press(key);
  const actual = await focused(page);
  ok(actual === expected, `${key} → ${actual}`);
}
ok(await page.locator('#reprise-popover').isHidden(), 'la commande se ferme à la navigation clavier');

await cell(page, 'soprano', 0, 3).click();
for (const [text, key, expected] of [
  ['m', 'Tab', 'soprano:1.0'], ['r', 'ArrowDown', 'alto:1.0'], ['s', 'ArrowRight', 'alto:1.1'], ['l', 'ArrowUp', 'soprano:1.1'],
]) {
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text);
  await page.keyboard.press(key);
  const actual = await focused(page);
  ok(actual === expected, `saisie « ${text} » puis ${key} → ${actual}`);
}
for (const key of [':', '!']) {
  await cell(page, 'soprano', 0, 3).click();
  await page.keyboard.press(key);
  ok(await focused(page) === 'soprano:1.0' && await page.locator('[data-edit-unit]').count() === 32,
    `« ${key} » en fin de mesure : mesure suivante, aucune unité ajoutée`);
}
await checkMarks(page, 'après saisie');

const sources = () => page.evaluate(() => [...document.querySelectorAll('[data-edit-unit]')]
  .map((item) => `${item.dataset.voice}${item.dataset.measure}${item.dataset.unit}=${item.dataset.source}`).join(' '));
const before = await sources();
await page.getByRole('tab', { name: 'Fichier' }).click();
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-file')]);
const saved = await readFile(await download.path(), 'utf8');
const reloaded = await open(1300);
await reloaded.evaluate(() => localStorage.clear());
await reloaded.reload();
await load(reloaded, saved);
await mode(reloaded, 'mode-edit-notes');
ok(await reloaded.evaluate(() => [...document.querySelectorAll('[data-edit-unit]')]
  .map((item) => `${item.dataset.voice}${item.dataset.measure}${item.dataset.unit}=${item.dataset.source}`).join(' ')) === before,
'sauvegarde puis rechargement : notes identiques');
await checkMarks(reloaded, 'après rechargement');

await mode(reloaded, 'mode-render');
await checkMarks(reloaded, 'rendu');
await reloaded.getByRole('tab', { name: 'Lecture' }).click();
await reloaded.fill('#player-bpm', '208');
await reloaded.locator('#player-bpm').blur();
await reloaded.click('#player-play');
await reloaded.waitForTimeout(8500);
const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const soprano = (await reloaded.evaluate(() => window.notesPlayed)).filter(([type]) => type === 'triangle')
  .map(([, hz]) => names[(Math.round(12 * Math.log2(hz / 440)) + 69) % 12]).join('');
// Saisies ci-dessus : mesure 1 = d r m m, mesure 2 = r l t d.
// D.S._1, puis D.S._2, puis D.C. : chaque saut une seule fois.
const expected = 'CDEEDDEEDABCEEDABCCDEEDABC';
ok(soprano === expected, `lecture des reprises : ${soprano}`);

const narrow = await open(390);
await load(narrow, saved);
await checkMarks(narrow, 'téléphone, rendu');
await mode(narrow, 'mode-edit-notes');
await checkMarks(narrow, 'téléphone, édition');

ok(!errors.length, `aucune erreur JavaScript ${errors.join(' | ')}`);
await browser.close();
server.close();
