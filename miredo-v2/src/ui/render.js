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
import { modulationAt } from '../domain/model.js';
import { defaultSeparatorForSignature, traditionalPitch } from '../domain/notation.js';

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
    .map((measure) => `<option value="${measure.index}">Mesure ${measure.index}</option>`)
    .join('');

  const mode = score.dataset.mode === 'edit' ? 'edit' : 'render';
  const ranges = systemRanges(partition, score.clientWidth, mode);
  score.innerHTML = ranges.map(([start, end], index) =>
    renderSystem(partition, start, end, index + 1, selection, selectedCouplet, mode)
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

function separatorForBoundary(measure, boundary) {
  const unit = measure.units[boundary];
  const stored = unit?.separatorBefore ?? measure.separatorBefore?.[boundary - 1];
  if (stored === '!' || stored === ':') return stored;
  return defaultSeparatorForSignature(measure.signature ?? { numerator: measure.units.length, denominator: 4 }, boundary);
}

function renderSystem(partition, start, end, systemNumber, selection, selectedCouplet, mode) {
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
        const marker = separatorForBoundary(measure, unitIndex + 1);
        columns.push({ type: 'separator', marker });
        map.separators.push(columns.length);
      }
    });

    columns.push({ type: 'bar', edge: 'end', double: measure.endBar === '||' });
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
        const content = renderUnit(voiceData, selection, globalMeasure, unitIndex, voice.id, mode);
        const editingClass = mode === 'edit' ? ' is-editing' : '';
        addCell(
          `notation-unit-cell${editingClass}`,
          gridColumn(map.units[unitIndex]),
          content,
          `data-grid-unit="${measure.index}:${unitIndex}"`,
          42
        );

        if (unitIndex < measure.units.length - 1) {
          const marker = separatorForBoundary(measure, unitIndex + 1);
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
      });
    });
    row += 1;

    // Rangée de paroles de la voix : une cellule par unité, alignée sur la
    // colonne de l'unité (règle du dépôt). En mode Édition la rangée est
    // toujours proposée, pour saisir le texte directement dans les cellules ;
    // en mode Rendu elle n'apparaît que si la voix porte des paroles.
    if (mode === 'edit' || hasLyrics(partition, voice.id, measures, selectedCouplet)) {
      addCell('notation-voice-label lyric-label', 1, '', '', 20);
      measureColumns.forEach((map, localMeasure) => {
        const measure = measures[localMeasure];
        measure.units.forEach((unit, unitIndex) => {
          const text = lyricTextAt(partition, voice.id, selectedCouplet, measure.index, unitIndex + 1);
          const editingClass = mode === 'edit' ? ' is-editing' : '';
          const content = mode === 'edit'
            ? `<span class="notation-edit-lyric" contenteditable="true" spellcheck="false" role="textbox"
              aria-label="Paroles, mesure ${measure.index}, unité ${unitIndex + 1}, ${html(voice.name)}"
              data-lyric-unit="" data-text="${html(text)}" data-measure="${start + localMeasure}"
              data-unit="${unitIndex}" data-voice="${html(voice.id)}">${html(text)}</span>`
            : html(text);
          addCell(`notation-lyric-cell${editingClass}`, gridColumn(map.units[unitIndex]), content, '', 20);
        });
      });
      row += 1;
    }
  });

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

  const firstNumber = measures[0]?.index ?? start + 1;
  const lastNumber = measures[measures.length - 1]?.index ?? end;
  const signatures = measures.map((measure) => `M${measure.index} ${measure.signature?.display ?? '4/4'}`).join(' · ');
  const changes = measures.flatMap((measure) => {
    const tone = modulationAt(partition, measure.index);
    return tone ? [`M${measure.index} → ${tone}`] : [];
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

function renderUnit(voiceData, selection, measureIndex, unitIndex, voiceId, mode) {
  if (mode === 'edit') {
    const raw = voiceData?.raw ?? '';
    return `<span class="notation-edit-cell" contenteditable="true" spellcheck="false"
      role="textbox" aria-label="Saisie Sol-fa, mesure ${measureIndex + 1}, unité ${unitIndex + 1}"
      data-edit-unit="" data-source="${html(raw)}" data-measure="${measureIndex}"
      data-unit="${unitIndex}" data-voice="${html(voiceId)}">${html(formattedUnit(voiceData))}</span>`;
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

    return `<button class="mrd-note ${marked ? 'melisma-mark' : ''} ${isSelected ? 'selected-note' : ''}"
      type="button" data-note="" data-measure="${measureIndex}" data-unit="${unitIndex}"
      data-voice="${html(voiceId)}" data-position="${html(position)}"
      title="${html(token.written)}">${html(traditionalPitch(token))}</button>`;
  }).join('');
}

function formattedUnit(voiceData) {
  if (!voiceData?.tokens?.length) return '';
  return voiceData.tokens.map((token) =>
    token.type === 'note' ? traditionalPitch(token)
      : token.type === 'hold' ? '–' : token.written
  ).join('');
}

function tokenWidth(voiceData, mode) {
  if (!voiceData?.tokens?.length) {
    if (mode === 'edit' && voiceData?.raw) return Math.max(1.8, voiceData.raw.length * 0.61 + 0.55);
    return 1.8;
  }
  if (mode === 'edit') return Math.max(1.8, (voiceData.raw?.length ?? 0) * 0.61 + 0.55);
  return voiceData.tokens.reduce((sum, token) => {
    if (token.type === 'note') return sum + Math.max(1, traditionalPitch(token).length * 0.58) + 0.16;
    return sum + (token.type === 'hold' ? 0.5 : 0.34);
  }, 0) + 0.55;
}
