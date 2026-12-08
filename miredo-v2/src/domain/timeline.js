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
//   jusqu'à la fin de l'unité.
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
export function buildTimeline(partition) {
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

  // D.C. : premier passage jusqu'à la position exacte du signe, puis retour
  // au début et lecture complète. La deuxième occurrence est une copie de
  // lecture ; les données de la partition ne sont jamais dupliquées.
  const daCapo = (partition.annotations ?? []).find((item) => item.type === 'daCapo') ?? null;
  const daCapoMeasureIndex = daCapo
    ? partition.measures.findIndex((measure) => measure.id === daCapo.measureId)
    : -1;
  const daCapoMeasure = measureMeta[daCapoMeasureIndex];
  const daCapoUnitIndex = Number(daCapo?.unitIndex);
  const daCapoPosition = fractionValue(daCapo?.position ?? '0/1');
  const daCapoSourcePosition = daCapoMeasure
    ? daCapoMeasure.sourceStartUnit + daCapoUnitIndex + daCapoPosition
    : NaN;
  const daCapoBeat = daCapoMeasure
    ? daCapoMeasure.startBeats
      + (daCapoSourcePosition - daCapoMeasure.sourceStartOffset) * daCapoMeasure.unitBeats
    : null;
  const hasDaCapo = Boolean(daCapoMeasure
    && Number.isInteger(daCapoUnitIndex)
    && daCapoUnitIndex >= 0
    && daCapoUnitIndex < daCapoMeasure.unitCount
    && Number.isFinite(daCapoPosition)
    && daCapoPosition >= 0
    && daCapoPosition < 1
    && daCapoSourcePosition >= daCapoMeasure.sourceStartOffset - 1e-9
    && daCapoSourcePosition <= daCapoMeasure.sourceEndOffset + 1e-9
    && daCapoBeat >= daCapoMeasure.startBeats - 1e-9
    && daCapoBeat <= daCapoMeasure.startBeats + daCapoMeasure.beats + 1e-9);
  const playbackTotalBeats = hasDaCapo ? cursor + daCapoBeat : cursor;
  const playbackNotes = hasDaCapo
    ? [
      ...notes
        .filter((note) => note.startBeats < daCapoBeat - 1e-9)
        .map((note) => ({
          ...note,
          durationBeats: Math.min(note.durationBeats, daCapoBeat - note.startBeats),
          scoreStartBeats: note.startBeats,
          passNumber: 1,
        }))
        .filter((note) => note.durationBeats > 1e-9),
      ...notes.map((note) => ({
        ...note,
        startBeats: daCapoBeat + note.startBeats,
        scoreStartBeats: note.startBeats,
        passNumber: 2,
      })),
    ]
    : notes.map((note) => ({ ...note, scoreStartBeats: note.startBeats, passNumber: 1 }));

  const passAtPlaybackBeat = (beat) => {
    const target = Math.max(0, Number(beat) || 0);
    return hasDaCapo && target >= daCapoBeat - 1e-9 ? 2 : 1;
  };
  const scoreBeatAtPlaybackBeat = (beat) => {
    const target = Math.max(0, Number(beat) || 0);
    const sourceBeat = hasDaCapo && target >= daCapoBeat - 1e-9
      ? target - daCapoBeat
      : target;
    return Math.min(cursor, Math.max(0, sourceBeat));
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
  const playbackTempoPoints = hasDaCapo
    ? [
      ...tempoPoints.filter((point) => point.startBeats < daCapoBeat - 1e-9),
      ...tempoPoints.map((point) => ({ ...point, startBeats: daCapoBeat + point.startBeats })),
    ]
    : tempoPoints;
  const normalizedTempoPoints = [{ startBeats: 0, bpm: initialTempo }];
  for (const point of playbackTempoPoints) {
    if (point.startBeats <= 1e-9) normalizedTempoPoints[0] = { startBeats: 0, bpm: point.bpm };
    else if (point.startBeats < playbackTotalBeats) normalizedTempoPoints.push(point);
  }
  normalizedTempoPoints.sort((a, b) => a.startBeats - b.startBeats);
  const tempoMap = normalizedTempoPoints.map((point, index) => {
    const previous = normalizedTempoPoints[index - 1];
    const startSeconds = previous
      ? previous.startSeconds + (point.startBeats - previous.startBeats) * 60 / previous.bpm
      : 0;
    return { ...point, startSeconds };
  });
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
  return {
    notes: playbackNotes,
    measureStarts: measureMeta.map((meta, measureIndex) => ({
      index: partition.measures[0]?.isPickup ? measureIndex : measureIndex + 1,
      startBeats: meta.startBeats, beats: meta.beats, unitBeats: meta.unitBeats,
      unitCount: meta.unitCount, unitNumberOffset: meta.unitNumberOffset,
      isPickup: meta.isPickup, isCompensatingFinal: meta.isCompensatingFinal,
    })),
    totalBeats: playbackTotalBeats,
    scoreTotalBeats: cursor,
    hasDaCapo,
    daCapoBeat,
    passAtPlaybackBeat,
    scoreBeatAtPlaybackBeat,
    referenceTone: partition.metadata?.referenceTone ?? 'C',
    initialTempo,
    tempoMap,
    secondsAtBeat,
    beatAtSeconds,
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
