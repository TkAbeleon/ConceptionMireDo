import { PITCHES, eventCode } from './pitch.js';
import { defaultSeparatorForSignature, emptyMeasureNotation, sourcePitch } from './notation.js';

export const DEFAULT_VOICES = [
  { id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } },
  { id: 'alto', name: 'Alto', referencePortee: { mode: 'numeric', value: 0 } },
  { id: 'tenor', name: 'Ténor', referencePortee: { mode: 'numeric', value: -1 } },
  { id: 'bass', name: 'Basse', referencePortee: { mode: 'numeric', value: -1 } },
];

export function createPartition() {
  const voices = structuredClone(DEFAULT_VOICES);
  const partition = {
    id: crypto.randomUUID(), title: 'Nouvelle partition',
    metadata: { referenceTone: 'C', timeSignature: { numerator: 4, denominator: 4 } }, voices,
    sourceByVoice: Object.fromEntries(voices.map((voice) => [voice.id, '|d:d!d:d|'])),
    measures: [], lyrics: { mode: 'under_notes', couplets: [{ id: 1, voice: 'soprano', entries: [] }] },
    annotations: [], layout: { barline: { style: 'single', start: '|', end: '|', showBracket: true } },
  };
  partition.measures.push(createMeasure(1, 4, 4, partition.voices));
  return partition;
}

export function createMeasure(index, numerator, denominator, voices) {
  const units = Array.from({ length: Number(numerator) }, (_, unitIndex) => ({
    index: unitIndex + 1,
    voices: Object.fromEntries(voices.map((voice) => [voice.id, { division: 1, events: { '0/1': null } }])),
  }));
  return { index, signature: { numerator: Number(numerator), denominator: Number(denominator), display: `${numerator}/${denominator}` }, units };
}

export function setDivision(partition, measureIndex, unitIndex, voiceId, division) {
  const voiceData = partition.measures[measureIndex].units[unitIndex].voices[voiceId];
  const next = Math.max(1, Math.min(128, Math.floor(Number(division)) || 1));
  const old = voiceData.events;
  const events = {};
  for (let position = 0; position < next; position += 1) {
    const key = `${position}/${next}`;
    const sourcePosition = position * voiceData.division / next;
    events[key] = Number.isInteger(sourcePosition) ? old[`${sourcePosition}/${voiceData.division}`] ?? null : null;
  }
  voiceData.division = next;
  voiceData.events = events;
}

export function setEvent(partition, measureIndex, unitIndex, voiceId, position, draft) {
  const eventMap = partition.measures[measureIndex].units[unitIndex].voices[voiceId].events;
  const existing = eventMap[position];
  if (draft.kind === 'clear') eventMap[position] = null;
  else if (draft.kind === 'rest') eventMap[position] = { code: -1, kind: 'silence' };
  else if (draft.kind === 'tie') eventMap[position] = { code: -2, kind: 'prolongation' };
  else {
    eventMap[position] = {
      code: eventCode(draft.label, draft.octave), kind: 'note', label: draft.label,
      octave: Number(draft.octave) || 0, melisma: existing?.melisma ?? null,
    };
  }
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

export function setLyric(partition, selection, text, coupletId = 1) {
  if (!selection) return;
  let couplet = partition.lyrics.couplets.find((item) => item.id === coupletId && item.voice === selection.voiceId);
  if (!couplet) {
    couplet = { id: coupletId, voice: selection.voiceId, entries: [] };
    partition.lyrics.couplets.push(couplet);
  }
  couplet.entries = couplet.entries.filter((entry) => !(entry.measure === selection.measureIndex + 1 && entry.unit === selection.unitIndex + 1 && entry.position === selection.position));
  if (text.trim()) couplet.entries.push({ measure: selection.measureIndex + 1, unit: selection.unitIndex + 1, position: selection.position, text: text.trim() });
}

export function lyricAt(partition, selection, coupletId = 1) {
  if (!selection) return '';
  const entry = partition.lyrics.couplets.find((item) => item.id === coupletId && item.voice === selection.voiceId)?.entries.find((item) => item.measure === selection.measureIndex + 1 && item.unit === selection.unitIndex + 1 && item.position === selection.position);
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
  partition.annotations = partition.annotations.filter((item) => item.measure !== index + 1).map((item) => item.measure > index + 1 ? { ...item, measure: item.measure - 1 } : item);
  for (const couplet of partition.lyrics.couplets) couplet.entries = couplet.entries.filter((item) => item.measure !== index + 1).map((item) => item.measure > index + 1 ? { ...item, measure: item.measure - 1 } : item);
}

export function addVoice(partition) {
  const number = partition.voices.length + 1;
  const voice = { id: `voice-${crypto.randomUUID().slice(0, 8)}`, name: `Voix ${number}`, referencePortee: { mode: 'numeric', value: 0 } };
  partition.voices.push(voice);
  partition.sourceByVoice[voice.id] = partition.measures.map((measure) => emptyMeasureNotation(measure.signature ?? { numerator: 4, denominator: 4 }, measure.endBar ?? '|')).join('');
  for (const measure of partition.measures) {
    measure.syntheticLeadingColonByVoice ??= {};
    measure.syntheticLeadingColonByVoice[voice.id] = true;
    for (const unit of measure.units) {
      unit.voices[voice.id] = { division: 1, events: { '0/1': null } };
    }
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
  const hasEvents = measure?.units.some((unit) => Object.values(unit.voices).some((voice) => Object.values(voice.events).some(Boolean)));
  const hasLyrics = partition.lyrics.couplets.some((couplet) => couplet.entries.some((entry) => entry.measure === measureIndex + 1));
  return Boolean(hasEvents || hasLyrics);
}

export function addModulation(partition, measure, tone) {
  partition.annotations = partition.annotations.filter((item) => !(item.type === 'modulation' && item.measure === measure));
  if (tone !== partition.metadata.referenceTone) partition.annotations.push({ type: 'modulation', measure, position: '0/1', scope: 'measure', value: { referenceTone: tone } });
}

export function modulationAt(partition, measure) {
  return partition.annotations.find((item) => item.type === 'modulation' && item.measure === measure)?.value.referenceTone ?? null;
}

export function serialize(partition) {
  return {
    document: {
      format: 'mrd', version: '0.1', partition: {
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
              return [voiceId, Object.fromEntries(Object.entries(events).map(([position, event]) => [position, event ? structuredClone(event) : { code: -1, kind: 'silence' }]))];
            })),
          })),
        })),
        lyrics: structuredClone(partition.lyrics), annotations: structuredClone(partition.annotations), layout: structuredClone(partition.layout),
      },
    },
  };
}

export function hydrate(json) {
  const source = json?.document?.partition;
  if (json?.document?.format !== 'mrd' || !source || !Array.isArray(source.measures)) throw new Error('Ce fichier ne contient pas une partition MireDo valide.');
  const voices = source.voices ?? source.measures[0]?.voices?.map(({ id, name, referencePortee }) => ({ id, name, referencePortee })) ?? DEFAULT_VOICES;
  const measures = source.measures.map((measure, measureIndex) => {
    if (measure.units?.length && measure.units[0].voices) return {
      ...measure, units: measure.units.map((unit) => ({ ...unit, voices: Object.fromEntries(Object.entries(unit.voices).map(([voiceId, events]) => [
        voiceId,
        {
          division: Math.max(1, ...Object.keys(events).map((key) => Number(key.split('/')[1]) || 1)),
          events: Object.fromEntries(Object.entries(events).map(([position, event]) => [position, event?.code === -1 && (event.kind === 'silence' || !event.kind) ? null : normalizeEvent(event)])),
        },
      ])) })),
    };
    // Compatibility with the earlier array-based object example in the design notes.
    return legacyMeasureToUnits(measure, measureIndex, voices);
  });
  const partition = {
    id: source.id ?? crypto.randomUUID(), title: source.title ?? 'Partition importée', metadata: source.metadata ?? { referenceTone: 'C' },
    voices: structuredClone(voices), measures,
    sourceByVoice: structuredClone(source.notation?.sourceByVoice ?? {}),
    lyrics: { mode: source.lyrics?.mode ?? 'under_notes', couplets: Array.isArray(source.lyrics?.couplets) ? source.lyrics.couplets : [{ id: 1, voice: voices[0]?.id, entries: [] }], shared: source.lyrics?.shared ?? null },
    annotations: Array.isArray(source.annotations) ? source.annotations : [], layout: source.layout ?? { barline: { style: 'single', start: '|', end: '|', showBracket: true } },
  };
  if (!Object.keys(partition.sourceByVoice).length) partition.sourceByVoice = reconstructSource(partition);
  return partition;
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
    const separators = units.map((_, index) => index > 0 ? (measure.units[index].separatorBefore ?? defaultSeparatorForSignature(measure.signature ?? { numerator: units.length, denominator: 4 }, index)) : '').join('');
    return `|${units.map((unit, index) => `${separators[index]}${unit}`).join('')}|`;
  }).join('')]));
}

function fractionValue(value) {
  const [numerator, denominator = '1'] = String(value).split('/');
  return Number(numerator) / Number(denominator);
}

