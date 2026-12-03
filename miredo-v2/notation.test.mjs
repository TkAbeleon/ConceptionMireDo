/*
 * Tests du moteur MireDo contre les exemples documentés du dépôt ConceptionMireDo.
 * Exécution : node tests/notation.test.mjs (depuis ce dossier)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const M = require('../miredo.js');

let passed = 0;
let failed = 0;
const failures = [];

function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { passed += 1; }
  else {
    failed += 1;
    failures.push({ name, actual, expected });
    console.error('ÉCHEC  ' + name + '\n  obtenu : ' + JSON.stringify(actual) + '\n  attendu: ' + JSON.stringify(expected));
  }
}
function truthy(name, value) {
  if (value) { passed += 1; } else { failed += 1; failures.push({ name, value }); console.error('ÉCHEC  ' + name); }
}

/* ---------- 1. Codes ℤ (06 - Échelle numérique des événements) ---------- */
check('code d=0', M.eventCode('d', 0), 0);
check('code di=1', M.eventCode('di', 0), 1);
check('code r=2', M.eventCode('r', 0), 2);
check('code ri=3', M.eventCode('ri', 0), 3);
check('code m=4', M.eventCode('m', 0), 4);
check('code f=5', M.eventCode('f', 0), 5);
check('code fi=6', M.eventCode('fi', 0), 6);
check('code s=7', M.eventCode('s', 0), 7);
check('code si=8', M.eventCode('si', 0), 8);
check('code l=9', M.eventCode('l', 0), 9);
check('code te=10', M.eventCode('te', 0), 10);
check('code t=11', M.eventCode('t', 0), 11);
check('code d1=12', M.eventCode('d', 1), 12);
check('code t_1=-3', M.eventCode('t', -1), -3);
check('code te_1=-4', M.eventCode('te', -1), -4);
check('code l_1=-5', M.eventCode('l', -1), -5);
check('code si_1=-6', M.eventCode('si', -1), -6);
check('code s_1=-7', M.eventCode('s', -1), -7);
check('code m_1=-10', M.eventCode('m', -1), -10);
check('code d_1=-14', M.eventCode('d', -1), -14);
check('code ti=12', M.eventCode('ti', 0), 12);
check('code de=-3 (équ. t_1)', M.eventCode('de', 0), -3);
check('code mi=5', M.eventCode('mi', 0), 5);
check('code fa=4', M.eventCode('fa', 0), 4);
check('code se=6', M.eventCode('se', 0), 6);
check('code sa=6', M.eventCode('sa', 0), 6);
check('code so=6', M.eventCode('so', 0), 6);
check('code le=8', M.eventCode('le', 0), 8);
check('code ta=10', M.eventCode('ta', 0), 10);
check('code to=10', M.eventCode('to', 0), 10);
check('code li=10', M.eventCode('li', 0), 10);
check('code ra=1', M.eventCode('ra', 0), 1);
check('code me=3', M.eventCode('me', 0), 3);

/* Toutes les formes descendantes a/e/o de chaque degré. */
for (const deg of ['d', 'r', 'm', 'f', 's', 'l', 't']) {
  for (const v of ['a', 'e', 'o']) {
    const label = deg + v;
    truthy('forme descendante ' + label + ' acceptée', M.PITCH_OFFSETS[label] !== undefined);
  }
}

/* ---------- 2. Graphies numériques et traditionnelles ---------- */
check('graphie numérique s_1', M.numericGraphy('s', -1), 's_1');
check('graphie numérique d1', M.numericGraphy('d', 1), 'd1');
check('graphie traditionnelle s,', M.traditionalGraphy('s', -1), 's,');
check('graphie traditionnelle d\'', M.traditionalGraphy('d', 1), "d'");
const n1 = M.parseNoteToken('s_1', 'numeric');
check('parse s_1 numeric', [n1.label, n1.octave, n1.code], ['s', -1, -7]);
const n2 = M.parseNoteToken('s,', 'traditional');
check('parse s, traditional', [n2.label, n2.octave, n2.code], ['s', -1, -7]);
const n3 = M.parseNoteToken("d'", 'traditional');
check('parse d\' traditional', [n3.label, n3.octave, n3.code], ['d', 1, 12]);
const n4 = M.parseNoteToken('te', 'numeric');
check('parse te', [n4.label, n4.code], ['te', 10]);
const n5 = M.parseNoteToken('di1', 'numeric');
check('parse di1', [n5.label, n5.octave], ['di', 1]);
const n6 = M.parseNoteToken('di_1', 'numeric');
check('parse di_1', [n6.label, n6.octave], ['di', -1]);

/* ---------- 3. Unités : exemples documentés (05 - Rythme et durée) ---------- */
function positions(raw, mode) {
  const u = M.parseUnit(raw, mode || 'numeric');
  return u.elements.map(function (e) {
    return [M.fKey(e.position), e.kind === 'note' ? e.label : (e.kind === 'prolongation' ? '-' : '0')];
  });
}
function silences(raw, mode) {
  const u = M.parseUnit(raw, mode || 'numeric');
  return u.silences.map(function (s) { return M.fKey(s.position); });
}
function denom(raw, mode) {
  return M.parseUnit(raw, mode || 'numeric').denominator;
}

/* Répartition implicite */
check(':dd: implicite', positions('dd'), [['0/2', 'd'], ['1/2', 'd']]);
check(':ddd: implicite', positions('ddd'), [['0/3', 'd'], ['1/3', 'd'], ['2/3', 'd']]);
check(':dddd: implicite', positions('dddd'), [['0/4', 'd'], ['1/4', 'd'], ['2/4', 'd'], ['3/4', 'd']]);
check(':ddddd: implicite', denom('ddddd'), 5);
check(':d-d: première note 2/3', positions('d-d'), [['0/3', 'd'], ['1/3', '-'], ['2/3', 'd']]);
check(':dd-: deuxième note 2/3', positions('dd-'), [['0/3', 'd'], ['1/3', 'd'], ['2/3', '-']]);

/* Division binaire explicite */
check('d.d deux moitiés', positions('d.d'), [['0/2', 'd'], ['1/2', 'd']]);
check('d.,d : 1/2 silence 1/4 note 1/4', positions('d.,d'), [['0/4', 'd'], ['3/4', 'd']]);
check('d.,d silence à 2/4 (dénominateur commun conservé)', silences('d.,d'), ['2/4']);
check('d,d .d ,d : quatre quarts', positions('d,d .d ,d'), [['0/4', 'd'], ['1/4', 'd'], ['2/4', 'd'], ['3/4', 'd']]);
check('d,-.d : 1/4 + prolongation 1/2 + 1/4', positions('d,-.d'), [['0/4', 'd'], ['1/4', '-'], ['3/4', 'd']]);
check('d,.d : note 1re et 4e', positions('d,.d'), [['0/4', 'd'], ['3/4', 'd']]);
check('d,.d : silences 2e et 3e', silences('d,.d'), ['1/4']);
check('.d contretemps', positions('.d'), [['1/2', 'd']]);
check('.d silence initial', silences('.d'), ['0/2']);
check('s.-,f', positions('s.-,f'), [['0/4', 's'], ['2/4', '-'], ['3/4', 'f']]);
check('d. : moitié + silence', positions('d.'), [['0/2', 'd']]);
check('d. : silence 1/2 (dénominateur commun conservé)', silences('d.'), ['1/2']);

/* Triolet : trois positions égales = répartition implicite en 3 */
check('triolet ddd', positions('ddd'), [['0/3', 'd'], ['1/3', 'd'], ['2/3', 'd']]);

/* Sextolet : forme documentée ,,.,, */
const sex = M.parseUnit('d,d,d.d,d,d', 'numeric');
check('sextolet dénominateur', sex.denominator, 6);
check('sextolet marqué', sex.sextuplet, true);
check('sextolet positions', sex.elements.map(function (e) { return M.fKey(e.position); }),
  ['0/6', '1/6', '2/6', '3/6', '4/6', '5/6']);

/* Prolongation traversant les unités : |d:-!-.:| */
const voice = M.parseVoiceSource('|d:-!-.:|', 'numeric');
truthy('source v1 : 1 mesure', voice.measures.length === 1);
check('unités de |d:-!-.:|', voice.measures[0].units.map(function (u) { return u.raw; }), ['d', '-', '-.', '']);
const u3 = voice.measures[0].units[2].parsed;
check('-.: prolongation sur 1/2', u3.elements.map(function (e) { return [M.fKey(e.position), e.kind]; }), [['0/2', 'prolongation']]);

/* Graphie conservée : aucune normalisation enharmonique */
const enh = M.parseUnit('mi f', 'numeric');
check('mi reste mi', enh.elements[0].written, 'mi');
check('f reste f', enh.elements[1].written, 'f');
check('mi et f même code', [enh.elements[0].code, enh.elements[1].code], [5, 5]);

/* ---------- 4. Séparateurs de signature (disposition habituelle) ---------- */
check('4/4 petite barre après U2', M.defaultSeparatorForSignature({ numerator: 4, denominator: 4 }, 2), '!');
check('4/4 deux-points U1', M.defaultSeparatorForSignature({ numerator: 4, denominator: 4 }, 1), ':');
check('6/4 après U3', M.defaultSeparatorForSignature({ numerator: 6, denominator: 4 }, 3), '!');
check('9/8 après U3 et U6', [M.defaultSeparatorForSignature({ numerator: 9, denominator: 8 }, 3), M.defaultSeparatorForSignature({ numerator: 9, denominator: 8 }, 6)], ['!', '!']);
check('3/4 sans petite barre', M.defaultSeparatorForSignature({ numerator: 3, denominator: 4 }, 2), ':');

/* ---------- 5. Import de la partition réelle 446 ---------- */
const fs = require('fs');
const json446 = JSON.parse(fs.readFileSync(new URL('../exemples/partition-446.mrd', import.meta.url), 'utf8'));
const state446 = M.importDocument(json446);
truthy('446 : 20 mesures', state446.measures.length === 20);
truthy('446 : 4 voix', state446.voices.length === 4);
check('446 tonalité', state446.meta.key, 'Ab');
check('446 mesure 1 anacrouse', state446.measures[0].placement, 'end');
check('446 mesure 1 unités', state446.measures[0].unitCount, 1);
check('446 mesure 2 unités', state446.measures[1].unitCount, 4);
check('446 mesure 5 incomplète', state446.measures[4].unitCount, 3);
check('446 mesure 2 soprano U1', state446.measures[1].cells.soprano[0], 's_1');
check('446 mesure 8 soprano U1 (d\') -> d1', state446.measures[7].cells.soprano[0], 'd1');
check('446 mesure 14 ténor U1', state446.measures[13].cells.tenor[0], 'r');
truthy('446 : quatre sauts de système', state446.measures.filter(function (m) { return m.systemEnd; }).length === 4);
truthy('446 changements de tonalité', state446.keyChanges.length === 2);
check('446 première modulation', [state446.keyChanges[0].measure, state446.keyChanges[0].tone], [6, 'Eb']);
truthy('446 paroles', state446.lyrics.length === 4);

/* Reconstruire le modèle puis vérifier les codes ℤ de la mesure 2. */
const built446 = M.buildPartition(state446);
const m2 = built446.partition.measures[1];
const sop = m2.units.map(function (u) { return u.voices.soprano.elements[0].code; });
check('446 m2 soprano codes', sop, [-7, 0, 0, 2]);
const bass2 = m2.units.map(function (u) { return u.voices.bass.elements[0].code; });
check('446 m2 basse codes', bass2, [-14, -14, -10, -7]);
const m18 = built446.partition.measures[17];
check('446 m18 soprano mélisme', [Boolean(m18.units[0].voices.soprano.elements[0].melisma), Boolean(m18.units[1].voices.soprano.elements[0].melisma)], [true, true]);
const m6 = built446.partition.measures[5];
check('446 m6 soprano transition', m6.units[0].voices.soprano.elements[0].transition, 'm');
check('446 m6 soprano code', m6.units[0].voices.soprano.elements[0].code, 9);

/* ---------- 6. Aller-retour export / import ---------- */
const exported = M.exportDocument(state446);
truthy('export : format mrd', exported.document.format === 'mrd');
truthy('export : 20 mesures', exported.document.partition.measures.length === 20);
const reimported = M.importDocument(exported);
truthy('aller-retour : 20 mesures', reimported.measures.length === 20);
const builtAgain = M.buildPartition(reimported);
let codesOk = true;
for (let mi = 0; mi < built446.partition.measures.length; mi += 1) {
  const a = built446.partition.measures[mi];
  const b = builtAgain.partition.measures[mi];
  for (let ui = 0; ui < a.units.length; ui += 1) {
    for (const v of built446.partition.voices) {
      const ea = (a.units[ui].voices[v.id] || {}).elements || [];
      const eb = (b.units[ui] && b.units[ui].voices[v.id] ? b.units[ui].voices[v.id].elements : []) || [];
      const ca = ea.map(function (e) { return e.code + ':' + M.fKey(e.position); }).join('|');
      const cb = eb.map(function (e) { return e.code + ':' + M.fKey(e.position); }).join('|');
      if (ca !== cb) { codesOk = false; console.error('divergence m' + (mi + 1) + ' u' + (ui + 1) + ' ' + v.id + ' : ' + ca + ' vs ' + cb); }
    }
  }
}
truthy('aller-retour : codes ℤ identiques sur toute la partition', codesOk);
truthy('aller-retour : sourceByVoice soprano non vide', typeof exported.document.partition.notation.sourceByVoice.soprano === 'string' && exported.document.partition.notation.sourceByVoice.soprano.length > 10);

/* Re-sérialisation de la source par voix depuis les cellules reconstruites */
const srcRoundTrip = M.parseVoiceSource(exported.document.partition.notation.sourceByVoice.soprano, 'numeric');
truthy('source soprano : 20 mesures analysées', srcRoundTrip.measures.length === 20);

/* ---------- 7. Rendu HTML ---------- */
const html = M.renderPartitionHTML(built446.partition);
truthy('rendu : titre', html.indexOf('Atolotro') !== -1 || html.indexOf('ATOLOTRO') !== -1);
truthy('rendu : tonalité Do dia', html.indexOf('Do dia') !== -1);
truthy('rendu : badge modulation Eb', html.indexOf('E♭') !== -1);
truthy('rendu : accolade', html.indexOf('{') !== -1);
truthy('rendu : paroles système 1', html.indexOf('A- to- lo- tro') !== -1);
truthy('rendu : transition m', html.indexOf('class="transition"') !== -1);
truthy('rendu : mélisme', html.indexOf('ev-melisma') !== -1);
truthy('rendu : octaves traditionnelles (virgules)', html.indexOf('<sub class="oct sub">,</sub>') !== -1);
truthy('rendu : prolongations', html.indexOf('ev-hold') !== -1);

/* ---------- 8. Cas limites ---------- */
const sat = M.parseUnit('d..d', 'numeric');
truthy('d..d signalé non documenté', sat.diagnostics.some(function (d) { return d.level === 'error'; }));
const noHold = M.buildPartition({
  meta: { graphyMode: 'numeric' },
  voices: [{ id: 'v1', name: 'V1', ref: 0 }],
  measures: [{ id: 'm1', num: 4, den: 4, unitCount: 4, placement: 'start', endBar: '|', systemEnd: true, separators: [':', '!', ':'], cells: { v1: ['-', 'd', 'd', 'd'] } }],
  lyrics: [], keyChanges: [], showBracket: true, octaveRender: 'traditional'
});
truthy('prolongation sans note détectée', noHold.diagnostics.some(function (d) { return d.message.indexOf('sans note précédente') !== -1; }));

/* Unité vide = silence d'unité entière */
const empty = M.parseUnit('', 'numeric');
check('unité vide : silence 0/1', [empty.elements.length, M.fKey(empty.silences[0].position)], [0, '0/1']);

/* Transition invalide signalée */
const badTr = M.parseUnit('(x)d', 'numeric');
truthy('transition invalide signalée', badTr.diagnostics.length > 0);

console.log('\nRésultat : ' + passed + ' réussis, ' + failed + ' échoués');
if (failed > 0) process.exit(1);
