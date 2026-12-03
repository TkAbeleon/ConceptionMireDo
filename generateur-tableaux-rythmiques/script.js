'use strict';

/*
 * Les marqueurs fixes (':' et '|') occupent leurs propres cellules.
 * Les cellules vides, placées avant, entre et après ces marqueurs, sont éditables.
 * Le caractère '!' est uniquement une convention de discussion : le rendu utilise '|'.
 */
/*
 * Chaque tableau décrit les séparateurs FIXES entre les cellules de texte.
 * ':' = séparateur d'unité Sol-fa.
 * '|' = petite barre de groupe, correspondant au séparateur source '!' :
 *       elle est dessinée dans une seule ligne, contrairement à la grande barre.
 *
 * Les modèles ci-dessous suivent les regroupements explicitement documentés
 * dans « 05 - Rythme et durée » du dépôt ConceptionMireDo.
 */
const TEMPLATES = Object.freeze({
  '2/4': [':'],
  '3/4': [':', ':'],
  '4/4': [':', '|', ':'],
  '5/4': [':', ':', ':', ':'],
  '6/4': [':', ':', '|', ':', ':'],
  '7/4': [':', ':', ':', ':', ':', ':'],
  '3/8': [':', ':'],
  '6/8': [':', ':', '|', ':', ':'],
  '9/8': [':', ':', '|', ':', ':', '|', ':', ':']
});
const MIN_LINES = 1;
const MAX_LINES = 30;
const MAX_MEASURES_PER_ADD = 30;

const lineCountInput = document.querySelector('#line-count');
const lineMinusButton = document.querySelector('#line-minus');
const linePlusButton = document.querySelector('#line-plus');
const addMeasuresForm = document.querySelector('#add-measures-form');
const signatureSelect = document.querySelector('#signature');
const measureCountInput = document.querySelector('#measure-count');
const measureList = document.querySelector('#measure-list');
const clearMeasuresButton = document.querySelector('#clear-measures');
const lineNumbers = document.querySelector('#line-numbers');
const scoreGrid = document.querySelector('#score-grid');
const scoreLayout = document.querySelector('#score-layout');
const emptyState = document.querySelector('#empty-state');
const previewSummary = document.querySelector('#preview-summary');
const printButton = document.querySelector('#print-button');

let lineCount = 4;
let nextMeasureId = 1;
let measures = [];

function clampInteger(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function createMeasure(signature) {
  const template = TEMPLATES[signature] || TEMPLATES['4/4'];
  return {
    id: nextMeasureId++,
    signature,
    cells: Array.from({ length: lineCount }, () => Array(template.length + 1).fill(''))
  };
}

function setLineCount(value) {
  const newCount = clampInteger(value, MIN_LINES, MAX_LINES, lineCount);
  lineCount = newCount;
  lineCountInput.value = String(lineCount);

  for (const measure of measures) {
    while (measure.cells.length < lineCount) {
      measure.cells.push(Array((TEMPLATES[measure.signature] || TEMPLATES['4/4']).length + 1).fill(''));
    }
    if (measure.cells.length > lineCount) {
      measure.cells.length = lineCount;
    }
  }
  render();
}

function addMeasures(signature, quantity) {
  const count = clampInteger(quantity, 1, MAX_MEASURES_PER_ADD, 1);
  for (let i = 0; i < count; i += 1) {
    measures.push(createMeasure(signature));
  }
  render();
}

function changeMeasureSignature(measureId, newSignature) {
  const measure = measures.find(item => item.id === measureId);
  if (!measure || !TEMPLATES[newSignature]) return;
  const template = TEMPLATES[newSignature];
  measure.signature = newSignature;
  measure.cells = Array.from({ length: lineCount }, () => Array(template.length + 1).fill(''));
  render();
}

function removeMeasure(measureId) {
  measures = measures.filter(item => item.id !== measureId);
  render();
}

function updateEditableCell(measureId, rowIndex, cellIndex, value) {
  const measure = measures.find(item => item.id === measureId);
  if (!measure || !measure.cells[rowIndex] || !(cellIndex in measure.cells[rowIndex])) return;
  measure.cells[rowIndex][cellIndex] = value;
}

function renderMeasureList() {
  measureList.replaceChildren();

  measures.forEach((measure, index) => {
    const chip = document.createElement('div');
    chip.className = 'measure-chip';

    const number = document.createElement('span');
    number.textContent = `Mesure ${index + 1}`;

    const select = document.createElement('select');
    select.setAttribute('aria-label', `Signature de la mesure ${index + 1}`);
    Object.keys(TEMPLATES).forEach(signature => {
      const option = document.createElement('option');
      option.value = signature;
      option.textContent = signature;
      option.selected = signature === measure.signature;
      select.append(option);
    });
    select.addEventListener('change', () => changeMeasureSignature(measure.id, select.value));

    const removeButton = document.createElement('button');
    removeButton.className = 'remove-measure';
    removeButton.type = 'button';
    removeButton.textContent = '×';
    removeButton.title = `Supprimer la mesure ${index + 1}`;
    removeButton.setAttribute('aria-label', `Supprimer la mesure ${index + 1}`);
    removeButton.addEventListener('click', () => removeMeasure(measure.id));

    chip.append(number, select, removeButton);
    measureList.append(chip);
  });
}

function renderScore() {
  const hasMeasures = measures.length > 0;
  emptyState.hidden = hasMeasures;
  scoreLayout.hidden = !hasMeasures;
  previewSummary.textContent = `${lineCount} ligne${lineCount > 1 ? 's' : ''} · ${measures.length} mesure${measures.length > 1 ? 's' : ''}`;

  lineNumbers.replaceChildren();
  scoreGrid.replaceChildren();
  if (!hasMeasures) return;

  for (let row = 0; row < lineCount; row += 1) {
    const lineNumber = document.createElement('div');
    lineNumber.className = 'line-number';
    lineNumber.textContent = String(row + 1).padStart(2, '0');
    lineNumbers.append(lineNumber);
  }

  // Les grandes barres traversent toutes les lignes. Chaque marqueur fixe
  // (: ou petite barre |) a sa propre colonne, distincte des champs éditables.
  const columns = [{ type: 'bar', key: 'start' }];
  measures.forEach(measure => {
    const markers = TEMPLATES[measure.signature] || TEMPLATES['4/4'];
    for (let cellIndex = 0; cellIndex <= markers.length; cellIndex += 1) {
      columns.push({ type: 'editable', measureId: measure.id, measureIndex: measures.indexOf(measure), cellIndex });
      if (cellIndex < markers.length) {
        columns.push({ type: 'fixed-marker', marker: markers[cellIndex] });
      }
    }
    columns.push({ type: 'bar', key: `end-${measure.id}` });
  });

  const columnWidths = columns.map(column => {
    if (column.type === 'bar') return '17px';
    if (column.type === 'fixed-marker') return column.marker === '|' ? '20px' : '22px';
    return '76px';
  });
  scoreGrid.style.gridTemplateColumns = columnWidths.join(' ');
  scoreGrid.style.gridTemplateRows = `repeat(${lineCount}, 52px)`;
  scoreGrid.setAttribute('aria-rowcount', String(lineCount));
  scoreGrid.setAttribute('aria-colcount', String(columns.length));

  columns.forEach((column, columnIndex) => {
    if (column.type === 'bar') {
      const bar = document.createElement('div');
      bar.className = 'major-bar';
      bar.style.gridColumn = String(columnIndex + 1);
      bar.style.gridRow = `1 / span ${lineCount}`;
      bar.setAttribute('aria-hidden', 'true');
      scoreGrid.append(bar);
      return;
    }

    if (column.type === 'fixed-marker') {
      for (let row = 0; row < lineCount; row += 1) {
        const marker = document.createElement('div');
        marker.className = column.marker === '|' ? 'fixed-marker small-bar-marker' : 'fixed-marker colon-marker';
        marker.textContent = column.marker;
        marker.style.gridColumn = String(columnIndex + 1);
        marker.style.gridRow = String(row + 1);
        marker.setAttribute('role', 'gridcell');
        marker.setAttribute('aria-label', column.marker === '|' ? `Petite barre, ligne ${row + 1}` : `Repère deux-points, ligne ${row + 1}`);
        marker.setAttribute('aria-readonly', 'true');
        scoreGrid.append(marker);
      }
      return;
    }

    for (let row = 0; row < lineCount; row += 1) {
      const measure = measures.find(item => item.id === column.measureId);
      const value = measure?.cells[row]?.[column.cellIndex] ?? '';
      const cell = document.createElement('input');
      cell.type = 'text';
      cell.className = 'editable-cell';
      cell.style.gridColumn = String(columnIndex + 1);
      cell.style.gridRow = String(row + 1);
      cell.value = value;
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', `Ligne ${row + 1}, mesure ${column.measureIndex + 1}, espace éditable ${column.cellIndex + 1}`);
      cell.title = 'Saisir du texte dans cet espace';
      cell.addEventListener('input', () => updateEditableCell(column.measureId, row, column.cellIndex, cell.value));
      scoreGrid.append(cell);
    }
  });
}
function render() {
  renderMeasureList();
  renderScore();
}

lineCountInput.addEventListener('change', () => setLineCount(lineCountInput.value));
lineCountInput.addEventListener('blur', () => setLineCount(lineCountInput.value));
lineMinusButton.addEventListener('click', () => setLineCount(lineCount - 1));
linePlusButton.addEventListener('click', () => setLineCount(lineCount + 1));

addMeasuresForm.addEventListener('submit', event => {
  event.preventDefault();
  const signature = signatureSelect.value;
  const quantity = clampInteger(measureCountInput.value, 1, MAX_MEASURES_PER_ADD, 1);
  measureCountInput.value = String(quantity);
  addMeasures(signature, quantity);
});

clearMeasuresButton.addEventListener('click', () => {
  measures = [];
  render();
});

printButton.addEventListener('click', () => window.print());

// Exemple initial : cinq mesures en 4/4, comme dans l'aperçu fourni.
addMeasures('4/4', 5);
