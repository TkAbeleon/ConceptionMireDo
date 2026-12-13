// Chronologie audible de la partition (MireDo v2).
//
// Règles du dépôt appliquées :
// - les hauteurs vivent sur l'axe chromatique entier ℤ ; la référence
//   tonale détermine le décalage chromatique ; la référence numérique de
//   portée détermine le registre de base propre à chaque voix : 0 conserve
//   l'octave de base, -1 descend d'une octave, +1 monte d'une octave ; chaque
//   unité vaut 12 demi-tons. Avec la référence tonale C et la portée 0,
//   la valeur chromatique 0 est ancrée sur MIDI 60 (do médium) ;
// - les codes d'événement suivent l'échelle documentée (06 - Échelle
//   numérique des événements) : -1 silence, -2 prolongation, et pour les
//   hauteurs graves (code ≤ -3) la coordonnée chromatique vaut code + 2 ;
//   la lecture doit convertir le code en coordonnée avant de sonner la note ;
// - les changements de référence s'appliquent dès le début de l'unité indiquée ;
// - les durées sont des fractions exactes rapportées à l'unité native ; en
//   noires, une unité native vaut 4/dénominateur de la signature (4/4 → 1
//   noire, 6/8 → 1/2 noire) ; le tempo est exprimé en noires par minute ;
// - une prolongation étend la note précédente de la même voix, y compris à
//   travers `:`, `!` et les barres de mesure ; un silence interrompt la
//   chaîne ; une prolongation orpheline est ignorée à la lecture ;
// - la durée d'un événement va de sa position à la position suivante, ou
//   jusqu'à la fin de l'unité ;
// - les reprises D.C., S_x et D.S._x sont converties en segments de lecture
//   (chaque saut n'est pris qu'une fois) ; voir README « Indications de reprise ».
import { normalizeReferenceTone, REFERENCES } from './pitch.js';

const REFERENCE_OFFSETS = new Map(REFERENCES.map((tone, index) => [tone, index]));

export function referenceOffset(tone) {
  const normalized = normalizeReferenceTone(tone);
  return normalized ? REFERENCE_OFFSETS.get(normalized) : 0;
}

/**
 * Décalage d'octave défini par la référence numérique de portée.
 * La référence 0 (clé de Sol) est l'octave de base ; -1 (clé de Fa)
 * correspond à une octave plus bas. Chaque unité vaut 12 demi-tons.
 * Les fichiers anciens sans propriété utilisent la référence 0.
 */
export function referencePorteeOffset(referencePortee) {
  if (referencePortee && typeof referencePortee === 'object'
    && referencePortee.mode && referencePortee.mode !== 'numeric') return 0;
  const rawValue = typeof referencePortee === 'object' && referencePortee !== null
    ? referencePortee.value
    : referencePortee;
  const value = Number(rawValue ?? 0);
  if (!Number.isSafeInteger(value)) return 0;
  const offset = value * 12;
  return Number.isSafeInteger(offset) ? offset : 0;
}

// Coordonnée chromatique d'un code d'événement (06 - Échelle numérique des
// événements §2.2) : les codes ≤ -3 représentent les hauteurs graves avec le
// décalage de deux unités, -1 et -2 restant réservés au silence et à la
// prolongation. Exemples documentés : code -3 = t_1 (coordonnée -1),
// code -7 = s_1 (coordonnée -5), code -14 = d_1 (coordonnée -12).
export function coordinateFromCode(code) {
  const value = Number(code);
  if (!Number.isFinite(value) || value >= -2) return Math.trunc(value) || 0;
  return value + 2;
}

export function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function fractionValue(key) {
  const [numerator, denominator = '1'] = String(key).split('/');
  const parsedNumerator = Number(numerator);
  const parsedDenominator = Number(denominator);
  if (!Number.isFinite(parsedNumerator) || !Number.isFinite(parsedDenominator) || parsedDenominator <= 0) return 0;
  return parsedNumerator / parsedDenominator;
}

function pickupPosition(measure) {
  if (!measure?.isPickup) return 0;
  const raw = String(measure.pickupPosition ?? '').trim();
  if (/^\d+\s*\/\s*\d+$/.test(raw)) {
    const [n, d] = raw.split('/').map(Number);
    if (d > 0 && n > 0) return n / d;
  }
  const numerator = Number(measure.signature?.numerator ?? 4);
  const legacyUnits = Number(measure.units?.length ?? numerator);
  return Math.max(0, numerator - legacyUnits);
}

// Construit { notes, measureStarts, totalBeats, referenceTone } :
// - notes : segments triés par début { voiceId, measureIndex, unitIndex,
//   position, midi, label, octave, startBeats, durationBeats } ;
// - measureStarts : début et durée de chaque mesure, en noires.
export function buildTimeline(partition, { repeatCount = 1 } = {}) {
  const modulations = (partition.annotations ?? [])
    .filter((item) => item.type === 'modulation')
    .map((item) => ({
      ...item,
      measureIndex: partition.measures.findIndex((measure) => measure.id === item.measureId),
      unitIndex: Number(item.unitIndex) || 0,
    }))
    .filter((item) => item.measureIndex >= 0)
    .sort((a, b) => a.measureIndex - b.measureIndex || a.unitIndex - b.unitIndex);

  const modulationsByPoint = new Map();
  for (const item of modulations) {
    const key = `${item.measureIndex}:${item.unitIndex}`;
    modulationsByPoint.set(key, item);
  }
  const hasPickup = partition.measures[0]?.isPickup === true;
  const pickupAt = hasPickup ? pickupPosition(partition.measures[0]) : 0;
  const pickupIsValid = hasPickup
    && partition.measures.length > 1
    && Number.isFinite(pickupAt)
    && pickupAt > 0
    && pickupAt < Number(partition.measures[0]?.signature?.numerator ?? 4);
  const measureMeta = partition.measures.map((measure, measureIndex) => {
    const unitBeats = 4 / (Number(measure.signature?.denominator) || 4);
    const units = Math.max(1, measure.units.length);
    const signatureUnits = Number(measure.signature?.numerator) || units;
    const isPickupMeasure = pickupIsValid && measureIndex === 0;
    const isCompensatingFinalMeasure = pickupIsValid && measureIndex === partition.measures.length - 1;
    // La première mesure conserve un suffixe des unités théoriques.
    // Ce suffixe est aligné à droite, indépendamment du point exact de levée.
    const pickupUnitOffset = isPickupMeasure ? Math.max(0, signatureUnits - units) : 0;
    const startUnit = pickupUnitOffset;
    const endUnit = isPickupMeasure ? signatureUnits
      : isCompensatingFinalMeasure ? pickupAt : signatureUnits;
    const startOffset = isPickupMeasure ? pickupAt : 0;
    return {
      unitBeats, unitCount: units,
      unitNumberOffset: pickupUnitOffset,
      sourceStartUnit: startUnit,
      sourceStartOffset: startOffset,
      sourceEndOffset: endUnit,
      startBeats: 0, beats: Math.max(0, endUnit - startOffset) * unitBeats, measureIndex,
      isPickup: isPickupMeasure,
      isCompensatingFinal: isCompensatingFinalMeasure,
    };
  });
  let cursor = 0;
  for (const meta of measureMeta) {
    meta.startBeats = cursor;
    cursor += meta.beats;
  }

  const notes = [];
  for (const voice of partition.voices) {
    let currentTone = partition.metadata?.referenceTone ?? 'C';
    const staffOffset = referencePorteeOffset(voice.referencePortee);
    let lastNote = null;
    partition.measures.forEach((measure, measureIndex) => {
      const meta = measureMeta[measureIndex];
      measure.units.forEach((unit, unitIndex) => {
        const modulation = modulationsByPoint.get(`${measureIndex}:${unitIndex}`);
        if (modulation?.value?.referenceTone) currentTone = String(modulation.value.referenceTone);
        const offset = referenceOffset(currentTone);
        const ordered = Object.entries(unit.voices?.[voice.id]?.events ?? {})
          .map(([position, event]) => ({ position, start: fractionValue(position), event }))
          .sort((a, b) => a.start - b.start);
        ordered.forEach((slot, slotIndex) => {
          const nextStart = ordered[slotIndex + 1]?.start ?? 1;
          const sourceUnit = meta.sourceStartUnit + unitIndex;
          const sourceStart = sourceUnit + slot.start;
          const sourceEnd = sourceUnit + nextStart;
          // Les unités écrites restent alignées sur la mesure théorique.
          // Seule la fenêtre audible/rythmique est réduite : début du morceau
          // à l'anacrouse, fin du morceau à la durée complémentaire.
          const visibleStart = Math.max(sourceStart, meta.sourceStartOffset);
          const visibleEnd = Math.min(sourceEnd, meta.sourceEndOffset);
          if (visibleEnd <= visibleStart + 1e-9) return;
          const startBeats = meta.startBeats + (visibleStart - meta.sourceStartOffset) * meta.unitBeats;
          const durationBeats = (visibleEnd - visibleStart) * meta.unitBeats;
          const kind = !slot.event || slot.event.kind === 'silence' || slot.event.code === -1 ? 'silence'
            : slot.event.kind === 'prolongation' || slot.event.code === -2 ? 'prolongation'
              : 'note';
          if (kind === 'note') {
            lastNote = {
              voiceId: voice.id, measureIndex, unitIndex, position: slot.position,
              // Le code d'événement est converti en coordonnée chromatique
              // (décalage de 2 pour les hauteurs graves, doc 06 §2.2).
              midi: 60 + offset + staffOffset + coordinateFromCode(slot.event.code),
              label: slot.event.label ?? null, octave: Number(slot.event.octave) || 0,
              startBeats, durationBeats,
            };
            notes.push(lastNote);
          } else if (kind === 'prolongation') {
            if (lastNote) lastNote.durationBeats += durationBeats;
          } else {
            lastNote = null;
          }
        });
      });
    });
  }

  notes.sort((a, b) => a.startBeats - b.startBeats);

  // ---- Reprises : D.C., S_x (Segno) et D.S._x (Dal Segno) -------------------
  // Un seul moteur : les reprises sont converties en sauts, puis en segments
  // de lecture { scoreFrom, scoreTo, playFrom, pass }. Chaque saut n'est pris
  // qu'une fois : le parcours se termine toujours (aucune boucle infinie).
  // D.C. renvoie au début ; D.S._x renvoie au marqueur S_x de même numéro.
  // Après un saut, la lecture continue jusqu'à la fin de la partition.
  // Les données de la partition ne sont jamais dupliquées.
  const repriseIssues = [];
  const anchorBeat = (item) => {
    const meta = measureMeta[partition.measures.findIndex((measure) => measure.id === item.measureId)];
    if (!meta) return null;
    const unitIndex = Number(item.unitIndex);
    const position = fractionValue(item.position ?? '0/1');
    const sourcePosition = meta.sourceStartUnit + unitIndex + position;
    const beat = meta.startBeats + (sourcePosition - meta.sourceStartOffset) * meta.unitBeats;
    const valid = Number.isInteger(unitIndex) && unitIndex >= 0 && unitIndex < meta.unitCount
      && Number.isFinite(position) && position >= 0 && position <= 1
      && sourcePosition >= meta.sourceStartOffset - 1e-9 && sourcePosition <= meta.sourceEndOffset + 1e-9
      && beat >= meta.startBeats - 1e-9 && beat <= meta.startBeats + meta.beats + 1e-9;
    return valid ? Math.max(0, beat) : null;
  };
  const validNumber = (value) => value != null && value !== '' && Number.isSafeInteger(Number(value)) && Number(value) >= 1;
  const issue = (code, item, message) => repriseIssues.push({ code, id: item.id ?? null, type: item.type, message });
  const repriseItems = (partition.annotations ?? []).filter((item) => ['daCapo', 'segno', 'dalSegno'].includes(item.type));

  const segnoCandidates = new Map();
  for (const item of repriseItems.filter((entry) => entry.type === 'segno')) {
    if (!validNumber(item.number)) { issue('segno-number-invalid', item, 'Numéro de Segno invalide : entier positif attendu.'); continue; }
    const beat = anchorBeat(item);
    if (beat == null) { issue('position-invalid', item, `S_${item.number} : position invalide.`); continue; }
    const list = segnoCandidates.get(Number(item.number)) ?? [];
    list.push({ item, beat });
    segnoCandidates.set(Number(item.number), list);
  }
  const segnos = new Map();
  for (const [number, list] of segnoCandidates) {
    if (list.length > 1) list.forEach(({ item }) => issue('segno-duplicate', item, `S_${number} est défini plusieurs fois : renvoi ambigu, marqueur ignoré.`));
    else segnos.set(number, list[0]);
  }
  const jumps = [];
  let daCapoSeen = false;
  for (const item of repriseItems) {
    if (item.type === 'daCapo') {
      const beat = anchorBeat(item);
      if (daCapoSeen) { issue('dc-duplicate', item, 'Un seul D.C. est pris en compte.'); continue; }
      if (beat == null) { issue('position-invalid', item, 'D.C. : position invalide.'); continue; }
      daCapoSeen = true;
      jumps.push({ id: item.id ?? null, kind: 'daCapo', fromBeat: beat, toBeat: 0, item });
    } else if (item.type === 'dalSegno') {
      if (!validNumber(item.number)) { issue('ds-number-invalid', item, 'Numéro de D.S. invalide : entier positif attendu.'); continue; }
      const beat = anchorBeat(item);
      if (beat == null) { issue('position-invalid', item, `D.S._${item.number} : position invalide.`); continue; }
      const target = segnos.get(Number(item.number));
      if (!target) {
        issue('segno-missing', item, segnoCandidates.has(Number(item.number))
          ? `D.S._${item.number} : S_${item.number} est ambigu.`
          : `D.S._${item.number} renvoie à S_${item.number}, qui n'existe pas.`);
        continue;
      }
      if (target.beat >= beat - 1e-9) { issue('segno-after', item, `D.S._${item.number} doit se trouver après S_${item.number}.`); continue; }
      jumps.push({ id: item.id ?? null, kind: 'dalSegno', number: Number(item.number), fromBeat: beat, toBeat: target.beat, item });
    }
  }
  jumps.sort((a, b) => a.fromBeat - b.fromBeat);

  const segments = [];
  const takenJumps = [];
  {
    const used = new Set();
    let scoreCursor = 0;
    let playCursor = 0;
    let pass = 1;
    const pushSegment = (to) => {
      const length = to - scoreCursor;
      if (length > 1e-9) {
        segments.push({ scoreFrom: scoreCursor, scoreTo: to, playFrom: playCursor, pass });
        playCursor += length;
      }
    };
    for (;;) {
      const jump = jumps.find((candidate) => !used.has(candidate) && candidate.fromBeat >= scoreCursor - 1e-9);
      if (!jump) break;
      used.add(jump);
      pushSegment(Math.max(scoreCursor, jump.fromBeat));
      takenJumps.push({ ...jump, playbackBeat: playCursor });
      scoreCursor = jump.toBeat;
      pass += 1;
    }
    pushSegment(cursor);
    if (!segments.length) segments.push({ scoreFrom: 0, scoreTo: cursor, playFrom: 0, pass: 1 });
  }
  const lastSegment = segments[segments.length - 1];
  const playbackTotalBeats = lastSegment.playFrom + (lastSegment.scoreTo - lastSegment.scoreFrom);
  const daCapoJump = takenJumps.find((jump) => jump.kind === 'daCapo') ?? null;
  const hasDaCapo = Boolean(daCapoJump);
  const hasReprise = takenJumps.length > 0;
  const daCapoBeat = daCapoJump ? daCapoJump.playbackBeat : null;

  const playbackNotes = [];
  for (const segment of segments) {
    for (const note of notes) {
      const end = note.startBeats + note.durationBeats;
      if (end <= segment.scoreFrom + 1e-9 || note.startBeats >= segment.scoreTo - 1e-9) continue;
      const start = Math.max(note.startBeats, segment.scoreFrom);
      const whole = start === note.startBeats && end <= segment.scoreTo + 1e-9;
      const durationBeats = whole ? note.durationBeats : Math.min(end, segment.scoreTo) - start;
      if (durationBeats <= 1e-9) continue;
      playbackNotes.push({
        ...note,
        startBeats: segment.playFrom + start - segment.scoreFrom,
        durationBeats,
        scoreStartBeats: start,
        passNumber: segment.pass,
      });
    }
  }
  playbackNotes.sort((a, b) => a.startBeats - b.startBeats);

  const segmentAtPlaybackBeat = (beat) => {
    const target = Math.max(0, Number(beat) || 0);
    for (let index = segments.length - 1; index >= 0; index -= 1) {
      if (target >= segments[index].playFrom - 1e-9) return segments[index];
    }
    return segments[0];
  };
  // Numéro de passage réel (1, 2, 3…) et passage de paroles (1 ou 2).
  const passNumberAtPlaybackBeat = (beat) => segmentAtPlaybackBeat(beat).pass;
  const passAtPlaybackBeat = (beat) => Math.min(2, passNumberAtPlaybackBeat(beat));
  const scoreBeatAtPlaybackBeat = (beat) => {
    const target = Math.max(0, Number(beat) || 0);
    const segment = segmentAtPlaybackBeat(target);
    return Math.min(cursor, Math.max(0, segment.scoreFrom + target - segment.playFrom));
  };

  const tempoPoints = (partition.annotations ?? [])
    .filter((item) => item.type === 'tempo')
    .map((item) => {
      const measureIndex = item.measureId
        ? partition.measures.findIndex((measure) => measure.id === item.measureId)
        : -1;
      const storedBpm = Number(item.interpretation?.bpm ?? item.value?.bpm);
      if (!Number.isFinite(storedBpm) || storedBpm <= 0) return null;
      const bpm = item.interpretation?.bpm != null
        ? storedBpm
        : storedBpm * quarterLength(item.value?.note);
      const measure = measureMeta[measureIndex];
      const position = fractionValue(item.position ?? '0/1');
      const sourcePosition = measure
        ? measure.sourceStartUnit + Number(item.unitIndex ?? 0) + position
        : 0;
      const startBeats = measure
        ? measure.startBeats + (sourcePosition - measure.sourceStartOffset) * measure.unitBeats
        : 0;
      if (measure && (sourcePosition < measure.sourceStartOffset - 1e-9
        || sourcePosition > measure.sourceEndOffset + 1e-9)) return null;
      return { startBeats, bpm };
    })
    .filter(Boolean)
    .sort((a, b) => a.startBeats - b.startBeats);
  const metadataTempo = Number(partition.metadata?.tempo?.bpm ?? partition.metadata?.tempo);
  const initialTempo = tempoPoints.find((point) => point.startBeats <= 1e-9)?.bpm
    ?? (Number.isFinite(metadataTempo) && metadataTempo > 0 ? metadataTempo : 80);
  const tempoAtScoreBeat = (beat) => {
    let bpm = initialTempo;
    for (const point of tempoPoints) if (point.startBeats <= beat + 1e-9) bpm = point.bpm;
    return bpm;
  };
  const playbackTempoPoints = [];
  for (const segment of segments) {
    playbackTempoPoints.push({ startBeats: segment.playFrom, bpm: tempoAtScoreBeat(segment.scoreFrom) });
    for (const point of tempoPoints) {
      if (point.startBeats > segment.scoreFrom + 1e-9 && point.startBeats < segment.scoreTo - 1e-9) {
        playbackTempoPoints.push({ ...point, startBeats: segment.playFrom + point.startBeats - segment.scoreFrom });
      }
    }
  }
  const normalizedTempoPoints = [{ startBeats: 0, bpm: initialTempo }];
  for (const point of playbackTempoPoints) {
    if (point.startBeats <= 1e-9) normalizedTempoPoints[0] = { startBeats: 0, bpm: point.bpm };
    else if (point.startBeats < playbackTotalBeats) normalizedTempoPoints.push(point);
  }
  normalizedTempoPoints.sort((a, b) => a.startBeats - b.startBeats);
  // La table est construite séquentiellement : chaque `startSeconds` dépend de
  // celui du point précédent déjà calculé. (Calculée à partir des points bruts,
  // elle donnait NaN dès deux points de tempo : le 2e passage d'un D.C. n'était
  // alors jamais planifié et les voix devenaient muettes.) Deux points sur le
  // même temps : le dernier l'emporte.
  const tempoMap = [];
  for (const point of normalizedTempoPoints) {
    const previous = tempoMap[tempoMap.length - 1];
    if (previous && Math.abs(point.startBeats - previous.startBeats) <= 1e-9) {
      previous.bpm = point.bpm;
      continue;
    }
    tempoMap.push({
      ...point,
      startSeconds: previous
        ? previous.startSeconds + (point.startBeats - previous.startBeats) * 60 / previous.bpm
        : 0,
    });
  }
  const secondsAtBeat = (beat) => {
    const target = Math.max(0, Number(beat) || 0);
    let point = tempoMap[0];
    for (const candidate of tempoMap) {
      if (candidate.startBeats <= target + 1e-9) point = candidate;
      else break;
    }
    return point.startSeconds + (target - point.startBeats) * 60 / point.bpm;
  };
  const beatAtSeconds = (seconds) => {
    const target = Math.max(0, Number(seconds) || 0);
    let point = tempoMap[0];
    for (const candidate of tempoMap) {
      if (candidate.startSeconds <= target + 1e-9) point = candidate;
      else break;
    }
    return point.startBeats + (target - point.startSeconds) * point.bpm / 60;
  };
  // Une lecture musicale peut être répétée une fois par couplet. Cette
  // répétition porte sur toute la chronologie (y compris les reprises D.C.,
  // S_x et D.S._x), sans modifier les paroles ni leur numéro de passage.
  const repetitions = Number.isSafeInteger(repeatCount) && repeatCount > 0 ? repeatCount : 1;
  const cycleSeconds = secondsAtBeat(playbackTotalBeats);
  const repeatedNotes = [];
  const repeatedSegments = [];
  const repeatedTempoMap = [];

  for (let repetition = 0; repetition < repetitions; repetition += 1) {
    const beatOffset = repetition * playbackTotalBeats;
    const secondOffset = repetition * cycleSeconds;
    for (const note of playbackNotes) {
      repeatedNotes.push({
        ...note,
        startBeats: note.startBeats + beatOffset,
        coupletPass: repetition + 1,
      });
    }
    for (const segment of segments) {
      repeatedSegments.push({
        ...segment,
        playFrom: segment.playFrom + beatOffset,
        coupletPass: repetition + 1,
      });
    }
    for (const point of tempoMap) {
      if (playbackTotalBeats > 0 && point.startBeats >= playbackTotalBeats - 1e-9) continue;
      repeatedTempoMap.push({
        ...point,
        startBeats: point.startBeats + beatOffset,
        startSeconds: point.startSeconds + secondOffset,
      });
    }
  }

  const repeatedTotalBeats = playbackTotalBeats * repetitions;
  const localPlaybackBeat = (beat) => {
    const target = Math.max(0, Number(beat) || 0);
    if (playbackTotalBeats <= 1e-9 || target >= repeatedTotalBeats - 1e-9) return playbackTotalBeats;
    return target % playbackTotalBeats;
  };
  const repeatedSecondsAtBeat = (beat) => {
    const target = Math.max(0, Number(beat) || 0);
    if (playbackTotalBeats <= 1e-9) return 0;
    const repetition = Math.min(repetitions - 1, Math.floor(target / playbackTotalBeats));
    const localBeat = Math.min(playbackTotalBeats, Math.max(0, target - repetition * playbackTotalBeats));
    return repetition * cycleSeconds + secondsAtBeat(localBeat);
  };
  const repeatedBeatAtSeconds = (seconds) => {
    const target = Math.max(0, Number(seconds) || 0);
    if (cycleSeconds <= 1e-9) return 0;
    const repetition = Math.min(repetitions - 1, Math.floor(target / cycleSeconds));
    const localSeconds = Math.min(cycleSeconds, Math.max(0, target - repetition * cycleSeconds));
    return repetition * playbackTotalBeats + beatAtSeconds(localSeconds);
  };
  const repeatedPassNumberAtPlaybackBeat = (beat) => passNumberAtPlaybackBeat(localPlaybackBeat(beat));
  const repeatedPassAtPlaybackBeat = (beat) => passAtPlaybackBeat(localPlaybackBeat(beat));
  const repeatedScoreBeatAtPlaybackBeat = (beat) => scoreBeatAtPlaybackBeat(localPlaybackBeat(beat));

  return {
    notes: repeatedNotes,
    measureStarts: measureMeta.map((meta, measureIndex) => ({
      index: partition.measures[0]?.isPickup ? measureIndex : measureIndex + 1,
      startBeats: meta.startBeats, beats: meta.beats, unitBeats: meta.unitBeats,
      unitCount: meta.unitCount, unitNumberOffset: meta.unitNumberOffset,
      isPickup: meta.isPickup, isCompensatingFinal: meta.isCompensatingFinal,
    })),
    totalBeats: repeatedTotalBeats,
    scoreTotalBeats: cursor,
    coupletCount: repetitions,
    hasDaCapo,
    hasReprise,
    daCapoBeat,
    segments: repeatedSegments,
    jumps: takenJumps,
    repriseIssues,
    passNumberAtPlaybackBeat: repeatedPassNumberAtPlaybackBeat,
    passAtPlaybackBeat: repeatedPassAtPlaybackBeat,
    scoreBeatAtPlaybackBeat: repeatedScoreBeatAtPlaybackBeat,
    referenceTone: partition.metadata?.referenceTone ?? 'C',
    initialTempo,
    tempoMap: repeatedTempoMap,
    secondsAtBeat: repeatedSecondsAtBeat,
    beatAtSeconds: repeatedBeatAtSeconds,
  };
}

function quarterLength(note) {
  const normalized = String(note ?? 'quarter').toLowerCase().replace(/[-_ ]/g, '');
  const lengths = {
    whole: 4, breve: 8, half: 2, quarter: 1,
    eighth: 0.5, quaver: 0.5, sixteenth: 0.25, semiquaver: 0.25,
    thirtysecond: 0.125,
  };
  const dotted = normalized.startsWith('dotted');
  const base = dotted ? normalized.slice(6) : normalized;
  const length = lengths[base] ?? 1;
  return dotted ? length * 1.5 : length;
}
