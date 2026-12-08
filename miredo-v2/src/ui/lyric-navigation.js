// Navigation clavier dans les rangées éditables de paroles.
// Les rangées sont la référence : une ligne peut être commune à plusieurs
// portées et une partition peut afficher moins de lignes de paroles que de voix.
function rowNumber(cell) {
  return Number(cell.closest('.notation-lyric-cell')?.style.gridRow ?? 0);
}

function cellsIn(system) {
  return [...(system?.querySelectorAll('[data-lyric-unit]') ?? [])];
}

function compareUnitPosition(a, b) {
  return Number(a.dataset.measure) - Number(b.dataset.measure)
    || Number(a.dataset.unit) - Number(b.dataset.unit);
}

export function adjacentLyricVoiceCell(cell, direction) {
  const system = cell.closest('.notation-system-rows');
  if (!system) return null;
  const currentRow = rowNumber(cell);
  const sameUnit = cellsIn(system)
    .filter((item) => item.dataset.measure === cell.dataset.measure
      && item.dataset.unit === cell.dataset.unit)
    .sort((a, b) => rowNumber(a) - rowNumber(b));
  const index = sameUnit.indexOf(cell);
  if (index < 0 || rowNumber(sameUnit[index]) !== currentRow) return null;
  return sameUnit[index + direction] ?? null;
}

export function adjacentLyricUnitCell(cell, direction, score) {
  const systems = [...(score?.querySelectorAll('.notation-system-rows') ?? [])];
  const system = cell.closest('.notation-system-rows');
  const systemIndex = systems.indexOf(system);
  if (systemIndex < 0) return null;

  const currentRow = rowNumber(cell);
  const sameRow = cellsIn(system)
    .filter((item) => rowNumber(item) === currentRow)
    .sort(compareUnitPosition);
  const index = sameRow.indexOf(cell);
  if (index < 0) return null;
  const withinSystem = sameRow[index + direction];
  if (withinSystem) return withinSystem;

  // Continuité horizontale entre systèmes : garder d'abord la voix propriétaire
  // si elle est présente dans le système voisin, sinon conserver le rang visuel.
  const adjacentSystem = systems[systemIndex + direction];
  if (!adjacentSystem) return null;
  const candidates = cellsIn(adjacentSystem).sort((a, b) =>
    rowNumber(a) - rowNumber(b) || compareUnitPosition(a, b));
  if (!candidates.length) return null;

  const sameOwner = candidates.filter((item) => item.dataset.voice === cell.dataset.voice);
  if (sameOwner.length) return direction > 0 ? sameOwner[0] : sameOwner[sameOwner.length - 1];

  const currentRows = [...new Set(cellsIn(system).map(rowNumber))].sort((a, b) => a - b);
  const targetRows = [...new Set(candidates.map(rowNumber))].sort((a, b) => a - b);
  const currentRank = Math.max(0, currentRows.indexOf(currentRow));
  const targetRank = Math.min(currentRank, targetRows.length - 1);
  const targetRow = targetRows[targetRank];
  const rowCandidates = candidates.filter((item) => rowNumber(item) === targetRow);
  return direction > 0 ? rowCandidates[0] : rowCandidates[rowCandidates.length - 1];
}
