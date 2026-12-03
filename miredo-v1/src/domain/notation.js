import { eventCode, formatPitch, PITCH_LABELS } from './pitch.js';

const NOTE_RE = new RegExp('^(' + PITCH_LABELS.join('|') + ')(_?\\d+)?');

export function parseVoiceNotation(source, voiceId) {
  const measures = [];
  const diagnostics = [];
  let current = newMeasure();
  let unitSource = '';
  let separatorBefore = 'start';
  let separatorPending = false;
  let hasPreviousNote = false;

  const flushUnit = (force = false) => {
    if (!force && !unitSource.trim()) return;
    const parsed = parseUnit(unitSource, diagnostics, voiceId);

    // Contrôle des prolongations sur toute la chronologie de la voix :
    // une note précédente reste prolongeable à travers ':' , '!' et '|'.
    for (const slot of parsed.slots) {
      const token = slot.tokenIndex == null ? null : parsed.tokens[slot.tokenIndex];
      if (!token || slot.kind === 'rest') {
        hasPreviousNote = false;
      } else if (token.type === 'note') {
        hasPreviousNote = true;
      } else if (token.type === 'hold' && !hasPreviousNote) {
        diagnostics.push({
          voiceId,
          message: `Prolongation « ${token.written} » sans note précédente à prolonger dans « ${unitSource.trim()} ».`
        });
      }
    }

    current.units.push({
      index: current.units.length + 1,
      raw: unitSource.trim(),
      separatorBefore,
      ...parsed,
    });
    unitSource = '';
    separatorPending = false;
  };

  const closeMeasure = (bar) => {
    // A trailing separator opens the final (possibly empty) unit.
    // The barline closes that unit; it never creates a unit after the bar.
    if (unitSource.trim() || separatorPending || (current.leadingColon && !current.units.length)) flushUnit(true);
    if (current.units.length) {
      current.endBar = bar;
      measures.push(current);
    }
    current = newMeasure();
    unitSource = '';
    separatorBefore = 'start';
    separatorPending = false;
  };

  for (let i = 0; i < source.length;) {
    const char = source[i];
    if (char === '|' && source[i + 1] === '|') {
      closeMeasure('||');
      i += 2;
      continue;
    }
    if (char === '|') {
      closeMeasure('|');
      i += 1;
      continue;
    }
    if (char === ':' || char === '!') {
      if (!current.units.length && !unitSource.trim() && separatorBefore === 'start' && !separatorPending && !current.leadingColon) {
        current.leadingColon = true;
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

  if (unitSource.trim() || separatorPending || (current.leadingColon && !current.units.length)) flushUnit(true);
  if (current.units.length) measures.push(current);
  return { measures, diagnostics };
}

function newMeasure() {
  return { units: [], leadingColon: false, endBar: null };
}

function parseUnit(raw, diagnostics, voiceId) {
  const tokens = [];
  let underline = false;
  for (let i = 0; i < raw.length;) {
    const char = raw[i];
    if (/\s/.test(char)) { i += 1; continue; }
    if (char === '[') { underline = true; i += 1; continue; }
    if (char === ']') { underline = false; i += 1; continue; }
    if (char === '.' || char === ',') {
      tokens.push({ type: char === '.' ? 'dot' : 'comma', written: char });
      i += 1;
      continue;
    }
    if (char === '-' || char === '–') {
      tokens.push({ type: 'hold', written: char });
      i += 1;
      continue;
    }
    const noteMatch = NOTE_RE.exec(raw.slice(i));
    if (noteMatch) {
      const written = noteMatch[0];
      const suffix = noteMatch[2] ?? '';
      const label = noteMatch[1];
      const octave = suffix ? (suffix.startsWith('_') ? -Number(suffix.slice(1)) : Number(suffix)) : 0;
      tokens.push({ type: 'note', written, label, octave, code: eventCode(label, octave), melisma: underline });
      i += written.length;
      continue;
    }
    diagnostics.push({ voiceId, character: char, message: `Caractère « ${char} » non reconnu dans « ${raw} ».` });
    i += 1;
  }

  tokens.forEach((token, index) => { token.index = index; });
  const { slots, tuplet } = subdivide(tokens);
  // Le modèle conserve un dénominateur commun par unité. Un triolet garde
  // ainsi 0/3 au lieu de normaliser silencieusement cette position en 0/1.
  const commonDenominator = slots.reduce((common, slot) =>
    leastCommonMultiple(common, slot.start.denominator, slot.duration.denominator), 1
  );
  slots.forEach((slot) => {
    slot.start = fraction(slot.start.numerator * (commonDenominator / slot.start.denominator), commonDenominator);
    slot.duration = fraction(slot.duration.numerator * (commonDenominator / slot.duration.denominator), commonDenominator);
    slot.position = fractionKey(slot.start);
  });
  const events = {};
  for (const slot of slots) {
    const position = slot.position;
    const token = slot.tokenIndex == null ? null : tokens[slot.tokenIndex];
    if (!token || slot.kind === 'rest') {
      events[position] = { code: -1, kind: 'silence' };
    } else if (token.type === 'hold') {
      events[position] = { code: -2, kind: 'prolongation', written: token.written };
    } else if (token.type === 'note') {
      events[position] = {
        code: token.code, kind: 'note', label: token.label, octave: token.octave,
        written: token.written, melisma: token.melisma ? { start: true, continue: true } : null,
      };
    }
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
      const subDuration = divide(parentDuration, subparts.length);
      const subStart = add(parentStart, multiply(subDuration, subpartIndex));
      compact(subpart, subStart, subDuration, slots);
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
  const pieceDuration = divide(duration, sounding.length);
  sounding.forEach((item, index) => slots.push({
    tokenIndex: item.tokenIndex,
    kind: item.kind === 'hold' ? 'prolongation' : 'note',
    start: add(start, multiply(pieceDuration, index)),
    duration: pieceDuration,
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

function divide(value, scalar) {
  return fraction(value.numerator, value.denominator * scalar);
}

export function fractionKey(value) {
  return `${value.numerator}/${value.denominator}`;
}

export function traditionalPitch(event) {
  return formatPitch(event.label ?? 'd', event.octave ?? 0);
}

export function sourcePitch(event) {
  const octave = Number(event.octave) || 0;
  return `${event.label ?? 'd'}${octave > 0 ? octave : octave < 0 ? `_${Math.abs(octave)}` : ''}`;
}

export function defaultSeparatorForSignature(signature, boundary) {
  const numerator = Number(typeof signature === 'object' ? signature?.numerator : signature) || 4;
  const denominator = Number(typeof signature === 'object' ? signature?.denominator : 4) || 4;
  const key = `${numerator}/${denominator}`;
  const groupBoundaries = {
    '4/4': [2],
    '6/4': [3],
    '6/8': [3],
    '9/8': [3, 6]
  };
  return (groupBoundaries[key] ?? []).includes(Number(boundary)) ? '!' : ':';
}

export function emptyMeasureNotation(signature, endBar = '|', separatorOverrides = null) {
  const isObject = signature && typeof signature === 'object';
  const count = Math.max(1, Number(isObject ? signature.numerator : signature) || 1);
  const metric = isObject ? signature : { numerator: count, denominator: 4 };
  const separators = Array.from({ length: count - 1 }, (_, index) => {
    const override = separatorOverrides?.[index];
    return override === '!' || override === ':' ? override : defaultSeparatorForSignature(metric, index + 1);
  });
  // The first ':' is the leading marker; the N-1 remaining separators
  // divide exactly N empty units. The closing bar ends the last unit.
  return `:${separators.join('')}${endBar || '|'}`;
}

function serializeVoiceMeasures(measures) {
  return measures.map((measure) => {
    const body = measure.units.map((unit, index) => {
      const next = measure.units[index + 1];
      const separator = next ? (next.separatorBefore === '!' ? '!' : ':') : '';
      return `${unit.raw ?? ''}${separator}`;
    }).join('');
    const emptyFirstUnit = measure.units[0]?.raw === '';
    // A leading ':' is retained for a pickup/system continuation or to
    // encode an empty first editor cell. There is no extra trailing ':':
    // the barline closes the final unit.
    return `${measure.leadingColon || emptyFirstUnit ? ':' : ''}${body}${measure.endBar ?? '|'}`;
  }).join('');
}

export function replaceUnitSource(source, measureIndex, unitIndex, raw) {
  const measures = parseVoiceNotation(source, '').measures;
  while (measures.length <= measureIndex) measures.push(newMeasure());
  const measure = measures[measureIndex];
  while (measure.units.length <= unitIndex) {
    measure.units.push({ raw: '', separatorBefore: measure.units.length ? ':' : 'start' });
  }
  // Do not discard a leading separator when the first cell is filled:
  // it can be a genuine pickup or a separator retained at a system break.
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

export function rebuildPartitionFromNotation(partition) {
  const previousMeasures = partition.measures ?? [];
  const parsedVoices = new Map();
  const diagnostics = [];
  for (const voice of partition.voices) {
    const parsed = parseVoiceNotation(partition.sourceByVoice[voice.id] ?? '', voice.id);
    parsedVoices.set(voice.id, parsed.measures);
    diagnostics.push(...parsed.diagnostics);
  }
  const measureCount = Math.max(1, ...[...parsedVoices.values()].map((measures) => measures.length));
  const measures = Array.from({ length: measureCount }, (_, measureIndex) => {
    const parsedMeasureList = [...parsedVoices.values()].map((items) => items[measureIndex]);
    const parsedUnitCount = Math.max(0, ...parsedMeasureList.map((measure) => measure?.units.length ?? 0));
    const prior = previousMeasures[measureIndex];
    const endingBars = [...new Set(parsedMeasureList.filter(Boolean).map((measure) => measure.endBar ?? '|'))];
    if (endingBars.length > 1) {
      diagnostics.push({
        voiceId: 'Mesure ' + (measureIndex + 1),
        message: 'La barre de fin diffère entre les voix. La barre de mesure est commune à toute la partition.'
      });
    }
    const signature = prior?.signature ?? partition.metadata.timeSignature ?? { numerator: 4, denominator: 4 };
    const unitCount = parsedUnitCount || Number(signature.numerator) || 1;
    const units = Array.from({ length: unitCount }, (_, unitIndex) => ({ index: unitIndex + 1, voices: {} }));

    // Les frontières d'unités et les regroupements sont communs à la mesure.
    // Des séparateurs différents selon les voix sont signalés, jamais réécrits.
    for (let boundary = 1; boundary < unitCount; boundary += 1) {
      const explicit = partition.voices.map((voice) => {
        const sourceMeasure = parsedVoices.get(voice.id)?.[measureIndex];
        const actual = sourceMeasure?.units?.[boundary]?.separatorBefore;
        return actual === '!' || actual === ':' ? actual : defaultSeparatorForSignature(signature, boundary);
      });
      const distinct = [...new Set(explicit)];
      if (distinct.length > 1) {
        diagnostics.push({
          voiceId: 'Mesure ' + (measureIndex + 1),
          message: 'Le séparateur avant l’unité ' + (boundary + 1) + ' diffère entre les voix. Les séparateurs : et ! doivent être communs à la mesure.'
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

          // Les propriétés fonctionnelles et de rendu restent attachées à la
          // position lorsque la source textuelle ne les décrit pas.
          for (const [key, value] of Object.entries(previous)) {
            if (['code', 'kind', 'label', 'octave', 'written'].includes(key)) continue;
            if (key === 'melisma' && event.kind === 'note' && event.melisma) continue;
            if (event[key] == null && value != null) event[key] = structuredClone(value);
          }
        }
        units[unitIndex].voices[voice.id] = {
          ...parsedUnit,
          separatorBefore: parsedUnit.separatorBefore ?? (unitIndex ? ':' : 'start')
        };
      }
    }
    units.forEach((unit, unitIndex) => {
      if (unitIndex === 0) {
        unit.separatorBefore = 'start';
        return;
      }
      const candidates = partition.voices
        .map((voice) => parsedVoices.get(voice.id)?.[measureIndex]?.units?.[unitIndex]?.separatorBefore)
        .filter((value) => value === ':' || value === '!');
      unit.separatorBefore = candidates[0] ?? defaultSeparatorForSignature(signature, unitIndex);
    });
    const firstParsed = parsedMeasureList.find(Boolean);
    return {
      index: measureIndex + 1,
      signature: structuredClone(signature.display ? signature : {
        ...signature,
        display: `${signature.numerator}/${signature.denominator}`,
      }),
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
    index: index + 1,
    raw: '', separatorBefore: index ? ':' : 'start', tokens: [], tuplet: null,
    slots: [{ tokenIndex: null, kind: 'rest', start: fraction(0, 1), duration: fraction(1, 1) }],
    events: { '0/1': { code: -1, kind: 'silence' } },
  };
}
