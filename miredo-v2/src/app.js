// Interface MireDo v2 : événements et synchronisation du modèle.
//
// Paroles : le texte est aligné dans la cellule de chaque unité. En mode
// Paroles, Tab/droite avancent d'une unité, gauche recule et haut/bas parcourent
// les lignes de paroles réellement affichées. L'inspecteur écrit dans la cellule
// de l'unité sélectionnée.
// Lecteur : lecture / pause / arrêt, tempo, volume, voix muettes et suivi
// visuel de la note en cours, via l'API Web Audio (bibliothèque du projet).
import { REFERENCES } from './domain/pitch.js';
import {
  addCouplet, addModulation, addVoice, eventAt, lyricAt, removeCouplet,
  removeVoice, setLyric, setMelisma, createPartition, measureDisplayNumber, unitDisplayNumber,
  removeMeasure, setPickup, pickupPositionValue, setVoiceProperties, setLyricPresentation, setNotationDisposition,
  addInformation, setDaCapo, removeDaCapo, daCapoAt, removeReprise, serialize,
} from './domain/model.js';
import {
  emptyMeasureNotation, rebuildPartitionFromNotation, replaceUnitSeparator,
  replaceUnitSource,
} from './domain/notation.js';
import { renderScore, resizeSystemGrid } from './ui/render.js';
import {
  describeLyricSpec, lyricLayoutSections, lyricOwnerFor, removeLyricLayout, resolveLyricLayout, setLyricLayout,
} from './domain/lyrics-layout.js';
import { chooseJsonFile, openJson, restoreLocal, saveJson, saveToLocal } from './services/json-files.js';
import { createMireDoPlayer } from './services/player.js';
import { buildTimeline } from './domain/timeline.js';
import { createRepriseUi } from './ui/reprise-ui.js';
import { initRibbon } from './ui/ribbon.js';
import { mount as mountMireDoViewer } from './viewer/index.js';
import { adjacentLyricUnitCell, adjacentLyricVoiceCell } from './ui/lyric-navigation.js';

const $ = (selector) => document.querySelector(selector);
const html = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const elements = {
  score: $('#score'), summary: $('#score-summary'), modulationMeasure: $('#modulation-measure'),
  modulationUnit: $('#modulation-unit'), daCapoMeasure: $('#da-capo-measure'),
  daCapoUnit: $('#da-capo-unit'), daCapoPosition: $('#da-capo-position'),
  daCapoCurrent: $('#da-capo-current'), daCapoRemove: $('#remove-da-capo'),
  lyricPass: $('#lyric-pass'), lyricPassRow: $('#lyric-pass-row'),
  title: $('#title-input'), status: $('#save-status'), selectionEmpty: $('#selection-empty'),
  selectionDetails: $('#selection-details'), selectionPath: $('#selection-path'),
  melisma: $('#melisma-check'), lyric: $('#lyric-input'), hint: $('#tool-hint'),
  message: $('#validation-message'), modulationList: $('#modulation-list'), bracket: $('#show-bracket'),
  playerPlay: $('#player-play'), playerStop: $('#player-stop'), playerVoices: $('#player-voices'),
  playerPosition: $('#player-position'), playerProgress: $('#player-progress-fill'),
};

let partition = restoreLocal() ?? createPartition();
let selection = null;
let selectedCouplet = 1;
let selectedLyricPass = 1;
let displayedPlaybackPass = 1;
let saveTimer = null;
rebuildPartitionFromNotation(partition);

// Lecteur audio : l'état courant de la partition est lu au démarrage.
const player = createMireDoPlayer({ getPartition: () => partition, onStateChange: renderPlayerState });
let playbackFrameHandle = null;
let highlightedNotes = [];

// Indications de reprise (D.C., S_x, D.S._x) : création depuis la partition.
const repriseUi = createRepriseUi({
  getPartition: () => partition,
  scoreElement: elements.score,
  onMessage: (text) => { elements.message.textContent = text; },
  onChange: () => {
    player.stop();
    selectedLyricPass = 1;
    renderAll();
    changed();
  },
});
function renderReprises() {
  const list = $('#reprise-list');
  if (list) list.innerHTML = repriseUi.listHtml(partition);
}
$('#reprise-list')?.addEventListener('click', (event) => {
  const edit = event.target.closest('[data-reprise-edit]');
  if (edit) { repriseUi.openEdit(partition, edit.dataset.repriseEdit, event); return; }
  const remove = event.target.closest('[data-reprise-remove]');
  if (!remove) return;
  removeReprise(partition, remove.dataset.repriseRemove);
  player.stop();
  renderAll();
  changed();
});

function initializeControls() {
  $('#reference-tone').innerHTML = REFERENCES.map((tone) => `<option value="${tone}">${tone}</option>`).join('');
  $('#modulation-tone').innerHTML = REFERENCES.map((tone) => `<option value="${tone}">${tone}</option>`).join('');
  $('#time-numerator').innerHTML = Array.from({ length: 15 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
  $('#time-denominator').innerHTML = [2, 4, 8, 16].map((value) => `<option value="${value}">${value}</option>`).join('');
  $('#title-input').value = partition.title;
  $('#reference-tone').value = partition.metadata.referenceTone ?? 'C';
  const signature = partition.metadata.timeSignature ?? partition.measures[0]?.signature ?? { numerator: 4, denominator: 4 };
  $('#time-numerator').value = String(signature.numerator);
  $('#time-denominator').value = String(signature.denominator);
  const scoreTempo = player.scoreTempo();
  $('#player-bpm').value = String(scoreTempo);
  player.setBpm(scoreTempo);
  elements.bracket.checked = partition.layout?.barline?.showBracket !== false;
  $('#show-modulation-bar').checked = partition.layout?.barline?.showModulation !== false;
  $('#show-phrase-bars').checked = partition.layout?.barline?.showPhraseBars !== false;
  $('#pickup-check').checked = partition.measures[0]?.isPickup === true;
  const firstMeasure = partition.measures[0];
  const pickupNumerator = Number(firstMeasure?.signature?.numerator ?? signature.numerator ?? 4);
  $('#pickup-position').value = firstMeasure?.isPickup
    ? String(pickupPositionValue(firstMeasure))
    : String(Math.max(0.1, pickupNumerator - 0.5));
  syncPickupControls();
  $('#notation-disposition').value = partition.layout?.notationDisposition === 'linear' ? 'linear' : 'default';
  $('#lyric-mode').value = partition.lyrics?.mode ?? 'under_notes';
  renderAll();
}

function scorePassForRender() {
  if (elements.score.dataset.mode === 'edit') return selectedLyricPass;
  const snapshot = player.snapshot();
  if (snapshot?.hasReprise && (player.isPlaying() || player.position().beat > 0)) {
    return player.position().pass;
  }
  return selectedLyricPass;
}

function renderAll() {
  renderDaCapo();
  renderReprises();
  const pass = scorePassForRender();
  renderScore(partition, selection, elements, null, pass);
  displayedPlaybackPass = pass;
  renderSelection();
  renderCoupletSelect();
  renderLyricLayout();
  renderModulations();
  renderVoices();
  renderInformations();
  renderDiagnostics();
  renderPlayerVoices();
  elements.title.value = partition.title;
}

function renderSelection() {
  const event = eventAt(partition, selection);
  elements.selectionEmpty.hidden = Boolean(selection);
  elements.selectionDetails.hidden = !selection;
  // Commandes contextuelles : indisponibles tant qu'aucune position n'est sélectionnée.
  const hasSelection = Boolean(selection);
  elements.lyric.disabled = !hasSelection;
  elements.lyricPass.disabled = !hasSelection;
  elements.lyric.placeholder = hasSelection ? 'Saisir le texte de la cellule…' : 'Sélectionnez une note pour saisir sa parole';
  elements.lyric.title = hasSelection ? '' : 'Sélectionnez une note en mode Rendu (ou écrivez directement dans les cellules en mode Édition des paroles).';
  if (!hasSelection) elements.lyric.value = '';
  if (!selection) return;
  const measure = partition.measures[selection.measureIndex];
  const unit = measure?.units[selection.unitIndex];
  const voice = partition.voices.find((item) => item.id === selection.voiceId);
  const displayMeasure = measure ? measureDisplayNumber(partition, selection.measureIndex) : '?';
  elements.selectionPath.textContent = `Mesure ${displayMeasure} / unité ${unit ? unitDisplayNumber(measure, selection.unitIndex) : '?'} / ${voice?.name ?? 'Voix'} / ${selection.position}`;
  elements.melisma.disabled = event?.kind !== 'note';
  elements.melisma.checked = Boolean(event?.melisma);
  // La parole de la sélection est celle de sa cellule (mesure + unité).
  elements.lyric.value = lyricAt(partition, lyricSelectionOwner(selection), selectedCouplet, selectedLyricPass);
  renderInformations();
}

function renderCoupletSelect() {
  const ids = [...new Set(partition.lyrics.couplets.map((item) => Number(item.id)))].sort((a, b) => a - b);
  if (!ids.includes(selectedCouplet)) selectedCouplet = ids[0] ?? 1;
  $('#couplet-select').innerHTML = ids.map((id) =>
    `<option value="${id}" ${id === selectedCouplet ? 'selected' : ''}>Couplet ${id}</option>`).join('');
  $('#remove-couplet').disabled = ids.length <= 1;
}

/**
 * Construit les sélecteurs D.C. en conservant les choix non encore appliqués.
 * La position est une fraction de l'unité, par exemple 1/2 ou 2/3.
 */
function renderDaCapo() {
  const current = daCapoAt(partition);
  const priorMeasure = elements.daCapoMeasure.value || current?.measureId || partition.measures[0]?.id;
  const priorUnit = elements.daCapoUnit.value;
  const priorPosition = elements.daCapoPosition.value;
  elements.daCapoMeasure.innerHTML = partition.measures
    .map((measure, index) => `<option value="${html(measure.id)}">Mesure ${measureDisplayNumber(partition, index)}</option>`)
    .join('');
  elements.daCapoMeasure.value = partition.measures.some((measure) => measure.id === priorMeasure)
    ? priorMeasure : partition.measures[0]?.id ?? '';

  const measure = partition.measures.find((item) => item.id === elements.daCapoMeasure.value);
  elements.daCapoUnit.innerHTML = (measure?.units ?? []).map((unit, index) =>
    `<option value="${index}">Unité ${unitDisplayNumber(measure, index)}</option>`).join('');
  const targetUnit = current?.measureId === measure?.id ? String(current.unitIndex ?? 0) : priorUnit;
  elements.daCapoUnit.value = [...elements.daCapoUnit.options].some((option) => option.value === targetUnit)
    ? targetUnit : '0';

  if (document.activeElement !== elements.daCapoPosition) {
    elements.daCapoPosition.value = current && current.measureId === measure?.id
      && Number(current.unitIndex ?? 0) === Number(elements.daCapoUnit.value)
      ? current.position ?? '0/1'
      : priorPosition || '0/1';
  }

  const hasDaCapo = Boolean(current);
  elements.daCapoCurrent.textContent = current
    ? `D.C. placé : mesure ${measureDisplayNumber(partition, partition.measures.findIndex((item) => item.id === current.measureId))}, unité ${Number(current.unitIndex) + 1}, position ${current.position}`
    : 'Aucun D.C. défini.';
  elements.daCapoRemove.hidden = !hasDaCapo;
  const hasReprise = (partition.annotations ?? []).some((item) => item.type === 'daCapo' || item.type === 'dalSegno');
  elements.lyricPassRow.hidden = !hasReprise;
  if (!hasReprise) selectedLyricPass = 1;
  elements.lyricPass.value = String(selectedLyricPass);
  elements.lyricPass.disabled = !hasReprise;
}

function renderVoices() {
  const select = $('#voice-select');
  const previous = select.value || partition.voices[0]?.id;
  select.innerHTML = partition.voices.map((voice) =>
    `<option value="${html(voice.id)}">${html(voice.name)}</option>`).join('');
  select.value = partition.voices.some((voice) => voice.id === previous) ? previous : partition.voices[0]?.id;
  const voice = partition.voices.find((item) => item.id === select.value);
  $('#voice-name').value = voice?.name ?? '';
  $('#voice-reference').innerHTML = Array.from({ length: 5 }, (_, index) => index - 2)
    .map((value) => `<option value="${value}">${value > 0 ? '+' : ''}${value}</option>`).join('');
  $('#voice-reference').value = String(voice?.referencePortee?.value ?? 0);
}

function renderInformations() {
  const measureIndex = selection?.measureIndex ?? 0;
  const unitIndex = selection?.unitIndex ?? 0;
  const items = (partition.annotations ?? []).filter((item) =>
    item.category === 'information'
    && partition.measures.findIndex((measure) => measure.id === item.measureId) === measureIndex
    && Number(item.unitIndex ?? 0) === unitIndex);
  $('#information-list').innerHTML = items.map((item) =>
    `<div class="modulation-item"><span>${html(item.family)} · ${html(item.value?.text)}</span><button type="button" data-clear-information="${html(item.measureId)}" data-clear-information-unit="${item.unitIndex ?? 0}" data-clear-information-type="${html(item.family)}" aria-label="Supprimer l’information">×</button></div>`
  ).join('');
}

function renderModulations() {
  const selectedMeasure = elements.modulationMeasure.value || partition.measures[0]?.id;
  elements.modulationMeasure.innerHTML = partition.measures
    .map((measure, index) => `<option value="${html(measure.id)}">Mesure ${measureDisplayNumber(partition, index)}</option>`).join('');
  elements.modulationMeasure.value = selectedMeasure;
  const measure = partition.measures.find((item) => item.id === elements.modulationMeasure.value);
  const selectedUnit = Number(elements.modulationUnit.value) || 0;
  elements.modulationUnit.innerHTML = (measure?.units ?? []).map((unit, index) =>
    `<option value="${unit.index}">Unité ${unitDisplayNumber(measure, index)}</option>`).join('');
  elements.modulationUnit.value = String(Math.min(selectedUnit, Math.max(0, (measure?.units.length ?? 1) - 1)));
  elements.modulationList.innerHTML = partition.annotations
    .filter((item) => item.type === 'modulation')
    .sort((a, b) => partition.measures.findIndex((measureItem) => measureItem.id === a.measureId)
      - partition.measures.findIndex((measureItem) => measureItem.id === b.measureId)
      || Number(a.unitIndex ?? 0) - Number(b.unitIndex ?? 0))
    .map((item) => {
      const measureIndex = partition.measures.findIndex((measureItem) => measureItem.id === item.measureId);
      return `<div class="modulation-item"><span>Mesure ${measureDisplayNumber(partition, measureIndex)}, unité ${unitDisplayNumber(partition.measures[measureIndex], Number(item.unitIndex ?? 0))} · ${html(item.value.referenceTone)}</span><button type="button" data-clear-modulation="${html(item.measureId)}" data-clear-unit="${item.unitIndex ?? 0}" aria-label="Supprimer ce changement">×</button></div>`;
    })
    .join('');
}

elements.modulationMeasure.addEventListener('change', () => renderModulations());

function renderDiagnostics() {
  const lines = (partition.diagnostics ?? []).map((item) =>
    `${item.severity === 'error' ? 'Erreur · ' : ''}${item.voiceId} : ${item.message}`);
  // Références Segno manquantes, numéros invalides ou dupliqués : signalés.
  if ((partition.annotations ?? []).some((item) => ['daCapo', 'segno', 'dalSegno'].includes(item.type))) {
    for (const issue of buildTimeline(partition).repriseIssues) lines.push(`Reprise · ${issue.message}`);
  }
  elements.message.textContent = lines.join('\n');
}

// ---- Lecteur audio --------------------------------------------------------

function renderPlayerVoices() {
  elements.playerVoices.innerHTML = partition.voices.map((voice) => {
    const muted = player.isVoiceMuted(voice.id);
    return `<label class="player-voice ${muted ? 'is-muted' : ''}"><input type="checkbox" data-player-voice="${html(voice.id)}" ${muted ? '' : 'checked'}><span>${html(voice.name)}</span></label>`;
  }).join('');
}

function renderPlayerState(state) {
  elements.playerPlay.classList.toggle('is-playing', state.playing);
  elements.playerPlay.setAttribute('aria-label', state.playing ? 'Mettre en pause' : 'Lire la partition');
  if (state.playing) startPlaybackLoop();
  else stopPlaybackLoop();

  const targetPass = state.hasReprise && (state.playing || state.beat > 0)
    ? state.pass : selectedLyricPass;
  if (elements.score.dataset.mode !== 'edit' && targetPass !== displayedPlaybackPass) {
    clearPlaybackHighlight();
    renderScore(partition, selection, elements, null, targetPass);
    displayedPlaybackPass = targetPass;
  }

  if (!state.hasNotes) {
    elements.playerPosition.textContent = 'Aucune note à lire';
    elements.playerProgress.style.width = '0%';
    return;
  }
  if (state.playing) return;
  clearPlaybackHighlight();
  const measureLabel = state.measureIndex != null
    ? `mesure ${state.measureIndex}${state.unitNumber ? ` · unité ${state.unitNumber}` : ''}`
    : `mesure ${partition.measures[0]?.isPickup ? 0 : 1}`;
  const passLabel = state.hasReprise && state.passNumber >= 2 ? ` · ${state.passNumber}e passage (reprise)` : '';
  if (state.beat > 0) {
    elements.playerPosition.textContent = `En pause${passLabel} · ${measureLabel}`;
    elements.playerProgress.style.width = `${(state.progress * 100).toFixed(1)}%`;
  } else {
    elements.playerPosition.textContent = `Prêt · mesure ${partition.measures[0]?.isPickup ? 0 : 1}`;
    elements.playerProgress.style.width = '0%';
  }
}

function startPlaybackLoop() {
  if (playbackFrameHandle != null) return;
  const frame = () => {
    if (!player.isPlaying()) {
      playbackFrameHandle = null;
      return;
    }
    const position = player.position();
    if (elements.score.dataset.mode !== 'edit' && position.pass !== displayedPlaybackPass) {
      clearPlaybackHighlight();
      renderScore(partition, selection, elements, null, position.pass);
      displayedPlaybackPass = position.pass;
    }
    highlightPlayback(position.beat);
    const passLabel = position.passNumber >= 2 && position.hasReprise ? ` · ${position.passNumber}e passage (reprise)` : '';
    elements.playerPosition.textContent = `Lecture${passLabel} · mesure ${position.measureIndex ?? (partition.measures[0]?.isPickup ? 0 : 1)}${position.unitNumber ? ` · unité ${position.unitNumber}` : ''}`;
    elements.playerProgress.style.width = `${(position.progress * 100).toFixed(1)}%`;
    playbackFrameHandle = requestAnimationFrame(frame);
  };
  playbackFrameHandle = requestAnimationFrame(frame);
}

function stopPlaybackLoop() {
  if (playbackFrameHandle == null) return;
  cancelAnimationFrame(playbackFrameHandle);
  playbackFrameHandle = null;
}

function noteElementFor(note) {
  return elements.score.querySelector(
    `[data-note][data-voice="${CSS.escape(note.voiceId)}"][data-measure="${note.measureIndex}"][data-unit="${note.unitIndex}"][data-position="${CSS.escape(note.position)}"]`
  );
}

function highlightPlayback(beat) {
  const snapshot = player.snapshot();
  if (!snapshot) return;
  const audible = snapshot.notes.filter((note) =>
    note.startBeats <= beat + 1e-9 && beat < note.startBeats + note.durationBeats && !player.isVoiceMuted(note.voiceId)
  );
  const keys = new Set(audible.map((note) => `${note.voiceId}|${note.measureIndex}|${note.unitIndex}|${note.position}`));
  for (const item of highlightedNotes) {
    if (!keys.has(item.key)) item.element.classList.remove('playing-note');
  }
  highlightedNotes = highlightedNotes.filter((item) => keys.has(item.key));
  for (const note of audible) {
    const key = `${note.voiceId}|${note.measureIndex}|${note.unitIndex}|${note.position}`;
    if (highlightedNotes.some((item) => item.key === key)) continue;
    const element = noteElementFor(note);
    if (element) {
      element.classList.add('playing-note');
      highlightedNotes.push({ key, element });
    }
  }
}

function clearPlaybackHighlight() {
  for (const item of highlightedNotes) item.element.classList.remove('playing-note');
  highlightedNotes = [];
}

// ---- Statut et brouillon local --------------------------------------------

function setStatus(message, kind = '') {
  elements.status.textContent = message;
  elements.status.className = `save-status ${kind}`;
}

function changed() {
  clearTimeout(saveTimer);
  try {
    saveToLocal(partition);
    setStatus('Brouillon local · fichier à enregistrer', 'saved');
  } catch {
    setStatus('Enregistrez le fichier JSON', 'error');
  }
  saveTimer = setTimeout(() => setStatus('Modifications non enregistrées'), 1800);
}

// ---- Cellules de saisie Sol-fa --------------------------------------------

function commitUnitCell(cell) {
  const voiceId = cell.dataset.voice;
  const measureIndex = Number(cell.dataset.measure);
  const unitIndex = Number(cell.dataset.unit);
  const raw = cell.dataset.source ?? (cell.innerText ?? cell.textContent ?? '').replace(/\s+/g, '');
  partition.sourceByVoice[voiceId] = replaceUnitSource(partition.sourceByVoice[voiceId] ?? '', measureIndex, unitIndex, raw);
  rebuildPartitionFromNotation(partition);
  renderDiagnostics();
  changed();
}

// Le texte d'une ligne de paroles est rattaché à la voix « propriétaire » du
// groupe (paroles communes : une seule ligne pour plusieurs voix). Une
// sélection sur n'importe quelle voix du groupe écrit donc dans cette ligne.
function lyricSelectionOwner(item) {
  if (!item) return item;
  const measure = partition.measures[item.measureIndex];
  if (!measure) return item;
  return { ...item, voiceId: lyricOwnerFor(partition, measure.index, item.voiceId) };
}

// ---- Disposition des paroles : communes / propres à certaines voix / à toutes ----

function renderLyricLayout() {
  const fromSelect = $('#lyric-layout-from');
  const previousFrom = fromSelect.value;
  fromSelect.innerHTML = partition.measures
    .map((measure, index) => `<option value="${measure.index}">Mesure ${measureDisplayNumber(partition, index)}</option>`)
    .join('');
  if ([...fromSelect.options].some((option) => option.value === previousFrom)) fromSelect.value = previousFrom;
  syncLyricLayoutForm();

  const sections = lyricLayoutSections(partition);
  $('#lyric-layout-list').innerHTML = sections.map((section) => {
    const measureIndex = Math.min(partition.measures.length, Math.max(1, section.from)) - 1;
    const label = `Mesure ${measureDisplayNumber(partition, measureIndex)} · ${describeLyricSpec(resolveLyricLayout(partition, section.from).spec, partition.voices)}${section.inferred ? ' (déduite)' : ''}`;
    return `<div class="modulation-item"><span>${html(label)}</span>${section.inferred ? '' : `<button type="button" data-remove-lyric-layout="${section.from}" aria-label="Supprimer cette disposition">×</button>`}</div>`;
  }).join('');
}

// Remplit le formulaire avec la disposition en vigueur à la mesure choisie.
function syncLyricLayoutForm() {
  const from = Number($('#lyric-layout-from').value) || 1;
  const { spec } = resolveLyricLayout(partition, from);
  $('#lyric-layout-mode').value = spec.mode;
  $('#lyric-layout-position').value = spec.position ?? 'below';
  $('#lyric-layout-voices').innerHTML = partition.voices.map((voice) =>
    `<label><input type="checkbox" value="${html(voice.id)}" ${(spec.independent ?? []).includes(voice.id) ? 'checked' : ''}> ${html(voice.name)}</label>`).join('');
  updateLyricLayoutVisibility();
}

function updateLyricLayoutVisibility() {
  const mode = $('#lyric-layout-mode').value;
  $('#lyric-layout-position-row').hidden = mode !== 'common';
  $('#lyric-layout-voices-row').hidden = mode !== 'partial';
}

$('#lyric-layout-from').addEventListener('change', syncLyricLayoutForm);
$('#lyric-layout-mode').addEventListener('change', updateLyricLayoutVisibility);
$('#apply-lyric-layout').addEventListener('click', () => {
  const independent = [...$('#lyric-layout-voices').querySelectorAll('input:checked')].map((input) => input.value);
  setLyricLayout(partition, Number($('#lyric-layout-from').value) || 1, {
    mode: $('#lyric-layout-mode').value,
    position: $('#lyric-layout-position').value,
    independent,
  });
  renderAll();
  changed();
});
$('#lyric-layout-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-lyric-layout]');
  if (!button) return;
  removeLyricLayout(partition, Number(button.dataset.removeLyricLayout));
  renderAll();
  changed();
});

// ---- Cellules de paroles : texte aligné dans la cellule de chaque unité ----

function lyricSelection(cell) {
  return {
    measureIndex: Number(cell.dataset.measure),
    unitIndex: Number(cell.dataset.unit),
    voiceId: cell.dataset.voice,
    position: '0/1',
  };
}

function commitLyricCell(cell) {
  const text = (cell.innerText ?? cell.textContent ?? '').replace(/\s+/g, ' ').trim();
  const coupletId = Number(cell.dataset.couplet ?? selectedCouplet);
  setLyric(partition, lyricSelection(cell), text, coupletId, selectedLyricPass);
  changed();
}

function lyricDisplayText(cell) {
  const coupletId = Number(cell.dataset.couplet ?? selectedCouplet);
  return lyricAt(partition, lyricSelection(cell), coupletId, selectedLyricPass);
}

// La navigation suit les rangées réellement affichées dans la partition.
// Une rangée commune peut être portée par une seule voix propriétaire, et
// plusieurs rangées peuvent exister pour quatre portées (ou inversement).
function adjacentLyricCell(cell, direction) {
  return adjacentLyricUnitCell(cell, direction, elements.score);
}

function editorCells() {
  return [...elements.score.querySelectorAll('[data-edit-unit]')];
}

function focusCell(cell) {
  if (!cell) return;
  cell.focus();
  const selectionRange = document.createRange();
  selectionRange.selectNodeContents(cell);
  selectionRange.collapse(false);
  const browserSelection = window.getSelection();
  browserSelection?.removeAllRanges();
  browserSelection?.addRange(selectionRange);
}

function adjacentCell(cell, direction) {
  const cells = editorCells().filter((item) => item.dataset.voice === cell.dataset.voice);
  const index = cells.indexOf(cell);
  return cells[index + direction] ?? null;
}

function verticalVoiceCell(cell, direction, getCells) {
  const measureIndex = Number(cell.dataset.measure);
  const unitIndex = Number(cell.dataset.unit);
  const voiceIndex = partition.voices.findIndex((voice) => voice.id === cell.dataset.voice);
  const targetVoice = partition.voices[voiceIndex + direction];
  if (!targetVoice) return null;
  return getCells().find((item) =>
    item.dataset.voice === targetVoice.id
    && item.dataset.measure === String(measureIndex)
    && item.dataset.unit === String(unitIndex)) ?? null;
}

// ---- Événements de la grille ----------------------------------------------

elements.score.addEventListener('input', (event) => {
  const cell = event.target.closest('[data-edit-unit]');
  if (cell) {
    cell.dataset.source = (cell.innerText ?? cell.textContent ?? '').replace(/\s+/g, '');
    commitUnitCell(cell);
    resizeScoreGrid(cell.closest('.notation-system-rows'));
    return;
  }
  const lyricCell = event.target.closest('[data-lyric-unit]');
  if (lyricCell) {
    commitLyricCell(lyricCell);
    resizeScoreGrid(lyricCell.closest('.notation-system-rows'));
  }
});

function resizeScoreGrid(grid) {
  resizeSystemGrid(grid);
}

elements.score.addEventListener('focus', (event) => {
  const cell = event.target.closest('[data-edit-unit]');
  if (!cell) return;
  cell.textContent = cell.dataset.source ?? '';
  focusCell(cell);
}, true);

elements.score.addEventListener('keydown', (event) => {
  const lyricCell = event.target.closest('[data-lyric-unit]');
  if (lyricCell) {
    if (event.key === 'Tab' || event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      commitLyricCell(lyricCell);
      const direction = event.key === 'ArrowLeft' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
      focusCell(adjacentLyricCell(lyricCell, direction));
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      commitLyricCell(lyricCell);
      focusCell(adjacentLyricVoiceCell(lyricCell, event.key === 'ArrowUp' ? -1 : 1));
    }
    return;
  }
  const cell = event.target.closest('[data-edit-unit]');
  if (!cell) return;
  const measureIndex = Number(cell.dataset.measure);
  const unitIndex = Number(cell.dataset.unit);
  let target = null;

  if (event.key === ':' || event.key === '!') {
    event.preventDefault();
    commitUnitCell(cell);
    const measure = partition.measures[measureIndex];
    const unitCount = measure?.units.length ?? 0;
    // À la dernière unité d'une mesure complète, le séparateur ne fait que
    // passer à la mesure suivante : ajouter une unité fausserait la partition.
    // Une anacrouse et sa mesure finale complémentaire sont plus courtes.
    const isShortMeasure = partition.measures[0]?.isPickup === true
      && (measureIndex === 0 || measureIndex === partition.measures.length - 1);
    const closesMeasure = unitIndex + 1 >= (isShortMeasure
      ? unitCount : Math.max(unitCount, Number(measure?.signature?.numerator) || 4));
    let targetMeasure = measureIndex;
    let targetUnit = unitIndex + 1;
    if (targetUnit >= (partition.measures[measureIndex]?.units.length ?? 0)) {
      targetMeasure += 1;
      targetUnit = 0;
    }
    if (closesMeasure) {
      focusCell(editorCells().find((item) => item.dataset.voice === cell.dataset.voice
        && item.dataset.measure === String(targetMeasure) && item.dataset.unit === '0'));
      return;
    }
    // Les séparateurs : et ! structurent la mesure commune :
    // une action depuis une voix est propagée à toutes les voix.
    for (const voice of partition.voices) {
      const source = partition.sourceByVoice[voice.id] ?? '';
      partition.sourceByVoice[voice.id] = replaceUnitSeparator(source, measureIndex, unitIndex, event.key);
    }
    rebuildPartitionFromNotation(partition);
    renderScore(partition, selection, elements, null, scorePassForRender());
    target = editorCells().find((item) =>
      item.dataset.voice === cell.dataset.voice
      && item.dataset.measure === String(targetMeasure)
      && item.dataset.unit === String(targetUnit)) ?? null;
    focusCell(target);
    renderDiagnostics();
    changed();
    return;
  }
  if (event.key === 'Tab' || event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    commitUnitCell(cell);
    const direction = event.key === 'ArrowLeft' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    target = adjacentCell(cell, direction);
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    commitUnitCell(cell);
    target = verticalVoiceCell(
      cell,
      event.key === 'ArrowUp' ? -1 : 1,
      editorCells
    );
  }
  if (target) focusCell(target);
});

elements.score.addEventListener('blur', (event) => {
  const cell = event.target.closest('[data-edit-unit]');
  if (cell) {
    // Ne pas reconstruire toute la partition au blur : le blur se produit
    // précisément pendant le déplacement du focus vers la cellule suivante.
    // Remplacer score.innerHTML ici détache la cellule cible avant qu'elle
    // puisse recevoir le focus, ce qui casse Tab / ← / → / ↑ / ↓.
    // La source a déjà été enregistrée et la partition reconstruite par
    // commitUnitCell ; le rendu complet sera fait lors d'un vrai changement
    // de mode ou d'une action structurelle.
    commitUnitCell(cell);
    return;
  }
  const lyricCell = event.target.closest('[data-lyric-unit]');
  if (lyricCell) {
    commitLyricCell(lyricCell);
    lyricCell.textContent = lyricDisplayText(lyricCell);
  }
}, true);

elements.score.addEventListener('click', (event) => {
  const note = event.target.closest('[data-note]');
  if (note) {
    selection = {
      measureIndex: Number(note.dataset.measure), unitIndex: Number(note.dataset.unit),
      voiceId: note.dataset.voice, position: note.dataset.position,
    };
    renderScore(partition, selection, elements, null, scorePassForRender());
    renderSelection();
    return;
  }
  const removeVoiceButton = event.target.closest('[data-remove-voice]');
  if (removeVoiceButton) removeVoiceFromPartition(removeVoiceButton.dataset.removeVoice);
});

function removeVoiceFromPartition(voiceId) {
  if (partition.voices.length <= 1) return;
  if (hasVoiceContent(voiceId) && !window.confirm('Cette voix contient des notes ou des paroles. Supprimer la voix ?')) return;
  removeVoice(partition, voiceId);
  selection = null;
  rebuildPartitionFromNotation(partition);
  renderAll();
  changed();
}

function hasPartitionContent() {
  return partition.measures.some((measure) => measure.units.some((unit) =>
    Object.values(unit.voices).some((voice) =>
      Object.values(voice.events ?? {}).some((event) => event?.kind === 'note'))))
    || partition.lyrics.couplets.some((couplet) => couplet.entries.length > 0)
    || partition.annotations.length > 0;
}

function hasVoiceContent(voiceId) {
  const hasEvents = partition.measures.some((measure) => measure.units.some((unit) =>
    Object.values(unit.voices[voiceId]?.events ?? {}).some((event) => event?.kind === 'note')));
  return hasEvents || partition.lyrics.couplets.some((couplet) => couplet.voice === voiceId && couplet.entries.length > 0);
}

// ---- Inspecteur : mélisme et parole de l'unité ----------------------------

elements.melisma.addEventListener('change', () => {
  setMelisma(partition, selection, elements.melisma.checked);
  renderScore(partition, selection, elements, null, scorePassForRender());
  changed();
});

// La parole saisie ici est écrite dans la cellule de l'unité sélectionnée.
elements.lyric.addEventListener('input', () => {
  setLyric(partition, lyricSelectionOwner(selection), elements.lyric.value, selectedCouplet, selectedLyricPass);
  renderScore(partition, selection, elements, null, scorePassForRender());
  changed();
});

$('#couplet-select').addEventListener('change', (event) => {
  selectedCouplet = Number(event.target.value);
  renderScore(partition, selection, elements, null, scorePassForRender());
  renderSelection();
});

elements.lyricPass.addEventListener('change', (event) => {
  selectedLyricPass = Number(event.target.value) === 2 ? 2 : 1;
  renderScore(partition, selection, elements, null, scorePassForRender());
  renderSelection();
});

$('#add-couplet').addEventListener('click', () => {
  selectedCouplet = addCouplet(partition);
  renderAll();
  changed();
});

$('#remove-couplet').addEventListener('click', () => {
  if (!window.confirm(`Supprimer le couplet ${selectedCouplet} et ses paroles ?`)) return;
  if (removeCouplet(partition, selectedCouplet)) {
    selectedCouplet = Math.min(selectedCouplet, ...partition.lyrics.couplets.map((item) => Number(item.id)));
    renderAll();
    changed();
  }
});

// ---- Réglages du document --------------------------------------------------

$('#title-input').addEventListener('input', () => { partition.title = $('#title-input').value; changed(); });
$('#new-file').addEventListener('click', () => {
  if (hasPartitionContent() && !window.confirm('Créer une nouvelle partition et remplacer le document actuel ?')) return;
  partition = createPartition();
  selection = null;
  selectedCouplet = 1;
  selectedLyricPass = 1;
  displayedPlaybackPass = 1;
  rebuildPartitionFromNotation(partition);
  initializeControls();
  setStatus('Nouvelle partition');
  changed();
});
$('#reference-tone').addEventListener('change', (event) => {
  partition.metadata.referenceTone = event.target.value;
  renderScore(partition, selection, elements, null, scorePassForRender());
  changed();
});
$('#time-numerator').addEventListener('change', updateSignature);
$('#time-denominator').addEventListener('change', updateSignature);
function updateSignature() {
  const numerator = Number($('#time-numerator').value);
  const denominator = Number($('#time-denominator').value);
  partition.metadata.timeSignature = { numerator, denominator };
  changed();
}

function syncPickupControls() {
  $('#pickup-position-row').hidden = !$('#pickup-check').checked;
}

$('#pickup-check').addEventListener('change', (event) => {
  const enabled = event.target.checked;
  if (!setPickup(partition, enabled, $('#pickup-position').value)) {
    event.target.checked = false;
    syncPickupControls();
    elements.message.textContent = 'Position d’anacrouse invalide. Elle doit être supérieure à 0 et inférieure au nombre d’unités de la mesure.';
    return;
  }
  syncPickupControls();
  if (enabled) $('#pickup-position').value = String(pickupPositionValue(partition.measures[0]));
  rebuildPartitionFromNotation(partition);
  renderAll();
  changed();
});

$('#pickup-position').addEventListener('change', (event) => {
  if (!$('#pickup-check').checked) return;
  if (!setPickup(partition, true, event.target.value)) {
    event.target.value = String(pickupPositionValue(partition.measures[0]));
    elements.message.textContent = 'Position invalide. Utilisez une valeur telle que 2.5 ou une fraction telle que 5/2, strictement comprise entre 0 et le nombre d’unités de la mesure.';
    return;
  }
  event.target.value = String(pickupPositionValue(partition.measures[0]));
  rebuildPartitionFromNotation(partition);
  renderAll();
  changed();
});

$('#notation-disposition').addEventListener('change', (event) => {
  setNotationDisposition(partition, event.target.value);
  renderAll();
  changed();
});

$('#lyric-mode').addEventListener('change', (event) => {
  setLyricPresentation(partition, event.target.value);
  renderAll();
  changed();
});

$('#voice-select').addEventListener('change', renderVoices);
$('#voice-name').addEventListener('change', (event) => {
  setVoiceProperties(partition, $('#voice-select').value, {
    name: event.target.value,
    referencePortee: $('#voice-reference').value,
  });
  renderAll();
  changed();
});
$('#voice-reference').addEventListener('change', (event) => {
  setVoiceProperties(partition, $('#voice-select').value, {
    name: $('#voice-name').value,
    referencePortee: event.target.value,
  });
  renderAll();
  changed();
});

$('#set-information').addEventListener('click', () => {
  if (!selection) {
    elements.message.textContent = 'Sélectionnez une unité dans la partition avant d’ajouter une information.';
    return;
  }
  addInformation(partition, $('#information-type').value, selection.measureIndex, selection.unitIndex, $('#information-value').value);
  renderInformations();
  renderAll();
  changed();
});

$('#information-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-clear-information]');
  if (!button) return;
  partition.annotations = partition.annotations.filter((item) =>
    !(item.category === 'information'
      && item.measureId === button.dataset.clearInformation
      && Number(item.unitIndex ?? 0) === Number(button.dataset.clearInformationUnit)
      && item.family === button.dataset.clearInformationType)
    && !(button.dataset.clearInformationType === 'tempo'
      && item.type === 'tempo'
      && item.measureId === button.dataset.clearInformation
      && Number(item.unitIndex ?? 0) === Number(button.dataset.clearInformationUnit)));
  renderInformations();
  renderAll();
  changed();
});

$('#add-voice').addEventListener('click', () => {
  addVoice(partition);
  rebuildPartitionFromNotation(partition);
  renderAll();
  changed();
});

$('#add-measure').addEventListener('click', () => {
  const signature = partition.metadata.timeSignature ?? { numerator: 4, denominator: 4 };
  const emptyMeasure = emptyMeasureNotation(signature);
  for (const voice of partition.voices) {
    partition.sourceByVoice[voice.id] = `${partition.sourceByVoice[voice.id] ?? ''}${emptyMeasure}`;
  }
  rebuildPartitionFromNotation(partition);
  const createdMeasure = partition.measures[partition.measures.length - 1];
  if (createdMeasure) createdMeasure.syntheticLeadingColon = true;
  renderAll();
  changed();
});

$('#remove-measure').addEventListener('click', () => {
  if (partition.measures.length <= 1) return;
  if (!window.confirm('Supprimer la mesure courante ou sélectionnée ?')) return;
  const index = selection?.measureIndex ?? partition.measures.length - 1;
  removeMeasure(partition, index);
  selection = null;
  rebuildPartitionFromNotation(partition);
  renderAll();
  changed();
});

elements.daCapoMeasure.addEventListener('change', () => renderDaCapo());

$('#set-da-capo').addEventListener('click', () => {
  const measureId = elements.daCapoMeasure.value;
  const unitIndex = Number(elements.daCapoUnit.value);
  const position = elements.daCapoPosition.value.trim();
  if (!setDaCapo(partition, measureId, unitIndex, position)) {
    elements.message.textContent = 'Position D.C. invalide. Utilisez une fraction de l’unité, par exemple 0/1, 1/2 ou 2/3.';
    return;
  }
  selectedLyricPass = 1;
  renderAll();
  changed();
});

elements.daCapoRemove.addEventListener('click', () => {
  if (!removeDaCapo(partition)) return;
  selectedLyricPass = 1;
  renderAll();
  changed();
});

$('#set-modulation').addEventListener('click', () => {
  addModulation(partition, elements.modulationMeasure.value, Number(elements.modulationUnit.value), $('#modulation-tone').value);
  renderScore(partition, selection, elements, null, scorePassForRender());
  renderModulations();
  changed();
});

elements.modulationList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-clear-modulation]');
  if (!button) return;
  partition.annotations = partition.annotations
    .filter((item) => !(item.type === 'modulation' && item.measureId === button.dataset.clearModulation
      && Number(item.unitIndex ?? 0) === Number(button.dataset.clearUnit)));
  renderScore(partition, selection, elements, null, scorePassForRender());
  renderModulations();
  changed();
});

// ---- Lecteur audio : transport, tempo, volume et voix ----------------------

elements.playerPlay.addEventListener('click', () => {
  if (player.isPlaying()) player.pause();
  else {
    try { player.play(); }
    catch (error) { elements.message.textContent = error.message || 'Lecture impossible dans ce navigateur.'; }
  }
});
elements.playerStop.addEventListener('click', () => player.stop());
$('#player-bpm').addEventListener('change', (event) => player.setBpm(Number(event.target.value)));
$('#player-volume').addEventListener('input', (event) => player.setVolume(Number(event.target.value) / 100));
elements.playerVoices.addEventListener('change', (event) => {
  const checkbox = event.target.closest('[data-player-voice]');
  if (!checkbox) return;
  player.setVoiceMuted(checkbox.dataset.playerVoice, !checkbox.checked);
  renderPlayerVoices();
});

// ---- Modes d'affichage ------------------------------------------------------

function setMode(mode) {
  const editingNotes = mode === 'notes';
  const editingLyrics = mode === 'lyrics';
  const editing = editingNotes || editingLyrics;
  elements.score.dataset.mode = editing ? 'edit' : 'render';
  elements.score.dataset.editMode = editingNotes ? 'notes' : editingLyrics ? 'lyrics' : 'none';
  $('#mode-render').classList.toggle('active', mode === 'render');
  $('#mode-edit-notes').classList.toggle('active', editingNotes);
  $('#mode-edit-lyrics').classList.toggle('active', editingLyrics);
  $('#mode-render').setAttribute('aria-pressed', String(mode === 'render'));
  $('#mode-edit-notes').setAttribute('aria-pressed', String(editingNotes));
  $('#mode-edit-lyrics').setAttribute('aria-pressed', String(editingLyrics));
  elements.hint.textContent = editingNotes
    ? 'Mode notes : Tab et droite passent à l’unité suivante ; gauche à la précédente ; haut/bas changent de voix.'
    : editingLyrics
      ? 'Mode paroles : Tab et droite passent à l’unité suivante ; gauche à la précédente ; haut/bas passent à la ligne de paroles précédente/suivante.'
      : 'Rendu Sol-fa : notes, silences, prolongations, graphies originales et paroles alignées sous chaque unité.';
  renderScore(partition, selection, elements, null, scorePassForRender());
}
$('#mode-render').addEventListener('click', () => setMode('render'));
$('#mode-edit-notes').addEventListener('click', () => setMode('notes'));
$('#mode-edit-lyrics').addEventListener('click', () => setMode('lyrics'));

elements.bracket.addEventListener('change', () => {
  partition.layout ??= {};
  partition.layout.barline ??= {};
  partition.layout.barline.showBracket = elements.bracket.checked;
  renderScore(partition, selection, elements, null, scorePassForRender());
  changed();
});

$('#show-modulation-bar').addEventListener('change', (event) => {
  partition.layout ??= {};
  partition.layout.barline ??= {};
  partition.layout.barline.showModulation = event.target.checked;
  renderScore(partition, selection, elements, null, scorePassForRender());
  changed();
});

$('#show-phrase-bars').addEventListener('change', (event) => {
  partition.layout ??= {};
  partition.layout.barline ??= {};
  partition.layout.barline.showPhraseBars = event.target.checked;
  renderScore(partition, selection, elements, null, scorePassForRender());
  changed();
});

// ---- Ouverture et enregistrement ------------------------------------------

$('#open-file').addEventListener('click', async () => {
  try {
    const selectedFile = await chooseJsonFile();
    if (selectedFile) loadPartition(selectedFile.partition, selectedFile.name);
    else $('#file-input').click();
  } catch (error) {
    if (error.name !== 'AbortError') {
      elements.message.textContent = error.message || 'Impossible de lire ce fichier JSON.';
      setStatus('Erreur d’ouverture', 'error');
    }
  }
});

$('#file-input').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try { loadPartition(await openJson(file), file.name); }
  catch (error) {
    elements.message.textContent = error.message || 'Impossible de lire ce fichier JSON.';
    setStatus('Erreur d’ouverture', 'error');
  }
  event.target.value = '';
});

function loadPartition(loaded, name) {
  partition = loaded;
  selection = null;
  selectedCouplet = 1;
  selectedLyricPass = 1;
  displayedPlaybackPass = 1;
  rebuildPartitionFromNotation(partition);
  initializeControls();
  changed();
  setStatus(`Ouvert · ${name}`, 'saved');
}

$('#save-file').addEventListener('click', async () => {
  try {
    const safeName = (partition.title || 'partition-miredo').trim()
      .replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || 'partition-miredo';
    const result = await saveJson(partition, `${safeName}.json`);
    setStatus(`${result.mode === 'saved' ? 'Enregistré' : 'Téléchargé'} · ${result.name}`, 'saved');
  } catch (error) {
    if (error.name !== 'AbortError') {
      elements.message.textContent = error.message || 'Enregistrement impossible.';
      setStatus('Erreur d’enregistrement', 'error');
    }
  }
});


// Option d'affichage « Noms des voix » : préférence d'interface (jamais
// enregistrée dans la partition), masquée par défaut comme sur une partition
// imprimée. L'accolade reste affichée dans les deux cas.
const VOICE_NAMES_KEY = 'miredo-v2.showVoiceNames';
const voiceNamesToggle = $('#show-voice-names');
try { voiceNamesToggle.checked = localStorage.getItem(VOICE_NAMES_KEY) === 'true'; } catch { voiceNamesToggle.checked = false; }
elements.score.dataset.voiceNames = voiceNamesToggle.checked ? 'show' : 'hide';
voiceNamesToggle.addEventListener('change', () => {
  elements.score.dataset.voiceNames = voiceNamesToggle.checked ? 'show' : 'hide';
  try { localStorage.setItem(VOICE_NAMES_KEY, String(voiceNamesToggle.checked)); } catch { /* préférence non conservée */ }
  renderScore(partition, selection, elements, null);
});


// ---- Aperçu autonome en lecture seule -------------------------------------
// Le visualiseur reçoit une copie sérialisée : le modèle édité reste intact.
let previewViewer = null;
const previewOverlay = $('#preview-overlay');
const previewHost = $('#preview-host');

function openPreview() {
  player.stop();
  clearPlaybackHighlight();
  previewViewer?.destroy();
  previewOverlay.hidden = false;
  document.body.classList.add('mrd-preview-active');
  previewViewer = mountMireDoViewer(previewHost, {
    source: serialize(partition),
    options: { couplet: null, showVoiceNames: false, showBrace: true },
  });
  $('#close-preview').focus();
}

function closePreview() {
  previewViewer?.destroy();
  previewViewer = null;
  previewOverlay.hidden = true;
  document.body.classList.remove('mrd-preview-active');
  $('#open-preview').focus();
}

$('#open-preview').addEventListener('click', openPreview);
$('#close-preview').addEventListener('click', closePreview);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !previewOverlay.hidden) closePreview();
});


// Ruban d'outils (onglets) : structure uniquement, sans effet sur la partition.
initRibbon(document);

initializeControls();

// Rendu responsive : la partition est recalculée (nombre de mesures par
// système, taille des notes) quand la LARGEUR du conteneur change : rotation,
// redimensionnement, ouverture d'un panneau. L'apparition du clavier d'un
// téléphone ne change que la hauteur et ne doit pas interrompre une saisie ;
// si une cellule est en cours d'édition, le recalcul attend la fin de la saisie.
let lastScoreWidth = elements.score.clientWidth;
let resizeTimer = null;
let resizePending = false;

function scoreIsBeingEdited() {
  return elements.score.contains(document.activeElement)
    && Boolean(document.activeElement?.isContentEditable);
}

function applyResponsiveLayout() {
  resizeTimer = null;
  const width = elements.score.clientWidth;
  if (!width || Math.abs(width - lastScoreWidth) < 2) return;
  if (scoreIsBeingEdited()) { resizePending = true; return; }
  lastScoreWidth = width;
  resizePending = false;
  renderScore(partition, selection, elements, null, scorePassForRender());
}

function scheduleResponsiveLayout() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(applyResponsiveLayout, 120);
}

if (typeof ResizeObserver === 'function') new ResizeObserver(scheduleResponsiveLayout).observe(elements.score);
else window.addEventListener('resize', scheduleResponsiveLayout);
elements.score.addEventListener('focusout', () => {
  if (resizePending) setTimeout(() => { if (!scoreIsBeingEdited()) applyResponsiveLayout(); }, 0);
});

