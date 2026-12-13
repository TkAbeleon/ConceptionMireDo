// Test de fumée DOM de l'interface de création des indications (D.C., S_x, D.S._x).
// Nécessite jsdom, volontairement non déclaré dans package.json :
//   npm install --no-save --package-lock=false jsdom@26 && node scripts/smoke-reprise-ui.mjs
// (non exécuté par GitHub Actions — voir TODO.md.)
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const root=new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const dom=new JSDOM('<!doctype html><body><div id="score"></div></body>',{url:'http://localhost/',pretendToBeVisual:true});
globalThis.document=dom.window.document; globalThis.window=dom.window;
const { createPartition, addReprise, repriseById } = await import(pathToFileURL(root+'/src/domain/model.js'));
const { rebuildPartitionFromNotation } = await import(pathToFileURL(root+'/src/domain/notation.js'));
const { createRepriseUi } = await import(pathToFileURL(root+'/src/ui/reprise-ui.js'));
const { renderScore } = await import(pathToFileURL(root+'/src/ui/render.js'));
const p=createPartition();
p.sourceByVoice.soprano='|d.r:m:f|s:l:t:d\'|'; for(const v of ['alto','tenor','bass']) p.sourceByVoice[v]='|d:d:d:d|d:d:d:d|';
rebuildPartitionFromNotation(p);
const score=document.getElementById('score'); score.dataset.mode='render';
Object.defineProperty(score,'clientWidth',{value:1200});
const draw=()=>renderScore(p,null,{score,summary:{},modulationMeasure:{}},1,1);
draw();
let changes=0;
const ui=createRepriseUi({getPartition:()=>p,scoreElement:score,onChange:()=>{changes++;draw();}});
const pop=document.getElementById('reprise-popover');
const click=(el)=>el.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,composed:true}));
const ok=(c,m)=>{console.log((c?'OK  ':'FAIL')+' '+m); if(!c) process.exitCode=1;};
// clic sur une note de la voix la plus haute (soprano), unité 1
const note=score.querySelector('[data-note][data-voice="soprano"][data-measure="0"][data-unit="0"]');
ok(!!note,'note soprano trouvée');
click(note);
ok(!pop.hidden && pop.textContent.includes('Ajouter une indication'),'commande contextuelle affichée');
ok(/Mesure 1 · unité 1/.test(pop.textContent),'unité identifiée : '+pop.querySelector('.reprise-where').textContent);
// clic sur une autre voix : pas de commande
click(score.querySelector('[data-note][data-voice="alto"]'));
ok(pop.hidden,'aucune commande sur une voix inférieure');
click(note); click(pop.querySelector('[data-reprise-act="open-form"]'));
const f=(n)=>pop.querySelector(`[data-reprise-field="${n}"]`);
ok([...f('subunit').options].map(o=>o.value).join(',')==',1/2','frontière rythmique : '+[...f('subunit').options].map(o=>o.value).join(','));
// sous-unité obligatoire
f('type').value='segno'; f('type').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
click(pop.querySelector('[data-reprise-act="save"]'));
ok(/point d’ancrage/.test(pop.textContent) && changes===0,'refus sans point d’ancrage rythmique');
f('subunit').value='1/2'; f('subunit').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
f('number').value='1';
click(pop.querySelector('[data-reprise-act="save"]'));
ok(changes===1 && pop.hidden,'S_1 enregistré');
const seg=p.annotations.find(a=>a.type==='segno');
ok(seg && seg.position==='1/2' && seg.number===1 && seg.unitIndex===0,'segno à 1/2 : '+JSON.stringify(seg));
ok(score.querySelectorAll('[data-reprise-id]').length===1 && /left:50\.00%/.test(score.innerHTML),'affiché une seule fois à 50 %');
// doublon
click(score.querySelector('[data-note][data-voice="soprano"][data-measure="1"][data-unit="2"]'));
click(pop.querySelector('[data-reprise-act="open-form"]'));
f('type').value='segno'; f('type').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
f('subunit').value='0/1'; f('number').value='1';
click(pop.querySelector('[data-reprise-act="save"]'));
ok(/existe déjà/.test(pop.textContent),'doublon S_1 refusé');
f('type').value='dalSegno'; f('type').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
f('subunit').value='0/1'; f('number').value='1';
click(pop.querySelector('[data-reprise-act="save"]'));
ok(p.annotations.some(a=>a.type==='dalSegno'&&a.measureId===p.measures[1].id&&a.unitIndex===2&&a.segnoId===seg.id),'D.S._1 créé, lié à S_1');
// modification / déplacement via clic sur la marque
click(score.querySelector('[data-reprise-type="segno"]'));
ok(!pop.hidden && f('measure') && f('unit'),'édition ouverte');
f('unit').value='1'; f('unit').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
click(pop.querySelector('[data-reprise-act="save"]'));
ok(repriseById(p,seg.id).unitIndex===1 && repriseById(p,seg.id).position==='0/1','S_1 déplacé vers une unité simple : ancre directe au début');
click(score.querySelector('[data-reprise-type="dalSegno"]'));
click(pop.querySelector('[data-reprise-act="delete"]'));
ok(!p.annotations.some(a=>a.type==='dalSegno'),'D.S._1 supprimé');
// lecture seule : pas d'ouverture
score.dataset.readonly='true'; click(note); ok(pop.hidden,'lecture seule : aucune commande');
