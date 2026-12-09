// Ruban d'outils : onglets, panneaux et groupes (organisation type Word).
// Le ruban ne contient que de la structure : chaque commande garde son
// identifiant et son gestionnaire dans app.js. Changer d'onglet ne modifie
// jamais la partition.
const STORAGE_KEY = 'miredo-v2.ribbonTab';
export const DEFAULT_TAB = 'home';

// Navigation au clavier d'une liste d'onglets (flèches, Début, Fin).
export function nextTabIndex(current, key, count) {
  if (!count) return -1;
  if (key === 'ArrowRight') return (current + 1) % count;
  if (key === 'ArrowLeft') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return current;
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function initRibbon(root = document, storage = safeStorage()) {
  const ribbon = root.querySelector('#ribbon');
  const tabs = [...root.querySelectorAll('[data-ribbon-tab]')];
  const panels = new Map([...root.querySelectorAll('[data-ribbon-panel]')].map((panel) => [panel.dataset.ribbonPanel, panel]));
  let active = null;

  function activate(id, { focus = false } = {}) {
    if (!panels.has(id)) return active;
    active = id;
    for (const tab of tabs) {
      const selected = tab.dataset.ribbonTab === id;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    }
    for (const [panelId, panel] of panels) panel.hidden = panelId !== id;
    ribbon?.classList.remove('is-collapsed');
    try { storage?.setItem(STORAGE_KEY, id); } catch { /* préférence non conservée */ }
    return active;
  }

  tabs.forEach((tab, index) => {
    // Un clic sur l'onglet déjà actif réduit ou rouvre le ruban (comme Word).
    tab.addEventListener('click', () => {
      if (tab.dataset.ribbonTab === active) {
        const collapsed = ribbon?.classList.toggle('is-collapsed');
        tab.setAttribute('aria-expanded', String(!collapsed));
      } else activate(tab.dataset.ribbonTab);
    });
    tab.addEventListener('keydown', (event) => {
      const next = nextTabIndex(index, event.key, tabs.length);
      if (next === index) return;
      event.preventDefault();
      activate(tabs[next].dataset.ribbonTab, { focus: true });
    });
  });

  let saved = null;
  try { saved = storage?.getItem(STORAGE_KEY); } catch { saved = null; }
  activate(panels.has(saved) ? saved : DEFAULT_TAB);
  return { activate, active: () => active, tabs: () => tabs.map((tab) => tab.dataset.ribbonTab) };
}
