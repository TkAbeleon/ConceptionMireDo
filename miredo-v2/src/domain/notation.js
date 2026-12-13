// Lecture de la source Tonic Sol-fa (MireDo v2).
//
// Règles du dépôt appliquées (02 - Notation Tonic Sol-fa / 05 - Rythme et durée) :
// - `:` sépare les unités natives ; `!` marque les regroupements documentés
//   (petite barre) ; `|` termine une mesure ; `||` est une double barre ;
// - `.` divise l'unité en deux moitiés égales, `,` subdivise une moitié déjà
//   créée par le point ; sans `.` ni `,`, les notes et prolongations se
//   partagent l'unité également ;
// - `-` prolonge la note précédente, y compris à travers `:`, `!` et les
//   barres de mesure ; `[` `]` marquent un mélisme ;
// - les positions sont des fractions entières exactes avec un dénominateur
//   commun conservé par unité ;
// - les changements de tonalité sont des annotations globales de mesure et
//   d'unité ; le rendu calcule l'équivalence et l'affiche comme exposant ;
// - les séparateurs `:` et `!` sont communs à la mesure : une différence
//   entre voix est signalée par les diagnostics, jamais réécrite ;
// - regroupements par défaut uniquement pour les signatures documentées
//   (4/4 et 6/4 et 6/8 après la 2e/3e unité, 9/8 après les 3e et 6e unités).
import { eventCode, formatPitch, PITCH_PATTERN, PITCHES, parsePitch } from './pitch.js';
import { referenceOffset } from './timeline.js';

// Degré + voyelle chromatique + suffixe d'octave (numérique ou apostrophes).
const NOTE_RE = /^([drmfslt](?:i|a|e|o)?)((?:'+|_?\d+)?)/;

export function parseVoiceNotation(source, voiceId) {
  const measures = [];
  const diagnostics = [];
  let measure = { units: [], leadingColon: false, endBar: null };
  let unitSource = '';
  let separatorBefore = 'start';
  let separatorPending = false;
  let hasPreviousNote = false;

  const flushUnit = (force = false) => {
    if (!force && !unitSource.trim()) return;
    const parsed = parseUnit(unitSource.trim(), diagnostics, voiceId);
    for (const slot of parsed.slots) {
      const token = slot.tokenIndex == null ? null : parsed.tokens[slot.tokenIndex];
      if (!token || slot.kind === 'rest') hasPreviousNote = false;
      else if (token.type === 'note') hasPreviousNote = true;
      else if (token.type === 'hold' && !hasPreviousNote) {
        diagnostics.push({
          voiceId,
          message: `Prolongation « ${token.written} » sans note précédente à prolonger dans « ${unitSource.trim()} ».`,
        });
      }
    }
    measure.units.push({ index: measure.units.length + 1, raw: unitSource.trim(), separatorBefore, ...parsed });
    unitSource = '';
    separatorPending = false;
  };

  const closeMeasure = (bar) => {
    if (unitSource.trim() || separatorPending || (measure.leadingColon && !measure.units.length)) flushUnit(true);
    if (measure.units.length) {
      measure.endBar = bar;
      measures.push(measure);
    }
    measure = { units: [], leadingColon: false, endBar: null };
    separatorBefore = 'start';
    separatorPending = false;
  };

  for (let i = 0; i < source.length;) {
    const char = source[i];
    if (char === '|' && source[i + 1] === '|') { closeMeasure('||'); i += 2; continue; }
    if (char === '|') { closeMeasure('|'); i += 1; continue; }
    if (char === ':' || char === '!') {
      if (!measure.units.length && !unitSource.trim() && separatorBefore === 'start' && !separatorPending && !measure.leadingColon) {
        measure.leadingColon = true;
      } else {
        flushUnit(true);
        separatorBefore = char;
        separatorPending = true;
      }
      i += 1;
      continue;
    }
    unitSource += char;
    i += 1;
  }

  if (unitSource.trim() || separatorPending || (measure.leadingColon && !measure.units.length)) flushUnit(true);
  if (measure.units.length) measures.push(measure);
  return { measures, diagnostics };
}

function octaveFromSuffix(suffix) {
  if (!suffix) return 0;
  if (suffix.startsWith('_')) return -Number(suffix.slice(1));
  if (suffix.startsWith("'")) return suffix.length;
  return Number(suffix);
}

function parseUnit(raw, diagnostics, voiceId) {
  const tokens = [];
  let melisma = false;
  // Indication de transition en attente : `(X)` s'attache à la note écrite
  // qui suit dans la même unité (05 - Rythme et durée §9). La graphie écrite
  // de la note conserve le groupe parenthésé : `(X)note`.
  let pendingTransition = null;
  let pendingTransitionStart = null;
  for (let i = 0; i < raw.length;) {
    const char = raw[i];
    if (/\s/.test(char)) { i += 1; continue; }
    if (char === '[') { melisma = true; i += 1; continue; }
    if (char === ']') { melisma = false; i += 1; continue; }
    if (char === '.') { tokens.push({ type: 'dot', written: char }); i += 1; continue; }
    if (char === ',') { tokens.push({ type: 'comma', written: char }); i += 1; continue; }
    if (char === '-' || char === '–') {
      tokens.push({ type: 'hold', written: char });
      i += 1;
      continue;
    }
    if (char === '(') {
      const close = raw.indexOf(')', i + 1);
      const marker = close === -1 ? '' : raw.slice(i + 1, close);
      if (marker && PITCH_PATTERN.test(marker)) {
        if (pendingTransition) {
          diagnostics.push({
            voiceId,
            message: `Indication de transition « (${pendingTransition}) » sans note écrite à suivre dans « ${raw} ».`,
          });
        }
        pendingTransition = marker;
        pendingTransitionStart = i;
        diagnostics.push({
          voiceId,
          severity: 'error',
          message: `L’équivalence « (${marker}) » doit venir d’un changement de tonalité sur la mesure et l’unité, pas être écrite dans la note.`,
        });
        i = close + 1;
        continue;
      }
      diagnostics.push({ voiceId, character: char, message: `Caractère « ( » non reconnu dans « ${raw} ».` });
      i += 1;
      continue;
    }
    const match = NOTE_RE.exec(raw.slice(i));
    if (match && PITCH_PATTERN.test(match[1])) {
      const label = match[1];
      const suffix = match[2] ?? '';
      const octave = octaveFromSuffix(suffix);
      const start = i;
      i += match[0].length;
      const token = {
        type: 'note', written: raw.slice(start, i), label, octave,
        code: eventCode(label, octave), melisma,
      };
      if (pendingTransition) {
        pendingTransition = null;
        pendingTransitionStart = null;
      }
      tokens.push(token);
      continue;
    }
    diagnostics.push({ voiceId, character: char, message: `Caractère « ${char} » non reconnu dans « ${raw} ».` });
    i += 1;
  }
  if (pendingTransition) {
    diagnostics.push({
      voiceId,
      message: `Indication de transition « (${pendingTransition}) » sans note écrite à suivre dans « ${raw} ».`,
    });
    pendingTransition = null;
    pendingTransitionStart = null;
  }

  tokens.forEach((token, index) => { token.index = index; });
  const { slots, tuplet } = subdivide(tokens);
  // Dénominateur commun conservé par unité : un triolet garde 0/3 au lieu
  // d'être normalisé silencieusement en 0/1.
  const commonDenominator = slots.reduce((common, slot) =>
    leastCommonMultiple(common, slot.start.denominator, slot.duration.denominator), 1);
  slots.forEach((slot) => {
    slot.start = fraction(slot.start.numerator * (commonDenominator / slot.start.denominator), commonDenominator);
    slot.duration = fraction(slot.duration.numerator * (commonDenominator / slot.duration.denominator), commonDenominator);
    slot.position = `${slot.start.numerator}/${slot.start.denominator}`;
  });
  const events = {};
  for (const slot of slots) {
    const token = slot.tokenIndex == null ? null : tokens[slot.tokenIndex];
    if (!token || slot.kind === 'rest') events[slot.position] = { code: -1, kind: 'silence' };
    else if (token.type === 'hold') events[slot.position] = { code: -2, kind: 'prolongation', written: token.written };
    else events[slot.position] = {
      code: token.code, kind: 'note', label: token.label, octave: token.octave,
      written: token.written, melisma: token.melisma ? { start: true, continue: true } : null,
    };
  }
  return { tokens, slots, tuplet, events };
}

function subdivide(tokens) {
  const items = tokens.map((token, tokenIndex) => ({ kind: token.type, tokenIndex }));
  const parts = splitBy(items, 'dot');
  const slots = [];
  const partCount = parts.length;
  parts.forEach((part, partIndex) => {
    const parentStart = fraction(partIndex, partCount);
    const parentDuration = fraction(1, partCount);
    const subparts = splitBy(part, 'comma');
    subparts.forEach((subpart, subpartIndex) => {
      const subDuration = fraction(parentDuration.numerator, parentDuration.denominator * subparts.length);
      const start = simplify(add(parentStart, multiply(subDuration, subpartIndex)));
      compact(subpart, start, simplify(subDuration), slots);
    });
  });

  const hasComma = items.some((item) => item.kind === 'comma');
  let tuplet = null;
  if (!hasComma && (partCount === 3 || partCount === 6) && parts.every((part) => part.length === 1)) tuplet = partCount;
  if (!hasComma && partCount === 1 && (items.length === 3 || items.length === 6)) tuplet = items.length;
  if (partCount === 2 && parts.every((part) => splitBy(part, 'comma').length === 3)) tuplet = 6;
  return { slots, tuplet };
}

function splitBy(items, kind) {
  const parts = [[]];
  for (const item of items) {
    if (item.kind === kind) parts.push([]);
    else parts[parts.length - 1].push(item);
  }
  return parts;
}

function compact(items, start, duration, slots) {
  const sounding = items.filter((item) => item.kind === 'note' || item.kind === 'hold');
  if (!sounding.length) {
    slots.push({ tokenIndex: null, kind: 'rest', start, duration });
    return;
  }
  const piece = fraction(duration.numerator, duration.denominator * sounding.length);
  sounding.forEach((item, index) => slots.push({
    tokenIndex: item.tokenIndex,
    kind: item.kind === 'hold' ? 'prolongation' : 'note',
    start: simplify(add(start, multiply(piece, index))),
    duration: piece,
  }));
}

function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

function leastCommonMultiple(...values) {
  return values.reduce((result, value) => {
    const next = Math.max(1, Math.abs(Number(value) || 1));
    return Math.abs(result / gcd(result, next) * next);
  }, 1);
}

function fraction(numerator, denominator) {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0) {
    throw new RangeError('Une position rythmique doit être une fraction entière à dénominateur positif.');
  }
  return { numerator, denominator };
}

function simplify(value) {
  const divisor = gcd(value.numerator, value.denominator);
  return { numerator: value.numerator / divisor, denominator: value.denominator / divisor };
}

function add(a, b) {
  const common = leastCommonMultiple(a.denominator, b.denominator);
  return fraction(
    a.numerator * (common / a.denominator) + b.numerator * (common / b.denominator),
    common
  );
}

function multiply(value, scalar) {
  return fraction(value.numerator * scalar, value.denominator);
}

/**
 * Frontières rythmiques internes auxquelles une indication de reprise peut
 * être ancrée dans une unité. Les positions proviennent du parseur Tonic
 * Sol-fa : les signes "." et "," structurent les durées, ils ne sont pas des
 * événements sonores.
 *
 * Le début (0/1) n'est pas une sous-unité. Si aucune frontière interne n'est
 * présente, la reprise s'applique directement au début de l'unité.
 *
 * La fin (1/1) n'est proposée que dans la dernière unité de la mesure, si le
 * dernier slot est une note/prolongation qui atteint exactement la fin.
 */
export function repriseAnchorPositions(partition, measureId, unitIndex) {
  const measureIndex = partition.measures.findIndex((item) => item.id === measureId);
  const measure = partition.measures[measureIndex];
  const index = Number(unitIndex);
  if (!measure || !Number.isInteger(index) || index < 0 || index >= measure.units.length) return [];

  const voiceId = partition.voices?.[0]?.id;
  if (!voiceId) return [];
  const parsedMeasure = parseVoiceNotation(partition.sourceByVoice?.[voiceId] ?? '', voiceId).measures[measureIndex];
  const parsedUnit = parsedMeasure?.units?.[index];
  const modelUnit = measure.units[index]?.voices?.[voiceId];
  const slots = parsedUnit?.slots ?? modelUnit?.slots ?? [];
  const positions = [];
  const seen = new Set();
  const gcd = (a, b) => {
    while (b) [a, b] = [b, a % b];
    return Math.abs(a) || 1;
  };

  for (const slot of slots) {
    const numerator = Number(slot.start?.numerator);
    const denominator = Number(slot.start?.denominator);
    if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)
      || denominator <= 0 || numerator <= 0 || numerator >= denominator) continue;
    const divisor = gcd(numerator, denominator);
    const position = `${numerator / divisor}/${denominator / divisor}`;
    if (seen.has(position)) continue;
    seen.add(position);
    positions.push(position);
  }

  positions.sort((left, right) => {
    const [a, b] = left.split('/').map(Number);
    const [c, d] = right.split('/').map(Number);
    return a * d - c * b;
  });

  const lastSlot = slots.at(-1);
  if (positions.length && index === measure.units.length - 1 && lastSlot && lastSlot.kind !== 'rest') {
    const startN = Number(lastSlot.start?.numerator);
    const startD = Number(lastSlot.start?.denominator);
    const durationN = Number(lastSlot.duration?.numerator);
    const durationD = Number(lastSlot.duration?.denominator);
    if ([startN, startD, durationN, durationD].every(Number.isSafeInteger)
      && startD > 0 && durationD > 0
      && startN * durationD + durationN * startD === startD * durationD) {
      positions.push('1/1');
    }
  }
  return positions;
}

// Rendu de la graphie d'une note : la graphie écrite est conservée telle quelle.
export function traditionalPitch(event) {
  return formatPitch(event.label ?? 'd', Number(event.octave) || 0);
}

// Graphie de la note seule ; les équivalences ne sont pas stockées dans
// l'événement de note.
export function noteDisplay(event) {
  return traditionalPitch(event);
}

// Calcule les indications de transition sans modifier la notation source.
// Pour chaque changement, la première note de chaque voix dans sa nouvelle
// tonalité reçoit l’équivalent qu’elle aurait eu dans l’ancienne tonalité.
export function automaticTransitions(partition) {
  const changes = (partition.annotations ?? []).filter((item) => item.type === 'modulation')
    .map((item) => ({
      ...item,
      measureIndex: partition.measures.findIndex((measure) => measure.id === item.measureId),
      unitIndex: Number(item.unitIndex) || 0,
    }))
    .filter((item) => item.measureIndex >= 0)
    .sort((a, b) => a.measureIndex - b.measureIndex || a.unitIndex - b.unitIndex);
  const result = new Map();
  let previousTone = partition.metadata?.referenceTone ?? 'C';

  for (let changeIndex = 0; changeIndex < changes.length; changeIndex += 1) {
    const change = changes[changeIndex];
    const oldOffset = referenceOffset(previousTone);
    const newTone = change.value?.referenceTone;
    const newOffset = referenceOffset(newTone);
    previousTone = newTone ?? previousTone;
    const next = changes[changeIndex + 1];
    for (const voice of partition.voices) {
      let found = false;
      for (const [measureIndex, measure] of partition.measures.entries()) {
        if (measureIndex < change.measureIndex || (next && measureIndex > next.measureIndex)) continue;
        for (const [unitIndex, unit] of measure.units.entries()) {
          if ((measureIndex === change.measureIndex && unitIndex < change.unitIndex)
            || (next && measureIndex === next.measureIndex && unitIndex >= next.unitIndex)) continue;
          const data = unit.voices?.[voice.id];
          for (const slot of data?.slots ?? []) {
            if (slot.kind !== 'note') continue;
            const token = data.tokens?.[slot.tokenIndex];
            if (!token || token.type !== 'note') continue;
            const sourceOctave = Number(token.octave) || 0;
            const octaveSuffix = sourceOctave < 0 ? `_${Math.abs(sourceOctave)}` : sourceOctave > 0 ? String(sourceOctave) : '';
            const parsed = parsePitch(`${token.label ?? 'd'}${octaveSuffix}`);
            if (!parsed) continue;
            const equivalent = newOffset + parsed.chromatic - oldOffset;
            const octave = Math.floor(equivalent / 12);
            const chromatic = ((equivalent % 12) + 12) % 12;
            const canonical = PITCHES.find((pitch) => pitch.chromatic === chromatic)?.label;
            if (canonical) result.set(`${voice.id}:${measure.id}:${unitIndex}:${slot.position}`, `${canonical}${octave > 0 ? octave : octave < 0 ? `_${-octave}` : ''}`);
            found = true;
            break;
          }
          if (found) break;
        }
        if (found) break;
      }
    }
  }
  return result;
}

export function sourcePitch(event) {
  const octave = Number(event.octave) || 0;
  return `${event.label ?? 'd'}${octave > 0 ? octave : octave < 0 ? `_${Math.abs(octave)}` : ''}`;
}

export function defaultSeparatorForSignature(signature, boundary) {
  const numerator = Number(typeof signature === 'object' ? signature?.numerator : signature) || 4;
  const denominator = Number(typeof signature === 'object' ? signature?.denominator : 4) || 4;
  const key = `${numerator}/${denominator}`;
  const groupBoundaries = { '4/4': [2], '6/4': [3], '6/8': [3], '9/8': [3, 6] };
  return (groupBoundaries[key] ?? []).includes(Number(boundary)) ? '!' : ':';
}

export function emptyMeasureNotation(signature, endBar = '|') {
  const isObject = signature && typeof signature === 'object';
  const count = Math.max(1, Number(isObject ? signature.numerator : signature) || 1);
  const metric = isObject ? signature : { numerator: count, denominator: 4 };
  const separators = Array.from({ length: count - 1 }, (_, index) => defaultSeparatorForSignature(metric, index + 1));
  // Le premier ':' est le marqueur de début ; les N-1 suivants séparent les
  // N unités vides ; la barre ferme la dernière unité.
  return `:${separators.join('')}${notationBar(endBar)}`;
}

function notationBar(endBar) {
  return endBar === 'final' ? '||' : endBar || '|';
}

export function replaceUnitSource(source, measureIndex, unitIndex, raw) {
  const measures = parseVoiceNotation(source, '').measures;
  while (measures.length <= measureIndex) measures.push({ units: [], leadingColon: false, endBar: null });
  const measure = measures[measureIndex];
  while (measure.units.length <= unitIndex) {
    measure.units.push({ raw: '', separatorBefore: measure.units.length ? ':' : 'start' });
  }
  measure.units[unitIndex].raw = String(raw ?? '').replace(/\s+/g, '');
  return serializeVoiceMeasures(measures);
}

export function replaceUnitSeparator(source, measureIndex, unitIndex, separator) {
  const measures = parseVoiceNotation(source, '').measures;
  const measure = measures[measureIndex];
  if (!measure) return source;
  while (measure.units.length <= unitIndex) measure.units.push({ raw: '', separatorBefore: measure.units.length ? ':' : 'start' });
  if (!measure.units[unitIndex + 1]) measure.units.push({ raw: '', separatorBefore: separator === '!' ? '!' : ':' });
  else measure.units[unitIndex + 1].separatorBefore = separator === '!' ? '!' : ':';
  return serializeVoiceMeasures(measures);
}

function serializeVoiceMeasures(measures) {
  return measures.map((measure) => {
    const body = measure.units.map((unit, index) => {
      const next = measure.units[index + 1];
      const separator = next ? (next.separatorBefore === '!' ? '!' : ':') : '';
      return `${unit.raw ?? ''}${separator}`;
    }).join('');
    const emptyFirstUnit = measure.units[0]?.raw === '';
    // Une mesure ouvre sur son marqueur de début : ':' conservé pour une
    // reprise de système (anacrouse) ou une première cellule vide, sinon la
    // barre d'ouverture '|' est rétablie pour un aller-retour fidèle.
    return `${measure.leadingColon || emptyFirstUnit ? ':' : '|'}${body}${notationBar(measure.endBar)}`;
  }).join('');
}

// Reconstruit le modèle commun de la partition depuis les sources par voix.
export function rebuildPartitionFromNotation(partition) {
  const previousMeasures = partition.measures ?? [];
  const parsedVoices = new Map();
  const diagnostics = [];
  for (const voice of partition.voices) {
    const parsed = parseVoiceNotation(partition.sourceByVoice[voice.id] ?? '', voice.id);
    parsedVoices.set(voice.id, parsed.measures);
    diagnostics.push(...parsed.diagnostics);
  }
  const measureCount = Math.max(1, ...[...parsedVoices.values()].map((items) => items.length));
  const displayMeasureNumber = (measureIndex) => previousMeasures[0]?.isPickup === true ? measureIndex : measureIndex + 1;
  const priorPickup = previousMeasures[0]?.isPickup === true ? previousMeasures[0] : null;
  const pickupNumerator = Number(priorPickup?.signature?.numerator ?? partition.metadata?.timeSignature?.numerator ?? 4);
  const pickupRaw = String(priorPickup?.pickupPosition ?? (pickupNumerator - (priorPickup?.units?.length ?? 1)));
  const pickupPosition = priorPickup
    ? (/^\d+\s*\/\s*\d+$/.test(pickupRaw)
      ? Number(pickupRaw.split('/')[0]) / Number(pickupRaw.split('/')[1])
      : Number(pickupRaw))
    : 0;
  for (let measureIndex = 0; measureIndex < measureCount; measureIndex += 1) {
    const prior = previousMeasures[measureIndex];
    const signature = prior?.signature ?? partition.metadata.timeSignature ?? { numerator: 4, denominator: 4 };
    const expectedUnits = Number(signature.numerator) || 4;
    const isPickupFirst = Boolean(priorPickup && measureIndex === 0);
    const isPickupFinal = Boolean(priorPickup && measureCount > 1 && measureIndex === measureCount - 1);
    const minimumUnits = isPickupFirst
      ? Math.max(1, Math.ceil(expectedUnits - pickupPosition))
      : isPickupFinal ? Math.max(1, Math.ceil(pickupPosition)) : expectedUnits;
    const counts = partition.voices.map((voice) => ({
      voice,
      units: parsedVoices.get(voice.id)?.[measureIndex]?.units.length ?? 0,
    }));
    // La première mesure peut conserver plus d'unités que le strict suffixe
    // requis : elles sont alignées à droite, puis la position d'anacrouse
    // coupe le contenu antérieur. La dernière peut aussi conserver des unités
    // au-delà de la coupure, lesquelles sont ignorées au rendu et à la lecture.
    const countsDiffer = new Set(counts.map((item) => item.units)).size > 1;
    const isValidCount = (count) => (isPickupFirst || isPickupFinal)
      ? count >= minimumUnits && count <= expectedUnits
      : count === expectedUnits;
    const mismatches = counts.filter((item) => !isValidCount(item.units) || countsDiffer);
    const sameCount = new Set(mismatches.map((item) => item.units)).size <= 1;
    const entries = sameCount && mismatches.length === counts.length
      ? [{ voiceId: `Mesure ${measureIndex}`, units: mismatches[0].units }]
      : mismatches.map((item) => ({ voiceId: `${item.voice.name ?? item.voice.id}, mesure ${displayMeasureNumber(measureIndex)}`, units: item.units }));
    const expectation = (isPickupFirst || isPickupFinal)
      ? `${minimumUnits} à ${expectedUnits} unités possibles`
      : `${expectedUnits} attendues`;
    for (const item of entries) {
      diagnostics.push({
        voiceId: item.voiceId === `Mesure ${measureIndex}`
          ? `Mesure ${displayMeasureNumber(measureIndex)}` : item.voiceId,
        severity: 'error',
        message: `Signature ${signature.display ?? `${signature.numerator}/${signature.denominator}`} : ${item.units} unité${item.units === 1 ? '' : 's'} trouvée${item.units === 1 ? '' : 's'}, ${expectation}.`,
      });
    }
  }
  const measures = Array.from({ length: measureCount }, (_, measureIndex) => {
    const parsedMeasureList = [...parsedVoices.values()].map((items) => items[measureIndex]);
    const parsedUnitCount = Math.max(0, ...parsedMeasureList.map((item) => item?.units.length ?? 0));
    const prior = previousMeasures[measureIndex];
    const endingBars = [...new Set(parsedMeasureList.filter(Boolean).map((item) => item.endBar ?? '|'))];
    if (endingBars.length > 1) {
      diagnostics.push({
        voiceId: `Mesure ${displayMeasureNumber(measureIndex)}`,
        message: 'La barre de fin diffère entre les voix. La barre de mesure est commune à toute la partition.',
      });
    }
    const signature = prior?.signature ?? partition.metadata.timeSignature ?? { numerator: 4, denominator: 4 };
    const unitCount = parsedUnitCount || Number(signature.numerator) || 1;
    const units = Array.from({ length: unitCount }, (_, unitIndex) => ({
      index: unitIndex,
      phraseBarBefore: prior?.units?.[unitIndex]?.phraseBarBefore === true,
      voices: {},
    }));

    for (let boundary = 1; boundary < unitCount; boundary += 1) {
      const explicit = partition.voices.map((voice) => {
        const actual = parsedVoices.get(voice.id)?.[measureIndex]?.units?.[boundary]?.separatorBefore;
        return actual === '!' || actual === ':' ? actual : defaultSeparatorForSignature(signature, boundary);
      });
      if (new Set(explicit).size > 1) {
        diagnostics.push({
          voiceId: `Mesure ${displayMeasureNumber(measureIndex)}`,
          message: `Le séparateur avant l’unité ${boundary + 1} diffère entre les voix. Les séparateurs : et ! doivent être communs à la mesure.`,
        });
      }
    }

    for (const voice of partition.voices) {
      const parsedMeasure = parsedVoices.get(voice.id)?.[measureIndex];
      for (let unitIndex = 0; unitIndex < unitCount; unitIndex += 1) {
        const parsedUnit = parsedMeasure?.units[unitIndex] ?? emptyUnit(unitIndex);
        const oldEvents = previousMeasures[measureIndex]?.units[unitIndex]?.voices[voice.id]?.events ?? {};
        for (const [position, event] of Object.entries(parsedUnit.events)) {
          const previous = oldEvents[position];
          if (!previous || !event || typeof event !== 'object') continue;
          // Les propriétés fonctionnelles (mélisme) restent attachées à la
          // position lorsque la source textuelle ne les décrit pas.
          for (const [key, value] of Object.entries(previous)) {
            if (['code', 'kind', 'label', 'octave', 'written'].includes(key)) continue;
            if (key === 'melisma' && event.kind === 'note' && event.melisma) continue;
            if (event[key] == null && value != null) event[key] = structuredClone(value);
          }
        }
        units[unitIndex].voices[voice.id] = {
          ...parsedUnit,
          separatorBefore: parsedUnit.separatorBefore ?? (unitIndex ? ':' : 'start'),
        };
      }
    }

    units.forEach((unit, unitIndex) => {
      if (unitIndex === 0) { unit.separatorBefore = 'start'; return; }
      const candidates = partition.voices
        .map((voice) => parsedVoices.get(voice.id)?.[measureIndex]?.units?.[unitIndex]?.separatorBefore)
        .filter((value) => value === ':' || value === '!');
      unit.separatorBefore = candidates[0] ?? defaultSeparatorForSignature(signature, unitIndex);
    });

    const firstParsed = parsedMeasureList.find(Boolean);
    return {
      id: prior?.id ?? `${partition.id}:measure:${measureIndex}`,
      index: measureIndex + 1,
      isPickup: Boolean(prior?.isPickup),
      pickupPosition: measureIndex === 0 && prior?.isPickup
        ? (prior.pickupPosition ?? `${Math.max(0, Number(signature.numerator) - (prior.units?.length ?? parsedUnitCount))}/1`)
        : null,
      signature: structuredClone(signature.display ? signature : { ...signature, display: `${signature.numerator}/${signature.denominator}` }),
      units,
      leadingColon: firstParsed?.leadingColon ?? false,
      leadingColonByVoice: Object.fromEntries(partition.voices.map((voice) => [voice.id, Boolean(parsedVoices.get(voice.id)?.[measureIndex]?.leadingColon)])),
      syntheticLeadingColon: Boolean(prior?.syntheticLeadingColon),
      syntheticLeadingColonByVoice: structuredClone(prior?.syntheticLeadingColonByVoice ?? {}),
      endBar: firstParsed?.endBar ?? '|',
    };
  });
  partition.measures = measures;
  partition.diagnostics = diagnostics;
  return partition;
}

function emptyUnit(index) {
  return {
    index,
    raw: '', separatorBefore: index ? ':' : 'start', tokens: [], tuplet: null,
    slots: [{ tokenIndex: null, kind: 'rest', start: fraction(0, 1), duration: fraction(1, 1) }],
    events: { '0/1': { code: -1, kind: 'silence' } },
  };
}
