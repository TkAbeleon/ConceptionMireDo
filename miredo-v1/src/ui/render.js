import { modulationAt } from '../domain/model.js';
import { traditionalPitch } from '../domain/notation.js';

const MAX_SYSTEM_MEASURES = 4;
const LABEL_WIDTH = 78;
const BAR_WIDTH = 16;
const SEP_WIDTH = 13;
const html = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function renderScore(partition, selection, elements, selectedCouplet = 1) {
  const { score, summary, modulationMeasure } = elements;
  summary.textContent = `${partition.voices.length} voix · ${partition.measures.length} mesure${partition.measures.length === 1 ? '' : 's'}`;
  modulationMeasure.innerHTML = partition.measures.map((measure) => `<option value="${measure.index}">Mesure ${measure.index}</option>`).join('');
  const mode = score.dataset.mode === 'edit' ? 'edit' : 'render';
  const ranges = systemRanges(partition, score.clientWidth, mode);
  score.innerHTML = ranges.map(([start, end], index) => renderSystem(partition, start, end, index + 1, selection, selectedCouplet, mode)).join('');
}

function systemRanges(partition, availableWidth, mode) {
  const widthLimit = Math.max(320, (availableWidth || 960) - LABEL_WIDTH - 8);
  const measureWidth = (measure) => BAR_WIDTH * 2 + measure.units.reduce((sum, unit, index) => {
    const width = Math.max(1.8, ...partition.voices.map((voice) => tokenWidth(unit.voices[voice.id], mode))) * 21 + 6;
    const separator = index < measure.units.length - 1 ? SEP_WIDTH : 0;
    return sum + width + separator;
  }, 0) + (partition.voices.some((voice) => {
    const mark = measure.leadingColonByVoice ? measure.leadingColonByVoice[voice.id] : measure.leadingColon;
    return Boolean(mark) && measure.units[0]?.voices[voice.id]?.raw !== '';
  }) ? SEP_WIDTH : 0);
  const ranges = [];
  let start = 0;
  while (start < partition.measures.length) {
    let end = start;
    let width = 0;
    while (end < partition.measures.length && end - start < MAX_SYSTEM_MEASURES) {
      const nextWidth = measureWidth(partition.measures[end]);
      if (end > start && width + nextWidth > widthLimit) break;
      width += nextWidth;
      end += 1;
    }
    ranges.push([start, Math.max(start + 1, end)]);
    start = Math.max(start + 1, end);
  }
  return ranges;
}

function renderSystem(partition, start, end, systemNumber, selection, selectedCouplet, mode) {
  const measures = partition.measures.slice(start, end);
  const columns = [{ type: 'bar', measureIndex: start, edge: 'start' }];
  const measureColumns = [];
  measures.forEach((measure, localMeasure) => {
    const measureIndex = start + localMeasure;
    const current = { start: columns.length, units: [], separators: [] };
    const hasLeadingColon = partition.voices.some((voice) => {
      const mark = measure.leadingColonByVoice ? measure.leadingColonByVoice[voice.id] : measure.leadingColon;
      return Boolean(mark) && measure.units[0]?.voices[voice.id]?.raw !== '';
    });
    if (hasLeadingColon) {
      columns.push({ type: 'separator', measureIndex, leading: true });
      current.leading = columns.length + 1;
    }
    measure.units.forEach((unit, unitIndex) => {
      const width = Math.max(1.8, ...partition.voices.map((voice) => tokenWidth(unit.voices[voice.id], mode))) + 0.3;
      columns.push({ type: 'unit', measureIndex, unitIndex, width });
      current.units.push(columns.length + 1);
      if (unitIndex < measure.units.length - 1) {
        columns.push({ type: 'separator', measureIndex, unitIndex });
        current.separators.push(columns.length + 1);
      }
    });
    columns.push({ type: 'bar', measureIndex, edge: 'end', double: measure.endBar === '||' });
    current.endBar = columns.length + 1;
    measureColumns.push(current);
  });

  const gridTemplate = `${LABEL_WIDTH}px ${columns.map((column) => column.type === 'unit' ? `${column.width * 21}px` : column.type === 'bar' ? `${BAR_WIDTH}px` : `${SEP_WIDTH}px`).join(' ')}`;
  const rows = [];
  const cells = [];
  let row = 1;
  const addCell = (className, col, content, attrs = '') => {
    cells.push(`<div class="${className}" style="grid-column:${col};grid-row:${row}" ${attrs}>${content}</div>`);
  };

  partition.voices.forEach((voice) => {
    addCell('notation-voice-label', 1, `${html(voice.name)}${mode === 'edit' ? ` <button class="remove-voice" type="button" data-remove-voice="${html(voice.id)}" aria-label="Supprimer ${html(voice.name)}">×</button>` : ''}`);
    measureColumns.forEach((map, localMeasure) => {
      const measure = measures[localMeasure];
      if (map.leading) {
        const hasColon = measure.leadingColonByVoice ? measure.leadingColonByVoice[voice.id] : measure.leadingColon;
        addCell('notation-separator', map.leading, hasColon ? ':' : '', 'data-grid-separator=""');
      }
      measure.units.forEach((unit, unitIndex) => {
        const globalMeasure = start + localMeasure;
        const voiceData = unit.voices[voice.id];
        const content = renderUnit(voiceData, selection, globalMeasure, unitIndex, voice.id, mode);
        addCell('notation-unit-cell', map.units[unitIndex], content, `data-grid-unit="${measure.index}:${unitIndex}"`);
        if (unitIndex < measure.units.length - 1) {
          const separator = measure.units[unitIndex + 1]?.voices[voice.id]?.separatorBefore ?? ':';
          const mark = separator === '!' ? '<span class="mrd-half-separator" aria-label="séparateur de groupe"></span>' : ':';
          addCell(`notation-separator ${separator === '!' ? 'is-half' : ''}`, map.separators[unitIndex], mark, `data-grid-separator=""`);
        }
      });
    });
    rows.push({ type: 'voice', voiceId: voice.id, measureColumns });
    row += 1;

    if (hasLyrics(partition, voice.id, measures, selectedCouplet)) {
      addCell('notation-voice-label lyric-label', 1, '');
      measureColumns.forEach((map, localMeasure) => {
        const measure = measures[localMeasure];
        measure.units.forEach((unit, unitIndex) => {
          const entries = partition.lyrics.couplets
            .filter((couplet) => Number(couplet.id) === selectedCouplet && couplet.voice === voice.id)
            .flatMap((couplet) => couplet.entries.filter((entry) => entry.measure === measure.index && entry.unit === unitIndex + 1));
          addCell('notation-lyric-cell', map.units[unitIndex], entries.map((entry) => html(entry.text)).join(' '));
        });
      });
      rows.push({ type: 'lyrics', voiceId: voice.id, measureColumns });
      row += 1;
    }
  });

  const rowCount = rows.length;
  columns.forEach((column, index) => {
    if (column.type !== 'bar') return;
    const number = index + 2;
    cells.push(`<div class="notation-major-bar ${column.double ? 'is-double' : ''}" style="grid-column:${number};grid-row:1 / ${rowCount + 1}" aria-hidden="true"><i></i>${column.double ? '<i></i>' : ''}</div>`);
  });

  const firstNumber = measures[0]?.index ?? start + 1;
  const lastNumber = measures[measures.length - 1]?.index ?? end;
  const signatures = measures.map((measure) => `M${measure.index} ${measure.signature?.display ?? '4/4'}`).join(' · ');
  const changes = measures.flatMap((measure) => {
    const tone = modulationAt(partition, measure.index);
    return tone ? [`M${measure.index} → ${tone}`] : [];
  });
  const changeText = changes.length ? ` · ${changes.join(' · ')}` : '';
  return `<article class="notation-system"><header class="notation-system-header"><span>Système ${systemNumber} · mesures ${firstNumber}–${lastNumber}</span><span>${html(signatures)} · ${partition.voices.length} voix${html(changeText)}</span></header><div class="notation-system-rows" style="grid-template-columns:${gridTemplate};grid-template-rows:repeat(${rowCount},30px)">${cells.join('')}</div></article>`;
}

function hasLyrics(partition, voiceId, measures, selectedCouplet) {
  return measures.some((measure) => measure.units.some((unit, unitIndex) => partition.lyrics.couplets.some((couplet) =>
    Number(couplet.id) === selectedCouplet && couplet.voice === voiceId && couplet.entries.some((entry) => entry.measure === measure.index && entry.unit === unitIndex + 1),
  )));
}

function renderUnit(voiceData, selection, measureIndex, unitIndex, voiceId, mode) {
  if (mode === 'edit') {
    const raw = voiceData?.raw ?? '';
    return `<span class="notation-edit-cell" contenteditable="true" spellcheck="false" role="textbox" aria-label="Saisie Sol-fa, mesure ${measureIndex + 1}, unité ${unitIndex + 1}" data-edit-unit="" data-source="${html(raw)}" data-measure="${measureIndex}" data-unit="${unitIndex}" data-voice="${html(voiceId)}">${html(formattedUnit(voiceData))}</span>`;
  }
  if (!voiceData?.tokens?.length) return '<span class="empty-unit">&nbsp;</span>';
  return voiceData.tokens.map((token) => {
    if (token.type === 'dot' || token.type === 'comma') return `<span class="mrd-sub">${token.written}</span>`;
    if (token.type === 'hold') return '<span class="mrd-hold" title="Prolongation">–</span>';
    if (token.type !== 'note') return '';
    const slot = voiceData.slots.find((item) => item.tokenIndex === token.index);
    const position = slot?.position ?? '0/1';
    const event = voiceData.events[position];
    const isSelected = selection && selection.measureIndex === measureIndex && selection.unitIndex === unitIndex && selection.voiceId === voiceId && selection.position === position;
    const marked = Boolean(token.melisma || event?.melisma);
    return `<button class="mrd-note ${marked ? 'melisma-mark' : ''} ${isSelected ? 'selected-note' : ''}" type="button" data-note="" data-measure="${measureIndex}" data-unit="${unitIndex}" data-voice="${html(voiceId)}" data-position="${html(position)}" title="${html(token.written)}">${html(traditionalPitch(token))}</button>`;
  }).join('');
}

function formattedUnit(voiceData) {
  if (!voiceData?.tokens?.length) return '';
  return voiceData.tokens.map((token) => token.type === 'note' ? traditionalPitch(token) : token.type === 'hold' ? '–' : token.written).join('');
}

function tokenWidth(voiceData, mode) {
  if (!voiceData?.tokens?.length) return 1.8;
  if (mode === 'edit') return Math.max(1.8, (voiceData.raw?.length ?? 0) * 0.61 + 0.55);
  return voiceData.tokens.reduce((sum, token) => {
    if (token.type === 'note') return sum + Math.max(1, traditionalPitch(token).length * 0.58) + 0.16;
    return sum + (token.type === 'hold' ? 0.5 : 0.34);
  }, 0) + 0.55;
}
