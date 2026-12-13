import { hydrate } from '../domain/model.js';
import { rebuildPartitionFromNotation } from '../domain/notation.js';
import { renderScore } from '../ui/render.js';
import { createMireDoPlayer } from '../services/player.js';
import { viewerMarkup, voicesMarkup } from './viewer-ui.js';
import { VIEWER_VERSION, MIREDO_COMPATIBLE, SUPPORTED_FILE_VERSIONS } from './version.js';

export { VIEWER_VERSION, MIREDO_COMPATIBLE };
export const DEFAULT_OPTIONS = Object.freeze({
  showVoiceNames:false, showVoiceNamesToggle:true, showBrace:true,
  showPlayback:true, showTempo:true, showVolume:true, showVoiceControls:true,
  showProgress:true, showLyricPassSelector:true, showNoteSize:true, showLyricSize:true, noteSize:16, lyricSize:12, couplet:null,
});
export class MireDoViewerError extends Error { constructor(message){super(message);this.name='MireDoViewerError';} }

function clone(value){return typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value));}
export function parsePartition(input){
  let data=input;
  if(typeof data==='string'){try{data=JSON.parse(data);}catch{throw new MireDoViewerError('Le contenu fourni n’est pas un JSON valide.');}}
  if(!data||typeof data!=='object'||Array.isArray(data))throw new MireDoViewerError('Aucune partition MireDo valide n’a été fournie.');
  if(data.document?.format==='mrd'){
    const version=String(data.document.version??'');
    if(!SUPPORTED_FILE_VERSIONS.includes(version))throw new MireDoViewerError('Version MireDo non prise en charge : '+(version||'inconnue')+'.');
    try{const p=hydrate(clone(data));rebuildPartitionFromNotation(p);return p;}
    catch(error){throw new MireDoViewerError(error?.message||'Partition MireDo illisible.');}
  }
  if(Array.isArray(data.measures)&&Array.isArray(data.voices)){
    const p=clone(data);
    if(p.sourceByVoice&&Object.keys(p.sourceByVoice).length)rebuildPartitionFromNotation(p);
    return p;
  }
  throw new MireDoViewerError('Ce fichier ne contient pas une partition MireDo valide.');
}
async function readSource(source,win,signal){
  if(typeof source==='string'&&source.trimStart().startsWith('{'))return source;
  if(typeof source==='string'){
    const response=await win.fetch(source,{signal});
    if(!response.ok)throw new MireDoViewerError('Chargement impossible (HTTP '+response.status+').');
    return response.text();
  }
  if(source&&typeof source.text==='function')return source.text();
  return source;
}
const escSelector=(value)=>String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"');

export function mount(container,config={}){
  if(!container||container.nodeType!==1)throw new TypeError('MireDoViewer.mount attend un élément HTML.');
  const doc=container.ownerDocument,win=doc.defaultView;
  const options={...DEFAULT_OPTIONS,...(config.options||{})};
  const tmp=doc.createElement('div');tmp.innerHTML=viewerMarkup();
  const root=tmp.firstElementChild;container.append(root);
  const q=(selector)=>root.querySelector(selector);
  const part=(name)=>q('[data-part="'+name+'"]'),role=(name)=>q('[data-role="'+name+'"]');
  const score=role('score'),renderElements={score,summary:{},modulationMeasure:{}};
  let partition=null,destroyed=false,sequence=0,controller=null,frame=null,resizeTimer=null,observer=null;
  let renderedPass=1,selectedPass=1,selectedCouplet=options.couplet??null,errorMessage=null,highlighted=[];
  const player=createMireDoPlayer({getPartition:()=>partition,onStateChange:onPlayerState});
  function setError(message){errorMessage=message||null;role('error').textContent=errorMessage||'';role('error').hidden=!errorMessage;if(errorMessage&&config.onError)config.onError(new MireDoViewerError(errorMessage));}
  function draw(pass=renderedPass){
    if(!partition)return;
    renderedPass=pass===2?2:1;
    score.dataset.mode='render';score.dataset.readonly='true';score.dataset.voiceNames=options.showVoiceNames?'show':'hide';
    renderScore(partition,null,renderElements,selectedCouplet,renderedPass);
  }
  function voices(){part('voices').innerHTML=partition?voicesMarkup(partition.voices,player):'';}
  function clearHighlights(){highlighted.forEach(el=>el.classList.remove('playing-note'));highlighted=[];}
  function updatePosition(prefix,state){
    const measure=state.measureIndex??(partition?.measures[0]?.isPickup?0:1);
    const pass=state.hasReprise&&state.passNumber>=2?' · '+state.passNumber+'e passage (reprise)':'';
    role('position').textContent=prefix+pass+' · mesure '+measure+(state.unitNumber?' · unité '+state.unitNumber:'');
    role('fill').style.width=(state.progress*100).toFixed(1)+'%';
  }
  function stopFrame(){if(frame!==null){(win.cancelAnimationFrame||win.clearTimeout).call(win,frame);frame=null;}}
  function tick(){
    if(destroyed||!player.isPlaying()){frame=null;return;}
    const pos=player.position();
    if(pos.hasReprise&&pos.pass!==renderedPass){draw(pos.pass);clearHighlights();}
    const timeline=player.snapshot();
    const active=timeline.notes.filter(n=>n.startBeats<=pos.beat+1e-9&&pos.beat<n.startBeats+n.durationBeats&&!player.isVoiceMuted(n.voiceId));
    const keys=new Set(active.map(n=>n.voiceId+'|'+n.measureIndex+'|'+n.unitIndex+'|'+n.position));
    highlighted=highlighted.filter(el=>{if(!keys.has(el.dataset.highlightKey)){el.classList.remove('playing-note');return false;}return true;});
    for(const n of active){const key=n.voiceId+'|'+n.measureIndex+'|'+n.unitIndex+'|'+n.position;if(highlighted.some(el=>el.dataset.highlightKey===key))continue;
      const el=score.querySelector('[data-note][data-voice="'+escSelector(n.voiceId)+'"][data-measure="'+n.measureIndex+'"][data-unit="'+n.unitIndex+'"][data-position="'+escSelector(n.position)+'"]');
      if(el){el.dataset.highlightKey=key;el.classList.add('playing-note');highlighted.push(el);}
    }
    updatePosition('Lecture',pos);frame=win.requestAnimationFrame?win.requestAnimationFrame(tick):win.setTimeout(tick,16);
  }
  function onPlayerState(state){
    if(destroyed||!partition)return;
    const button=q('[data-action=toggle]');button.textContent=state.playing?'Ⅱ':'▶';button.setAttribute('aria-label',state.playing?'Mettre en pause':'Lire la partition');
    if(state.playing){if(frame===null)frame=win.requestAnimationFrame?win.requestAnimationFrame(tick):win.setTimeout(tick,16);}
    else{stopFrame();clearHighlights();const pass=state.hasReprise&&state.beat>0?state.pass:selectedPass;if(pass!==renderedPass)draw(pass);if(state.beat>0)updatePosition('En pause',state);else{role('position').textContent=partition?'Prêt':'Chargement…';role('fill').style.width='0%';}}
  }
  function setVoiceMuted(id,muted){if(!partition||!partition.voices.some(v=>v.id===id))return false;player.setVoiceMuted(id,muted);voices();return true;}
  function setNames(value){options.showVoiceNames=Boolean(value);role('names').checked=options.showVoiceNames;if(partition)draw(renderedPass);return options.showVoiceNames;}
  function setPass(value){if(player.isPlaying())return false;selectedPass=Number(value)===2?2:1;draw(selectedPass);role('pass').value=String(selectedPass);return true;}
  function setTempo(value){const n=Math.max(30,Math.min(208,Math.round(Number(value)||80)));player.setBpm(n);role('tempo').value=String(n);return n;}
  function setVolume(value){const n=Math.max(0,Math.min(1,Number(value)||0));player.setVolume(n);role('volume').value=String(Math.round(n*100));return n;}
  function setNoteSize(value){const n=Math.max(10,Math.min(36,Math.round(Number(value)||16)));root.style.setProperty('--mrd-note-size',n+'px');role('note-size').value=String(n);role('note-size-value').textContent=n+' px';return n;}
  function setLyricSize(value){const n=Math.max(8,Math.min(30,Math.round(Number(value)||12)));root.style.setProperty('--mrd-lyric-size',n+'px');role('lyric-size').value=String(n);role('lyric-size-value').textContent=n+' px';return n;}
  function play(){if(!partition||destroyed)return false;try{return player.play();}catch(error){setError(error.message||'Lecture audio indisponible.');return false;}}
  function stop(){player.stop();selectedPass=1;if(partition)draw(1);}
  async function load(source){
    if(destroyed)return{ok:false,destroyed:true};
    const id=++sequence;controller?.abort();const Abort=win.AbortController||globalThis.AbortController;controller=Abort?new Abort():null;
    partition=null;clearHighlights();player.reset();score.innerHTML='';voices();setError(null);role('position').textContent='Chargement…';
    try{
      const raw=await readSource(source,win,controller?.signal);
      if(destroyed||id!==sequence)return{ok:false,aborted:true};
      const p=parsePartition(raw);
      if(options.showBrace===false){p.layout=p.layout||{};p.layout.barline=p.layout.barline||{};p.layout.barline.showBracket=false;}
      else if(options.showBrace===true){p.layout=p.layout||{};p.layout.barline=p.layout.barline||{};p.layout.barline.showBracket=true;}
      partition=p;selectedCouplet=options.couplet??null;
      selectedPass=1;const hasDc=(p.annotations||[]).some(a=>a.type==='daCapo'||a.type==='dalSegno');
      part('pass').hidden=!(options.showLyricPassSelector&&hasDc);
      player.setBpm(player.scoreTempo());role('tempo').value=String(player.scoreTempo());
      voices();draw(1);role('position').textContent=p.title?'Prêt · '+p.title:'Prêt';return{ok:true};
    }catch(error){if(destroyed||id!==sequence)return{ok:false,aborted:true};setError(error.message||'Partition illisible.');role('position').textContent='Partition non chargée';return{ok:false,error:errorMessage};}
  }
  function click(event){const action=event.target.closest('[data-action]');if(!action||!root.contains(action))return;if(action.dataset.action==='toggle'){if(player.isPlaying())player.pause();else play();}else if(action.dataset.action==='stop')stop();}
  function change(event){
    const t=event.target;
    if(t.matches('[data-role=names]'))setNames(t.checked);
    else if(t.matches('[data-role=tempo]'))setTempo(t.value);
    else if(t.matches('[data-role=volume]'))setVolume(Number(t.value)/100);\n    else if(t.matches('[data-role=note-size]'))setNoteSize(t.value);\n    else if(t.matches('[data-role=lyric-size]'))setLyricSize(t.value);
    else if(t.matches('[data-role=pass]'))setPass(t.value);
    else if(t.matches('[data-voice]'))setVoiceMuted(t.dataset.voice,!t.checked);
  }
  root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('input',change);
  const onResize=()=>{if(resizeTimer!==null)win.clearTimeout(resizeTimer);resizeTimer=win.setTimeout(()=>{resizeTimer=null;if(!destroyed&&partition)draw(renderedPass);},100);};
  if(win.ResizeObserver){observer=new win.ResizeObserver(onResize);observer.observe(root);}else win.addEventListener('resize',onResize);
  function destroy(){
    if(destroyed)return;destroyed=true;sequence++;controller?.abort();if(resizeTimer!==null)win.clearTimeout(resizeTimer);stopFrame();observer?.disconnect();if(!observer)win.removeEventListener('resize',onResize);
    root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('input',change);clearHighlights();const done=player.destroy();root.remove();partition=null;return done;
  }
  const api={version:VIEWER_VERSION,compatibleWith:MIREDO_COMPATIBLE,element:root,ready:null,load,play,pause:()=>player.pause(),stop,setTempo,setVolume,setNoteSize,setLyricSize,setVoiceMuted,setVoiceNamesVisible:setNames,setLyricPass:setPass,getState:()=>({version:VIEWER_VERSION,loaded:Boolean(partition),destroyed,error:errorMessage,playing:player.isPlaying(),pass:renderedPass,title:partition?.title??null,position:partition?player.position():null}),destroy};
  applyOptions();
  function applyOptions(){
    part('player').hidden=!options.showPlayback;part('tempo').hidden=!options.showTempo;part('volume').hidden=!options.showVolume;part('note-size').hidden=!options.showNoteSize;part('lyric-size').hidden=!options.showLyricSize;part('voices').hidden=!options.showVoiceControls;part('progress').hidden=!options.showProgress;part('names').hidden=!options.showVoiceNamesToggle;
    role('names').checked=Boolean(options.showVoiceNames);score.dataset.voiceNames=options.showVoiceNames?'show':'hide';setNoteSize(options.noteSize);setLyricSize(options.lyricSize);
  }
  api.ready=config.source==null?Promise.resolve({ok:false,empty:true}):load(config.source);
  return api;
}
