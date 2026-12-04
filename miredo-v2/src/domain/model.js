// Modèle de partition MireDo v2.
//
// Règle des paroles appliquée (documents du dépôt) :
// - « Les paroles restent organisées au niveau des unités musicales »
//   (05 - Organisation temporelle, §8.4 ; 06 - Voix et portées, §7.5) ;
// - sur la partition, le texte de chaque paroles est aligné dans la cellule
//   de son unité : une entrée par mesure + unité, `position: "0/1"` ;
// - les entrées sérialisées suivent l'exemple réel du dépôt
//   (07 - Exemple de rendu JSON / partition-446.json) :
//   { "measure": 1, "unit": 1, "position": "0/1", "text": "A-" } ;
// - les anciens brouillons portant une sous-position (ex. "1/2") sont
//   fusionnés, à l'ouverture, dans la cellule de leur unité ;
// - les couplets sont identifiés séparément ; les paroles peuvent être
//   propres à une voix ; la musique n'est jamais dupliquée pour les textes.
import { PITCHES, eventCode, normalizeReferenceTone } from './pitch.js';
import { defaultSeparatorForSignature, emptyMeasureNotation, sourcePitch } from './notation.js';

export const DEFAULT_VOICES = Object.freeze([
  { id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } },
  { id: 'alto', name: 'Alto', referencePortee: { mode: 'numeric', value: 0 } },
  { id: 'tenor', name: 'Ténor', referencePortee: { mode: 'numeric', value: -1 } },
  { id: 'bass', name: 'Basse', referencePortee: { mode: 'numeric', value: -1 } },
]);

export function createPartition() {
  const voices = structuredClone(DEFAULT_VOICES);
  const partition = {
    id: crypto.randomUUID(), title: 'Nouvelle partition',
    metadata: { referenceTone: 'C', timeSignature: { numerator: 4, denominator: 4 } }, voices,
    sourceByVoice: Object.fromEntries(voices.map((voice) => [voice.id, '|d:d!d:d|'])),
    measures: [],
    lyrics: { mode: 'under_notes', couplets: [{ id: 1, voice: 'soprano', entries: [] }], shared: null },
    annotations: [],
    layout: { barline: { style: 'single', start: '|', end: '|', showBracket: true } },
  };
  partition.measures.push(createMeasure(1, 4, 4, partition.voices));
  return partition;
}

export function createMeasure(index, numerator, denominator, voices) {
  const units = Array.from({ length: Number(numerator) }, (_, unitIndex) => ({
    index: unitIndex + 1,
    voices: Object.fromEntries(voices.map((voice) => [voice.id, { division: 1, events: { '0/1': null } }])),
  }));
  return {
    index,
    signature: { numerator: Number(numerator), denominator: Number(denominator), display: `${numerator}/${denominator}` },
    units,
  };
}

export function setDivision(partition, measureIndex, unitIndex, voiceId, division) {
  const voiceData = partition.measures[measureIndex]?.units[unitIndex]?.voices[voiceId];
  if (!voiceData) return;
  const next = Math.max(1, Math.min(128, Math.floor(Number(division)) || 1));
  const old = voiceData.events;
  const events = {};
  for (let position = 0; position < next; position += 1) {
    const key = `${position}/${next}`;
    const mapped = position * voiceData.division / next;
    events[key] = Number.isInteger(mapped) ? old[`${mapped}/${voiceData.division}`] ?? null : null;
  }
  voiceData.division = next;
  voiceData.events = events;
}

export function setEvent(partition, measureIndex, unitIndex, voiceId, position, draft) {
  const eventMap = partition.measures[measureIndex]?.units[unitIndex]?.voices[voiceId]?.events;
  if (!eventMap) return;
  const existing = eventMap[position];
  if (draft.kind === 'clear') eventMap[position] = null;
  else if (draft.kind === 'rest') eventMap[position] = { code: -1, kind: 'silence' };
  else if (draft.kind === 'tie') eventMap[position] = { code: -2, kind: 'prolongation' };
  else eventMap[position] = {
    code: eventCode(draft.label, draft.octave), kind: 'note', label: draft.label,
    octave: Number(draft.octave) || 0, melisma: existing?.melisma ?? null,
  };
}

export function eventAt(partition, selection) {
  if (!selection) return null;
  return partition.measures[selection.measureIndex]?.units[selection.unitIndex]?.voices[selection.voiceId]?.events[selection.position] ?? null;
}

export function setMelisma(partition, selection, enabled) {
  const event = eventAt(partition, selection);
  if (event?.kind !== 'note') return;
  event.melisma = enabled ? { start: false, continue: true } : null;
}

// ---- Paroles : texte aligné dans la cellule de chaque unité ----------------

// Le texte est rattaché à la cellule (mesure + unité) de la sélection,
// quel que soit le sous-emplacement sélectionné à l'intérieur de l'unité.
export function setLyric(partition, selection, text, coupletId = 1) {
  if (!selection) return;
  let couplet = partition.lyrics.couplets.find((item) => item.id === coupletId && item.voice === selection.voiceId);
  if (!couplet) {
    couplet = { id: coupletId, voice: selection.voiceId, entries: [] };
    partition.lyrics.couplets.push(couplet);
  }
  couplet.entries = couplet.entries.filter((entry) =>
    !(entry.measure === selection.measureIndex + 1 && entry.unit === selection.unitIndex + 1));
  if (text.trim()) {
    couplet.entries.push({ measure: selection.measureIndex + 1, unit: selection.unitIndex + 1, position: '0/1', text: text.trim() });
  }
}

export function lyricAt(partition, selection, coupletId = 1) {
  if (!selection) return '';
  const entry = partition.lyrics.couplets
    .find((item) => item.id === coupletId && item.voice === selection.voiceId)
    ?.entries.find((item) => item.measure === selection.measureIndex + 1 && item.unit === selection.unitIndex + 1);
  return entry?.text ?? '';
}

export function addCouplet(partition) {
  const id = Math.max(0, ...partition.lyrics.couplets.map((item) => Number(item.id) || 0)) + 1;
  for (const voice of partition.voices) partition.lyrics.couplets.push({ id, voice: voice.id, entries: [] });
  return id;
}

export function removeCouplet(partition, id) {
  if (new Set(partition.lyrics.couplets.map((item) => item.id)).size <= 1) return false;
  partition.lyrics.couplets = partition.lyrics.couplets.filter((item) => item.id !== id);
  return true;
}

export function addMeasure(partition, numerator, denominator) {
  partition.measures.push(createMeasure(partition.measures.length + 1, numerator, denominator, partition.voices));
}

export function removeMeasure(partition, index) {
  if (partition.measures.length <= 1) return;
  partition.measures.splice(index, 1);
  partition.measures.forEach((measure, i) => { measure.index = i + 1; });
  partition.annotations = partition.annotations
    .filter((item) => item.measure !== index + 1)
    .map((item) => item.measure > index + 1 ? { ...item, measure: item.measure - 1 } : item);
  // Les paroles restent rattachées à leur cellule : les cellules suivantes
  // remontent d'une mesure, sans dupliquer la musique.
  for (const couplet of partition.lyrics.couplets) {
    couplet.entries = couplet.entries
      .filter((item) => item.measure !== index + 1)
      .map((item) => item.measure > index + 1 ? { ...item, measure: item.measure - 1 } : item);
  }
}

export function addVoice(partition) {
  const number = partition.voices.length + 1;
  const voice = { id: `voice-${crypto.randomUUID().slice(0, 8)}`, name: `Voix ${number}`, referencePortee: { mode: 'numeric', value: 0 } };
  partition.voices.push(voice);
  partition.sourceByVoice[voice.id] = partition.measures
    .map((measure) => emptyMeasureNotation(measure.signature ?? { numerator: 4, denominator: 4 }, measure.endBar ?? '|'))
    .join('');
  for (const measure of partition.measures) {
    measure.syntheticLeadingColonByVoice ??= {};
    measure.syntheticLeadingColonByVoice[voice.id] = true;
    for (const unit of measure.units) unit.voices[voice.id] = { division: 1, events: { '0/1': null } };
  }
}

export function removeVoice(partition, voiceId) {
  if (partition.voices.length <= 1) return;
  partition.voices = partition.voices.filter((voice) => voice.id !== voiceId);
  delete partition.sourceByVoice[voiceId];
  for (const measure of partition.measures) for (const unit of measure.units) delete unit.voices[voiceId];
  partition.lyrics.couplets = partition.lyrics.couplets.filter((couplet) => couplet.voice !== voiceId);
}

export function hasMeasureContent(partition, measureIndex) {
  const measure = partition.measures[measureIndex];
  const hasEvents = measure?.units.some((unit) =>
    Object.values(unit.voices).some((voice) => Object.values(voice.events).some(Boolean)));
  const hasLyrics = partition.lyrics.couplets.some((couplet) =>
    couplet.entries.some((entry) => entry.measure === measureIndex + 1));
  return Boolean(hasEvents || hasLyrics);
}

export function addModulation(partition, measure, tone) {
  const normalized = normalizeReferenceTone(tone);
  partition.annotations = partition.annotations.filter((item) => !(item.type === 'modulation' && item.measure === measure));
  if (!normalized) return;
  // Un retour à la tonalité d'origine est un changement de tonalité légitime
  // (ex. retour après une modulation au dominant) : il reste enregistré.
  partition.annotations.push({ type: 'modulation', measure, position: '0/1', scope: 'measure', value: { referenceTone: normalized } });
}

export function modulationAt(partition, measure) {
  return partition.annotations.find((item) => item.type === 'modulation' && item.measure === measure)?.value.referenceTone ?? null;
}

// ---- Sérialisation JSON MireDo (format de travail 0.1) --------------------

export function serialize(partition) {
  return {
    document: {
      format: 'mrd', version: '0.1',
      partition: {
        id: partition.id, title: partition.title, metadata: partition.metadata,
        voices: partition.voices,
        notation: { sourceByVoice: partition.sourceByVoice },
        measures: partition.measures.map((measure) => ({
          index: measure.index, signature: measure.signature,
          leadingColon: measure.leadingColon ?? false,
          syntheticLeadingColon: measure.syntheticLeadingColon ?? false,
          syntheticLeadingColonByVoice: structuredClone(measure.syntheticLeadingColonByVoice ?? {}),
          endBar: measure.endBar ?? '|',
          units: measure.units.map((unit) => ({
            index: unit.index,
            separatorBefore: unit.separatorBefore,
            voices: Object.fromEntries(Object.entries(unit.voices).map(([voiceId, voice]) => {
              const events = voice.events ?? voice;
              return [voiceId, Object.fromEntries(Object.entries(events).map(([position, event]) =>
                [position, event ? structuredClone(event) : { code: -1, kind: 'silence' }]))];
            })),
          })),
        })),
        lyrics: structuredClone(partition.lyrics),
        annotations: structuredClone(partition.annotations),
        layout: structuredClone(partition.layout),
      },
    },
  };
}

export function hydrate(json) {
  const source = json?.document?.partition;
  if (json?.document?.format !== 'mrd' || !source || !Array.isArray(source.measures)) {
    throw new Error('Ce fichier ne contient pas une partition MireDo valide.');
  }
  const voices = source.voices ?? DEFAULT_VOICES;
  const measures = source.measures.map((measure, measureIndex) => {
    if (measure.units?.length && measure.units[0].voices) return {
      ...measure,
      units: measure.units.map((unit) => ({ ...unit, voices: Object.fromEntries(Object.entries(unit.voices).map(([voiceId, events]) => [
        voiceId,
        {
          division: Math.max(1, ...Object.keys(events).map((key) => Number(key.split('/')[1]) || 1)),
          events: Object.fromEntries(Object.entries(events).map(([position, event]) =>
            [position, event?.code === -1 && (event.kind === 'silence' || !event.kind) ? null : normalizeEvent(event)])),
        },
      ])) })),
    };
    return legacyMeasureToUnits(measure, measureIndex, voices);
  });
  const partition = {
    id: source.id ?? crypto.randomUUID(), title: source.title ?? 'Partition importée',
    metadata: source.metadata ?? { referenceTone: 'C' },
    voices: structuredClone(voices), measures,
    sourceByVoice: structuredClone(source.notation?.sourceByVoice ?? {}),
    lyrics: normalizeLyrics(source.lyrics, voices),
    annotations: Array.isArray(source.annotations) ? source.annotations : [],
    layout: source.layout ?? { barline: { style: 'single', start: '|', end: '|', showBracket: true } },
  };
  if (!Object.keys(partition.sourceByVoice).length) partition.sourceByVoice = reconstructSource(partition);
  importKeyChanges(partition, source);
  return partition;
}

// Les changements de tonalité déclarés par le format d'échange deviennent des
// annotations de modulation v2, pour la lecture et le rendu :
// - éléments `text` de type `keyChange` (ex. valeur « Do dia Eb ») ;
// - `sectionInfo.keyChange` porté par une mesure.
// Les annotations déjà présentes restent prioritaires ; un même ton à la même
// mesure n'est pas dupliqué.
function importKeyChanges(partition, source) {
  const declared = new Set(partition.annotations
    .filter((item) => item.type === 'modulation')
    .map((item) => Number(item.measure)));
  const additions = [];
  for (const item of Array.isArray(source.text) ? source.text : []) {
    if (item?.type !== 'keyChange') continue;
    const measure = Number(item.measure);
    const tone = toneFromKeyChangeValue(item.value);
    if (Number.isInteger(measure) && measure >= 1 && tone && !declared.has(measure)) {
      additions.push({ measure, tone });
      declared.add(measure);
    }
  }
  for (const measure of partition.measures) {
    const tone = toneFromKeyChangeValue(measure.sectionInfo?.keyChange);
    if (tone && !declared.has(Number(measure.index))) {
      additions.push({ measure: Number(measure.index), tone });
      declared.add(Number(measure.index));
    }
  }
  // Ordre chronologique : les annotations de modulation suivent les mesures.
  additions.sort((a, b) => a.measure - b.measure);
  for (const { measure, tone } of additions) {
    partition.annotations.push({ type: 'modulation', measure, position: '0/1', scope: 'measure', value: { referenceTone: tone } });
  }
}

// La valeur déclarée peut être une référence simple (« Eb ») ou une formule
// locale (« Do dia Eb ») : la référence est le dernier mot reconnu.
function toneFromKeyChangeValue(value) {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
  for (let index = words.length - 1; index >= 0; index -= 1) {
    const tone = normalizeReferenceTone(words[index]);
    if (tone) return tone;
  }
  return null;
}

// Règle des paroles à l'ouverture : une entrée par cellule (mesure + unité,
// position "0/1"). Les anciennes entrées par sous-position du même emplacement
// sont fusionnées dans la cellule de leur unité, dans l'ordre chronologique.
function normalizeLyrics(source, voices) {
  const couplets = Array.isArray(source?.couplets) && source.couplets.length
    ? source.couplets
    : [{ id: 1, voice: voices[0]?.id ?? 'soprano', entries: [] }];
  return {
    mode: source?.mode ?? 'under_notes',
    couplets: couplets.map((couplet) => {
      const merged = new Map();
      for (const entry of Array.isArray(couplet.entries) ? couplet.entries : []) {
        if (!entry || typeof entry !== 'object') continue;
        const measure = Number(entry.measure);
        const unit = Number(entry.unit);
        const text = String(entry.text ?? '').trim();
        if (!Number.isFinite(measure) || !Number.isFinite(unit) || !text) continue;
        const key = `${measure}:${unit}`;
        if (merged.has(key)) merged.get(key).texts.push(text);
        else merged.set(key, { measure, unit, order: fractionValue(entry.position ?? '0/1'), texts: [text] });
      }
      const entries = [...merged.values()]
        .sort((a, b) => (a.measure - b.measure) || (a.unit - b.unit) || (a.order - b.order))
        .map((item) => ({ measure: item.measure, unit: item.unit, position: '0/1', text: item.texts.join(' ') }));
      return { ...couplet, entries };
    }),
    shared: source?.shared ?? null,
  };
}

function legacyMeasureToUnits(measure, measureIndex, voices) {
  const count = Math.max(1, ...((measure.voices ?? []).map((voice) => voice.units?.length ?? 0)));
  const units = Array.from({ length: count }, (_, unitIndex) => {
    const unitVoices = {};
    for (const voice of (measure.voices ?? voices)) {
      const legacyUnit = voice.units?.[unitIndex];
      const events = {};
      for (const subunit of legacyUnit?.subunits ?? []) events[subunit.position] = normalizeEvent(subunit.event);
      if (!Object.keys(events).length && legacyUnit?.event) events['0/1'] = normalizeEvent(legacyUnit.event);
      const division = Math.max(1, ...Object.keys(events).map((key) => Number(key.split('/')[1]) || 1));
      unitVoices[voice.id] = { division, events };
    }
    return { index: unitIndex + 1, voices: unitVoices };
  });
  return { ...measure, index: measure.index ?? measureIndex + 1, units };
}

function normalizeEvent(event) {
  if (!event || typeof event !== 'object') return event;
  const kind = event.kind ?? (event.code === -1 ? 'silence' : event.code === -2 ? 'prolongation' : 'note');
  if (kind !== 'note' || event.label) return { ...event, kind };
  const chromatic = event.code < 0 ? event.code + 2 : event.code;
  const octave = Math.floor(chromatic / 12);
  const pitchIndex = ((chromatic % 12) + 12) % 12;
  return { ...event, kind, label: PITCHES[pitchIndex]?.label ?? 'd', octave };
}

function reconstructSource(partition) {
  return Object.fromEntries(partition.voices.map((voice) => [voice.id, partition.measures.map((measure) => {
    const units = measure.units.map((unit) => {
      const data = unit.voices[voice.id] ?? {};
      const events = data.events ?? data;
      return Object.entries(events)
        .sort(([a], [b]) => fractionValue(a) - fractionValue(b))
        .map(([, event]) => {
          if (!event || event.code === -1 || event.kind === 'silence') return '';
          if (event.code === -2 || event.kind === 'prolongation') return '-';
          return event.written ?? sourcePitch(event);
        })
        .join('.');
    });
    const separators = units.map((_, index) =>
      index > 0 ? (measure.units[index].separatorBefore ?? defaultSeparatorForSignature(measure.signature ?? { numerator: units.length, denominator: 4 }, index)) : '');
    return `|${units.map((unit, index) => `${separators[index]}${unit}`).join('')}|`;
  }).join('')]));
}

function fractionValue(value) {
  const [numerator, denominator = '1'] = String(value).split('/');
  return Number(numerator) / Number(denominator);
}
