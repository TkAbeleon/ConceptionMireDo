/**
 * MireDo — Moteur de rendu visuel pour le modèle objet JSON officiel (document 06)
 * Respecte strictement la hiérarchie :
 * document -> partition -> measures -> voices -> units -> subunits -> event (code ℤ)
 */

const DEFAULT_SAMPLE_PATH = 'sample.json';

// Table de correspondance chromatique ℤ pour les hauteurs de référence (octave 0 relative)
const CHROMATIC_SCALE = ['d', 'di', 'r', 'ri', 'm', 'f', 'fi', 's', 'si', 'l', 'ta', 't'];

/**
 * Calcule la représentation Tonic Sol-fa à partir du code analytique entier ℤ
 * (Conforme à 02 - Notation Tonic Sol-fa/06 - Échelle numérique des événements.md)
 */
function decodeEventCode(code) {
  if (code === -1) {
    return { kind: 'silence', label: '0', octave: 0 };
  }
  if (code === -2) {
    return { kind: 'prolongation', label: '–', octave: 0 };
  }

  // Hauteur grave : coordonnée = code + 2 (pour code <= -3)
  if (code <= -3) {
    const chromatic = code + 2; // ex: -3 -> -1 (t_1), -7 -> -5 (s_1), -14 -> -12 (d_1)
    const octaveOffset = Math.floor(chromatic / 12); // négatif
    const pitchIndex = ((chromatic % 12) + 12) % 12;
    const baseLabel = CHROMATIC_SCALE[pitchIndex] || 'd';
    const subCount = Math.abs(octaveOffset);
    return {
      kind: 'note',
      label: baseLabel,
      subOctave: subCount === 1 ? ',' : ',,',
      chromatic
    };
  }

  // Hauteur référence ou aiguë (code >= 0)
  const octaveOffset = Math.floor(code / 12);
  const pitchIndex = code % 12;
  const baseLabel = CHROMATIC_SCALE[pitchIndex] || 'd';
  return {
    kind: 'note',
    label: baseLabel,
    supOctave: octaveOffset > 0 ? (octaveOffset === 1 ? "'" : "''") : '',
    chromatic: code
  };
}

/**
 * Rendu d'un événement musical (Note, Silence, Prolongation)
 */
function renderEventHtml(event) {
  if (!event || typeof event !== 'object') {
    return '<span class="event event-empty">&nbsp;</span>';
  }

  const code = event.code;
  const kind = event.kind || (code === -1 ? 'silence' : (code === -2 ? 'prolongation' : 'note'));

  // 1. Silence
  if (kind === 'silence' || code === -1) {
    return '<span class="event event-rest" title="Silence (code: -1)">0</span>';
  }

  // 2. Prolongation
  if (kind === 'prolongation' || code === -2) {
    return '<span class="event event-hold" title="Prolongation (code: -2)">–</span>';
  }

  // 3. Note
  const decoded = decodeEventCode(typeof code === 'number' ? code : 0);
  
  // Utilise le label d'affichage s'il est fourni (préservation de graphie), sinon le décodage automatique
  let displayLabel = event.label || decoded.label;
  let sup = decoded.supOctave || '';
  let sub = decoded.subOctave || '';

  // Traitement si le label contient déjà les suffixes Sol-fa (ex: "s_1" ou "d'")
  if (displayLabel.includes('_1')) {
    displayLabel = displayLabel.replace('_1', '');
    sub = ',';
  } else if (displayLabel.includes('_2')) {
    displayLabel = displayLabel.replace('_2', '');
    sub = ',,';
  } else if (displayLabel.includes('1') && !displayLabel.includes('(')) {
    displayLabel = displayLabel.replace('1', '');
    sup = "'";
  }

  // Transition de modulation (ex: (m)l -> m en petit exposant avant l)
  let transitionHtml = '';
  if (displayLabel.startsWith('(') && displayLabel.includes(')')) {
    const parts = displayLabel.match(/^\(([^)]+)\)(.*)$/);
    if (parts) {
      let fromPitch = parts[1].replace('_1', ',');
      let toPitch = parts[2];
      transitionHtml = `<span class="transition-indicator">${fromPitch}</span>`;
      displayLabel = toPitch;
    }
  }

  const isMelisma = Boolean(event.melisma);
  const melismaClass = isMelisma ? 'event-melisma' : '';

  return `
    <span class="event event-note ${melismaClass}" title="Note: ${displayLabel} (code ℤ: ${code})">
      ${transitionHtml}${displayLabel}${sup ? `<sup class="octave-sup">${sup}</sup>` : ''}${sub ? `<sub class="octave-sub">${sub}</sub>` : ''}
    </span>
  `;
}

/**
 * Rendu d'une unité de temps (Unit)
 */
function renderUnitHtml(unit) {
  if (!unit || !Array.isArray(unit.subunits) || unit.subunits.length === 0) {
    return '<div class="unit"><span class="event event-empty">&nbsp;</span></div>';
  }

  const subunitsHtml = unit.subunits.map((subunit, subIndex) => {
    const ev = subunit.event || null;
    const dotPrefix = subIndex > 0 ? '<span class="subunit-dot">.</span>' : '';
    return `${dotPrefix}<span class="subunit">${renderEventHtml(ev)}</span>`;
  }).join('');

  return `<div class="unit">${subunitsHtml}</div>`;
}

/**
 * Rendu d'une mesure (Measure)
 */
function renderMeasureHtml(measure, voiceList, textAnnotations) {
  const sectionInfo = measure.sectionInfo || {};
  let barlineStyle = sectionInfo.barline || 'single';

  // Badges d'annotations de mesure (ex: changement de tonalité)
  const badges = [];
  if (sectionInfo.keyChange) {
    badges.push(`<span class="measure-badge badge-key">Do dia ${sectionInfo.keyChange}</span>`);
  }
  (textAnnotations || []).forEach(a => {
    if (a.measure === measure.index) {
      badges.push(`<span class="measure-badge badge-key">${a.value}</span>`);
    }
  });

  // Mapper les voix par identifiant ou nom
  const voiceMap = new Map();
  (measure.voices || []).forEach(v => {
    voiceMap.set(v.id, v);
    if (v.name) voiceMap.set(v.name.toLowerCase(), v);
  });

  const voiceRowsHtml = voiceList.map((vDef, vIndex) => {
    const vObj = voiceMap.get(vDef.id) || voiceMap.get(vDef.name?.toLowerCase());
    const units = vObj ? (vObj.units || []) : [];

    const unitsHtml = units.map(u => renderUnitHtml(u)).join(
      '<span class="beat-sep">:</span>'
    );

    const isPairSep = vIndex === 1 && voiceList.length > 2; // Séparateur Soprano-Alto / Ténor-Basse

    return `
      <div class="measure-voice-row ${isPairSep ? 'voice-pair-sep' : ''}">
        <div class="units-container">
          ${unitsHtml}
        </div>
      </div>
    `;
  }).join('');

  const isPickup = sectionInfo.type === 'pickup';

  return `
    <div class="measure barline-${barlineStyle} ${isPickup ? 'is-pickup' : ''}" data-measure-index="${measure.index}">
      <div class="measure-header">
        <div class="measure-annotations">${badges.join(' ')}</div>
      </div>
      <div class="measure-body">
        ${voiceRowsHtml}
      </div>
    </div>
  `;
}

/**
 * Rendu d'un système complet (Accolade + Étiquettes + Mesures + Paroles partagées)
 */
function renderSystemHtml(measuresChunk, voiceList, textAnnotations, lyricsText) {
  const shortNames = { 'soprano': 'S', 'alto': 'A', 'tenor': 'T', 'bass': 'B' };

  const voiceLabelsHtml = voiceList.map((vDef, vIndex) => {
    const short = shortNames[vDef.id] || (vDef.name ? vDef.name.charAt(0) : 'V');
    const isPairSep = vIndex === 1 && voiceList.length > 2;
    return `
      <div class="system-voice-label ${isPairSep ? 'voice-pair-sep' : ''}" title="${vDef.name || vDef.id}">
        ${short}
      </div>
    `;
  }).join('');

  const measuresHtml = measuresChunk.map(m => renderMeasureHtml(m, voiceList, textAnnotations)).join('');

  return `
    <div class="system-block">
      <div class="system">
        <div class="system-brace">
          <div class="brace-symbol">{</div>
        </div>
        <div class="system-voice-labels">
          <div class="voice-labels-header">&nbsp;</div>
          ${voiceLabelsHtml}
        </div>
        <div class="system-measures">
          ${measuresHtml}
        </div>
      </div>
      ${lyricsText ? `<div class="system-lyrics">${escapeHtml(lyricsText)}</div>` : ''}
    </div>
  `;
}

/**
 * Fonction principale de rendu de la partition
 */
function renderPartition(data) {
  const renderArea = document.getElementById('renderArea');
  if (!renderArea) return;

  // Accès selon la structure objet du document 06 :
  // data.document.partition ou data.partition
  const p = data?.document?.partition || data?.partition;
  const doc = data?.document || {};

  if (!p || !Array.isArray(p.measures)) {
    renderArea.innerHTML = `
      <div class="error-message">
        <p>⚠️ Structure JSON non conforme au modèle MireDo (document 06).</p>
        <code>Le JSON doit contenir document.partition avec le tableau measures[].</code>
      </div>
    `;
    return;
  }

  const measures = p.measures;
  const metadata = p.metadata || {};
  const layout = p.layout || {};
  const annotations = p.annotations || {};
  const lyrics = p.lyrics || {};

  // Déterminer la liste des voix à partir de la première mesure ou de la définition
  let voiceList = [];
  if (measures.length > 0 && Array.isArray(measures[0].voices)) {
    voiceList = measures[0].voices.map(v => ({ id: v.id, name: v.name }));
  } else {
    voiceList = [
      { id: 'soprano', name: 'Soprano' },
      { id: 'alto', name: 'Alto' },
      { id: 'tenor', name: 'Ténor' },
      { id: 'bass', name: 'Basse' }
    ];
  }

  // Découpage des mesures par système (selon layout.lineBreaks)
  // lineBreaks: [5, 10, 15, 20] -> mesure index 1..5, 6..10, 11..15, 16..20
  const lineBreaks = layout.lineBreaks || [];
  const systems = [];
  if (lineBreaks.length > 0) {
    let startIdx = 0;
    lineBreaks.forEach(breakMeasureIndex => {
      const chunk = measures.filter(m => m.index > startIdx && m.index <= breakMeasureIndex);
      if (chunk.length > 0) systems.push(chunk);
      startIdx = breakMeasureIndex;
    });
    // Reste s'il y a des mesures au-delà
    const remaining = measures.filter(m => m.index > startIdx);
    if (remaining.length > 0) systems.push(remaining);
  } else {
    // Par défaut 4 mesures par système
    for (let i = 0; i < measures.length; i += 4) {
      systems.push(measures.slice(i, i + 4));
    }
  }

  // Textes des paroles par système
  const sharedLyrics = lyrics.shared || [];

  // Méta musicale
  const tempoObj = annotations.tempo?.[0]?.value || measures[0]?.tempo;
  const tempoBpm = tempoObj ? tempoObj.bpm : 76;
  const keyDisplay = metadata.referenceTone ? `Do dia ${metadata.referenceTone}` : (metadata.key ? `Do dia ${metadata.key}` : 'Do dia Ab');
  const timeSigDisplay = measures[0]?.signature?.display || '4/4';

  renderArea.innerHTML = `
    <!-- En-tête officiel MireDo -->
    <header class="partition-header">
      <h1 class="partition-title">${escapeHtml(p.title || 'Partition sans titre')}</h1>
      
      <div class="partition-authors-line">
        <div class="author-left">${escapeHtml(metadata.lyricist || '')}</div>
        <div class="author-center">${escapeHtml(metadata.poeticMeter || '')}</div>
        <div class="author-right">${escapeHtml(metadata.composer || '')}</div>
      </div>

      <div class="partition-musical-meta">
        <div class="meta-left">
          <span class="meta-key">${keyDisplay}</span>
          <span class="meta-time">${timeSigDisplay}</span>
          <span class="meta-tempo">♩ = ${tempoBpm}</span>
        </div>
      </div>
    </header>

    <!-- Systèmes de mesures -->
    <main class="partition-body">
      ${systems.map((chunk, sysIdx) => {
        const sysLyrics = sharedLyrics[sysIdx]?.text || '';
        return renderSystemHtml(chunk, voiceList, annotations.text, sysLyrics);
      }).join('')}
    </main>

    <!-- Pied de page -->
    <footer class="partition-footer">
      <span>MireDo Format ${escapeHtml(doc.format || 'mrd')} v${escapeHtml(doc.version || '0.1')}</span>
      <span>${measures.length} mesures — ${voiceList.length} voix (${voiceList.map(v => v.name).join(', ')})</span>
    </footer>
  `;
}

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function loadScore(path) {
  const renderArea = document.getElementById('renderArea');
  const fileInfo = document.getElementById('fileInfo');

  if (renderArea) {
    renderArea.innerHTML = '<div class="loading">Chargement de la partition…</div>';
  }

  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (fileInfo) fileInfo.textContent = path;
    renderPartition(data);
  } catch (err) {
    if (renderArea) {
      renderArea.innerHTML = `
        <div class="error-message">
          <p>⚠️ Impossible de charger <code>${path}</code>.</p>
          <p>${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const btnImport = document.getElementById('btnImport');
  const fileInput = document.getElementById('fileInput');
  const btnReset = document.getElementById('btnReset');
  const btnPrint = document.getElementById('btnPrint');
  const fileInfo = document.getElementById('fileInfo');

  if (btnImport && fileInput) {
    btnImport.addEventListener('click', () => fileInput.click());
  }

  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;

      if (fileInfo) fileInfo.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} Ko)`;

      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const json = JSON.parse(event.target.result);
          renderPartition(json);
        } catch (err) {
          alert(`Erreur JSON : ${err.message}`);
        }
      };
      reader.readAsText(file);
    });
  }

  if (btnReset) {
    btnReset.addEventListener('click', () => {
      if (fileInput) fileInput.value = '';
      loadScore(DEFAULT_SAMPLE_PATH);
    });
  }

  if (btnPrint) {
    btnPrint.addEventListener('click', () => window.print());
  }

  // Charge le sample par défaut
  loadScore(DEFAULT_SAMPLE_PATH);
});
