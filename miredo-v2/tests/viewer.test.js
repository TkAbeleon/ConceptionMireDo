import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hydrate, setLyric } from '../src/domain/model.js';
import { rebuildPartitionFromNotation } from '../src/domain/notation.js';
import { renderScore } from '../src/ui/render.js';
import { parsePartition, MireDoViewerError } from '../src/viewer/viewer.js';
import { createMireDoPlayer } from '../src/services/player.js';

const sample = () => JSON.parse(fs.readFileSync(new URL('../partition-446.mrd', import.meta.url), 'utf8'));

function render(partition, readOnly = true, pass = 1, names = false, couplet = null) {
  const score = { dataset: { mode:'render', readonly:String(readOnly), voiceNames:names?'show':'hide' },
    clientWidth:960, innerHTML:'', style:{setProperty(){}} };
  renderScore(partition,null,{score,summary:{textContent:''},modulationMeasure:{innerHTML:''}},couplet,pass);
  return score.innerHTML;
}

test('charge une partition 0.2 sans modifier le fichier source', () => {
  const source=sample(), before=structuredClone(source);
  const partition=parsePartition(source);
  assert.equal(partition.measures.length,16);
  assert.equal(partition.voices.length,4);
  assert.deepEqual(source,before);
});

test('accepte les anciens fichiers 0.1', () => {
  const source=sample(); source.document.version='0.1';
  assert.equal(parsePartition(source).measures.length,16);
});

test('refuse une version ou un format non pris en charge', () => {
  assert.throws(()=>parsePartition('{oops'),MireDoViewerError);
  assert.throws(()=>parsePartition({document:{format:'autre',version:'0.2',partition:{}}}),MireDoViewerError);
  assert.throws(()=>parsePartition({document:{format:'mrd',version:'9.0',partition:{}}}),/Version MireDo non prise en charge/);
});

test('le rendu lecture seule produit des notes non interactives', () => {
  const partition=parsePartition(sample()), html=render(partition,true);
  assert.match(html,/<span class="mrd-note/);
  assert.doesNotMatch(html,/<button[^>]*class="mrd-note/);
  assert.doesNotMatch(html,/contenteditable="true"/);
  assert.match(html,/notation-brace/);
});

test('le mode Rendu normal conserve les notes sélectionnables', () => {
  assert.match(render(parsePartition(sample()),false),/<button class="mrd-note/);
});

test('les noms sont masqués par défaut, affichables à la demande, accolade conservée', () => {
  const p=parsePartition(sample()), hidden=render(p,true,1,false), visible=render(p,true,1,true);
  assert.doesNotMatch(hidden,/voice-name-abbr|voice-name-full/);
  assert.match(hidden,/notation-brace/);
  assert.match(visible,/voice-name-abbr/);
});

test('les variantes de paroles du même couplet sont rendues par passage', () => {
  const p=parsePartition(sample());
  p.lyrics.couplets=[{id:1,voice:'soprano',entries:[]}];
  setLyric(p,{measureIndex:0,unitIndex:0,voiceId:'soprano'},'Parole initiale',1,1);
  setLyric(p,{measureIndex:0,unitIndex:0,voiceId:'soprano'},'Parole du retour',1,2);
  assert.match(render(p,true,1),/Parole initiale/);
  assert.match(render(p,true,2),/Parole du retour/);
});

test('le visualiseur lecture seule affiche tous les couplets sous les notes dans chaque mode', () => {
  for (const presentation of ['under_notes', 'under_notes_and_below', 'all_under_and_below']) {
    const p=parsePartition(sample());
    p.lyrics.mode=presentation;
    p.lyrics.couplets=[];
    for (const id of [1,2,3]) {
      for (let unit=0;unit<4;unit+=1) {
        setLyric(p,{measureIndex:0,unitIndex:unit,voiceId:'soprano'},`viewer-${presentation}-c${id}-u${unit+1}`,id);
      }
    }
    const html=render(p,true,1,false,null);
    const firstSystem=html.split('<article').slice(1)[0];
    assert.deepEqual([...firstSystem.matchAll(/data-couplet-row="(\\d+)"/g)].map(match=>match[1]),['1','2','3'],presentation);
    for(const id of [1,2,3]) assert.ok(firstSystem.includes(`viewer-${presentation}-c${id}-u1`));
    assert.doesNotMatch(html,/contenteditable="true"/);
  }
});

function node(){return {gain:{value:0,setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){},cancelScheduledValues(){}},frequency:{value:0},connect(){},start(){},stop(){}};}

test('le lecteur fournit reset et destroy pour la durée de vie du visualiseur', async () => {
  const p=hydrate(sample()); rebuildPartitionFromNotation(p);
  const previous=globalThis.window; let closed=false;
  globalThis.window={AudioContext:class{
    constructor(){this.state='running';this.currentTime=0;this.destination={};}
    createGain(){return node();} createOscillator(){return node();} createBiquadFilter(){return node();}
    close(){closed=true;return Promise.resolve();}
  }};
  try {
    const player=createMireDoPlayer({getPartition:()=>p});
    assert.equal(typeof player.reset,'function'); assert.equal(typeof player.destroy,'function');
    player.play(); assert.ok(player.snapshot().notes.length>0);
    player.reset(); assert.equal(player.snapshot(),null);
    player.play(); await player.destroy(); assert.equal(closed,true);
  } finally { if(previous===undefined)delete globalThis.window;else globalThis.window=previous; }
});
