// Fichiers JSON MireDo v2 : brouillon local, ouverture et enregistrement.
// Le JSON conserve `document.format: "mrd"`, la version de travail 0.2, les
// métadonnées, les voix, les mesures, les unités, les positions fractionnaires,
// les paroles (une entrée par cellule d'unité), les annotations, la mise en page
// et `partition.notation.sourceByVoice`.
import { serialize, hydrate } from '../domain/model.js';

const DRAFT_KEY = 'miredo-v2-draft';

let fileHandle = null;

export function saveToLocal(partition) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify(serialize(partition)));
}

export function restoreLocal() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? hydrate(JSON.parse(raw)) : null;
  } catch {
    localStorage.removeItem(DRAFT_KEY);
    return null;
  }
}

export async function openJson(file) {
  fileHandle = null;
  const text = await file.text();
  return hydrate(JSON.parse(text));
}

export async function chooseJsonFile() {
  if (!window.showOpenFilePicker) return null;
  const [handle] = await window.showOpenFilePicker({
    multiple: false,
    types: [{ description: 'Partition MireDo (JSON/MRD)', accept: { 'application/json': ['.json', '.mrd'] } }],
  });
  fileHandle = handle;
  const file = await handle.getFile();
  return { partition: hydrate(JSON.parse(await file.text())), name: file.name };
}

export async function saveJson(partition, suggestedName) {
  const content = JSON.stringify(serialize(partition), null, 2);
  if (fileHandle?.createWritable) {
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
    return { name: fileHandle.name, mode: 'saved' };
  }
  if (window.showSaveFilePicker) {
    fileHandle = await window.showSaveFilePicker({
      suggestedName,
      types: [{ description: 'Partition MireDo (JSON/MRD)', accept: { 'application/json': ['.json', '.mrd'] } }],
    });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
    return { name: fileHandle.name, mode: 'saved' };
  }
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = suggestedName;
  anchor.click();
  URL.revokeObjectURL(url);
  return { name: suggestedName, mode: 'downloaded' };
}
