'use strict';

/*
 * Éditeur de partition MireDo — version complète du générateur de tableaux rythmiques.
 * Interface : grille d'édition multi-voix, mesures, paroles, diagnostics, aperçu de
 * partition et fichier .mrd (modèle objet JSON MireDo, document 06).
 * Les règles musicales sont implémentées dans miredo.js ; ce fichier ne fait que
 * l'interface. Le caractère '!' nomme la petite barre : elle s'affiche toujours « | ».
 */

const STORAGE_KEY = 'miredo-editeur-brouillon-v1';

const els = {};
['number', 'title', 'lyricist', 'composer', 'meter', 'key', 'keyLabel', 'bpm', 'graphyMode',
 'octaveRender', 'showBracket', 'voice-list', 'add-voice', 'add-signature', 'add-count',
 'add-measures', 'measure-chips', 'grid-scroll', 'score-grid', 'lyrics-list', 'diagnostics-list',
 'diagnostics-summary', 'preview-area', 'preview-summary', 'keychange-list', 'add-keychange',
 'kc-measure', 'kc-tone', 'file-input', 'draft-note'].forEach(function (id) {
  els[id.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); })] = document.getElementById(id);
});

let state = null;
let rebuildTimer = null;

/* ------------------------------------------------------------------ */
/* État                                                                */
/* ------------------------------------------------------------------ */

function makeId(prefix) {
  return prefix + '-' + Math.random().toString(36).slice(2, 9);
}

function defaultVoiceId(index) {
  return ['soprano', 'alto', 'tenor', 'bass'][index] || ('voix-' + (index + 1));
}

function defaultVoices() {
  return [
    { id: 'soprano', name: 'Soprano', ref: 0 },
    { id: 'alto', name: 'Alto', ref: 0 },
    { id: 'tenor', name: 'Ténor', ref: -1 },
    { id: 'bass', name: 'Basse', ref: -1 }
  ];
}

function emptyMeasure(num, den, voices, unitCount) {
  const count = unitCount || num;
  const measure = {
    id: makeId('m'),
    num: num, den: den,
    unitCount: count,
    placement: 'start',
    endBar: '|',
    systemEnd: false,
    separators: [],
    cells: {}
  };
  for (let u = 1; u < count; u += 1) {
    measure.separators.push(Miredo.defaultSeparatorForSignature({ numerator: num, denominator: den }, u));
  }
  voices.forEach(function (v) {
    measure.cells[v.id] = [];
    for (let u = 0; u < count; u += 1) measure.cells[v.id].push('');
  });
  return measure;
}

function newState() {
  const voices = defaultVoices();
  return {
    meta: { number: '', title: 'Nouvelle partition', lyricist: '', composer: '', poeticMeter: '', key: 'C', keyLabel: 'Do dia', bpm: 76, graphyMode: 'numeric' },
    voices: voices,
    measures: [emptyMeasure(4, 4, voices, 4)],
    lyrics: [{ text: '' }],
    keyChanges: [],
    showBracket: true,
    octaveRender: 'traditional'
  };
}

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/* ------------------------------------------------------------------ */
/* Reconstruction du modèle et de l'aperçu                             */
/* ------------------------------------------------------------------ */

function scheduleRebuild() {
  if (rebuildTimer) window.clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(function () { rebuildPreview(); saveDraft(); }, 220);
}

function rebuildPreview() {
  syncMetaFromForm();
  const built = Miredo.buildPartition(state);
  window.__lastBuilt = built;
  const html = Miredo.renderPartitionHTML(built.partition);
  els.previewArea.innerHTML = html;
  renderDiagnostics(built.diagnostics);
  renderLyrics();
  renderKeyChanges();
  const count = built.diagnostics.filter(function (d) { return d.level === 'error'; }).length;
  const warn = built.diagnostics.filter(function (d) { return d.level === 'warning'; }).length;
  els.diagnosticsSummary.textContent = count + ' erreur' + (count > 1 ? 's' : '') + ' · ' + warn + ' avertissement' + (warn > 1 ? 's' : '');
  const systemCount = built.partition.measures.filter(function (m) { return m.systemEnd; }).length;
  els.previewSummary.textContent = state.measures.length + ' mesure' + (state.measures.length > 1 ? 's' : '') + ' · ' +
    state.voices.length + ' voix · ' + systemCount + ' système' + (systemCount > 1 ? 's' : '');
}

/* ------------------------------------------------------------------ */
/* Panneau des mesures                                                 */
/* ------------------------------------------------------------------ */

function renderMeasureChips() {
  const host = els.measureChips;
  host.replaceChildren();
  state.measures.forEach(function (measure, index) {
    const chip = document.createElement('div');
    chip.className = 'measure-chip';

    const label = document.createElement('span');
    label.textContent = 'M' + (index + 1);

    const sig = document.createElement('select');
    sig.setAttribute('aria-label', 'Signature de la mesure ' + (index + 1));
    Miredo.SIGNATURES.forEach(function (s) {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      opt.selected = (s === measure.num + '/' + measure.den);
      sig.append(opt);
    });
    sig.addEventListener('change', function () {
      const parts = sig.value.split('/');
      measure.num = Number(parts[0]);
      measure.den = Number(parts[1]);
      measure.unitCount = measure.num;
      measure.separators = [];
      for (let u = 1; u < measure.unitCount; u += 1) {
        measure.separators.push(Miredo.defaultSeparatorForSignature({ numerator: measure.num, denominator: measure.den }, u));
      }
      state.voices.forEach(function (v) {
        measure.cells[v.id] = [];
        for (let u = 0; u < measure.unitCount; u += 1) measure.cells[v.id].push('');
      });
      renderAll();
    });

    const units = document.createElement('input');
    units.type = 'number';
    units.min = '1';
    units.max = String(measure.num);
    units.value = String(measure.unitCount);
    units.title = 'Nombre d’unités présentes (mesure incomplète ou anacrouse)';
    units.className = 'chip-units';
    units.addEventListener('change', function () {
      const before = measure.unitCount;
      const next = clampInt(units.value, 1, measure.num, before);
      measure.unitCount = next;
      measure.separators = [];
      for (let u = 1; u < next; u += 1) {
        measure.separators.push(Miredo.defaultSeparatorForSignature({ numerator: measure.num, denominator: measure.den }, u));
      }
      state.voices.forEach(function (v) {
        const cells = measure.cells[v.id] || [];
        const copy = [];
        for (let u = 0; u < next; u += 1) copy.push(cells[u] || '');
        measure.cells[v.id] = copy;
      });
      renderAll();
    });

    const pickup = document.createElement('button');
    pickup.type = 'button';
    pickup.className = 'chip-toggle' + (measure.placement === 'end' ? ' on' : '');
    pickup.textContent = 'anacrouse';
    pickup.title = 'La mesure commence au milieu de la mesure (séparateur : conservé au début du système)';
    pickup.addEventListener('click', function () {
      measure.placement = measure.placement === 'end' ? 'start' : 'end';
      if (measure.placement === 'end' && measure.unitCount === measure.num && measure.num > 1) measure.unitCount = 1;
      renderAll();
    });

    const double = document.createElement('button');
    double.type = 'button';
    double.className = 'chip-toggle' + (measure.endBar === '||' ? ' on' : '');
    double.textContent = '‖';
    double.title = 'Double barre à la fin de la mesure (facultative ; la dernière mesure se termine par la barre finale)';
    double.addEventListener('click', function () {
      measure.endBar = measure.endBar === '||' ? '|' : '||';
      renderAll();
    });

    const line = document.createElement('button');
    line.type = 'button';
    line.className = 'chip-toggle' + (measure.systemEnd ? ' on' : '');
    line.textContent = '⤶';
    line.title = 'Fin de système après cette mesure (retour à la ligne)';
    line.addEventListener('click', function () {
      measure.systemEnd = !measure.systemEnd;
      renderAll();
    });

    const remove = document.createElement('button');
    remove.className = 'remove-measure';
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = 'Supprimer la mesure ' + (index + 1);
    remove.setAttribute('aria-label', 'Supprimer la mesure ' + (index + 1));
    remove.addEventListener('click', function () {
      state.measures.splice(index, 1);
      if (!state.measures.length) state.measures.push(emptyMeasure(4, 4, state.voices, 4));
      renderAll();
    });

    chip.append(label, sig, units, pickup, double, line, remove);
    host.append(chip);
  });
}

/* ------------------------------------------------------------------ */
/* Grille d'édition                                                    */
/* ------------------------------------------------------------------ */

function renderGrid() {
  const grid = els.scoreGrid;
  grid.replaceChildren();

  const columns = [];
  state.measures.forEach(function (measure, mIndex) {
    columns.push({ type: 'bar' });
    for (let u = 0; u < measure.unitCount; u += 1) {
      if (u > 0) {
        columns.push({ type: 'sep', measure: measure, mIndex: mIndex, boundary: u });
      }
      columns.push({ type: 'unit', measure: measure, mIndex: mIndex, unitIndex: u });
    }
  });
  columns.push({ type: 'bar' });

  const widths = columns.map(function (col) {
    if (col.type === 'bar') return '13px';
    if (col.type === 'sep') return '20px';
    return 'var(--unit-w)';
  });

  grid.style.gridTemplateColumns = 'minmax(86px, max-content) ' + widths.join(' ');
  grid.style.gridTemplateRows = 'repeat(' + state.voices.length + ', 46px)';
  grid.setAttribute('aria-colcount', String(columns.length + 1));
  grid.setAttribute('aria-rowcount', String(state.voices.length));

  const append = function (node, col, row) {
    node.style.gridColumn = String(col + 1);
    node.style.gridRow = String(row + 1);
    grid.append(node);
  };

  /* Étiquettes de voix (colonne fixe). */
  state.voices.forEach(function (v, row) {
    const label = document.createElement('div');
    label.className = 'voice-label';
    const name = document.createElement('span');
    name.className = 'voice-name';
    name.textContent = v.name;
    const ref = document.createElement('span');
    ref.className = 'voice-ref';
    ref.textContent = 'réf ' + (v.ref > 0 ? '+' + v.ref : v.ref);
    ref.title = 'Référence de portée numérique de la voix (0 = clé de Sol, -1 = clé de Fa)';
    label.append(name, ref);
    append(label, 0, row);
  });

  columns.forEach(function (col, colIndex) {
    if (col.type === 'bar') {
      const bar = document.createElement('div');
      bar.className = 'major-bar';
      bar.style.gridColumn = String(colIndex + 2);
      bar.style.gridRow = '1 / span ' + state.voices.length;
      bar.setAttribute('aria-hidden', 'true');
      grid.append(bar);
      return;
    }
    if (col.type === 'sep') {
      state.voices.forEach(function (v, row) {
        const marker = document.createElement('button');
        marker.type = 'button';
        marker.className = 'fixed-marker sep-marker' + (col.measure.separators[col.boundary - 1] === '!' ? ' small-bar-marker' : ' colon-marker');
        marker.textContent = col.measure.separators[col.boundary - 1] === '!' ? '|' : ':';
        marker.title = 'Séparateur avant l’unité ' + (col.boundary + 1) + ' — cliquer pour basculer deux-points « : » / petite barre « | »';
        marker.setAttribute('aria-label', 'Séparateur de la mesure ' + (col.mIndex + 1) + ', ligne ' + v.name);
        marker.addEventListener('click', function () {
          const current = col.measure.separators[col.boundary - 1];
          col.measure.separators[col.boundary - 1] = current === '!' ? ':' : '!';
          renderAll();
        });
        append(marker, colIndex + 1, row);
      });
      return;
    }
    /* Cellules éditables : une par voix et par unité. */
    state.voices.forEach(function (v, row) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'editable-cell';
      input.value = (col.measure.cells[v.id] || [])[col.unitIndex] || '';
      input.setAttribute('role', 'gridcell');
      input.setAttribute('aria-label', v.name + ' — mesure ' + (col.mIndex + 1) + ', unité ' + (col.unitIndex + 1));
      input.spellcheck = false;
      input.autocapitalize = 'off';
      input.autocomplete = 'off';
      input.title = 'Unité Sol-fa : notes, altérations, octaves, « - » prolongation, « . » et « , » divisions, [ ] mélisme, (graphie) transition';
      input.addEventListener('input', function () {
        if (!col.measure.cells[v.id]) col.measure.cells[v.id] = [];
        col.measure.cells[v.id][col.unitIndex] = input.value;
        scheduleRebuild();
      });
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Tab') {
          event.preventDefault();
          focusCell(col.mIndex + (event.shiftKey ? -1 : 1), col.unitIndex, v.id);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          focusCell(col.mIndex, col.unitIndex, state.voices[(row + 1) % state.voices.length].id);
        }
      });
      input.dataset.measureIndex = String(col.mIndex);
      input.dataset.unitIndex = String(col.unitIndex);
      input.dataset.voiceId = v.id;
      append(input, colIndex + 1, row);
    });
  });
}

function focusCell(measureIndex, unitIndex, voiceId) {
  const target = els.scoreGrid.querySelector(
    '[data-measure-index="' + measureIndex + '"][data-unit-index="' + unitIndex + '"][data-voice-id="' + voiceId + '"]'
  );
  if (target) { target.focus(); target.select && target.select(); }
}

/* ------------------------------------------------------------------ */
/* Voix, paroles, modulations, diagnostics                             */
/* ------------------------------------------------------------------ */

function renderVoices() {
  const host = els.voiceList;
  host.replaceChildren();
  state.voices.forEach(function (v, index) {
    const row = document.createElement('div');
    row.className = 'voice-row';

    const name = document.createElement('input');
    name.type = 'text';
    name.value = v.name;
    name.className = 'voice-name-input';
    name.setAttribute('aria-label', 'Nom de la voix ' + (index + 1));
    name.addEventListener('input', function () { v.name = name.value; scheduleRebuild(); });

    const ref = document.createElement('select');
    ref.setAttribute('aria-label', 'Référence de portée de ' + v.name);
    [-2, -1, 0, 1, 2].forEach(function (value) {
      const opt = document.createElement('option');
      opt.value = String(value);
      opt.textContent = value === 0 ? '0 — clé de Sol' : value === -1 ? '-1 — clé de Fa' : String(value > 0 ? '+' + value : value);
      opt.selected = v.ref === value;
      ref.append(opt);
    });
    ref.addEventListener('change', function () { v.ref = Number(ref.value); scheduleRebuild(); });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-measure';
    remove.textContent = '×';
    remove.title = 'Retirer ' + v.name;
    remove.disabled = state.voices.length <= 1;
    remove.addEventListener('click', function () {
      state.voices.splice(index, 1);
      state.measures.forEach(function (m) { delete m.cells[v.id]; });
      renderAll();
    });

    row.append(name, ref, remove);
    host.append(row);
  });
}

function systemCount() {
  return state.measures.filter(function (m) { return m.systemEnd; }).length || 1;
}

function renderLyrics() {
  const host = els.lyricsList;
  const current = [];
  host.querySelectorAll('textarea').forEach(function (ta) { current.push(ta.value); });
  while (state.lyrics.length < systemCount()) state.lyrics.push({ text: '' });
  state.lyrics = state.lyrics.slice(0, systemCount());
  const values = state.lyrics.map(function (l) { return l.text; });
  if (host.childElementCount !== systemCount()) {
    host.replaceChildren();
    for (let s = 0; s < systemCount(); s += 1) {
      const wrap = document.createElement('div');
      wrap.className = 'lyric-row';
      const label = document.createElement('label');
      label.textContent = 'Système ' + (s + 1);
      const ta = document.createElement('textarea');
      ta.rows = 2;
      ta.value = values[s] || '';
      ta.dataset.system = String(s);
      ta.setAttribute('aria-label', 'Paroles du système ' + (s + 1));
      ta.addEventListener('input', function () {
        state.lyrics[s].text = ta.value;
        scheduleRebuild();
      });
      wrap.append(label, ta);
      host.append(wrap);
    }
  } else {
    host.querySelectorAll('textarea').forEach(function (ta, s) {
      if (document.activeElement !== ta && ta.value !== (values[s] || '')) ta.value = values[s] || '';
    });
  }
}

function renderKeyChanges() {
  const host = els.keychangeList;
  if (host.childElementCount !== state.keyChanges.length || host.dataset.sig !== JSON.stringify(state.keyChanges)) {
    host.replaceChildren();
    state.keyChanges.forEach(function (kc, index) {
      const chip = document.createElement('span');
      chip.className = 'kc-chip';
      const text = document.createElement('span');
      text.textContent = 'mesure ' + kc.measure + ' → ' + kc.tone;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove-measure';
      remove.textContent = '×';
      remove.addEventListener('click', function () {
        state.keyChanges.splice(index, 1);
        renderAll();
      });
      chip.append(text, remove);
      host.append(chip);
    });
    host.dataset.sig = JSON.stringify(state.keyChanges);
  }
}

function renderDiagnostics(diagnostics) {
  const host = els.diagnosticsList;
  host.replaceChildren();
  if (!diagnostics.length) {
    const ok = document.createElement('p');
    ok.className = 'diag-ok';
    ok.textContent = 'Aucun problème détecté : la partition est conforme aux règles implémentées.';
    host.append(ok);
    return;
  }
  diagnostics.slice(0, 60).forEach(function (d) {
    const item = document.createElement('div');
    item.className = 'diag-item diag-' + (d.level === 'error' ? 'error' : 'warning');
    const place = [];
    if (d.measure) place.push('M' + d.measure);
    if (d.unit) place.push('unité ' + d.unit);
    if (d.voice) {
      const v = state.voices.find(function (x) { return x.id === d.voice; });
      place.push(v ? v.name : d.voice);
    }
    item.textContent = (place.length ? '[' + place.join(' · ') + '] ' : '') + d.message;
    host.append(item);
  });
  if (diagnostics.length > 60) {
    const more = document.createElement('p');
    more.className = 'diag-more';
    more.textContent = '… et ' + (diagnostics.length - 60) + ' autres signalements.';
    host.append(more);
  }
}

/* ------------------------------------------------------------------ */
/* Métadonnées                                                         */
/* ------------------------------------------------------------------ */

function syncMetaFromForm() {
  state.meta.number = els.number.value.trim();
  state.meta.title = els.title.value.trim() || 'Partition sans titre';
  state.meta.lyricist = els.lyricist.value.trim();
  state.meta.composer = els.composer.value.trim();
  state.meta.poeticMeter = els.meter.value.trim();
  state.meta.key = els.key.value;
  state.meta.keyLabel = els.keyLabel.value.trim() || 'Do dia';
  state.meta.bpm = clampInt(els.bpm.value, 20, 300, 0) || null;
  state.meta.graphyMode = els.graphyMode.value;
  state.octaveRender = els.octaveRender.value;
  state.showBracket = els.showBracket.checked;
}

function syncFormFromMeta() {
  els.number.value = state.meta.number || '';
  els.title.value = state.meta.title || '';
  els.lyricist.value = state.meta.lyricist || '';
  els.composer.value = state.meta.composer || '';
  els.meter.value = state.meta.poeticMeter || '';
  els.key.value = state.meta.key || 'C';
  els.keyLabel.value = state.meta.keyLabel || 'Do dia';
  els.bpm.value = state.meta.bpm || '';
  els.graphyMode.value = state.meta.graphyMode || 'numeric';
  els.octaveRender.value = state.octaveRender || 'traditional';
  els.showBracket.checked = state.showBracket !== false;
}

/* ------------------------------------------------------------------ */
/* Rendu global, brouillon, fichiers                                   */
/* ------------------------------------------------------------------ */

function renderAll() {
  renderVoices();
  renderMeasureChips();
  renderGrid();
  renderLyrics();
  renderKeyChanges();
  rebuildPreview();
  saveDraft();
}

function saveDraft() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) { /* stockage indisponible : le brouillon reste en mémoire. */ }
}

function loadDraft() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.measures) || !Array.isArray(parsed.voices)) return null;
    return parsed;
  } catch (err) { return null; }
}

function clearDraft() {
  try { window.localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignore */ }
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type: type || 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(function () { URL.revokeObjectURL(url); }, 800);
}

function slugify(text) {
  const slug = String(text || 'partition').toLowerCase()
    .replace(/[àâä]/g, 'a').replace(/[éèêë]/g, 'e').replace(/[îï]/g, 'i').replace(/[ôö]/g, 'o').replace(/[ûüù]/g, 'u').replace(/[ç]/g, 'c')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'partition';
}

function loadState(next) {
  state = next;
  syncFormFromMeta();
  renderAll();
}

/* ------------------------------------------------------------------ */
/* Branchement des événements                                          */
/* ------------------------------------------------------------------ */

['number', 'title', 'lyricist', 'composer', 'meter', 'keyLabel', 'bpm'].forEach(function (id) {
  els[id.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); })].addEventListener('input', scheduleRebuild);
});
els.key.addEventListener('change', scheduleRebuild);
els.graphyMode.addEventListener('change', function () { scheduleRebuild(); });
els.octaveRender.addEventListener('change', scheduleRebuild);
els.showBracket.addEventListener('change', scheduleRebuild);

els.addVoice.addEventListener('click', function () {
  const number = state.voices.length + 1;
  state.voices.push({ id: makeId('voix'), name: 'Voix ' + number, ref: 0 });
  state.measures.forEach(function (m) {
    m.cells[state.voices[state.voices.length - 1].id] = [];
    for (let u = 0; u < m.unitCount; u += 1) m.cells[state.voices[state.voices.length - 1].id].push('');
  });
  renderAll();
});

els.addMeasures.addEventListener('submit', function (event) {
  event.preventDefault();
  const parts = els.addSignature.value.split('/');
  const count = clampInt(els.addCount.value, 1, 60, 1);
  els.addCount.value = String(count);
  for (let i = 0; i < count; i += 1) {
    state.measures.push(emptyMeasure(Number(parts[0]), Number(parts[1]), state.voices, Number(parts[0])));
  }
  renderAll();
});

els.addKeychange.addEventListener('click', function () {
  const measure = clampInt(els.kcMeasure.value, 1, state.measures.length, 1);
  const tone = els.kcTone.value;
  state.keyChanges.push({ measure: measure, tone: tone });
  renderAll();
});

document.getElementById('new-partition').addEventListener('click', function () {
  if (!window.confirm('Effacer la partition en cours et démarrer une nouvelle partition vide ?')) return;
  clearDraft();
  loadState(newState());
});

document.getElementById('load-example').addEventListener('click', function () {
  loadState(Miredo.importDocument(window.MIREDO_EXAMPLE_446));
});

document.getElementById('save-mrd').addEventListener('click', function () {
  syncMetaFromForm();
  const doc = Miredo.exportDocument(state);
  downloadFile(JSON.stringify(doc, null, 1), slugify((state.meta.number ? state.meta.number + '-' : '') + state.meta.title) + '.mrd');
});

document.getElementById('open-file').addEventListener('click', function () {
  els.fileInput.click();
});

els.fileInput.addEventListener('change', function (event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new window.FileReader();
  reader.onload = function (e) {
    try {
      const json = JSON.parse(e.target.result);
      loadState(Miredo.importDocument(json));
    } catch (err) {
      window.alert('Impossible d’ouvrir ce fichier : ' + err.message);
    }
  };
  reader.readAsText(file);
  event.target.value = '';
});

document.getElementById('print-button').addEventListener('click', function () { window.print(); });

document.getElementById('clear-draft').addEventListener('click', function () {
  if (!window.confirm('Recharger la partition d’exemple et effacer le brouillon local ?')) return;
  clearDraft();
  loadState(Miredo.importDocument(window.MIREDO_EXAMPLE_446));
});

/* ------------------------------------------------------------------ */
/* Démarrage                                                           */
/* ------------------------------------------------------------------ */

(function start() {
  const draft = loadDraft();
  if (draft) {
    loadState(draft);
    els.draftNote.hidden = false;
  } else {
    loadState(Miredo.importDocument(window.MIREDO_EXAMPLE_446));
  }
})();
