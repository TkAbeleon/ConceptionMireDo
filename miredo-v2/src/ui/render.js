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
import { buildTimeline } from '../domain/timeline.js';
import { automaticTransitions, defaultSeparatorForSignature, noteDisplay } from '../domain/notation.js';
import { isRepriseType, measureDisplayNumber, pickupPositionValue } from '../domain/model.js';
import { lyricLayoutSections, resolveLyricLayout } from '../domain/lyrics-layout.js';

// Rendu responsive : toutes les dimensions de la grille sont exprimées en `em`
// (la taille de note `--note-size` s'adapte à la largeur disponible) et les
// colonnes d'unité en `minmax(<min>em, <poids>fr)`. Chaque système occupe donc
// toute la largeur, comme une ligne justifiée de partition imprimée, et le
// nombre de mesures par système est recalculé selon la largeur (téléphone :
// une ou deux mesures ; grand écran : jusqu'à quatre).
const MAX_SYSTEM_MEASURES = 4;
const MIN_FONT = 13;
const MAX_FONT = 16;
const SYSTEM_PADDING = 26;       // padding + bordure d'un système (px)
const NARROW_WIDTH = 560;        // en dessous : libellés abrégés
const BRACE_EM = 1.25;
const BAR_EM = 0.95;
const SEP_EM = 0.95;
const LYRIC_SCALE = 0.78;        // taille des paroles par rapport aux notes (em)
const MARK_SCALE = 0.65;         // taille de la marque D.C.
const TRANSITION_EM = 0.6;       // espace réservé à une marque de transition

// Largeurs minimales d'une unité (em), configurables : une unité ne descend
// jamais en dessous, et s'élargit dès que son contenu est plus large.
export const renderConfig = { minUnitEm: 2.2, minEditUnitEm: 4.6 };
export function configureRender(overrides = {}) {
  for (const key of Object.keys(renderConfig)) {
    const value = Number(overrides[key]);
    if (Number.isFinite(value) && value > 0) renderConfig[key] = value;
  }
  return { ...renderConfig };
}

// Largeur réelle d'un texte (em, rapportée à la police de la partition) mesurée
// avec le canvas du navigateur ; estimation par caractère si indisponible
// (tests Node). Le résultat est mis en cache.
let measureContext;
const widthCache = new Map();
export function textEm(text, scale = 1) {
  const value = String(text ?? '');
  if (!value) return 0;
  const key = `${scale}|${value}`;
  if (widthCache.has(key)) return widthCache.get(key);
  let em;
  try {
    if (measureContext === undefined) {
      measureContext = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
      if (measureContext) measureContext.font = '100px Georgia, "Times New Roman", serif';
    }
    if (measureContext) em = (measureContext.measureText(value).width / 100) * scale;
  } catch { em = undefined; }
  em ??= value.length * 0.5 * scale;
  widthCache.set(key, em);
  return em;
}

const html = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

// Taille de note selon la largeur du conteneur (même formule pour le calcul
// des systèmes et pour le CSS).
export function scoreFontSize(width) {
  return Math.min(MAX_FONT, Math.max(MIN_FONT, 9 + (width || 960) * 0.008));
}

// Abréviation d'une voix pour les petits écrans et le mode Rendu (S, A, T, B…).
export function voiceAbbreviation(name) {
  const text = String(name ?? '').trim();
  if (!text) return '·';
  const words = text.split(/\s+/);
  if (words.length > 1) return words.map((word) => word[0].toUpperCase() + (/^\d+$/.test(word) ? word.slice(1) : '')).join('').slice(0, 3);
  return text.length <= 2 ? text : text[0].toUpperCase();
}

export function renderScore(partition, selection, elements, selectedCouplet = null, selectedLyricPass = 1) {
  const { score, summary, modulationMeasure } = elements;
  summary.textContent = `${partition.voices.length} voix · ${partition.measures.length} mesure${partition.measures.length === 1 ? '' : 's'}`;
  modulationMeasure.innerHTML = partition.measures
    .map((measure, index) => `<option value="${html(measure.id)}">Mesure ${measureDisplayNumber(partition, index)}</option>`)
    .join('');

  const mode = score.dataset.mode === 'edit' ? 'edit' : 'render';
  const readOnly = score.dataset.readonly === 'true';
  const editMode = score.dataset.editMode === 'lyrics' ? 'lyrics' : 'notes';
  const width = score.clientWidth || 960;
  const size = scoreFontSize(width);
  const narrow = width < NARROW_WIDTH;
  // Noms des voix : masqués par défaut en mode Rendu (partition imprimée),
  // option d'affichage ; toujours visibles en Édition (suppression, repérage).
  const showNames = mode === 'edit' || score.dataset.voiceNames === 'show';
  score.style?.setProperty('--note-size', `${size.toFixed(2)}px`);
  score.dataset.narrow = narrow ? 'true' : 'false';

  const context = { mode, editMode, size, narrow, showNames, readOnly, selectedCouplet, selectedLyricPass, innerWidth: width - SYSTEM_PADDING };
  const transitions = automaticTransitions(partition);
  context.transitions = transitions;
  context.repriseIssueIds = repriseIssueIds(partition);
  const ranges = systemRanges(partition, context);
  const printTitle = mode === 'render' && partition.title
    ? `<header class="score-print-title"><h2>${html(partition.title)}</h2></header>` : '';
  score.innerHTML = printTitle + ranges.map(([start, end], index) =>
    renderSystem(partition, start, end, index + 1, selection, context, transitions)
  ).join('');
  layoutRepriseMarks(score);
}

// Placement mesuré des indications : le trait reste sur l'ancre, mais le texte
// passe à sa gauche s'il dépasserait la partition, et deux textes qui se
// recouvriraient sont empilés. Sans mise en page (tests Node), rien ne change.
export function layoutRepriseMarks(root) {
  const grids = root?.matches?.('.notation-system-rows')
    ? [root] : root?.querySelectorAll?.('.notation-system-rows') ?? [];
  for (const grid of grids) {
    const marks = [...grid.querySelectorAll('.reprise-mark')];
    if (!marks.length) continue;
    const row = grid.querySelector('.notation-reprise-cell');
    if (!row?.getBoundingClientRect().width) continue;
    for (const mark of marks) { mark.classList.remove('is-before'); mark.style.top = ''; }
    const right = Math.max(...[...grid.children].map((cell) => cell.getBoundingClientRect().right));
    for (const mark of marks) {
      if (mark.getBoundingClientRect().right > right + 0.5) mark.classList.add('is-before');
    }
    const lanes = [];
    const boxes = marks.map((mark) => ({ mark, box: mark.getBoundingClientRect() }))
      .sort((a, b) => a.box.left - b.box.left);
    const height = Math.ceil(Math.max(...boxes.map(({ box }) => box.height)));
    for (const { mark, box } of boxes) {
      let lane = lanes.findIndex((end) => end <= box.left - 2);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = box.right;
      mark.style.top = `${lane * height}px`;
    }
    row.style.minHeight = lanes.length > 1 ? `${lanes.length * height}px` : '';
  }
}

function minUnitEm(mode) {
  return mode === 'edit' ? renderConfig.minEditUnitEm : renderConfig.minUnitEm;
}

// Largeur (em) d'une unité : le plus large de ses événements musicaux et de
// ses paroles, pour que ni les notes ni un long texte ne se chevauchent.
function unitContentEm(partition, measure, unitIndex, context, layout) {
  const { mode, selectedCouplet, transitions } = context;
  const measureIndex = partition.measures.indexOf(measure);
  const [clipStart, clipEnd] = mode === 'render'
    ? unitClipWindow(partition, measureIndex, unitIndex)
    : [0, 1];
  if (clipEnd <= clipStart) return 0;
  const unitMarks = repriseMarksAt(partition, measure.id, unitIndex);
  const notes = Math.max(0, ...partition.voices.map((voice, voiceIndex) => {
    let extra = 0;
    const prefix = `${voice.id}:${measure.id}:${unitIndex}:`;
    if (transitions) for (const key of transitions.keys()) if (key.startsWith(prefix)) { extra += TRANSITION_EM; break; }
    if (voiceIndex === 0 && unitMarks.length) {
      extra += unitMarks.reduce((sum, item) => sum + textEm(repriseText(item), MARK_SCALE) + 0.7, 0);
    }
    const base = noteEm(measure.units[unitIndex]?.voices?.[voice.id], mode, clipStart, clipEnd);
    return base ? base + extra : extra;
  }));
  // Toutes les lignes de couplets visibles participent à la largeur de l'unité.
  // Cela évite qu'une syllabe longue d'un couplet secondaire chevauche l'unité voisine.
  const coupletIds = displayedCoupletIds(partition, selectedCouplet);
  const lyrics = clipEnd > clipStart
    ? Math.max(0, ...layout.groups.flatMap((group) => coupletIds.flatMap((coupletId) => {
      const owner = coupletOwnerForGroup(partition, group, coupletId);
      return [1, 2].map((pass) =>
        lyricEm(lyricTextAt(partition, owner, coupletId, measure.index, unitIndex + 1, pass)));
    })))
    : 0;
  const minimum = minUnitEm(mode) * (mode === 'render' ? clipEnd - clipStart : 1);
  return Math.max(minimum, notes, lyrics);
}

function unitClipWindow(partition, measureIndex, unitIndex) {
  const first = partition.measures[0];
  if (first?.isPickup !== true || partition.measures.length < 2) return [0, 1];
  const pickupAt = pickupPositionValue(first);
  const whole = Math.floor(pickupAt);
  const fraction = pickupAt - whole;

  if (measureIndex === 0) {
    const signatureUnits = Number(first.signature?.numerator ?? 4);
    const sourceStartUnit = Math.max(0, signatureUnits - first.units.length);
    const firstPartialUnit = whole - sourceStartUnit;
    if (unitIndex < firstPartialUnit) return [0, 0];
    if (fraction > 1e-9 && unitIndex === firstPartialUnit) return [fraction, 1];
  }

  if (measureIndex === partition.measures.length - 1) {
    if (fraction > 1e-9) {
      if (unitIndex > whole) return [0, 0];
      if (unitIndex === whole) return [0, fraction];
    } else if (unitIndex >= whole) {
      return [0, 0];
    }
  }
  return [0, 1];
}

function visibleUnitTokens(voiceData, clipStart, clipEnd) {
  const tokens = voiceData?.tokens ?? [];
  if (clipStart <= 1e-9 && clipEnd >= 1 - 1e-9) return tokens;
  const visible = new Set((voiceData?.slots ?? [])
    .filter((slot) => slot.tokenIndex != null
      && Math.min(clipEnd, slot.start + slot.duration) > Math.max(clipStart, slot.start) + 1e-9)
    .map((slot) => slot.tokenIndex));
  return tokens.filter((token, index) => {
    if (token.type === 'note' || token.type === 'hold') return visible.has(index);
    if (token.type !== 'dot' && token.type !== 'comma') return false;
    let previous = index - 1;
    while (previous >= 0 && tokens[previous].type !== 'note' && tokens[previous].type !== 'hold') previous -= 1;
    let next = index + 1;
    while (next < tokens.length && tokens[next].type !== 'note' && tokens[next].type !== 'hold') next += 1;
    return previous >= 0 && next < tokens.length && visible.has(previous) && visible.has(next);
  });
}

function lyricEm(text) {
  return text ? textEm(text, LYRIC_SCALE) + 0.8 : 0;
}

function measureWidthEm(partition, measure, context) {
  const layout = resolveLyricLayout(partition, measure.index);
  const measureIndex = partition.measures.indexOf(measure);
  const units = measure.units.reduce((sum, unit, index) => {
    const [clipStart, clipEnd] = context.mode === 'render'
      ? unitClipWindow(partition, measureIndex, index)
      : [0, 1];
    if (clipEnd <= clipStart) return sum;
    const nextVisible = index < measure.units.length - 1
      && (context.mode !== 'render'
        || unitClipWindow(partition, measureIndex, index + 1)[1]
          > unitClipWindow(partition, measureIndex, index + 1)[0]);
    return sum + unitContentEm(partition, measure, index, context, layout)
      + (nextVisible ? SEP_EM : 0);
  }, 0);
  return BAR_EM + units + (hasLeadingSeparator(measure) ? SEP_EM : 0);
}

function labelWidthPx(context) {
  const { mode, narrow, size, showNames } = context;
  if (!showNames) return 0;
  if (mode === 'render') return size * 1.8;
  return narrow ? size * 2.6 : 82;
}

// Les systèmes suivent la largeur disponible. Des sauts de ligne sont aussi
// imposés : `layout.lineBreaks` (numéros de mesures après lesquelles la
// partition passe à la ligne, comme dans les partitions réelles) et le début
// d'une nouvelle disposition de paroles (le mode des paroles ne change pas en
// cours de système).
function systemRanges(partition, context) {
  const { size, innerWidth } = context;
  const showBrace = partition.layout?.barline?.showBracket !== false;
  const limit = Math.max(size * 11, innerWidth - labelWidthPx(context) - (showBrace ? BRACE_EM * size : 0) - 6);

  const breakBefore = new Set();
  for (const value of partition.layout?.lineBreaks ?? []) {
    const after = Number(value);
    if (Number.isFinite(after) && after >= 1) breakBefore.add(after);
  }
  for (const section of lyricLayoutSections(partition)) {
    if (section.from > 1) breakBefore.add(section.from - 1);
  }

  // Passages délimités par les sauts imposés ; chacun est réparti en systèmes.
  const count = partition.measures.length;
  const widths = partition.measures.map((measure) => measureWidthEm(partition, measure, context) * size);
  const fits = (from, to) => to - from <= MAX_SYSTEM_MEASURES
    && (to - from <= 1 || widths.slice(from, to).reduce((sum, value) => sum + value, 0) <= limit);

  const ranges = [];
  let segmentStart = 0;
  for (let index = 1; index <= count; index += 1) {
    if (index < count && !breakBefore.has(index)) continue;
    ranges.push(...splitSegment(segmentStart, index, fits));
    segmentStart = index;
  }
  return ranges;
}

// Répartit un passage en systèmes : le nombre minimal de lignes qui tiennent
// dans la largeur, avec des lignes de taille voisine (2 + 2 plutôt que 3 + 1),
// comme sur une partition imprimée.
function splitSegment(from, to, fits) {
  const greedy = () => {
    const parts = [];
    let start = from;
    while (start < to) {
      let end = start + 1;
      while (end < to && fits(start, end + 1)) end += 1;
      parts.push([start, end]);
      start = end;
    }
    return parts;
  };
  const lines = greedy().length;
  if (lines <= 1) return [[from, to]];
  const base = Math.floor((to - from) / lines);
  const extra = (to - from) % lines;
  const parts = [];
  let start = from;
  for (let line = 0; line < lines; line += 1) {
    const end = start + base + (line < extra ? 1 : 0);
    parts.push([start, end]);
    start = end;
  }
  return parts.every(([x, y]) => y > x && fits(x, y)) ? parts : greedy();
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

function renderSystem(partition, start, end, systemNumber, selection, context, transitions) {
  const { mode, editMode, selectedCouplet } = context;
  const measures = partition.measures.slice(start, end);
  const showBrace = partition.layout?.barline?.showBracket !== false;
  const firstMeasureIsPickup = hasLeadingSeparator(measures[0] ?? {});
  const showInitialBar = !showBrace && !firstMeasureIsPickup;
  // Disposition des paroles en vigueur dans ce système (un changement de
  // disposition impose un nouveau système).
  const lyricLayout = resolveLyricLayout(partition, measures[0]?.index ?? 1);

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
      const [clipStart, clipEnd] = mode === 'render'
        ? unitClipWindow(partition, start + localMeasure, unitIndex)
        : [0, 1];
      const visible = clipEnd > clipStart;
      if (!visible) {
        map.units.push(null);
        if (unitIndex < measure.units.length - 1) map.separators.push(null);
        return;
      }

      const em = unitContentEm(partition, measure, unitIndex, context, lyricLayout);
      columns.push({ type: 'unit', measureIndex: start + localMeasure, unitIndex, em });
      map.units.push(columns.length);

      if (unitIndex < measure.units.length - 1) {
        const [nextClipStart, nextClipEnd] = mode === 'render'
          ? unitClipWindow(partition, start + localMeasure, unitIndex + 1)
          : [0, 1];
        if (nextClipEnd <= nextClipStart) {
          map.separators.push(null);
          return;
        }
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
    const isCompensatingFinal = partition.measures[0]?.isPickup === true
      && partition.measures.length > 1
      && start + localMeasure === partition.measures.length - 1;
    columns.push({
      type: 'bar', edge: 'end',
      double: (phraseDouble && partition.layout?.barline?.showPhraseBars !== false) || measure.endBar === 'final',
      compensatingFinal: isCompensatingFinal,
    });
    map.endBar = columns.length;
    measureColumns.push(map);
  });

  const gridHasBrace = showBrace;
  const dataColumnStart = gridHasBrace ? 3 : 2;
  const gridTemplate = [
    'max-content',
    ...(gridHasBrace ? [`${BRACE_EM}em`] : []),
    ...columns.map((column) => trackFor(column.type, column.em)),
  ].join(' ');

  const cells = [];
  let row = 1;
  const gridColumn = (columnIndex) => dataColumnStart + columnIndex - 1;
  const addCell = (className, column, content, attrs = '') => {
    cells.push(`<div class="${className}" style="grid-column:${column};grid-row:${row}" ${attrs}>${content}</div>`);
  };

  // Rangée des indications de reprise (D.C., S_x, D.S._x) : commune à la
  // partition, au-dessus de la première voix, alignée sur l'unité et la
  // sous-position exactes. Les indications ne sont jamais écrites dans les
  // cellules des voix.
  const systemMarks = (partition.annotations ?? []).filter((item) =>
    isRepriseType(item.type) && measures.some((measure) => measure.id === item.measureId));
  const musicRowStart = systemMarks.length ? 2 : 1;
  if (systemMarks.length) {
    addCell('notation-voice-label no-name reprise-label', 1, '', 'aria-hidden="true"');
    measureColumns.forEach((map, localMeasure) => {
      const measure = measures[localMeasure];
      measure.units.forEach((unit, unitIndex) => {
        if (map.units[unitIndex] == null) return;
        const [clipStart, clipEnd] = mode === 'render'
          ? unitClipWindow(partition, start + localMeasure, unitIndex)
          : [0, 1];
        const marks = clipEnd > clipStart ? repriseMarksAt(partition, measure.id, unitIndex) : [];
        addCell('notation-reprise-cell', gridColumn(map.units[unitIndex]),
          marks.map((item) => renderRepriseMark(item, context.repriseIssueIds)).join(''),
          `data-reprise-unit="${measure.index}:${unitIndex}"`);
      });
    });
    row += 1;
  }

  // Une rangée par couplet et par groupe de voix. Chaque syllabe reste dans
  // la colonne de son unité musicale ; le numéro identifie explicitement le couplet.
  // `selectedCouplet === null` signifie que tous les couplets doivent être visibles.
  const addLyricRows = (group) => {
    const lyricsEditing = mode === 'edit' && editMode === 'lyrics';
    const coupletIds = displayedCoupletIds(partition, selectedCouplet);
    const groupNames = group.voices.map((id) => partition.voices.find((voice) => voice.id === id)?.name ?? id);

    coupletIds.forEach((coupletId) => {
      const owner = coupletOwnerForGroup(partition, group, coupletId);
      const hasVisibleText = mode === 'render'
        && hasLyrics(partition, owner, measures, coupletId, context.selectedLyricPass);
      if (!lyricsEditing && !hasVisibleText) return;

      const label = `<span class="lyric-couplet-number" title="Couplet ${coupletId}">${coupletId}</span>`;
      addCell('notation-voice-label lyric-label lyric-couplet-label', 1, label, `data-couplet-row="${coupletId}"`);

      measureColumns.forEach((map, localMeasure) => {
        const measure = measures[localMeasure];
        measure.units.forEach((unit, unitIndex) => {
          if (map.units[unitIndex] == null) return;
          const [clipStart, clipEnd] = mode === 'render'
            ? unitClipWindow(partition, start + localMeasure, unitIndex)
            : [0, 1];
          const text = clipEnd > clipStart
            ? lyricTextAt(partition, owner, coupletId, measure.index, unitIndex + 1, context.selectedLyricPass)
            : '';
          const editingClass = lyricsEditing ? ' is-editing' : '';
          const content = lyricsEditing
            ? `<span class="notation-edit-lyric" contenteditable="true" spellcheck="false" role="textbox"
              aria-label="Couplet ${coupletId}, mesure ${measureDisplayNumber(partition, start + localMeasure)}, unité ${unitIndex + 1}, ${html(groupNames.join(' et '))}"
              data-lyric-unit="" data-couplet="${coupletId}" data-text="${html(text)}"
              data-measure="${start + localMeasure}" data-unit="${unitIndex}" data-voice="${html(owner)}">${html(text)}</span>`
            : html(text);
          addCell(`notation-lyric-cell${editingClass}`, gridColumn(map.units[unitIndex]), content);
        });
      });
      row += 1;
    });
  };

  let lastMusicVoiceRow = 0;
  partition.voices.forEach((voice) => {
    addCell(
      `notation-voice-label${context.showNames ? '' : ' no-name'}`,
      1,
      context.showNames
        ? `<span class="voice-name-full">${html(voice.name)}</span><abbr class="voice-name-abbr" title="${html(voice.name)}">${html(voiceAbbreviation(voice.name))}</abbr>${mode === 'edit'
          ? ` <button class="remove-voice" type="button" data-remove-voice="${html(voice.id)}" aria-label="Supprimer ${html(voice.name)}">×</button>`
          : ''}`
        : ''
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
          visible ? 'aria-label="Séparateur conservé au début du système"' : 'aria-hidden="true"'
        );
      }

      measure.units.forEach((unit, unitIndex) => {
        if (map.units[unitIndex] == null) return;
        const globalMeasure = start + localMeasure;
        const voiceData = unit.voices?.[voice.id];
        const [clipStart, clipEnd] = mode === 'render'
          ? unitClipWindow(partition, globalMeasure, unitIndex)
          : [0, 1];
        let content = renderUnit(voiceData, selection, globalMeasure, unitIndex, voice.id, mode, editMode, transitions,
          measure.id, measureDisplayNumber(partition, globalMeasure), context.readOnly, clipStart, clipEnd);
        const editingClass = mode === 'edit' ? ' is-editing' : '';
        addCell(
          `notation-unit-cell${editingClass}`,
          gridColumn(map.units[unitIndex]),
          content,
          `data-grid-unit="${measure.index}:${unitIndex}"`
        );

        if (unitIndex < measure.units.length - 1 && map.separators[unitIndex] != null) {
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
              marker === '!' ? 'aria-label="Petite barre de groupe"' : 'aria-label="Séparateur d’unité"'
            );
          }
        }
      });
    });
    row += 1;
    // Mémorise la dernière rangée musicale avant d'ajouter les paroles placées dessous.
    lastMusicVoiceRow = row - 1;

    // Paroles communes à un groupe de voix : sous la dernière voix du groupe
    // (sous la basse, ou entre l'alto et le ténor) ; paroles propres : sous la voix.
    lyricLayout.groups.filter((group) => group.after === voice.id).forEach(addLyricRows);
  });

  const informationItems = (partition.annotations ?? []).filter((item) =>
    item.category === 'information'
    && measures.some((measure) => measure.id === item.measureId));
  if (informationItems.length) {
    addCell('notation-voice-label lyric-label', 1, 'ℹ');
    measureColumns.forEach((map, localMeasure) => {
      const measure = measures[localMeasure];
      measure.units.forEach((unit, unitIndex) => {
        if (map.units[unitIndex] == null) return;
        const [clipStart, clipEnd] = mode === 'render'
          ? unitClipWindow(partition, start + localMeasure, unitIndex)
          : [0, 1];
        const text = clipEnd > clipStart
          ? informationItems
            .filter((item) => item.measureId === measure.id && Number(item.unitIndex ?? 0) === unitIndex)
            .map((item) => `${item.family === 'dynamic' ? item.value.text : item.value.text}`)
            .join(' · ')
          : '';
        addCell('notation-lyric-cell information-mark', gridColumn(map.units[unitIndex]), html(text));
      });
    });
    row += 1;
  }

  const rowCount = Math.max(1, row - 1);
  // L'accolade et les grandes barres encadrent les portées musicales seulement.
  // Les lignes de paroles restent sous la dernière voix, sans agrandir ce groupe.
  const musicRowsEnd = Math.max(2, lastMusicVoiceRow + 1);
  if (showBrace) {
    cells.push(
      `<div class="notation-brace" style="grid-column:2;grid-row:${musicRowStart} / ${musicRowsEnd}" aria-hidden="true"><svg viewBox="0 0 18 100" preserveAspectRatio="none"><path d="M17 1 C6 1 9 20 9 36 C9 46 5 48 1 50 C5 52 9 54 9 64 C9 80 6 99 17 99" /></svg></div>`
    );
  }
  columns.forEach((column, index) => {
    if (column.type !== 'bar') return;
    const col = gridColumn(index + 1);
    cells.push(
`<div class="notation-major-bar ${column.double ? 'is-double' : ''} ${column.compensatingFinal ? 'is-compensating-end' : ''}" style="grid-column:${col};grid-row:${musicRowStart} / ${musicRowsEnd}" ${column.compensatingFinal ? 'title="Fin de mesure raccourcie par compensation de l’anacrouse"' : 'aria-hidden="true"'}><i></i>${column.double ? '<i></i>' : ''}</div>`
    );
  });

  const firstNumber = measureDisplayNumber(partition, start);
  const lastNumber = measureDisplayNumber(partition, Math.max(start, end - 1));
  const hasPickup = partition.measures[0]?.isPickup === true;
  const pickupAt = hasPickup ? pickupPositionValue(partition.measures[0]) : 0;
  const pickupLabel = Number(pickupAt.toFixed(4)).toString().replace('.', ',');
  const signatures = measures.map((measure, index) => {
    const absoluteIndex = start + index;
    const base = `M${measureDisplayNumber(partition, absoluteIndex)} ${measure.signature?.display ?? '4/4'}`;
    if (hasPickup && absoluteIndex === 0) return `${base} · anacrouse à ${pickupLabel}`;
    if (hasPickup && partition.measures.length > 1 && absoluteIndex === partition.measures.length - 1) {
      return `${base} · fin à ${pickupLabel}`;
    }
    return base;
  }).join(' · ');
  const changes = (partition.annotations ?? [])
    .filter((item) => item.type === 'modulation' && measures.some((measure) => measure.id === item.measureId))
    .sort((a, b) => partition.measures.findIndex((measure) => measure.id === a.measureId)
      - partition.measures.findIndex((measure) => measure.id === b.measureId) || Number(a.unitIndex ?? 0) - Number(b.unitIndex ?? 0))
    .map((item) => {
      const measureIndex = partition.measures.findIndex((measure) => measure.id === item.measureId);
      return `M${measureDisplayNumber(partition, measureIndex)} U${Number(item.unitIndex ?? 0) + 1} → ${item.value.referenceTone}`;
    });
  const changeText = changes.length ? ` · ${changes.join(' · ')}` : '';

  return `<article class="notation-system" data-system="${systemNumber}">
    <header class="notation-system-header">
      <span>Système ${systemNumber} · mesures ${firstNumber}–${lastNumber}</span>
      <span class="notation-system-details">${html(signatures)} · ${partition.voices.length} voix${html(changeText)}</span>
    </header>
    <div class="notation-system-rows ${mode === 'edit' ? 'is-editing' : 'is-rendering'}"
      style="grid-template-columns:${gridTemplate};grid-template-rows:repeat(${rowCount}, auto)">
      ${cells.join('')}
    </div>
  </article>`;
}

// Colonne d'unité : largeur minimale du contenu, extensible au prorata de ce
// contenu pour que le système occupe toute la largeur disponible.
function trackFor(type, em) {
  if (type === 'unit') return `minmax(${em.toFixed(2)}em, ${em.toFixed(2)}fr)`;
  return `${type === 'bar' ? BAR_EM : SEP_EM}em`;
}

// Recalcule les colonnes d'un système pendant la saisie, sans tout redessiner
// (le focus de la cellule en cours d'édition est conservé).
export function resizeSystemGrid(grid) {
  if (!grid) return;
  const edit = grid.classList.contains('is-editing');
  const tracks = [];
  for (const cell of grid.children) {
    const column = Number.parseInt(cell.style.gridColumn, 10);
    if (!Number.isFinite(column) || column < 1) continue;
    let track = tracks[column - 1] ?? { type: 'separator', em: 0 };
    if (cell.classList.contains('notation-voice-label')) track = { type: 'label' };
    else if (cell.classList.contains('notation-brace')) track = { type: 'brace' };
    else if (cell.classList.contains('notation-major-bar')) track = { type: 'bar' };
    else if (cell.classList.contains('notation-unit-cell') || cell.classList.contains('notation-lyric-cell')) {
      let em = edit ? renderConfig.minEditUnitEm : renderConfig.minUnitEm;
      if (cell.classList.contains('notation-unit-cell')) {
        const source = cell.querySelector('[data-edit-unit]')?.dataset.source ?? cell.textContent ?? '';
        em = Math.max(em, edit ? textEm(source) + 1.2 : 0);
      } else {
        em = Math.max(em, lyricEm((cell.textContent ?? '').trim()));
      }
      track = { type: 'unit', em: Math.max(track.type === 'unit' ? track.em : 0, em) };
    } else if (!tracks[column - 1]) {
      track = { type: 'separator', em: 0 };
    } else {
      continue;
    }
    tracks[column - 1] = track;
  }
  grid.style.gridTemplateColumns = tracks.map((track) => {
    if (!track || track.type === 'label') return 'max-content';
    if (track.type === 'brace') return `${BRACE_EM}em`;
    return trackFor(track.type, track.em);
  }).join(' ');
  layoutRepriseMarks(grid);
}

// Couplets affichés : null = tous ; un identifiant = un seul couplet.
function displayedCoupletIds(partition, selectedCouplet) {
  if (selectedCouplet != null) return [Number(selectedCouplet)];
  const ids = [...new Set((partition.lyrics?.couplets ?? [])
    .map((couplet) => Number(couplet.id))
    .filter(Number.isFinite))].sort((a, b) => a - b);
  return ids.length ? ids : [1];
}

// Dans un groupe de voix, une seule voix porte la ligne de chaque couplet.
// Si plusieurs voix contiennent un texte dans le même groupe, la première
// selon l'ordre musical est retenue, comme pour les paroles communes.
function coupletOwnerForGroup(partition, group, coupletId) {
  const records = (partition.lyrics?.couplets ?? [])
    .filter((couplet) => Number(couplet.id) === Number(coupletId));
  return group.voices.find((voiceId) => records.some((couplet) =>
    couplet.voice === voiceId && (couplet.entries ?? []).some((entry) =>
      String(entry.text ?? '').trim() || String(entry.secondPassText ?? '').trim()
    )
  )) ?? group.owner;
}

// Une variante vide signifie qu'aucune parole n'est chantée à cet endroit
// au second passage. Sans variante explicite, le premier texte est réutilisé.
function lyricTextForPass(entry, pass) {
  if (Number(pass) === 2 && Object.hasOwn(entry, 'secondPassText')) {
    return String(entry.secondPassText ?? '').trim();
  }
  return String(entry.text ?? '').trim();
}

function hasLyrics(partition, voiceId, measures, selectedCouplet, pass = 1) {
  return measures.some((measure) => measure.units.some((unit, unitIndex) =>
    partition.lyrics.couplets.some((couplet) =>
      Number(couplet.id) === selectedCouplet
      && couplet.voice === voiceId
      && couplet.entries.some((entry) => entry.measure === measure.index
        && entry.unit === unitIndex + 1
        && lyricTextForPass(entry, pass))
    )
  ));
}

function lyricTextAt(partition, voiceId, coupletId, measureNumber, unitNumber, pass = 1) {
  const entries = partition.lyrics.couplets
    .filter((couplet) => Number(couplet.id) === coupletId && couplet.voice === voiceId)
    .flatMap((couplet) => couplet.entries.filter(
      (entry) => entry.measure === measureNumber && entry.unit === unitNumber
    ));
  return entries.map((entry) => lyricTextForPass(entry, pass)).filter(Boolean).join(' ');
}

function renderUnit(voiceData, selection, measureIndex, unitIndex, voiceId, mode, editMode, transitions, measureId, displayNumber, readOnly = false, clipStart = 0, clipEnd = 1) {
  if (mode === 'edit' && editMode === 'notes') {
    const raw = voiceData?.raw ?? '';
    return `<span class="notation-edit-cell" contenteditable="true" spellcheck="false"
      role="textbox" aria-label="Saisie Sol-fa, mesure ${displayNumber}, unité ${unitIndex + 1}"
      data-edit-unit="" data-source="${html(raw)}" data-measure="${measureIndex}"
      data-unit="${unitIndex}" data-voice="${html(voiceId)}">${formattedUnit(voiceData, measureId, unitIndex, voiceId, transitions)}</span>`;
  }

  const tokens = visibleUnitTokens(voiceData, clipStart, clipEnd);
  if (!tokens.length) return '<span class="empty-unit" aria-hidden="true">&nbsp;</span>';
  return tokens.map((token) => {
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
    const tag = readOnly ? 'span' : 'button';
    const control = readOnly ? 'role="img" aria-label="' + html(token.written) + '"' : 'type="button"';
    const selectedClass = isSelected && !readOnly ? 'selected-note' : '';
    return `<${tag} class="mrd-note ${marked ? 'melisma-mark' : ''} ${selectedClass}"
      ${control} data-note="" data-measure="${measureIndex}" data-unit="${unitIndex}"
      data-voice="${html(voiceId)}" data-position="${html(position)}"
      title="${html(token.written)}">${noteMarkup(token, automatic)}</${tag}>`;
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

// Largeur (em) des événements musicaux d'une unité pour une voix.
function noteEm(voiceData, mode, clipStart = 0, clipEnd = 1) {
  if (mode === 'edit') {
    const raw = voiceData?.raw ?? '';
    return raw ? textEm(raw) + 1.2 : 0;
  }
  const tokens = visibleUnitTokens(voiceData, clipStart, clipEnd);
  if (!tokens.length) return 0;
  return tokens.reduce((sum, token) => {
    if (token.type === 'note') return sum + Math.max(0.9, textEm(noteDisplay(token))) + 0.15;
    return sum + (token.type === 'hold' ? 0.75 : 0.4);
  }, 0) + 0.8;
}


// ---- Indications de reprise : D.C., S_x, D.S._x ---------------------------------

function repriseMarksAt(partition, measureId, unitIndex) {
  return (partition.annotations ?? []).filter((item) => isRepriseType(item.type)
    && item.measureId === measureId && Number(item.unitIndex ?? 0) === Number(unitIndex));
}

function repriseText(item) {
  if (item.type === 'daCapo') return 'D.C.';
  return item.type === 'segno' ? `S${item.number}` : `D.S.${item.number}`;
}

function repriseIssueIds(partition) {
  if (!(partition.annotations ?? []).some((item) => isRepriseType(item.type))) return new Set();
  try {
    return new Set(buildTimeline(partition).repriseIssues.map((entry) => entry.id));
  } catch {
    return new Set();
  }
}

function fractionOffset(position) {
  const [numerator, denominator] = String(position ?? '0/1').split('/').map(Number);
  return denominator > 0 ? Math.min(1, Math.max(0, numerator / denominator)) : 0;
}

function renderRepriseMark(item, issueIds = new Set()) {
  const position = item.position ?? '0/1';
  const plain = item.type === 'daCapo' ? 'D.C.'
    : item.type === 'segno' ? `S_${item.number}` : `D.S._${item.number}`;
  const label = item.type === 'daCapo' ? 'D.C.'
    : item.type === 'segno' ? `S<sub>${html(item.number)}</sub>` : `D.S.<sub>${html(item.number)}</sub>`;
  const invalid = issueIds.has(item.id) ? ' has-issue' : '';
  return `<span class="reprise-mark reprise-${item.type}${invalid}" data-reprise-id="${html(item.id ?? '')}" `
    + `data-reprise-type="${item.type}" style="left:${(fractionOffset(position) * 100).toFixed(2)}%" `
    + `title="${html(plain)} · position ${html(position)}${invalid ? ' · indication invalide' : ''}" `
    + `aria-label="${html(plain)}">${label}</span>`;
}
