/*
 * Tests complémentaires : compatibilité prototype v1 et mesure partagée FFPM (cas 445).
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const M = require('../miredo.js');

let passed = 0;
let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed += 1;
  else { failed += 1; console.error('ÉCHEC  ' + name + '\n  obtenu : ' + JSON.stringify(actual) + '\n  attendu: ' + JSON.stringify(expected)); }
}
function truthy(name, value) { if (value) passed += 1; else { failed += 1; console.error('ÉCHEC  ' + name); } }

/* ---------- A. Fichier au format v1 (source par voix + unités/voix en carte) ---------- */
const v1 = {
  document: {
    format: 'mrd', version: '0.1',
    partition: {
      id: 'p-v1', title: 'Essai v1',
      metadata: { referenceTone: 'G', timeSignature: { numerator: 3, denominator: 4 } },
      voices: [
        { id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } },
        { id: 'bass', name: 'Basse', referencePortee: { mode: 'numeric', value: -1 } }
      ],
      notation: { sourceByVoice: { soprano: '|d:d:d||:d,-.d:d,||', bass: '|d_1:d_1:r||:d_1,-.d_1:d_1,||' } },
      measures: [],
      lyrics: { mode: 'under_notes', couplets: [{ id: 1, voice: 'soprano', entries: [] }] },
      annotations: [],
      layout: { barline: { style: 'single', start: '|', end: '|', showBracket: true } }
    }
  }
};
const stV1 = M.importDocument(v1);
truthy('v1 : 2 mesures (1 complète + 1 anacrouse)', stV1.measures.length === 2);
check('v1 : cellules soprano m1', stV1.measures[0].cells.soprano, ['d', 'd', 'd']);
check('v1 : cellules soprano m2 (division)', stV1.measures[1].cells.soprano, ['d,-.d', 'd,']);
check('v1 : m2 anacrouse', stV1.measures[1].placement, 'end');
check('v1 : séparateur m2 boundary 1 conservé', stV1.measures[1].separators, [':']);
const bV1 = M.buildPartition(stV1);
const m2sop = bV1.partition.measures[1].units[0].voices.soprano.elements;
check('v1 : d,-.d positions', m2sop.map(function (e) { return M.fKey(e.position) + ':' + e.kind; }), ['0/4:note', '1/4:prolongation', '3/4:note']);
truthy('v1 : aucun diagnostic bloquant', bV1.diagnostics.filter(function (d) { return d.level === 'error'; }).length === 0);

/* ---------- B. Mesure partagée FFPM (cas 445) : 2 + 1 = 3 unités ---------- */
const voices = [
  { id: 'soprano', name: 'Soprano', ref: 0 },
  { id: 'bass', name: 'Basse', ref: -1 }
];
const state445 = {
  meta: { number: '445', title: 'Jeso mora fo indrindra', lyricist: '', composer: '', poeticMeter: '8.7.8.7.D', key: 'A', keyLabel: 'Do dia', bpm: 84, graphyMode: 'traditional' },
  voices: voices,
  measures: [
    { id: 'a', num: 3, den: 4, unitCount: 1, placement: 'end', endBar: '|', systemEnd: false, separators: [], cells: { soprano: ['s,.s,'], bass: ['d,.d,'] } },
    { id: 'b', num: 3, den: 4, unitCount: 3, placement: 'start', endBar: '|', systemEnd: false, separators: [':', ':'], cells: { soprano: ['l,', '–.s,', 's,.d'], bass: ['d,', '–.d,', 'd,.d,'] } },
    { id: 'c', num: 3, den: 4, unitCount: 2, placement: 'start', endBar: '||', systemEnd: true, separators: [':'], cells: { soprano: ['d', 't,'], bass: ['m,', 'r,'] } },
    { id: 'd', num: 3, den: 4, unitCount: 1, placement: 'end', endBar: '|', systemEnd: true, separators: [], cells: { soprano: ['t,.d'], bass: ['s,.s,'] } }
  ],
  lyrics: [{ text: 'Je-so mo- ra fo i- ndri- ndra' }, { text: 'Tsara sa- dy' }],
  keyChanges: [],
  showBracket: true,
  octaveRender: 'traditional'
};
const b445 = M.buildPartition(state445);
truthy('445 : aucune erreur de prolongation', b445.diagnostics.filter(function (d) { return d.level === 'error'; }).length === 0);
check('445 : anacrouse s,.s, deux demi-articles', b445.partition.measures[0].units[0].voices.soprano.elements.map(function (e) {
  return M.fKey(e.position) + ':' + e.written;
}), ['0/2:s,', '1/2:s,']);
check('445 : le système coupe après la mesure partagée', b445.partition.layout.lineBreaks, [3, 4]);
const html445 = M.renderPartitionHTML(b445.partition);
truthy('445 : séparateur conservé en tête de système (anacrouse avec deux-points)', html445.indexOf('<div class="psep"') !== -1);
truthy('445 : double barre de fin de phrase', html445.indexOf('system-double') !== -1);
truthy('445 : deux systèmes', (html445.match(/<section class="system/g) || []).length === 2);

/* Export du cas 445 puis réimport */
const exp445 = M.exportDocument(state445);
const re445 = M.importDocument(exp445);
const b445b = M.buildPartition(re445);
check('445 aller-retour : m1 anacrouse conservée', re445.measures[0].placement, 'end');
check('445 aller-retour : m3 incomplète conservée', re445.measures[2].unitCount, 2);
check('445 aller-retour : codes identiques', b445b.partition.measures[0].units[0].voices.soprano.elements.map(function (e) { return e.code; }),
  b445.partition.measures[0].units[0].voices.soprano.elements.map(function (e) { return e.code; }));

/* ---------- C. Export : forme du document conforme au modèle objet 06 ---------- */
const doc = exp445.document;
check('format', doc.format, 'mrd');
check('version', doc.version, '0.1');
const p = doc.partition;
truthy('partition.measures array', Array.isArray(p.measures));
truthy('partition.voices array', Array.isArray(p.voices));
truthy('partition.lyrics objet', p.lyrics && typeof p.lyrics === 'object');
truthy('partition.annotations objet avec catégories', p.annotations && Array.isArray(p.annotations.dynamics));
truthy('partition.layout avec barline', p.layout && p.layout.barline && typeof p.layout.barline.style === 'string');
const mv = p.measures[0].voices[0];
truthy('measure.voices[].units[].subunits[].position', mv.units[0].subunits[0].position === '0/2' || typeof mv.units[0].subunits[0].position === 'string');
check('subunit event kind', mv.units[0].subunits[0].event.kind, 'note');
truthy('event code entier', Number.isInteger(mv.units[0].subunits[0].event.code));
truthy('unit.source conservé', typeof mv.units[0].source === 'string');

console.log('\nRésultat : ' + passed + ' réussis, ' + failed + ' échoués');
if (failed > 0) process.exit(1);
