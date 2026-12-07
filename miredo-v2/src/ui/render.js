// Rendu de la partition MireDo v2.
//
// La grille reprend le principe établi dans le dépôt
// (generateur-tableaux-rythmiques / partition-446.json) :
// - chaque unité native dispose d'une cellule distincte, partagée entre voix ;
// - les séparateurs `:` et `!` occupent des colonnes fixes alignées entre les
//   voix ; `!` est rendu comme une petite barre verticale, sans remplacer le
//   caractère source ;
// - la barre de mesure est une colonne verticale commune traversant toutes les
//   voix du système ; le crochet de système est affiché par défaut ;
// - les paroles restent alignées sous les unités et distinctes des événements
//   musicaux : chaque cellule de paroles est sur la colonne de son unité, et
//   en mode Édition le texte se saisit directement dans la cellule.
import { automaticTransitions, defaultSeparatorForSignature, noteDisplay } from '../domain/notation.js';
import { measureDisplayNumber } from '../domain/model.js';

const MAX_SYSTEM_MEASURES = 4;
const LABEL_WIDTH = 78;
const BRACE_WIDTH = 20;
const BAR_WIDTH = 17;
const SEP_WIDTH = 17;
const MIN_UNIT_WIDTH = 78;

const html = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export function renderScore(partition, selection, elements, selectedCouplet = 1) {
  const { score, summary, modulationMeasure } = elements;
  summary.textContent = `${partition.voices.length} voix · ${partition.measures.length} mesure${partition.measures.length === 1 ? '' : 's'}`;
  modulationMeasure.innerHTML = partition.measures
    .map((measure, index) => `<option value="${html(measure.id)}">Mesure ${measureDisplayNumber(partition, index)}</option>`)
    .join('');

  const mode = score.dataset.mode === 'edit' ? 'edit' : 'render';
  const editMode = score.dataset.editMode === 'lyrics' ? 'lyrics' : 'notes';
  const ranges = systemRanges(partition, score.clientWidth, mode);
  const transitions = automaticTransitions(partition);
  score.innerHTML = ranges.map(([start, end], index) =>
    renderSystem(partition, start, end, index + 1, selection, selectedCouplet, mode, editMode, transitions)
  ).join('');
}

function measureUnitWidth(measure, mode, voices) {
  return measure.units.reduce((sum, unit, index) => {
    const contentWidth = Math.max(
      MIN_UNIT_WIDTH / 21,
      ...voices.map((voice) => tokenWidth(unit.voices?.[voice.id], mode))
    ) * 21 + 10;
    const separatorWidth = index < measure.units.length - 1 ? SEP_WIDTH : 0;
    return sum + contentWidth + separatorWidth;
  }, 0);
}

function systemRanges(partition, availableWidth, mode) {
  const widthLimit = Math.max(360, (availableWidth || 960) - LABEL_WIDTH - BRACE_WIDTH - 20);
  const measureWidth = (measure) => {
    const leading = hasLeadingSeparator(measure) ? SEP_WIDTH : 0;
    return BAR_WIDTH + measureUnitWidth(measure, mode, partition.voices) + leading;
  };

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

function hasLeadingSeparator(measure) {
  if (measure.syntheticLeadingColon) return false;
  return Object.entries(measure.leadingColonByVoice ?? {}).some(([voiceId, marked]) =>
    Boolean(marked && !measure.syntheticLeadingColonByVoice?.[voiceId]))
    || Boolean(measure.leadingColon && !Object.keys(measure.syntheticLeadingColonByVoice ?? {}).length);
}

function separatorForBoundary(partition, measure, boundary) {
  const unit = measure.units[boundary];
  const stored = unit?.separatorBefore ?? measure.separatorBefore?.[boundary - 1];
  if (partition.layout?.notationDisposition === 'linear') return ':';
  if (stored === '!' || stored === ':') return stored;
  return defaultSeparatorForSignature(measure.signature ?? { numerator: measure.units.length, denominator: 4 }, boundary);
}

function hasModulationBar(partition, measureId, unitIndex) {
  if (partition.layout?.barline?.showModulation === false || unitIndex <= 0) return false;
  return (partition.annotations ?? []).some((item) => item.type === 'modulation'
    && item.measureId === measureId
    && Number(item.unitIndex ?? 0) === Number(unitIndex));
}

function renderSystem(partition, start, end, systemNumber, selection, selectedCouplet, mode, editMode, transitions) {
  const measures = partition.measures.slice(start, end);
  const showBrace = partition.layout?.barline?.showBracket !== false;
  const firstMeasureIsPickup = hasLeadingSeparator(measures[0] ?? {});
  const showInitialBar = !showBrace && !firstMeasureIsPickup;

  // Une seule grille de colonnes est partagée par toutes les voix et les paroles.
  const columns = [];
  if (showInitialBar) columns.push({ type: 'bar', edge: 'start' });

  const measureColumns = [];
  measures.forEach((measure, localMeasure) => {
    const map = { units: [], separators: [], leading: null };
    if (hasLeadingSeparator(measure)) {
      columns.push({ type: 'separator', marker: ':' });
      map.leading = columns.length;
    }

    measure.units.forEach((unit, unitIndex) => {
      const width = Math.max(
        MIN_UNIT_WIDTH / 21,
        ...partition.voices.map((voice) => tokenWidth(unit.voices?.[voice.id], mode))
      ) * 21 + 10;
      columns.push({ type: 'unit', measureIndex: start + localMeasure, unitIndex, width });
      map.units.push(columns.length);

      if (unitIndex < measure.units.length - 1) {
        const modulationBar = hasModulationBar(partition, measure.id, unitIndex + 1);
        const phraseBar = measure.units[unitIndex + 1]?.phraseBarBefore === true;
        const showPhraseBar = phraseBar && partition.layout?.barline?.showPhraseBars !== false;
        const marker = separatorForBoundary(partition, measure, unitIndex + 1);
        columns.push(showPhraseBar
          ? { type: 'bar', edge: 'phrase', double: true }
          : modulationBar
            ? { type: 'bar', edge: 'modulation' }
            : { type: 'separator', marker });
        map.separators.push(columns.length);
      }
    });

    const phraseDouble = measure.endBar === '||';
    columns.push({ type: 'bar', edge: 'end', double: (phraseDouble && partition.layout?.barline?.showPhraseBars !== false) || measure.endBar === 'final' });
    map.endBar = columns.length;
    measureColumns.push(map);
  });

  const gridHasBrace = showBrace;
  const dataColumnStart = gridHasBrace ? 3 : 2;
  const columnWidths = columns.map((column) => {
    if (column.type === 'unit') return `${column.width}px`;
    if (column.type === 'bar') return `${BAR_WIDTH}px`;
    return `${SEP_WIDTH}px`;
  });
  const gridTemplate = [
    `${LABEL_WIDTH}px`,
    ...(gridHasBrace ? [`${BRACE_WIDTH}px`] : []),
    ...columnWidths,
  ].join(' ');

  const cells = [];
  const rowHeights = [];
  let row = 1;
  const gridColumn = (columnIndex) => dataColumnStart + columnIndex - 1;
  const addCell = (className, column, content, attrs = '', rowHeight = 40) => {
    cells.push(`<div class="${className}" style="grid-column:${column};grid-row:${row}" ${attrs}>${content}</div>`);
    rowHeights[row - 1] = rowHeight;
  };

  partition.voices.forEach((voice) => {
    addCell(
      'notation-voice-label',
      1,
      `${html(voice.name)}${mode === 'edit'
        ? ` <button class="remove-voice" type="button" data-remove-voice="${html(voice.id)}" aria-label="Supprimer ${html(voice.name)}">×</button>`
        : ''}`,
      '',
      42
    );

    measureColumns.forEach((map, localMeasure) => {
      const measure = measures[localMeasure];
      if (map.leading !== null) {
        const marked = measure.leadingColonByVoice?.[voice.id] ?? measure.leadingColon;
        const visible = Boolean(
          marked
          && !measure.syntheticLeadingColon
          && !measure.syntheticLeadingColonByVoice?.[voice.id]
        );
        addCell(
          'notation-separator notation-leading-separator',
          gridColumn(map.leading),
          visible ? ':' : '',
          visible ? 'aria-label="Séparateur conservé au début du système"' : 'aria-hidden="true"',
          42
        );
      }

      measure.units.forEach((unit, unitIndex) => {
        const globalMeasure = start + localMeasure;
        const voiceData = unit.voices?.[voice.id];
        const content = renderUnit(voiceData, selection, globalMeasure, unitIndex, voice.id, mode, editMode, transitions,
          measure.id, measureDisplayNumber(partition, globalMeasure));
        const editingClass = mode === 'edit' ? ' is-editing' : '';
        addCell(
          `notation-unit-cell${editingClass}`,
          gridColumn(map.units[unitIndex]),
          content,
          `data-grid-unit="${measure.index}:${unitIndex}"`,
          42
        );

        if (unitIndex < measure.units.length - 1) {
          const separatorColumn = columns[map.separators[unitIndex] - 1];
          if (separatorColumn.type !== 'bar') {
            const marker = separatorForBoundary(partition, measure, unitIndex + 1);
            const contentMarker = marker === '!'
              ? '<span class="mrd-half-separator" role="img" aria-label="Séparateur de groupe"></span>'
              : ':';
            addCell(
              `notation-separator ${marker === '!' ? 'is-half' : 'is-unit'}`,
              gridColumn(map.separators[unitIndex]),
              contentMarker,
              marker === '!' ? 'aria-label="Petite barre de groupe"' : 'aria-label="Séparateur d’unité"',
              42
            );
          }
        }
      });
    });
    row += 1;

    // Rangée de paroles de la voix : une cellule par unité, alignée sur la
    // colonne de l'unité (règle du dépôt). En mode Édition la rangée est
    // toujours proposée, pour saisir le texte directement dans les cellules ;
    // en mode Rendu elle n'apparaît que si la voix porte des paroles.
    if ((mode === 'edit' && editMode === 'lyrics') || (mode === 'render' && hasLyrics(partition, voice.id, measures, selectedCouplet))) {
      addCell('notation-voice-label lyric-label', 1, '', '', 20);
      measureColumns.forEach((map, localMeasure) => {
        const measure = measures[localMeasure];
        measure.units.forEach((unit, unitIndex) => {
          const text = lyricTextAt(partition, voice.id, selectedCouplet, measure.index, unitIndex + 1);
          const lyricsEditing = mode === 'edit' && editMode === 'lyrics';
          const editingClass = lyricsEditing ? ' is-editing' : '';
          const content = lyricsEditing
            ? `<span class="notation-edit-lyric" contenteditable="true" spellcheck="false" role="textbox"
              aria-label="Paroles, mesure ${measureDisplayNumber(partition, start + localMeasure)}, unité ${unitIndex + 1}, ${html(voice.name)}"
              data-lyric-unit="" data-text="${html(text)}" data-measure="${start + localMeasure}"
              data-unit="${unitIndex}" data-voice="${html(voice.id)}">${html(text)}</span>`
            : html(text);
          addCell(`notation-lyric-cell${editingClass}`, gridColumn(map.units[unitIndex]), content, '', 20);
        });
      });
      row += 1;
    }
  });

  const informationItems = (partition.annotations ?? []).filter((item) =>
    item.category === 'information'
    && measures.some((measure) => measure.id === item.measureId));
  if (informationItems.length) {
    addCell('notation-voice-label lyric-label', 1, 'ℹ', '', 20);
    measureColumns.forEach((map, localMeasure) => {
      const measure = measures[localMeasure];
      measure.units.forEach((unit, unitIndex) => {
        const text = informationItems
          .filter((item) => item.measureId === measure.id && Number(item.unitIndex ?? 0) === unitIndex)
          .map((item) => `${item.family === 'dynamic' ? item.value.text : item.value.text}`)
          .join(' · ');
        addCell('notation-lyric-cell information-mark', gridColumn(map.units[unitIndex]), html(text), '', 20);
      });
    });
    row += 1;
  }

  const rowCount = Math.max(1, row - 1);
  if (showBrace) {
    cells.push(
      `<div class="notation-brace" style="grid-column:2;grid-row:1 / ${rowCount + 1}" aria-hidden="true"><svg viewBox="0 0 18 100" preserveAspectRatio="none"><path d="M17 1 C6 1 9 20 9 36 C9 46 5 48 1 50 C5 52 9 54 9 64 C9 80 6 99 17 99" /></svg></div>`
    );
  }

  // Les grandes barres sont une seule cellule verticale partagée par toutes les lignes.
  columns.forEach((column, index) => {
    if (column.type !== 'bar') return;
    const col = gridColumn(index + 1);
    cells.push(
      `<div class="notation-major-bar ${column.double ? 'is-double' : ''}" style="grid-column:${col};grid-row:1 / ${rowCount + 1}" aria-hidden="true"><i></i>${column.double ? '<i></i>' : ''}</div>`
    );
  });

  const firstNumber = measureDisplayNumber(partition, start);
  const lastNumber = measureDisplayNumber(partition, Math.max(start, end - 1));
  const signatures = measures.map((measure, index) => `M${measureDisplayNumber(partition, start + index)} ${measure.signature?.display ?? '4/4'}`).join(' · ');
  const changes = (partition.annotations ?? [])
    .filter((item) => item.type === 'modulation' && measures.some((measure) => measure.id === item.measureId))
    .sort((a, b) => partition.measures.findIndex((measure) => measure.id === a.measureId)
      - partition.measures.findIndex((measure) => measure.id === b.measureId) || Number(a.unitIndex ?? 0) - Number(b.unitIndex ?? 0))
    .map((item) => {
      const measureIndex = partition.measures.findIndex((measure) => measure.id === item.measureId);
      return `M${measureDisplayNumber(partition, measureIndex)} U${Number(item.unitIndex ?? 0) + 1} → ${item.value.referenceTone}`;
    });
  const changeText = changes.length ? ` · ${changes.join(' · ')}` : '';
  const rowTemplate = rowHeights.map((height) => `${height}px`).join(' ');

  return `<article class="notation-system" data-system="${systemNumber}">
    <header class="notation-system-header">
      <span>Système ${systemNumber} · mesures ${firstNumber}–${lastNumber}</span>
      <span>${html(signatures)} · ${partition.voices.length} voix${html(changeText)}</span>
    </header>
    <div class="notation-system-rows ${mode === 'edit' ? 'is-editing' : 'is-rendering'}"
      style="grid-template-columns:${gridTemplate};grid-template-rows:${rowTemplate}">
      ${cells.join('')}
    </div>
  </article>`;
}

// Règle du dépôt : un texte par cellule d'unité. Les entrées héritées d'un
// même emplacement restent jointes pour rester alignées dans la cellule.
function hasLyrics(partition, voiceId, measures, selectedCouplet) {
  return measures.some((measure) => measure.units.some((unit, unitIndex) =>
    partition.lyrics.couplets.some((couplet) =>
      Number(couplet.id) === selectedCouplet
      && couplet.voice === voiceId
      && couplet.entries.some((entry) => entry.measure === measure.index && entry.unit === unitIndex + 1)
    )
  ));
}

function lyricTextAt(partition, voiceId, coupletId, measureNumber, unitNumber) {
  const entries = partition.lyrics.couplets
    .filter((couplet) => Number(couplet.id) === coupletId && couplet.voice === voiceId)
    .flatMap((couplet) => couplet.entries.filter(
      (entry) => entry.measure === measureNumber && entry.unit === unitNumber
    ));
  return entries.map((entry) => String(entry.text ?? '').trim()).filter(Boolean).join(' ');
}

function renderUnit(voiceData, selection, measureIndex, unitIndex, voiceId, mode, editMode, transitions, measureId, displayNumber) {
  if (mode === 'edit' && editMode === 'notes') {
    const raw = voiceData?.raw ?? '';
    return `<span class="notation-edit-cell" contenteditable="true" spellcheck="false"
      role="textbox" aria-label="Saisie Sol-fa, mesure ${displayNumber}, unité ${unitIndex + 1}"
      data-edit-unit="" data-source="${html(raw)}" data-measure="${measureIndex}"
      data-unit="${unitIndex}" data-voice="${html(voiceId)}">${formattedUnit(voiceData, measureId, unitIndex, voiceId, transitions)}</span>`;
  }

  if (!voiceData?.tokens?.length) return '<span class="empty-unit" aria-hidden="true">&nbsp;</span>';
  return voiceData.tokens.map((token) => {
    if (token.type === 'dot' || token.type === 'comma') {
      return `<span class="mrd-sub">${token.written}</span>`;
    }
    if (token.type === 'hold') return '<span class="mrd-hold" title="Prolongation">–</span>';
    if (token.type !== 'note') return '';

    const slot = voiceData.slots.find((item) => item.tokenIndex === token.index);
    const position = slot?.position ?? '0/1';
    const event = voiceData.events[position];
    const isSelected = selection
      && selection.measureIndex === measureIndex
      && selection.unitIndex === unitIndex
      && selection.voiceId === voiceId
      && selection.position === position;
    const marked = Boolean(token.melisma || event?.melisma);

    const automatic = transitions.get(`${voiceId}:${measureId}:${unitIndex}:${position}`);
    return `<button class="mrd-note ${marked ? 'melisma-mark' : ''} ${isSelected ? 'selected-note' : ''}"
      type="button" data-note="" data-measure="${measureIndex}" data-unit="${unitIndex}"
      data-voice="${html(voiceId)}" data-position="${html(position)}"
      title="${html(token.written)}">${noteMarkup(token, automatic)}</button>`;
  }).join('');
}

function formattedUnit(voiceData, measureId, unitIndex, voiceId, transitions) {
  if (!voiceData?.tokens?.length) return '';
  return voiceData.tokens.map((token) => {
    if (token.type !== 'note') return token.type === 'hold' ? '–' : html(token.written);
    const slot = voiceData.slots.find((item) => item.tokenIndex === token.index);
    const automatic = transitions.get(`${voiceId}:${measureId}:${unitIndex}:${slot?.position ?? '0/1'}`);
    return noteMarkup(token, automatic, true);
  }).join('');
}

function noteMarkup(token, transition, editMode = false) {
  const pitch = html(noteDisplay(token));
  if (!transition) return pitch;
  const sup = `<sup class="mrd-transition-mark"${editMode ? ' data-auto-transition="" contenteditable="false"' : ''}>${html(transition)}</sup>`;
  return `<span class="mrd-transition-note">${sup}${pitch}</span>`;
}

function tokenWidth(voiceData, mode) {
  if (!voiceData?.tokens?.length) {
    if (mode === 'edit' && voiceData?.raw) return Math.max(1.8, voiceData.raw.length * 0.61 + 0.55);
    return 1.8;
  }
  if (mode === 'edit') return Math.max(1.8, (voiceData.raw?.length ?? 0) * 0.61 + 0.55);
  return voiceData.tokens.reduce((sum, token) => {
    if (token.type === 'note') return sum + Math.max(1, noteDisplay(token).length * 0.58) + 0.16;
    return sum + (token.type === 'hold' ? 0.5 : 0.34);
  }, 0) + 0.55;
}
