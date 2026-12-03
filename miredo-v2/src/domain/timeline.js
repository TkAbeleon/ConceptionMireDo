// Chronologie audible de la partition (MireDo v2).
//
// Règles du dépôt appliquées :
// - les hauteurs vivent sur l'axe chromatique entier ℤ ; la valeur 0 est la
//   référence tonale déclarée ; pour la lecture, la valeur 0 est placée sur
//   MIDI 60 (do médium) — choix de lecture provisoire, le rendu d'octave
//   reste « à préciser » côté conception ;
// - les changements de référence (annotations de modulation) s'appliquent à
//   partir du début de la mesure choisie, comme dans le rendu écrit ;
// - les durées sont des fractions exactes rapportées à l'unité native ; en
//   noires, une unité native vaut 4/dénominateur de la signature (4/4 → 1
//   noire, 6/8 → 1/2 noire) ; le tempo est exprimé en noires par minute ;
// - une prolongation étend la note précédente de la même voix, y compris à
//   travers `:`, `!` et les barres de mesure ; un silence interrompt la
//   chaîne ; une prolongation orpheline est ignorée à la lecture ;
// - la durée d'un événement va de sa position à la position suivante, ou
//   jusqu'à la fin de l'unité.
import { REFERENCES } from './pitch.js';

const REFERENCE_OFFSETS = new Map(REFERENCES.map((tone, index) => [tone, index]));

export function referenceOffset(tone) {
  return REFERENCE_OFFSETS.get(tone) ?? 0;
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

// Construit { notes, measureStarts, totalBeats, referenceTone } :
// - notes : segments triés par début { voiceId, measureIndex, unitIndex,
//   position, midi, label, octave, startBeats, durationBeats } ;
// - measureStarts : début et durée de chaque mesure, en noires.
export function buildTimeline(partition) {
  const modulations = (partition.annotations ?? [])
    .filter((item) => item.type === 'modulation' && Number(item.measure) >= 1)
    .sort((a, b) => a.measure - b.measure);

  let currentTone = partition.metadata?.referenceTone ?? 'C';
  const measureMeta = partition.measures.map((measure, measureIndex) => {
    const modulation = modulations.find((item) => item.measure === measure.index);
    if (modulation?.value?.referenceTone) currentTone = String(modulation.value.referenceTone);
    const unitBeats = 4 / (Number(measure.signature?.denominator) || 4);
    const units = Math.max(1, measure.units.length);
    return { offset: referenceOffset(currentTone), unitBeats, unitCount: units, startBeats: 0, beats: units * unitBeats, measureIndex };
  });
  let cursor = 0;
  for (const meta of measureMeta) {
    meta.startBeats = cursor;
    cursor += meta.beats;
  }

  const notes = [];
  for (const voice of partition.voices) {
    let lastNote = null;
    partition.measures.forEach((measure, measureIndex) => {
      const meta = measureMeta[measureIndex];
      measure.units.forEach((unit, unitIndex) => {
        const ordered = Object.entries(unit.voices?.[voice.id]?.events ?? {})
          .map(([position, event]) => ({ position, start: fractionValue(position), event }))
          .sort((a, b) => a.start - b.start);
        ordered.forEach((slot, slotIndex) => {
          const nextStart = ordered[slotIndex + 1]?.start ?? 1;
          const durationBeats = Math.max(0, nextStart - slot.start) * meta.unitBeats;
          const startBeats = meta.startBeats + (unitIndex + slot.start) * meta.unitBeats;
          const kind = !slot.event || slot.event.kind === 'silence' || slot.event.code === -1 ? 'silence'
            : slot.event.kind === 'prolongation' || slot.event.code === -2 ? 'prolongation'
              : 'note';
          if (kind === 'note') {
            lastNote = {
              voiceId: voice.id, measureIndex, unitIndex, position: slot.position,
              midi: 60 + meta.offset + Number(slot.event.code),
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
  return {
    notes,
    measureStarts: measureMeta.map((meta, measureIndex) => ({
      index: partition.measures[measureIndex].index ?? measureIndex + 1,
      startBeats: meta.startBeats, beats: meta.beats, unitBeats: meta.unitBeats, unitCount: meta.unitCount,
    })),
    totalBeats: cursor,
    referenceTone: partition.metadata?.referenceTone ?? 'C',
  };
}
