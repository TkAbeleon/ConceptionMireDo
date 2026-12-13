// Lecteur audio MireDo v2 — API Web Audio.
//
// La bibliothèque audio retenue dans le projet est l'API Web Audio du
// navigateur : elle est déjà référencée par MireDo, elle est native et
// n'ajoute aucune dépendance externe ; l'éditeur reste autonome.
//
// Fonctionnement : la partition est convertie en segments exacts par
// buildTimeline (src/domain/timeline.js) au démarrage de la lecture. Les
// notes sont programmées à l'avance sur l'horloge audio (planification à
// fenêtre glissante) pour un tempo régulier, indépendant de la boucle
// d'affichage.
//
// Transport : lire / mettre en pause, arrêter, reprendre à la position en
// pause. Tempo 30 à 208 noires par minute (référence conventionnelle),
// pris en compte immédiatement. Volume global de lecture. Chaque voix peut
// être rendue muette ; les timbres simples diffèrent par rang de voix pour
// distinguer les lignes. Les réglages de lecture concernent
// l'interprétation : ils ne sont pas enregistrés dans le JSON.
import { buildTimeline, midiToFrequency } from '../domain/timeline.js';

const SCHEDULER_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SECONDS = 0.18;
const ATTACK_SECONDS = 0.024;
const RELEASE_SECONDS = 0.055;
const MIN_DURATION_SECONDS = 0.012;
const PLAY_START_DELAY_SECONDS = 0.08;

// Timbre simple par rang de voix : un oscillateur par note, enveloppe courte.
const VOICE_TIMBRES = Object.freeze([
  { type: 'triangle', gain: 0.16, filter: null },
  { type: 'sine', gain: 0.18, filter: null },
  { type: 'square', gain: 0.1, filter: 1200 },
  { type: 'sawtooth', gain: 0.09, filter: 900 },
]);
const DEFAULT_TIMBRE = Object.freeze({ type: 'triangle', gain: 0.14, filter: null });

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createMireDoPlayer({ getPartition, onStateChange = () => {} } = {}) {
  let timeline = null;
  let bpm = null;
  let volume = 0.7;
  let context = null;
  let masterGain = null;
  let schedulerTimer = null;
  let originCtxTime = 0;
  let originBeat = 0;
  let originScoreSeconds = 0;
  let tempoScale = 1;
  let playing = false;
  let pausedBeat = 0;
  let pendingBegin = false;
  let nextNoteIndex = 0;
  let voiceIndexes = new Map();
  const activeVoices = new Set();
  const mutedVoices = new Set();

  function ensureContext() {
    if (context) return;
    const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextCtor) throw new Error('Ce navigateur ne prend pas en charge la lecture audio (Web Audio).');
    context = new AudioContextCtor();
    masterGain = context.createGain();
    masterGain.gain.value = volume;
    masterGain.connect(context.destination);
  }

  function beatToCtxTime(beat) {
    return originCtxTime + (timeline.secondsAtBeat(beat) - originScoreSeconds) / tempoScale;
  }

  function currentBeat() {
    if (playing && context) {
      const scoreSeconds = originScoreSeconds + (context.currentTime - originCtxTime) * tempoScale;
      return clamp(timeline.beatAtSeconds(scoreSeconds), 0, timeline?.totalBeats ?? 0);
    }
    return pausedBeat;
  }

  function measureAtBeat(beat) {
    if (!timeline?.measureStarts?.length) return null;
    let found = timeline.measureStarts[0];
    for (const measure of timeline.measureStarts) {
      if (measure.startBeats <= beat + 1e-9) found = measure;
      else break;
    }
    return found;
  }

  function state() {
    const beat = currentBeat();
    const pass = timeline?.passAtPlaybackBeat?.(beat) ?? 1;
    const scoreBeat = timeline?.scoreBeatAtPlaybackBeat?.(beat) ?? beat;
    const measure = measureAtBeat(scoreBeat);
    return {
      playing, beat, scoreBeat, pass,
      totalBeats: timeline?.totalBeats ?? 0,
      progress: timeline?.totalBeats ? clamp(beat / timeline.totalBeats, 0, 1) : 0,
      bpm: bpm ?? timeline?.initialTempo ?? 80, volume,
      mutedVoices: [...mutedVoices],
      measureIndex: measure?.index ?? null,
      unitNumber: measure
        ? measure.unitNumberOffset + Math.min(measure.unitCount, Math.floor((scoreBeat - measure.startBeats) / measure.unitBeats) + 1)
        : null,
      hasNotes: Boolean(timeline?.notes.length),
      hasDaCapo: Boolean(timeline?.hasDaCapo),
      hasReprise: Boolean(timeline?.hasReprise),
      passNumber: timeline?.passNumberAtPlaybackBeat?.(beat) ?? 1,
    };
  }

  function stopActiveVoices() {
    if (!context) return;
    const now = context.currentTime;
    for (const entry of activeVoices) {
      try {
        entry.gain.gain.cancelScheduledValues(now);
        entry.gain.gain.setTargetAtTime(0.0001, now, 0.02);
        entry.osc.stop(now + 0.09);
      } catch {
        // Le nœud était déjà arrêté : rien à faire.
      }
    }
    activeVoices.clear();
  }

  function scheduleNote(note) {
    const rawStart = beatToCtxTime(note.startBeats);
    const rawEnd = beatToCtxTime(note.startBeats + note.durationBeats);
    const start = Math.max(context.currentTime + 0.005, rawStart);
    const end = rawEnd - RELEASE_SECONDS;
    if (end - start < MIN_DURATION_SECONDS) return;
    const timbre = VOICE_TIMBRES[voiceIndexes.get(note.voiceId) % VOICE_TIMBRES.length] ?? DEFAULT_TIMBRE;

    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = timbre.type;
    osc.frequency.value = midiToFrequency(note.midi);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(timbre.gain, start + ATTACK_SECONDS);
    gain.gain.setValueAtTime(timbre.gain, Math.max(start + ATTACK_SECONDS, end));
    gain.gain.linearRampToValueAtTime(0.0001, rawEnd);

    let output = gain;
    if (timbre.filter) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = timbre.filter;
      gain.connect(filter);
      output = filter;
    }
    output.connect(masterGain);
    osc.connect(gain);
    osc.start(start);
    osc.stop(rawEnd + 0.02);
    const entry = { osc, gain };
    activeVoices.add(entry);
    osc.onended = () => activeVoices.delete(entry);
  }

  function schedulerTick() {
    if (!playing || !context) return;
    const ahead = context.currentTime + SCHEDULE_AHEAD_SECONDS;
    while (nextNoteIndex < timeline.notes.length && beatToCtxTime(timeline.notes[nextNoteIndex].startBeats) < ahead) {
      if (!mutedVoices.has(timeline.notes[nextNoteIndex].voiceId)) scheduleNote(timeline.notes[nextNoteIndex]);
      nextNoteIndex += 1;
    }
    if (nextNoteIndex >= timeline.notes.length && context.currentTime >= beatToCtxTime(timeline.totalBeats) + 0.06) {
      finishPlayback();
    }
  }

  function finishPlayback() {
    playing = false;
    pausedBeat = 0;
    if (schedulerTimer) clearInterval(schedulerTimer);
    schedulerTimer = null;
    onStateChange({ ...state(), ended: true });
  }

  // La chronologie est reconstruite à chaque démarrage : le lecteur
  // interprète l'état courant de la partition. La planification ne démarre
  // que lorsque le contexte audio est réellement « running » (autoplay).
  function play() {
    const partition = getPartition();
    const coupletIds = new Set((partition.lyrics?.couplets ?? [])
      .map((couplet) => String(couplet?.id ?? '1')));
    const coupletCount = Math.max(1, coupletIds.size);
    timeline = buildTimeline(partition, { repeatCount: coupletCount });
    if (bpm == null) bpm = timeline.initialTempo;
    tempoScale = bpm / timeline.initialTempo;
    voiceIndexes = new Map(partition.voices.map((voice, index) => [voice.id, index]));
    if (!timeline.notes.length) {
      onStateChange({ ...state(), ended: false });
      return false;
    }
    ensureContext();
    if (playing) return true;
    originBeat = pausedBeat >= timeline.totalBeats - 1e-9 ? 0 : pausedBeat;
    originScoreSeconds = timeline.secondsAtBeat(originBeat);
    if (context.state !== 'running') {
      pendingBegin = true;
      context.resume().then(() => {
        if (!pendingBegin) return;
        pendingBegin = false;
        beginPlayback();
      }).catch(() => {
        pendingBegin = false;
        onStateChange(state());
      });
      return true;
    }
    beginPlayback();
    return true;
  }

  function beginPlayback() {
    if (playing || !context) return;
    playing = true;
    originCtxTime = context.currentTime + PLAY_START_DELAY_SECONDS;
    originScoreSeconds = timeline.secondsAtBeat(originBeat);
    nextNoteIndex = timeline.notes.findIndex((note) => note.startBeats + note.durationBeats > originBeat + 1e-9);
    if (nextNoteIndex < 0) nextNoteIndex = timeline.notes.length;
    schedulerTimer = setInterval(schedulerTick, SCHEDULER_INTERVAL_MS);
    schedulerTick();
    onStateChange(state());
  }

  function pause() {
    pendingBegin = false;
    if (!playing) return;
    pausedBeat = currentBeat();
    playing = false;
    if (schedulerTimer) clearInterval(schedulerTimer);
    schedulerTimer = null;
    stopActiveVoices();
    onStateChange(state());
  }

  function stop() {
    const wasPlaying = playing;
    pendingBegin = false;
    pausedBeat = 0;
    playing = false;
    if (schedulerTimer) clearInterval(schedulerTimer);
    schedulerTimer = null;
    if (wasPlaying || activeVoices.size) stopActiveVoices();
    onStateChange(state());
  }

  function setBpm(value) {
    const next = clamp(Math.round(Number(value) || bpm || timeline?.initialTempo || 80), 30, 208);
    if (next === bpm) return;
    if (playing && context) {
      originBeat = currentBeat();
      originCtxTime = context.currentTime;
      originScoreSeconds = timeline.secondsAtBeat(originBeat);
    }
    bpm = next;
    if (timeline) tempoScale = bpm / timeline.initialTempo;
    onStateChange(state());
  }

  function setVolume(value) {
    volume = clamp(Number(value) ?? volume, 0, 1);
    if (masterGain) masterGain.gain.setTargetAtTime(volume, context.currentTime, 0.02);
    onStateChange(state());
  }

  function setVoiceMuted(voiceId, muted) {
    if (muted) mutedVoices.add(voiceId);
    else mutedVoices.delete(voiceId);
    onStateChange(state());
  }

  function isVoiceMuted(voiceId) {
    return mutedVoices.has(voiceId);
  }

  // Reset state when a viewer switches to another score.
  // The AudioContext remains lazy and can be reused by the next play action.
  function reset() {
    pendingBegin = false;
    if (schedulerTimer) clearInterval(schedulerTimer);
    schedulerTimer = null;
    playing = false;
    stopActiveVoices();
    timeline = null;
    bpm = null;
    tempoScale = 1;
    pausedBeat = 0;
    originBeat = 0;
    originScoreSeconds = 0;
    nextNoteIndex = 0;
    voiceIndexes = new Map();
    mutedVoices.clear();
    onStateChange(state());
  }

  // Final cleanup for embedded instances. AudioContext.close() is asynchronous.
  async function destroy() {
    reset();
    const oldContext = context;
    context = null;
    masterGain = null;
    if (oldContext && oldContext.state !== 'closed' && typeof oldContext.close === 'function') {
      try { await oldContext.close(); } catch { /* already closed by the browser */ }
    }
  }

  return {
    play, pause, stop, reset, destroy, setBpm, setVolume, setVoiceMuted, isVoiceMuted,
    scoreTempo: () => buildTimeline(getPartition()).initialTempo,
    isPlaying: () => playing,
    currentBeat,
    // Position fraîche pour la boucle d'affichage (progression, mesure, unité).
    position: () => {
      const snapshot = state();
      return {
        beat: snapshot.beat, scoreBeat: snapshot.scoreBeat, progress: snapshot.progress,
        measureIndex: snapshot.measureIndex, unitNumber: snapshot.unitNumber,
        pass: snapshot.pass, passNumber: snapshot.passNumber,
        hasDaCapo: snapshot.hasDaCapo, hasReprise: snapshot.hasReprise,
      };
    },
    snapshot: () => timeline,
  };
}
