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
import { PITCHES, eventCode, normalizeReferenceTone, parsePitch } from './pitch.js';
import { defaultSeparatorForSignature, emptyMeasureNotation, sourcePitch } from './notation.js';
import { normalizeLyricLayouts } from './lyrics-layout.js';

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
    lyrics: { mode: 'under_notes', couplets: [{ id: 1, voice: 'soprano', entries: [] }], shared: null, layouts: [] },
    annotations: [],
    layout: { barline: { style: 'single', start: '|', end: '|', showBracket: true, showModulation: true, showPhraseBars: true } },
  };
  partition.measures.push(createMeasure(1, 4, 4, partition.voices));
  return partition;
}

export function createMeasure(index, numerator, denominator, voices) {
  const units = Array.from({ length: Number(numerator) }, (_, unitIndex) => ({
    index: unitIndex,
    voices: Object.fromEntries(voices.map((voice) => [voice.id, { division: 1, events: { '0/1': null } }])),
  }));
  return {
    id: crypto.randomUUID(),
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
export function setLyric(partition, selection, text, coupletId = 1, pass = 1) {
  if (!selection) return;
  let couplet = partition.lyrics.couplets.find((item) => item.id === coupletId && item.voice === selection.voiceId);
  if (!couplet) {
    couplet = { id: coupletId, voice: selection.voiceId, entries: [] };
    partition.lyrics.couplets.push(couplet);
  }
  const measure = selection.measureIndex + 1;
  const unit = selection.unitIndex + 1;
  let entry = couplet.entries.find((item) => item.measure === measure && item.unit === unit);
  if (!entry) {
    entry = { measure, unit, position: '0/1', text: '' };
    couplet.entries.push(entry);
  }
  const field = Number(pass) === 2 ? 'secondPassText' : 'text';
  entry[field] = String(text ?? '').trim();
  if (!entry.text && !entry.secondPassText) {
    couplet.entries = couplet.entries.filter((item) => item !== entry);
  }
}

export function lyricAt(partition, selection, coupletId = 1, pass = 1) {
  if (!selection) return '';
  const entry = partition.lyrics.couplets
    .find((item) => item.id === coupletId && item.voice === selection.voiceId)
    ?.entries.find((item) => item.measure === selection.measureIndex + 1 && item.unit === selection.unitIndex + 1);
  if (!entry) return '';
  if (Number(pass) === 2 && Object.hasOwn(entry, 'secondPassText')) return entry.secondPassText ?? '';
  return entry.text ?? '';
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
  const removedMeasureId = partition.measures[index]?.id;
  partition.measures.splice(index, 1);
  partition.measures.forEach((measure, i) => { measure.index = i + 1; });
  partition.annotations = partition.annotations
    .filter((item) => item.measureId !== removedMeasureId);
  // Les paroles restent rattachées à leur cellule : les cellules suivantes
  // remontent d'une mesure, sans dupliquer la musique.
  for (const couplet of partition.lyrics.couplets) {
    couplet.entries = couplet.entries
      .filter((item) => item.measure !== index + 1)
      .map((item) => item.measure > index + 1 ? { ...item, measure: item.measure - 1 } : item);
  }
}

function parsePickupPosition(value) {
  const raw = String(value ?? '').trim().replace(',', '.');
  let numerator;
  let denominator;
  if (/^\d+\s*\/\s*\d+$/.test(raw)) {
    [numerator, denominator] = raw.split('/').map((part) => Number(part.trim()));
  } else if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const decimals = raw.split('.')[1]?.length ?? 0;
    denominator = 10 ** decimals;
    numerator = Math.round(Number(raw) * denominator);
  } else return null;
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0) return null;
  const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a) || 1;
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}

export function pickupPositionValue(measure) {
  if (!measure?.isPickup) return 0;
  const parsed = parsePickupPosition(measure.pickupPosition);
  if (parsed) return parsed.numerator / parsed.denominator;
  return Math.max(0, Number(measure.signature?.numerator ?? 4) - (measure.units?.length ?? 0));
}

export function setPickup(partition, enabled, position = null) {
  const first = partition.measures[0];
  if (!first) return false;
  if (!enabled) {
    first.isPickup = false;
    delete first.pickupPosition;
    return true;
  }

  const numerator = Number(first.signature?.numerator ?? partition.metadata?.timeSignature?.numerator ?? 4);
  const fallback = first.pickupPosition ?? String(Math.max(0, numerator - 0.5));
  const parsed = parsePickupPosition(position == null || String(position).trim() === '' ? fallback : position);
  if (!parsed) return false;
  const value = parsed.numerator / parsed.denominator;
  if (!(value > 0 && value < numerator)) return false;

  first.isPickup = true;
  first.pickupPosition = `${parsed.numerator}/${parsed.denominator}`;
  return true;
}

export function setVoiceProperties(partition, voiceId, properties) {
  const voice = partition.voices.find((item) => item.id === voiceId);
  if (!voice) return;
  if (typeof properties.name === 'string' && properties.name.trim()) voice.name = properties.name.trim();
  if (Number.isInteger(Number(properties.referencePortee))) {
    voice.referencePortee = { mode: 'numeric', value: Number(properties.referencePortee) };
  }
}

export function setLyricPresentation(partition, mode) {
  const allowed = new Set(['under_notes', 'under_notes_and_below', 'all_under_and_below']);
  partition.lyrics.mode = allowed.has(mode) ? mode : 'under_notes';
}

export function setNotationDisposition(partition, disposition) {
  partition.layout ??= {};
  partition.layout.notationDisposition = disposition === 'linear' ? 'linear' : 'default';
}

export function addInformation(partition, type, measureIndex, unitIndex, value) {
  const measure = partition.measures[measureIndex];
  if (!measure || !value?.trim()) return;
  const normalizedValue = value.trim();
  const allowed = new Set(['dynamic', 'tempo', 'articulation', 'chordSymbol', 'romanDegree', 'rehearsalMark']);
  if (!allowed.has(type)) return;
  partition.annotations = partition.annotations.filter((item) =>
    !(item.category === 'information' && item.measureId === measure.id
      && Number(item.unitIndex ?? 0) === Number(unitIndex) && item.type === type));
  if (type === 'tempo') {
    const bpm = Number(normalizedValue.match(/\d+/)?.[0]);
    if (Number.isFinite(bpm) && bpm > 0) {
      partition.annotations.push({
        type: 'tempo', measureId: measure.id, unitIndex: Number(unitIndex) || 0,
        position: '0/1', scope: 'unit', value: { bpm }, interpretation: { bpm },
      });
    }
  }
  partition.annotations.push({
    type: 'information',
    category: 'information',
    family: type,
    measureId: measure.id,
    unitIndex: Number(unitIndex) || 0,
    position: '0/1',
    scope: 'unit',
    value: { type, text: normalizedValue },
  });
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

export function addModulation(partition, measureId, unitIndex, tone) {
  const normalized = normalizeReferenceTone(tone);
  const normalizedUnitIndex = Math.max(0, Number(unitIndex) || 0);
  partition.annotations = partition.annotations.filter((item) => !(item.type === 'modulation'
    && item.measureId === measureId && Number(item.unitIndex ?? 0) === normalizedUnitIndex));
  if (!normalized) return;
  // Un retour à la tonalité d'origine est un changement de tonalité légitime
  // (ex. retour après une modulation au dominant) : il reste enregistré.
  partition.annotations.push({ type: 'modulation', measureId, unitIndex: normalizedUnitIndex,
    position: '0/1', scope: normalizedUnitIndex === 0 ? 'measure' : 'unit', value: { referenceTone: normalized } });
}

export function modulationAt(partition, measureId, unitIndex = null) {
  return partition.annotations.find((item) => item.type === 'modulation'
    && item.measureId === measureId
    && (unitIndex == null || Number(item.unitIndex ?? 0) === Number(unitIndex)))?.value.referenceTone ?? null;
}

// ---- Indications de reprise : D.C., S_x (Segno) et D.S._x (Dal Segno) --------
//
// Les indications sont communes à la partition (annotations de type `daCapo`,
// `segno`, `dalSegno`), jamais répétées par voix. Chacune est ancrée à une
// mesure (`measureId`), une unité (`unitIndex`) et une sous-position
// fractionnaire de l'unité (`position`, ex. « 1/2 »).
//   { id, type, measureId, unitIndex, position, scope: 'position' }
//   segno / dalSegno : + `number` (entier positif x) ;
//   dalSegno         : + `segnoId` (relation vers le S_x de même numéro,
//                      recalculée par linkSegnos, null si aucun S_x unique).
// La relation D.S._x → S_x repose sur le numéro : c'est lui qui fait foi.
export const REPRISE_TYPES = Object.freeze(['daCapo', 'segno', 'dalSegno']);

export function isRepriseType(type) {
  return REPRISE_TYPES.includes(type);
}

export function repriseLabel(item) {
  if (item?.type === 'daCapo') return 'D.C.';
  if (item?.type === 'segno') return `S_${item.number}`;
  if (item?.type === 'dalSegno') return `D.S._${item.number}`;
  return '';
}

function nextRepriseId(partition, type) {
  const used = new Set((partition.annotations ?? []).map((item) => item.id));
  let index = 1;
  while (used.has(`${type}-${index}`)) index += 1;
  return `${type}-${index}`;
}

function isPositiveInteger(value) {
  return value != null && value !== '' && Number.isSafeInteger(Number(value)) && Number(value) >= 1;
}

// Valide et normalise une ancre (mesure, unité, sous-position).
function checkAnchor(partition, measureId, unitIndex, position) {
  const measure = partition.measures.find((item) => item.id === measureId);
  const index = Number(unitIndex);
  const match = /^(\d+)\/(\d+)$/.exec(String(position));
  if (!measure || !Number.isInteger(index) || index < 0 || index >= measure.units.length || !match) {
    return { ok: false, error: 'position-invalid' };
  }
  const numerator = Number(match[1]);
  const denominator = Number(match[2]);
  const isUnitEnd = numerator === denominator;
  if (denominator <= 0 || numerator < 0 || numerator > denominator
    || (isUnitEnd && (denominator !== 1 || index !== measure.units.length - 1))) {
    return { ok: false, error: 'position-invalid' };
  }

  // L'indication ne peut être placée dans la partie théorique masquée par la
  // levée ni après la fin raccourcie de la dernière mesure.
  const pickupMeasure = partition.measures[0];
  if (pickupMeasure?.isPickup && partition.measures.length > 1) {
    const pickupAt = pickupPositionValue(pickupMeasure);
    const pickupUnitOffset = Math.max(
      0, Number(pickupMeasure.signature?.numerator ?? 4) - (pickupMeasure.units?.length ?? 0),
    );
    const sourcePosition = (measure === pickupMeasure ? pickupUnitOffset : 0)
      + index + numerator / denominator;
    if (measure === pickupMeasure && sourcePosition < pickupAt - 1e-9) return { ok: false, error: 'position-invalid' };
    if (measure === partition.measures[partition.measures.length - 1]
      && sourcePosition > pickupAt + 1e-9) return { ok: false, error: 'position-invalid' };
  }
  return { ok: true, anchor: { measureId, unitIndex: index, position: isUnitEnd ? '1/1' : `${numerator}/${denominator}` } };
}

export function linkSegnos(partition) {
  const segnos = new Map();
  for (const item of partition.annotations ?? []) {
    if (item.type !== 'segno' || !isPositiveInteger(item.number)) continue;
    const key = Number(item.number);
    segnos.set(key, segnos.has(key) ? null : item.id);
  }
  for (const item of partition.annotations ?? []) {
    if (item.type !== 'dalSegno') continue;
    item.segnoId = isPositiveInteger(item.number) ? (segnos.get(Number(item.number)) ?? null) : null;
  }
}

/**
 * Ajoute une indication de reprise. Retourne { ok, id } ou { ok: false, error }.
 * Erreurs : type-invalid, position-invalid, number-invalid, duplicate-segno.
 * Un seul D.C. par partition : il remplace le précédent.
 */
export function addReprise(partition, { type, measureId, unitIndex, position = '0/1', number = null }) {
  if (!isRepriseType(type)) return { ok: false, error: 'type-invalid' };
  const checked = checkAnchor(partition, measureId, unitIndex, position);
  if (!checked.ok) return checked;
  const item = { id: nextRepriseId(partition, type), type, ...checked.anchor, scope: 'position' };
  if (type !== 'daCapo') {
    if (!isPositiveInteger(number)) return { ok: false, error: 'number-invalid' };
    item.number = Number(number);
    if (type === 'segno' && (partition.annotations ?? []).some((other) => other.type === 'segno' && Number(other.number) === item.number)) {
      return { ok: false, error: 'duplicate-segno' };
    }
  }
  if (type === 'daCapo') partition.annotations = (partition.annotations ?? []).filter((other) => other.type !== 'daCapo');
  partition.annotations = [...(partition.annotations ?? []), item];
  linkSegnos(partition);
  return { ok: true, id: item.id };
}

/** Modifie ou déplace une indication (mesure, unité, position, numéro). */
export function updateReprise(partition, id, patch = {}) {
  const item = (partition.annotations ?? []).find((entry) => entry.id === id && isRepriseType(entry.type));
  if (!item) return { ok: false, error: 'not-found' };
  const checked = checkAnchor(
    partition,
    patch.measureId ?? item.measureId,
    patch.unitIndex ?? item.unitIndex,
    patch.position ?? item.position,
  );
  if (!checked.ok) return checked;
  let number = item.number;
  if (item.type !== 'daCapo' && patch.number !== undefined) {
    if (!isPositiveInteger(patch.number)) return { ok: false, error: 'number-invalid' };
    number = Number(patch.number);
    if (item.type === 'segno' && partition.annotations.some((other) =>
      other !== item && other.type === 'segno' && Number(other.number) === number)) {
      return { ok: false, error: 'duplicate-segno' };
    }
  }
  Object.assign(item, checked.anchor);
  if (item.type !== 'daCapo') item.number = number;
  linkSegnos(partition);
  return { ok: true, id };
}

export function removeReprise(partition, id) {
  const before = (partition.annotations ?? []).length;
  partition.annotations = (partition.annotations ?? []).filter((item) => !(item.id === id && isRepriseType(item.type)));
  linkSegnos(partition);
  return partition.annotations.length !== before;
}

export function listReprises(partition) {
  const order = (item) => {
    const measureIndex = partition.measures.findIndex((measure) => measure.id === item.measureId);
    const [n, d] = String(item.position ?? '0/1').split('/').map(Number);
    return measureIndex * 1e6 + Number(item.unitIndex ?? 0) * 1e3 + (d ? n / d : 0);
  };
  return (partition.annotations ?? []).filter((item) => isRepriseType(item.type))
    .sort((a, b) => order(a) - order(b));
}

export function repriseById(partition, id) {
  return (partition.annotations ?? []).find((item) => item.id === id && isRepriseType(item.type)) ?? null;
}

/**
 * Place l'instruction D.C. à une position rythmique précise, dans une unité.
 * Elle est globale à la partition et provoque un seul retour au début.
 */
export function setDaCapo(partition, measureId, unitIndex, position = '0/1') {
  const checked = checkAnchor(partition, measureId, unitIndex, position);
  if (!checked.ok) return false;
  return addReprise(partition, { type: 'daCapo', ...checked.anchor }).ok;
}

export function removeDaCapo(partition) {
  const before = (partition.annotations ?? []).length;
  partition.annotations = (partition.annotations ?? []).filter((item) => item.type !== 'daCapo');
  return partition.annotations.length !== before;
}

export function daCapoAt(partition) {
  return (partition.annotations ?? []).find((item) => item.type === 'daCapo') ?? null;
}

export function measureDisplayNumber(partition, arrayIndex) {
  const hasAnacrusis = partition.measures[0]?.isPickup === true;
  return hasAnacrusis ? arrayIndex : arrayIndex + 1;
}

export function unitDisplayNumber(measure, unitIndex) {
  // Les unités conservées dans la mesure 0 sont alignées à droite sur la
  // mesure théorique complète : elles représentent sa partie finale.
  const pickupOffset = measure?.isPickup
    ? Math.max(0, Number(measure.signature?.numerator) - (measure.units?.length ?? 0))
    : 0;
  return pickupOffset + Number(unitIndex) + 1;
}

// ---- Sérialisation JSON MireDo (format de travail 0.2) --------------------

export function serialize(partition) {
  return {
    document: {
      format: 'mrd', version: '0.2',
      partition: {
        id: partition.id, title: partition.title, metadata: partition.metadata,
        voices: partition.voices,
        notation: { sourceByVoice: partition.sourceByVoice },
        measures: partition.measures.map((measure) => ({
          id: measure.id, index: measure.index, isPickup: measure.isPickup === true,
          ...(measure.isPickup ? { pickupPosition: measure.pickupPosition ?? `${Math.max(0, Number(measure.signature?.numerator ?? 4) - (measure.units?.length ?? 0))}/1` } : {}),
          signature: measure.signature,
          leadingColon: measure.leadingColon ?? false,
          syntheticLeadingColon: measure.syntheticLeadingColon ?? false,
          syntheticLeadingColonByVoice: structuredClone(measure.syntheticLeadingColonByVoice ?? {}),
          endBar: measure.endBar ?? '|',
          units: measure.units.map((unit) => ({
            index: unit.index ?? measure.units.indexOf(unit),
            separatorBefore: unit.separatorBefore,
            phraseBarBefore: unit.phraseBarBefore === true,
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
  const partitionId = source.id ?? crypto.randomUUID();
  const measures = source.measures.map((measure, measureIndex) => {
    const id = measure.id ?? `${partitionId}:measure:${measureIndex}`;
    if (measure.units?.length && measure.units[0].voices) return {
      ...measure,
      id,
      index: measureIndex + 1,
      isPickup: measure.isPickup === true,
      pickupPosition: measure.pickupPosition ?? null,
      endBar: measure.endBar ?? (measure.sectionInfo?.barline === 'double' ? '||' : measure.sectionInfo?.barline === 'final' ? 'final' : '|'),
      units: measure.units.map((unit, unitIndex) => ({ ...unit, index: unitIndex, voices: Object.fromEntries(Object.entries(unit.voices).map(([voiceId, events]) => [
        voiceId,
        {
          division: Math.max(1, ...Object.keys(events).map((key) => Number(key.split('/')[1]) || 1)),
          events: Object.fromEntries(Object.entries(events).map(([position, event]) =>
            [position, event?.code === -1 && (event.kind === 'silence' || !event.kind) ? null : normalizeEvent(event)])),
        },
      ])) })),
    };
    return legacyMeasureToUnits(measure, measureIndex, voices, id);
  });
  const layout = structuredClone(source.layout ?? { barline: { style: 'single', start: '|', end: '|', showBracket: true } });
  layout.barline ??= {};
  layout.barline.showPhraseBars ??= layout.showDoubleBarline !== false;
  layout.barline.showModulation ??= true;
  const partition = {
    id: partitionId, title: source.title ?? 'Partition importée',
    metadata: source.metadata ?? { referenceTone: 'C' },
    voices: structuredClone(voices), measures,
    sourceByVoice: structuredClone(source.notation?.sourceByVoice ?? {}),
    lyrics: normalizeLyrics(source.lyrics, voices),
    annotations: normalizeAnnotations(source.annotations, measures, json.document.version),
    layout,
  };
  if (!Object.keys(partition.sourceByVoice).length) partition.sourceByVoice = reconstructSource(partition);
  importKeyChanges(partition, source, json.document.version);
  linkSegnos(partition);
  return partition;
}

// Les changements de tonalité déclarés par le format d'échange deviennent des
// annotations de modulation v2, pour la lecture et le rendu :
// - éléments `text` de type `keyChange` (ex. valeur « Do dia Eb ») ;
// - `sectionInfo.keyChange` porté par une mesure.
// Les annotations déjà présentes restent prioritaires ; un même ton à la même
// mesure n'est pas dupliqué.
function normalizeAnnotations(sourceAnnotations, measures, version) {
  const items = Array.isArray(sourceAnnotations)
    ? sourceAnnotations
    : Object.values(sourceAnnotations ?? {}).flatMap((family) => Array.isArray(family) ? family : []);
  const used = new Set(items.map((item) => item.id).filter(Boolean));
  const mintId = (type) => {
    let index = 1;
    while (used.has(`${type}-${index}`)) index += 1;
    used.add(`${type}-${index}`);
    return `${type}-${index}`;
  };
  return items.map((item) => {
    // Migration des indications de reprise : identifiant et position par défaut
    // pour les anciens fichiers ; aucune valeur existante n'est modifiée.
    if (isRepriseType(item.type)) {
      return {
        ...item,
        id: item.id ?? mintId(item.type),
        unitIndex: Number.isInteger(Number(item.unitIndex)) ? Number(item.unitIndex) : 0,
        position: item.position ?? '0/1',
        scope: item.scope ?? 'position',
      };
    }
    if (item.type !== 'modulation') return item;
    const oldMeasure = Number(item.measure);
    const measureIndex = item.measureId
      ? measures.findIndex((measure) => measure.id === item.measureId)
      : oldMeasure - (version === '0.1' ? 1 : 0);
    const unitIndex = Number.isInteger(Number(item.unitIndex))
      ? Number(item.unitIndex)
      : Math.max(0, Number(item.unit ?? 1) - 1);
    const { measure: _measure, unit: _unit, ...rest } = item;
    return { ...rest, measureId: measures[measureIndex]?.id ?? item.measureId, unitIndex };
  });
}

function importKeyChanges(partition, source, version) {
  const declared = new Set(partition.annotations
    .filter((item) => item.type === 'modulation')
    .map((item) => `${item.measureId}:${Number(item.unitIndex ?? 0)}`));
  const additions = [];
  const textItems = Array.isArray(source.text) ? source.text
    : Array.isArray(source.annotations?.text) ? source.annotations.text : [];
  for (const item of textItems) {
    if (item?.type !== 'keyChange') continue;
    const measureIndex = item.measureId
      ? partition.measures.findIndex((measure) => measure.id === item.measureId)
      : Number(item.measure) - (version === '0.1' ? 1 : 0);
    const unitIndex = Number.isInteger(Number(item.unitIndex))
      ? Number(item.unitIndex) : Math.max(0, Number(item.unit ?? 1) - 1);
    const measureId = partition.measures[measureIndex]?.id;
    const tone = toneFromKeyChangeValue(item.value);
    const point = `${measureId}:${unitIndex}`;
    if (measureId && tone && !declared.has(point)) {
      additions.push({ measureId, measureIndex, unitIndex, tone });
      declared.add(point);
    }
  }
  for (const [measureIndex, measure] of partition.measures.entries()) {
    const tone = toneFromKeyChangeValue(measure.sectionInfo?.keyChange);
    const unitIndex = Number.isInteger(Number(measure.sectionInfo?.keyChangeUnitIndex))
      ? Number(measure.sectionInfo.keyChangeUnitIndex)
      : Math.max(0, Number(measure.sectionInfo?.keyChangeUnit ?? 1) - 1);
    const point = `${measure.id}:${unitIndex}`;
    if (tone && !declared.has(point)) {
      additions.push({ measureId: measure.id, measureIndex, unitIndex, tone });
      declared.add(point);
    }
  }
  // Ordre chronologique : les annotations de modulation suivent les mesures.
  additions.sort((a, b) => a.measureIndex - b.measureIndex || a.unitIndex - b.unitIndex);
  for (const { measureId, unitIndex, tone } of additions) {
    partition.annotations.push({ type: 'modulation', measureId, unitIndex, position: '0/1',
      scope: unitIndex === 0 ? 'measure' : 'unit', value: { referenceTone: tone } });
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
        const hasSecondPassText = Object.hasOwn(entry, 'secondPassText');
        const secondPassText = String(entry.secondPassText ?? '').trim();
        if (!Number.isFinite(measure) || !Number.isFinite(unit) || (!text && !hasSecondPassText)) continue;
        const key = `${measure}:${unit}`;
        if (merged.has(key)) {
          if (text) merged.get(key).texts.push(text);
          if (hasSecondPassText && secondPassText) merged.get(key).secondPassTexts.push(secondPassText);
          merged.get(key).hasSecondPassText ||= hasSecondPassText;
        } else {
          merged.set(key, {
            measure, unit, order: fractionValue(entry.position ?? '0/1'),
            texts: text ? [text] : [], secondPassTexts: secondPassText ? [secondPassText] : [],
            hasSecondPassText,
          });
        }
      }
      const entries = [...merged.values()]
        .sort((a, b) => (a.measure - b.measure) || (a.unit - b.unit) || (a.order - b.order))
        .map((item) => ({
          measure: item.measure, unit: item.unit, position: '0/1',
          text: item.texts.join(' '),
          ...(item.hasSecondPassText ? { secondPassText: item.secondPassTexts.join(' ') } : {}),
        }));
      return { ...couplet, entries };
    }),
    shared: source?.shared ?? null,
    // Disposition des paroles par passage : communes, propres à certaines voix
    // ou propres à toutes (voir lyrics-layout.js).
    layouts: normalizeLyricLayouts(source?.layouts, voices),
  };
}

function legacyMeasureToUnits(measure, measureIndex, voices, id) {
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
    return { index: unitIndex, voices: unitVoices };
  });
  const sectionBarline = measure.sectionInfo?.barline;
  const endBar = measure.endBar ?? (sectionBarline === 'double' ? '||' : sectionBarline === 'final' ? 'final' : '|');
  return {
    ...measure,
    id,
    index: measureIndex + 1,
    isPickup: measure.isPickup === true,
    pickupPosition: measure.pickupPosition ?? null,
    units,
    endBar,
  };
}

function normalizeEvent(event) {
  if (!event || typeof event !== 'object') return event;
  const kind = event.kind ?? (event.code === -1 ? 'silence' : event.code === -2 ? 'prolongation' : 'note');
  if (kind === 'note' && event.label) {
    const legacyTransition = /^\([^)]*\)([drmfslt](?:i|a|e|o)?(?:_?\d+|'+)?)$/.exec(String(event.label));
    const writtenLabel = legacyTransition?.[1] ?? event.label;
    const parsedPitch = parsePitch(writtenLabel);
    const label = parsedPitch?.label ?? writtenLabel;
    const variant = event.variant && typeof event.variant === 'object'
      ? Object.fromEntries(Object.entries(event.variant).filter(([key]) => key !== 'transition')) : event.variant;
    const normalized = { ...event, kind, label };
    // Certains fichiers anciens gardaient l’octave dans label (ex. « s_1 »).
    // La séparer permet au rendu d’afficher le chiffre en indice typographique.
    if (parsedPitch && parsedPitch.octave !== 0) normalized.octave = parsedPitch.octave;
    if (variant && Object.keys(variant).length) normalized.variant = variant;
    else delete normalized.variant;
    delete normalized.transition;
    return normalized;
  }
  if (kind !== 'note') return { ...event, kind };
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
