import { serialize, hydrate } from '../domain/model.js';

let fileHandle = null;

export function saveToLocal(partition) {
  localStorage.setItem('miredo-v1-draft', JSON.stringify(serialize(partition)));
}

export function restoreLocal() {
  try {
    const raw = localStorage.getItem('miredo-v1-draft');
    return raw ? hydrate(JSON.parse(raw)) : null;
  } catch {
    localStorage.removeItem('miredo-v1-draft');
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
    types: [{ description: 'Partition MireDo JSON', accept: { 'application/json': ['.json'] } }],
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
      types: [{ description: 'Partition MireDo JSON', accept: { 'application/json': ['.json'] } }],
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

