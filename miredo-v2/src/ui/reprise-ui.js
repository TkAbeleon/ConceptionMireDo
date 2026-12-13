// Interface de création des indications de reprise (éditeur) : D.C., S_x, D.S._x.
//
// Parcours : clic sur une unité de la voix la plus haute → MireDo identifie
// l'unité → commande contextuelle « Ajouter une indication » → choix du type
// et de la sous-unité (obligatoire, explicite) → enregistrement. Un clic sur
// une indication existante permet de la modifier, la déplacer ou la supprimer.
// Les indications sont communes à la partition (jamais par voix).
import {
  addReprise, updateReprise, removeReprise, repriseById, repriseLabel,
  listReprises, measureDisplayNumber, unitDisplayNumber,
} from '../domain/model.js';

const html = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export const REPRISE_ERRORS = Object.freeze({
  'position-invalid': 'Position invalide : choisissez une sous-unité (fraction n/d de l’unité).',
  'number-invalid': 'Le numéro doit être un entier positif (1, 2, 3…).',
  'duplicate-segno': 'Ce numéro de Segno existe déjà : chaque S_x est unique.',
  'type-invalid': 'Type d’indication inconnu.',
  'not-found': 'Indication introuvable.',
});

function fractionOrder(position) {
  const [n, d] = String(position).split('/').map(Number);
  return d ? n / d : 0;
}

// Sous-unités proposées pour une unité : positions des événements de la voix
// la plus haute dans cette unité.
export function subunitOptions(partition, measureId, unitIndex) {
  const measure = partition.measures.find((item) => item.id === measureId);
  const unit = measure?.units?.[unitIndex];
  const topVoice = partition.voices[0]?.id;
  const events = unit?.voices?.[topVoice]?.events ?? {};
  const positions = Object.keys(events).filter((key) => /^\d+\/\d+$/.test(key))
    .sort((a, b) => fractionOrder(a) - fractionOrder(b));
  return positions.length ? positions : ['0/1'];
}

export function createRepriseUi({ getPartition, scoreElement, onChange, onMessage = () => {} }) {
  const doc = scoreElement.ownerDocument;
  const popover = doc.createElement('div');
  popover.className = 'reprise-popover';
  popover.id = 'reprise-popover';
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', 'Indication de reprise');
  popover.hidden = true;
  doc.body.append(popover);

  let context = null; // { mode, measureId, unitIndex, item }

  const measureLabel = (partition, measureId) => {
    const index = partition.measures.findIndex((item) => item.id === measureId);
    return index >= 0 ? measureDisplayNumber(partition, index) : '?';
  };

  function place(point) {
    popover.style.left = `${Math.max(8, (point?.pageX ?? 40))}px`;
    popover.style.top = `${(point?.pageY ?? 40) + 12}px`;
  }

  function close() {
    popover.hidden = true;
    popover.innerHTML = '';
    context = null;
  }

  function showCommand(point, partition, measureId, unitIndex) {
    const measure = partition.measures.find((item) => item.id === measureId);
    context = { mode: 'create', measureId, unitIndex, item: null };
    popover.innerHTML = `<div class="reprise-where">Mesure ${html(measureLabel(partition, measureId))} · unité ${html(unitDisplayNumber(measure, unitIndex))}</div>`
      + '<button type="button" class="button button-small" data-reprise-act="open-form">Ajouter une indication</button>';
    place(point);
    popover.hidden = false;
  }

  function showForm() {
    const partition = getPartition();
    const { mode, item } = context;
    const type = item?.type ?? 'segno';
    const measureOptions = partition.measures.map((measure, index) =>
      `<option value="${html(measure.id)}" ${measure.id === context.measureId ? 'selected' : ''}>Mesure ${measureDisplayNumber(partition, index)}</option>`).join('');
    popover.innerHTML = `
      <div class="reprise-where" data-reprise-where></div>
      <label>Type
        <select data-reprise-field="type" ${mode === 'edit' ? 'disabled' : ''}>
          <option value="daCapo" ${type === 'daCapo' ? 'selected' : ''}>D.C. (Da Capo)</option>
          <option value="segno" ${type === 'segno' ? 'selected' : ''}>S_x (Segno)</option>
          <option value="dalSegno" ${type === 'dalSegno' ? 'selected' : ''}>D.S._x (Dal Segno)</option>
        </select></label>
      <label data-reprise-number-row>Numéro x
        <input data-reprise-field="number" type="number" min="1" step="1" value="${html(item?.number ?? 1)}"></label>
      ${mode === 'edit' ? `<label>Mesure <select data-reprise-field="measure">${measureOptions}</select></label>
        <label>Unité <select data-reprise-field="unit"></select></label>` : ''}
      <label>Sous-unité (obligatoire)
        <select data-reprise-field="subunit"></select></label>
      <label data-reprise-custom-row hidden>Fraction de l’unité
        <input data-reprise-field="custom" type="text" placeholder="1/3, 2/3…" maxlength="24"></label>
      <div class="reprise-error" role="alert" data-reprise-error></div>
      <div class="reprise-actions">
        <button type="button" class="button button-small" data-reprise-act="save">Enregistrer</button>
        <button type="button" class="text-button" data-reprise-act="cancel">Annuler</button>
        ${mode === 'edit' ? '<button type="button" class="text-button remove-da-capo" data-reprise-act="delete">Supprimer</button>' : ''}
      </div>`;
    syncForm(true);
  }

  const field = (name) => popover.querySelector(`[data-reprise-field="${name}"]`);

  function syncForm(initial = false) {
    const partition = getPartition();
    if (mode() === 'edit') {
      const measure = partition.measures.find((entry) => entry.id === field('measure').value);
      const priorUnit = initial ? String(context.unitIndex) : field('unit').value;
      field('unit').innerHTML = (measure?.units ?? []).map((unit, index) =>
        `<option value="${index}">Unité ${unitDisplayNumber(measure, index)}</option>`).join('');
      field('unit').value = [...field('unit').options].some((option) => option.value === priorUnit) ? priorUnit : '0';
    }
    const measureId = mode() === 'edit' ? field('measure').value : context.measureId;
    const unitIndex = mode() === 'edit' ? Number(field('unit').value) : context.unitIndex;
    const measure = partition.measures.find((entry) => entry.id === measureId);
    popover.querySelector('[data-reprise-where]').textContent =
      `Mesure ${measureLabel(partition, measureId)} · unité ${unitDisplayNumber(measure, unitIndex)}`;
    const positions = subunitOptions(partition, measureId, unitIndex);
    const current = initial && context.item ? context.item.position : field('subunit').value;
    field('subunit').innerHTML = '<option value="">— choisir la sous-unité —</option>'
      + positions.map((position, index) => `<option value="${position}">Sous-unité ${index + 1} · ${position}</option>`).join('')
      + '<option value="__custom">Autre fraction…</option>';
    const known = [...field('subunit').options].some((option) => option.value === current);
    if (known) field('subunit').value = current;
    else if (current) { field('subunit').value = '__custom'; field('custom').value = current; }
    popover.querySelector('[data-reprise-custom-row]').hidden = field('subunit').value !== '__custom';
    popover.querySelector('[data-reprise-number-row]').hidden = field('type').value === 'daCapo';
  }

  const mode = () => context?.mode;
  const setError = (message) => { popover.querySelector('[data-reprise-error]').textContent = message || ''; };

  function save() {
    const partition = getPartition();
    const subunit = field('subunit').value;
    if (!subunit) { setError('Choisissez explicitement la sous-unité.'); return; }
    const position = subunit === '__custom' ? field('custom').value.trim() : subunit;
    const type = field('type').value;
    const number = type === 'daCapo' ? null : field('number').value;
    const anchor = mode() === 'edit'
      ? { measureId: field('measure').value, unitIndex: Number(field('unit').value) }
      : { measureId: context.measureId, unitIndex: context.unitIndex };
    const result = mode() === 'edit'
      ? updateReprise(partition, context.item.id, { ...anchor, position, ...(type === 'daCapo' ? {} : { number }) })
      : addReprise(partition, { type, ...anchor, position, number });
    if (!result.ok) { setError(REPRISE_ERRORS[result.error] ?? 'Indication refusée.'); return; }
    const saved = repriseById(partition, result.id);
    close();
    onMessage(`Indication ${repriseLabel(saved)} enregistrée.`);
    onChange(result.id);
  }

  popover.addEventListener('click', (event) => {
    const action = event.target.closest('[data-reprise-act]')?.dataset.repriseAct;
    if (!action || !context) return;
    if (action === 'open-form') showForm();
    else if (action === 'save') save();
    else if (action === 'cancel') close();
    else if (action === 'delete') {
      const label = repriseLabel(context.item);
      removeReprise(getPartition(), context.item.id);
      close();
      onMessage(`Indication ${label} supprimée.`);
      onChange(null);
    }
  });
  popover.addEventListener('change', (event) => {
    if (event.target.matches('[data-reprise-field]')) { setError(''); syncForm(false); }
  });

  // Clic dans la partition : indication existante, ou unité de la voix supérieure.
  const onScoreClick = (event) => {
    const partition = getPartition();
    if (!partition || scoreElement.dataset.readonly === 'true') return;
    const mark = event.target.closest('[data-reprise-id]');
    if (mark) {
      const item = repriseById(partition, mark.dataset.repriseId);
      if (!item) return;
      context = { mode: 'edit', measureId: item.measureId, unitIndex: Number(item.unitIndex ?? 0), item };
      place(event);
      popover.hidden = false;
      showForm();
      return;
    }
    const target = event.target.closest('[data-note], [data-edit-unit]');
    const topVoice = partition.voices[0]?.id;
    if (!target || target.dataset.voice !== topVoice) { close(); return; }
    const measure = partition.measures[Number(target.dataset.measure)];
    if (!measure) { close(); return; }
    showCommand(event, partition, measure.id, Number(target.dataset.unit));
  };
  scoreElement.addEventListener('click', onScoreClick);
  const onDocumentClick = (event) => {
    // composedPath : le rendu peut remplacer la cible avant ce gestionnaire.
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
    if (popover.hidden || path.includes(popover) || path.includes(scoreElement)) return;
    close();
  };
  doc.addEventListener('click', onDocumentClick);
  doc.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });

  return {
    element: popover, close,
    // Liste textuelle des indications pour le ruban.
    listHtml(partition) {
      const items = listReprises(partition);
      if (!items.length) return '<span class="field-help">Aucune indication.</span>';
      return items.map((item) => `<div class="reprise-row"><span>${html(repriseLabel(item))} · mesure ${html(measureLabel(partition, item.measureId))}, unité ${Number(item.unitIndex) + 1}, ${html(item.position)}</span>`
        + ` <button type="button" class="text-button" data-reprise-edit="${html(item.id)}">Modifier</button>`
        + ` <button type="button" class="text-button remove-da-capo" data-reprise-remove="${html(item.id)}">Supprimer</button></div>`).join('');
    },
    openEdit(partition, id, point) {
      const item = repriseById(partition, id);
      if (!item) return;
      context = { mode: 'edit', measureId: item.measureId, unitIndex: Number(item.unitIndex ?? 0), item };
      place(point);
      popover.hidden = false;
      showForm();
    },
    destroy() { popover.remove(); doc.removeEventListener('click', onDocumentClick); scoreElement.removeEventListener('click', onScoreClick); },
  };
}
