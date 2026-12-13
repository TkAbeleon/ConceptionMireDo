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
import { repriseAnchorPositions } from '../domain/notation.js';

const html = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export const REPRISE_ERRORS = Object.freeze({
  'position-invalid': 'Position rythmique invalide pour cette mesure ou cette unité.',
  'number-invalid': 'Le numéro doit être un entier positif (1, 2, 3…).',
  'duplicate-segno': 'Ce numéro de Segno existe déjà : chaque S_x est unique.',
  'type-invalid': 'Type d’indication inconnu.',
  'not-found': 'Indication introuvable.',
});

// Frontières rythmiques internes de l'unité, calculées sur la notation source.
// Une liste vide signifie que l'indication se place directement au début.
export function subunitOptions(partition, measureId, unitIndex) {
  return repriseAnchorPositions(partition, measureId, unitIndex);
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

  // Sous le système cliqué : la fenêtre ne doit masquer aucune cellule des
  // voix en cours de saisie.
  function place(point) {
    const win = doc.defaultView;
    const system = point?.target?.closest?.('.notation-system');
    const bottom = system?.getBoundingClientRect().bottom;
    const width = doc.documentElement.clientWidth || 0;
    const left = Math.min(point?.pageX ?? 40, width ? width - 330 : Infinity);
    popover.style.left = `${Math.max(8, left)}px`;
    popover.style.top = `${bottom ? bottom + (win?.scrollY ?? 0) + 4 : (point?.pageY ?? 40) + 12}px`;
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
      <label data-reprise-anchor-row hidden>Point d’ancrage rythmique
        <select data-reprise-field="subunit"></select></label>
      <p class="reprise-anchor-help" data-reprise-anchor-help></p>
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
    const choices = positions.map((position) => ({
      position,
      label: position === '1/1' ? 'Fin de l’unité · 1/1'
        : `Fin d’événement · ${position}`,
    }));
    // Conserver une ancienne ancre en édition si la notation a changé :
    // l'utilisateur doit décider de son déplacement, jamais le subir.
    if (mode() === 'edit' && current && !positions.includes(current)) {
      choices.unshift({ position: current, label: `Position déjà enregistrée · ${current}` });
    }
    const anchorRow = popover.querySelector('[data-reprise-anchor-row]');
    const anchorHelp = popover.querySelector('[data-reprise-anchor-help]');
    if (!choices.length) {
      anchorRow.hidden = true;
      field('subunit').innerHTML = '';
      field('subunit').value = '0/1';
      anchorHelp.textContent = 'Aucun événement rythmique exploitable : ancrage au début de l’unité.';
    } else {
      field('subunit').innerHTML = '<option value="">— choisir un point d’ancrage —</option>'
        + choices.map(({ position, label }) => `<option value="${html(position)}">${html(label)}</option>`).join('');
      const selected = choices.some((choice) => choice.position === current) ? current : choices[0].position;
      field('subunit').value = selected;
      // Un seul point possible : il est appliqué automatiquement.
      anchorRow.hidden = choices.length === 1;
      anchorHelp.textContent = 'Chaque indication prend effet à la fin de l’événement rythmique sélectionné.';
    }
    field('subunit').required = !anchorRow.hidden;
    popover.querySelector('[data-reprise-number-row]').hidden = field('type').value === 'daCapo';
  }

  const mode = () => context?.mode;
  const setError = (message) => { popover.querySelector('[data-reprise-error]').textContent = message || ''; };

  function save() {
    const partition = getPartition();
    const anchorRow = popover.querySelector('[data-reprise-anchor-row]');
    const position = field('subunit').value || '0/1';
    if (!position) { setError('Choisissez un point d’ancrage rythmique.'); return; }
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
    if (event.target.matches('[data-reprise-field]')) {
      setError('');
      if (['measure', 'unit'].includes(event.target.dataset.repriseField)) field('subunit').value = '';
      syncForm(false);
    }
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
  // Dès que la saisie ou la navigation au clavier reprend, la commande s'efface.
  const onScoreKeydown = (event) => { if (!popover.hidden && event.key !== 'Shift') close(); };
  scoreElement.addEventListener('keydown', onScoreKeydown);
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
      return items.map((item) => `<div class="reprise-row"><span>${html(repriseLabel(item))} · mesure ${html(measureLabel(partition, item.measureId))}, unité ${Number(item.unitIndex) + 1}, point ${html(item.position)}</span>`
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
    destroy() { popover.remove(); doc.removeEventListener('click', onDocumentClick); scoreElement.removeEventListener('click', onScoreClick); scoreElement.removeEventListener('keydown', onScoreKeydown); },
  };
}
