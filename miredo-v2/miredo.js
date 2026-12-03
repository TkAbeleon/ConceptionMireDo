/*
 * MireDo — moteur de l'éditeur de partition (version complète du générateur de tableaux rythmiques).
 *
 * Ce module est volontairement indépendant du DOM : il implémente les règles Tonic Sol-fa
 * validées dans le dépôt ConceptionMireDo et le modèle de fichier de travail MireDo :
 *
 *  - « 02 - Notation Tonic Sol-fa/01 - Hauteur et degrés »        : d r m f s l t
 *  - « 02 - Notation Tonic Sol-fa/02 - Altérations chromatiques » : formes i / a / e / o
 *  - « 02 - Notation Tonic Sol-fa/03 - Octaves et représentation »: suffixes numériques d1, d_1
 *  - « 02 - Notation Tonic Sol-fa/04 - Référence tonale et mode » : référence déclarée, b / #
 *  - « 02 - Notation Tonic Sol-fa/05 - Rythme et durée »          : | : ! . , - répartition implicite
 *  - « 02 - Notation Tonic Sol-fa/06 - Échelle numérique »        : codes ℤ, -1 silence, -2 prolongation
 *  - « 04 - Architecture/.../06 - Modèle objet JSON MireDo »      : document .mrd
 *
 * La graphie saisie est conservée : aucune normalisation enharmonique automatique.
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Fractions exactes (aucun nombre flottant pour les positions)        */
  /* ------------------------------------------------------------------ */

  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { const t = a % b; a = b; b = t; }
    return a || 1;
  }
  function lcm(a, b) {
    a = Math.max(1, Math.abs(Number(a) || 1));
    b = Math.max(1, Math.abs(Number(b) || 1));
    return a / gcd(a, b) * b;
  }
  function frac(n, d) {
    if (!Number.isInteger(n) || !Number.isInteger(d) || d <= 0) {
      throw new RangeError('Position rythmique invalide : fraction entière attendue.');
    }
    const g = gcd(n, d);
    return { n: n / g, d: d / g };
  }
  function fAdd(a, b) {
    const common = lcm(a.d, b.d);
    return frac(a.n * (common / a.d) + b.n * (common / b.d), common);
  }
  function fSub(a, b) {
    const common = lcm(a.d, b.d);
    return frac(a.n * (common / a.d) - b.n * (common / b.d), common);
  }
  function fValue(a) { return a.n / a.d; }
  function fKey(a) { return a.n + '/' + a.d; }
  function fCmp(a, b) { return fValue(a) - fValue(b); }
  function fParse(key) {
    const parts = String(key).split('/');
    return frac(Number(parts[0]) || 0, Number(parts[1]) || 1);
  }

  /* ------------------------------------------------------------------ */
  /* Degrés, altérations et codes ℤ                                      */
  /* ------------------------------------------------------------------ */

  const BASE_SEMITONE = Object.freeze({ d: 0, r: 2, m: 4, f: 5, s: 7, l: 9, t: 11 });
  const DEGREES = Object.freeze(['d', 'r', 'm', 'f', 's', 'l', 't']);

  /*
   * Table complète des graphies : degré seul, forme ascendante (i),
   * formes descendantes (a, e, o). La règle est générale : MireDo accepte
   * toutes les formes valides de la convention, y compris les rares.
   */
  const PITCH_OFFSETS = Object.freeze((function () {
    const table = {};
    for (const deg of DEGREES) {
      table[deg] = BASE_SEMITONE[deg];
      table[deg + 'i'] = BASE_SEMITONE[deg] + 1;
      for (const v of ['a', 'e', 'o']) table[deg + v] = BASE_SEMITONE[deg] - 1;
    }
    return table;
  })());

  const PITCH_LABELS = Object.keys(PITCH_OFFSETS).sort(function (a, b) { return b.length - a.length; });

  /*
   * Code d'événement sur l'axe ℤ (06 - Échelle numérique des événements) :
   *   -1 = silence ; -2 = prolongation ;
   *   coordonnée >= 0 : code = coordonnée chromatique ;
   *   coordonnée < 0  : code = coordonnée - 2.
   */
  function eventCode(label, octave) {
    const base = PITCH_OFFSETS[label];
    if (!Number.isInteger(base)) {
      throw new Error('Syllabe Sol-fa non prise en charge : ' + label);
    }
    const chromatic = base + (Number(octave) || 0) * 12;
    if (!Number.isSafeInteger(chromatic)) {
      throw new RangeError('Déplacement d’octave hors de la plage numérique prise en charge.');
    }
    return chromatic < 0 ? chromatic - 2 : chromatic;
  }

  /* Graphie numérique canonique (saisie et données MireDo). */
  function numericGraphy(label, octave) {
    const o = Number(octave) || 0;
    if (o > 0) return label + String(o);
    if (o < 0) return label + '_' + Math.abs(o);
    return label;
  }
  /* Graphie traditionnelle (apostrophes / virgules). */
  function traditionalGraphy(label, octave) {
    const o = Number(octave) || 0;
    if (o > 0) return label + "'".repeat(o);
    if (o < 0) return label + ','.repeat(-o);
    return label;
  }

  const NOTE_NUMERIC_RE = /^([drmfslt](?:i|a|e|o)?)(?:_(\d+)|(\d+))?/;
  const NOTE_TRADITIONAL_RE = /^([drmfslt](?:i|a|e|o)?)([,']*)/;

  /*
   * Lecture d'une graphie de note.
   * mode 'numeric'      : d, di, r, …, d1, d_1, s_2 (suffixes numériques)
   * mode 'traditional'  : d, di, …, d', d'', d, (apostrophes et virgules accolées ;
   *                       une virgule non accolée à une note reste un signe de division)
   */
  function parseNoteToken(text, graphyMode) {
    const mode = graphyMode === 'traditional' ? 'traditional' : 'numeric';
    const re = mode === 'traditional' ? NOTE_TRADITIONAL_RE : NOTE_NUMERIC_RE;
    const m = re.exec(text);
    if (!m) return null;
    const label = m[1];
    if (!(label in PITCH_OFFSETS)) return null;
    let octave = 0;
    let consumed = m[0];
    if (mode === 'traditional') {
      const marks = m[2] || '';
      octave = marks.split('').reduce(function (acc, c) { return acc + (c === "'" ? 1 : -1); }, 0);
    } else if (m[2]) {
      octave = -Number(m[2]);
    } else if (m[3]) {
      octave = Number(m[3]);
    }
    return { label: label, octave: octave, code: eventCode(label, octave), graphy: consumed, length: consumed.length };
  }

  /* ------------------------------------------------------------------ */
  /* Disposition des signatures (regroupements documentés)               */
  /* ------------------------------------------------------------------ */

  const GROUP_BOUNDARIES = Object.freeze({
    '2/4': [], '3/4': [], '4/4': [2], '5/4': [], '6/4': [3],
    '7/4': [], '3/8': [], '6/8': [3], '9/8': [3, 6]
  });

  function defaultSeparatorForSignature(signature, boundary) {
    const num = Number(typeof signature === 'object' ? signature && signature.numerator : signature) || 4;
    const den = Number(typeof signature === 'object' ? signature && signature.denominator : signature && signature.denominator) || 4;
    const list = GROUP_BOUNDARIES[num + '/' + den] || [];
    return list.indexOf(Number(boundary)) !== -1 ? '!' : ':';
  }

  const SIGNATURES = Object.freeze(['2/4', '3/4', '4/4', '5/4', '6/4', '7/4', '3/8', '6/8', '9/8']);

  /* ------------------------------------------------------------------ */
  /* Lecture d'une unité (contenu d'une cellule)                         */
  /* ------------------------------------------------------------------ */

  /*
   * Grammaire d'unité (05 - Rythme et durée) :
   *   note      : graphie Sol-fa avec altération et octave
   *   - ou –    : prolongation de la note précédente
   *   .         : avance d'une moitié (position de division)
   *   ,         : avance d'un quart (position de division)
   *   espace    : retour au début de la seconde moitié (marque de demi-mesure)
   *   [ … ]     : mélisme (convention d'éditeur reprise du prototype v1)
   *   (graphie) : indication de transition avant la note écrite (documentée)
   *
   * Sans signe de division : répartition implicite égale entre notes et
   * prolongations. Avec signes : les portions vides délimitées sont des silences.
   * Forme du sextolet : la séquence de signes ,,.,, répartit six positions égales.
   */
  function parseUnit(raw, graphyMode) {
    const diagnostics = [];
    const source = String(raw == null ? '' : raw);
    const tokens = [];
    let melisma = false;
    let pendingTransition = null;
    let i = 0;

    while (i < source.length) {
      const c = source.charAt(i);
      if (/\s/.test(c)) { tokens.push({ type: 'space' }); i += 1; continue; }
      if (c === '[') { melisma = true; i += 1; continue; }
      if (c === ']') { melisma = false; i += 1; continue; }
      if (c === '.' || c === ',') { tokens.push({ type: 'sign', sign: c }); i += 1; continue; }
      if (c === '-' || c === '–') { tokens.push({ type: 'hold', written: c }); i += 1; continue; }
      if (c === '(') {
        const close = source.indexOf(')', i + 1);
        if (close === -1) {
          diagnostics.push({ level: 'error', message: 'Parenthèse de transition non fermée dans « ' + source.trim() + ' ».' });
          i += 1; continue;
        }
        const inner = source.slice(i + 1, close).trim();
        const note = parseNoteToken(inner, 'numeric') || parseNoteToken(inner, 'traditional');
        if (!note) {
          diagnostics.push({ level: 'error', message: 'Indication de transition « (' + inner + ') » invalide dans « ' + source.trim() + ' ».' });
        }
        pendingTransition = note ? inner : null;
        tokens.push({ type: 'transition', text: inner, valid: Boolean(note) });
        i = close + 1; continue;
      }
      if (c === ':' || c === '!' || c === '|') {
        diagnostics.push({ level: 'error', message: 'Séparateur « ' + c + ' » interdit à l’intérieur d’une unité (colonne du tableau) : « ' + source.trim() + ' ».' });
        i += 1; continue;
      }
      const rest = source.slice(i);
      const note = parseNoteToken(rest, graphyMode) || (graphyMode !== 'traditional' ? parseNoteToken(rest, 'traditional') : parseNoteToken(rest, 'numeric'));
      if (note) {
        /* Le mélisme et la transition sont attachés à la note au moment du
         * balayage, avant la fermeture éventuelle du crochet. */
        tokens.push({ type: 'note', label: note.label, octave: note.octave, code: note.code, written: note.graphy, melismaFlag: melisma, transitionFlag: pendingTransition });
        pendingTransition = null;
        i += note.length; continue;
      }
      diagnostics.push({ level: 'error', message: 'Caractère « ' + c + ' » non reconnu dans « ' + source.trim() + ' ».' });
      i += 1;
    }

    /* Détection du sextolet documenté : séquence de signes , , . , , */
    const flatSigns = tokens.filter(function (t) { return t.type === 'sign'; }).map(function (t) { return t.sign; });
    const isSextuplet = flatSigns.join('') === ',,.,,';
    const hasSigns = flatSigns.length > 0;

    const elements = [];
    const silenceCells = [];
    let denominator = 1;
    let sextuplet = false;
    let pos = frac(0, 1);
    let spacePending = false;

    const place = function (token) {
      if (elements.length && fCmp(pos, elements[elements.length - 1].position) <= 0) {
        pos = fAdd(elements[elements.length - 1].position, frac(1, 4));
        diagnostics.push({
          level: 'warning',
          message: 'Éléments consécutifs sans signe de division dans une unité divisée : repli sur la subdivision suivante dans « ' + source.trim() + ' ».'
        });
      }
      if (fCmp(pos, frac(1, 1)) >= 0) {
        diagnostics.push({ level: 'error', message: 'Unité saturée : la division dépasse la fin de l’unité dans « ' + source.trim() + ' ».' });
        return;
      }
      elements.push({
        kind: token.type === 'hold' ? 'prolongation' : 'note',
        code: token.type === 'hold' ? -2 : token.code,
        label: token.type === 'hold' ? null : token.label,
        octave: token.type === 'hold' ? 0 : token.octave,
        written: token.written || (token.type === 'note' ? numericGraphy(token.label, token.octave) : '–'),
        melisma: Boolean(token.melismaFlag) && token.type === 'note',
        transition: token.type === 'note' ? (token.transitionFlag || null) : null,
        position: { n: pos.n, d: pos.d }
      });
      spacePending = false;
    };

    if (isSextuplet) {
      sextuplet = true;
      denominator = 6;
      const sounding = tokens.filter(function (t) { return t.type === 'note' || t.type === 'hold'; });
      if (sounding.length > 6) {
        diagnostics.push({ level: 'error', message: 'Le sextolet comporte six positions : « ' + source.trim() + ' » en compte ' + sounding.length + '.' });
      }
      for (let j = 0; j < 6; j += 1) {
        const token = sounding[j];
        if (!token) { silenceCells.push({ position: frac(j, 6), duration: frac(1, 6) }); continue; }
        elements.push({
          kind: token.type === 'hold' ? 'prolongation' : 'note',
          code: token.type === 'hold' ? -2 : token.code,
          label: token.type === 'hold' ? null : token.label,
          octave: token.type === 'hold' ? 0 : token.octave,
          written: token.written || (token.type === 'note' ? numericGraphy(token.label, token.octave) : '–'),
          melisma: Boolean(token.melismaFlag) && token.type === 'note',
          transition: token.type === 'note' ? (token.transitionFlag || null) : null,
          position: { n: j, d: 6 }
        });
      }
    } else if (!hasSigns) {
      /* Répartition implicite : notes et prolongations se partagent l'unité.
       * Le dénominateur commun est conservé (0/3 n'est pas réduit en 0/1). */
      const sounding = tokens.filter(function (t) { return t.type === 'note' || t.type === 'hold'; });
      const count = Math.max(1, sounding.length);
      denominator = count;
      for (let j = 0; j < sounding.length; j += 1) {
        const token = sounding[j];
        elements.push({
          kind: token.type === 'hold' ? 'prolongation' : 'note',
          code: token.type === 'hold' ? -2 : token.code,
          label: token.type === 'hold' ? null : token.label,
          octave: token.type === 'hold' ? 0 : token.octave,
          written: token.written || (token.type === 'note' ? numericGraphy(token.label, token.octave) : '–'),
          melisma: Boolean(token.melismaFlag) && token.type === 'note',
          transition: token.type === 'note' ? (token.transitionFlag || null) : null,
          position: { n: j, d: count },
          duration: { n: 1, d: count }
        });
      }
      if (!sounding.length) silenceCells.push({ position: { n: 0, d: 1 }, duration: { n: 1, d: 1 } });
    } else {
      /* Division explicite : positions marquées, éléments placés, silences déduits. */
      let marked = [frac(0, 1)];
      pos = frac(0, 1);
      for (const token of tokens) {
        if (token.type === 'space') { spacePending = true; continue; }
        if (token.type === 'sign') {
          const base = spacePending ? frac(0, 1) : pos;
          pos = fAdd(base, token.sign === '.' ? frac(1, 2) : frac(1, 4));
          spacePending = false;
          if (fCmp(pos, frac(1, 1)) < 0) marked.push({ n: pos.n, d: pos.d });
          continue;
        }
        if (token.type === 'transition') { continue; } /* déjà attachée à la note suivante */
        if (token.type === 'note' || token.type === 'hold') place(token);
      }
      const lines = [];
      for (const line of marked) {
        if (fCmp(line, frac(1, 1)) >= 0) continue;
        if (!lines.some(function (l) { return fCmp(l, line) === 0; })) lines.push(line);
      }
      for (const el of elements) {
        const p = frac(el.position.n, el.position.d);
        if (!lines.some(function (l) { return fCmp(l, p) === 0; })) lines.push(p);
      }
      lines.sort(fCmp);
      lines.push(frac(1, 1));
      for (const line of lines) denominator = lcm(denominator, line.d);
      const scaled = lines.map(function (l) { return { pos: l.n * (denominator / l.d) }; });
      const positionSet = {};
      for (const el of elements) positionSet[el.position.n * (denominator / el.position.d)] = true;
      for (let k = 0; k < scaled.length - 1; k += 1) {
        const start = scaled[k].pos;
        const end = scaled[k + 1].pos;
        if (!positionSet[start]) {
          silenceCells.push({ position: { n: start, d: denominator }, duration: { n: end - start, d: denominator } });
        }
      }
      for (const el of elements) {
        const start = el.position.n * (denominator / el.position.d);
        let end = denominator;
        for (let k = 0; k < scaled.length - 1; k += 1) {
          if (scaled[k].pos === start) { end = scaled[k + 1].pos; break; }
        }
        el.duration = { n: end - start, d: denominator };
        /* Le dénominateur commun de l'unité est conservé sur chaque position. */
        el.position = { n: start, d: denominator };
      }
      if (!elements.length) silenceCells.push({ position: { n: 0, d: denominator }, duration: { n: 1, d: denominator } });
    }

    /* Tri par position puis fusion avec les silences. */
    elements.sort(function (a, b) { return fCmp(a.position, b.position); });
    const cells = [];
    for (const el of elements) cells.push({ event: el, silence: false });
    for (const s of silenceCells) cells.push({ event: s, silence: true });
    cells.sort(function (a, b) {
      const pa = a.silence ? a.event.position : a.event.position;
      const pb = b.silence ? b.event.position : b.event.position;
      return fCmp(pa, pb);
    });

    if (!elements.length && !silenceCells.length) {
      silenceCells.push({ position: frac(0, 1), duration: frac(1, 1) });
    }

    return {
      source: source.trim(),
      elements: elements,
      silences: silenceCells,
      cells: cells,
      denominator: denominator,
      sextuplet: sextuplet,
      implicit: !hasSigns && !isSextuplet,
      diagnostics: diagnostics,
      empty: elements.length === 0
    };
  }

  /* ------------------------------------------------------------------ */
  /* Source textuelle d'une voix (compatibilité prototype v1)            */
  /* ------------------------------------------------------------------ */

  function parseVoiceSource(text, graphyMode) {
    const source = String(text == null ? '' : text);
    const diagnostics = [];
    const measures = [];
    let current = { units: [], leadingColon: false, endBar: null };
    let unitSource = '';
    let separatorPending = false;

    const flushUnit = function () {
      const parsed = parseUnit(unitSource, graphyMode);
      for (const d of parsed.diagnostics) diagnostics.push(d);
      current.units.push({ raw: unitSource.trim(), parsed: parsed, separatorBefore: separatorPending });
      unitSource = '';
      separatorPending = false;
    };
    const closeMeasure = function (bar) {
      if (unitSource.trim() || separatorPending || (current.leadingColon && !current.units.length)) flushUnit();
      if (current.units.length) { current.endBar = bar; measures.push(current); }
      current = { units: [], leadingColon: false, endBar: null };
      separatorPending = false;
    };

    for (let i = 0; i < source.length;) {
      const c = source.charAt(i);
      if (c === '|' && source.charAt(i + 1) === '|') { closeMeasure('||'); i += 2; continue; }
      if (c === '|') { closeMeasure('|'); i += 1; continue; }
      if (c === ':' || c === '!') {
        if (!current.units.length && !unitSource.trim() && !separatorPending && !current.leadingColon) {
          current.leadingColon = true;
        } else {
          if (unitSource.trim() || separatorPending) flushUnit();
          separatorPending = c;
        }
        i += 1; continue;
      }
      unitSource += c;
      i += 1;
    }
    if (unitSource.trim() || separatorPending || (current.leadingColon && !current.units.length)) flushUnit();
    if (current.units.length) measures.push(current);
    return { measures: measures, diagnostics: diagnostics };
  }

  function serializeVoiceMeasure(measure) {
    let out = measure.leadingColon ? ':' : '';
    for (let u = 0; u < measure.units.length; u += 1) {
      out += measure.units[u].raw;
      const next = measure.units[u + 1];
      if (next) out += (next.separatorBefore === '!') ? '!' : ':';
    }
    return out + (measure.endBar || '|');
  }

  /* ------------------------------------------------------------------ */
  /* Reconstruction d'une source d'unité depuis le modèle structuré      */
  /* ------------------------------------------------------------------ */

  function regenerateUnitSource(events) {
    /* events : liste [{position:{n,d}, code, kind, label, octave, written, melisma, transition}]
     * Les silences sont inclus : ils servent à matérialiser les limites de
     * portions silencieuses par les signes de division qui les délimitent. */
    const sorted = events.slice().sort(function (a, b) { return fCmp(a.position, b.position); });
    const sounding = sorted.filter(function (e) { return e && e.kind !== 'silence'; });
    if (!sounding.length) return '';

    const tokenFor = function (e) {
      if (e.kind === 'prolongation' || e.code === -2) return '-';
      const graphy = e.written || numericGraphy(e.label || 'd', e.octave || 0);
      return (e.transition ? '(' + e.transition + ')' : '') + graphy;
    };
    /* Crochets de mélisme autour de chaque suite de notes marquées. */
    const melismaToken = function (list, idx) {
      const e = list[idx];
      const mel = Boolean(e.melisma);
      const before = idx > 0 && Boolean(list[idx - 1].melisma);
      const after = idx < list.length - 1 && Boolean(list[idx + 1].melisma);
      let out = mel && !before ? '[' : '';
      out += tokenFor(e);
      if (mel && !after) out += ']';
      return out;
    };
    const positions = sounding.map(function (e) { return e.position; });

    /* Motif implicite : j/K pour j = 0..K-1, dénominateur brut conservé. */
    const isImplicit = positions.every(function (p, j) {
      return Number(p.n) === j && Number(p.d) === positions.length;
    });
    if (isImplicit) {
      return sounding.map(function (e, idx) { return melismaToken(sounding, idx); }).join(' ');
    }

    const emitSigns = function (out, from, to) {
      let remaining = fValue(fSub(frac(to.n, to.d), frac(from.n, from.d)));
      while (remaining > 1e-9) {
        if (remaining >= 0.5 - 1e-9) { out += '.'; remaining -= 0.5; }
        else { out += ','; remaining -= 0.25; }
      }
      return out;
    };

    /* Sextolet : six positions j/6 */
    const isSextuplet = positions.length === 6 && positions.every(function (p, j) {
      return Number(p.n) === j && Number(p.d) === 6;
    });
    if (isSextuplet) {
      const signs = [',', ',', '.', ',', ','];
      let out = '';
      sounding.forEach(function (e, j) { out += melismaToken(sounding, j) + (signs[j] || ''); });
      return out;
    }

    /* Division explicite : signes d'avance cumulée entre éléments sonores,
     * puis signes matérialisant les portions silencieuses finales. */
    let out = '';
    let prev = frac(0, 1);
    for (let idx = 0; idx < sounding.length; idx += 1) {
      const e = sounding[idx];
      out = emitSigns(out, prev, frac(e.position.n, e.position.d));
      out += melismaToken(sounding, idx);
      prev = frac(e.position.n, e.position.d);
    }
    /* Portions silencieuses après le dernier élément sonore. */
    for (const e of sorted) {
      if (e.kind !== 'silence') continue;
      if (fCmp(e.position, prev) <= 0) continue;
      out = emitSigns(out, prev, frac(e.position.n, e.position.d));
      prev = frac(e.position.n, e.position.d);
    }
    return out;
  }

  function eventsFromSubunits(subunits) {
    const events = [];
    for (const s of subunits || []) {
      const e = s.event || s;
      if (!e || typeof e !== 'object') continue;
      const position = fParse(s.position || e.position || '0/1');
      let label = e.label == null ? null : String(e.label);
      let octave = Number(e.octave) || 0;
      let transition = null;
      if (label && label.charAt(0) === '(') {
        const m = /^\(([^)]*)\)(.*)$/.exec(label);
        if (m) { transition = m[1] || (e.variant && e.variant.transition) || null; label = m[2]; }
      }
      let kind = e.kind || (e.code === -1 ? 'silence' : e.code === -2 ? 'prolongation' : 'note');
      if (kind === 'note' && (!label || !(label in PITCH_OFFSETS))) {
        /* Code sans graphie : décodage sur l'axe ℤ. */
        const chromatic = e.code < 0 ? e.code + 2 : e.code;
        const octaveUp = Math.floor(chromatic / 12);
        const index = ((chromatic % 12) + 12) % 12;
        const refTable = ['d', 'di', 'r', 'ri', 'm', 'f', 'fi', 's', 'si', 'l', 'te', 't'];
        label = refTable[index] || 'd';
        octave = octaveUp;
      }
      if (kind === 'note' && label && !(label in PITCH_OFFSETS)) {
        const bare = label.replace(/[_\d,']/g, '');
        if (bare in PITCH_OFFSETS) { label = bare; }
      }
      if (e.octave == null && kind === 'note' && label) {
        const m = /^([a-z]+?)(?:_(\d+)|(\d+))?$/.exec(label);
        if (m && (m[2] || m[3])) {
          octave = m[2] ? -Number(m[2]) : Number(m[3]);
          label = m[1];
        }
      }
      events.push({
        position: position,
        code: kind === 'silence' ? -1 : kind === 'prolongation' ? -2 : (Number.isInteger(e.code) ? e.code : eventCode(label, octave)),
        kind: kind,
        label: kind === 'note' ? label : null,
        octave: kind === 'note' ? octave : 0,
        melisma: e.melisma || null,
        transition: transition,
        written: e.written || (kind === 'note' ? numericGraphy(label, octave) : kind === 'prolongation' ? '–' : '')
      });
    }
    events.sort(function (a, b) { return fCmp(a.position, b.position); });
    return events;
  }

  /* ------------------------------------------------------------------ */
  /* Construction du modèle depuis l'état de l'éditeur                   */
  /* ------------------------------------------------------------------ */

  function buildPartition(state) {
    const diagnostics = [];
    const graphyMode = state.meta.graphyMode === 'traditional' ? 'traditional' : 'numeric';
    const voices = state.voices.map(function (v, index) {
      return {
        id: v.id || ('voix-' + (index + 1)),
        name: v.name || ('Voix ' + (index + 1)),
        referencePortee: { mode: 'numeric', value: Number(v.ref) || 0 }
      };
    });

    const measures = state.measures.map(function (m, mi) {
      const signature = { numerator: Number(m.num) || 4, denominator: Number(m.den) || 4, display: (Number(m.num) || 4) + '/' + (Number(m.den) || 4) };
      const unitCount = Math.max(1, Math.min(signature.numerator, Number(m.unitCount) || signature.numerator));
      const placement = m.placement === 'end' ? 'end' : 'start';
      const endBar = (mi === state.measures.length - 1) ? 'final' : (m.endBar === '||' ? '||' : '|');
      const units = [];
      const unitSources = {};

      for (let u = 0; u < unitCount; u += 1) {
        const separatorBefore = u === 0
          ? (placement === 'end' ? 'lead' : 'start')
          : ((m.separators && m.separators[u - 1]) === '!' ? '!' : ':');
        const voiceData = {};
        const sources = {};
        for (const v of voices) {
          const raw = (m.cells && m.cells[v.id] && m.cells[v.id][u]) || '';
          const parsed = parseUnit(raw, graphyMode);
          for (const d of parsed.diagnostics) {
            diagnostics.push(Object.assign({ measure: mi + 1, unit: u + 1, voice: v.id }, d));
          }
          sources[v.id] = parsed.source;
          voiceData[v.id] = parsed;
        }
        unitSources[u] = sources;
        units.push({ index: u + 1, separatorBefore: separatorBefore, voices: voiceData, sources: sources });
      }

      return {
        index: mi + 1,
        signature: signature,
        unitCount: unitCount,
        placement: placement,
        leadingColon: placement === 'end',
        endBar: endBar,
        systemEnd: Boolean(m.systemEnd) || mi === state.measures.length - 1,
        separators: units.map(function (u) { return u.separatorBefore; }),
        units: units,
        unitSources: unitSources
      };
    });

    /* Validation des prolongations sur toute la chronologie de chaque voix. */
    for (const v of voices) {
      let hasPreviousNote = false;
      for (const m of measures) {
        for (const u of m.units) {
          const parsed = u.voices[v.id];
          if (!parsed) continue;
          for (const el of parsed.elements) {
            if (el.kind === 'note') hasPreviousNote = true;
            else if (el.kind === 'prolongation' && !hasPreviousNote) {
              diagnostics.push({
                level: 'error', measure: m.index, unit: u.index, voice: v.id,
                message: 'Prolongation sans note précédente à prolonger.'
              });
            }
          }
          if (parsed.empty) hasPreviousNote = false;
        }
      }
    }

    /* Cohérence des mesures partagées (anacrouse + mesure incomplète). */
    for (let mi = 1; mi < measures.length; mi += 1) {
      const prev = measures[mi - 1];
      const cur = measures[mi];
      if (prev.unitCount < prev.signature.numerator && cur.placement === 'end') {
        const total = prev.unitCount + cur.unitCount;
        if (total !== prev.signature.numerator) {
          diagnostics.push({
            level: 'warning', measure: cur.index,
            message: 'Mesure partagée : ' + prev.unitCount + ' + ' + cur.unitCount + ' unités au lieu de ' + prev.signature.numerator + ' (signature ' + prev.signature.display + ').'
          });
        }
      }
      if (cur.placement === 'end' && prev.unitCount === prev.signature.numerator && prev.endBar === '|') {
        diagnostics.push({
          level: 'warning', measure: cur.index,
          message: 'Anacrouse après une mesure complète : vérifier le regroupement des unités.'
        });
      }
    }

    const partition = {
      meta: Object.assign({}, state.meta),
      voices: voices,
      measures: measures,
      lyrics: state.lyrics.slice(),
      keyChanges: state.keyChanges.slice(),
      layout: {
        showBracket: state.showBracket !== false,
        octaveRender: state.octaveRender === 'numeric' ? 'numeric' : 'traditional',
        lineBreaks: measures.filter(function (m) { return m.systemEnd; }).map(function (m) { return m.index; })
      }
    };
    return { partition: partition, diagnostics: diagnostics };
  }

  /* ------------------------------------------------------------------ */
  /* Sérialisation .mrd (modèle objet JSON MireDo, document 06)          */
  /* ------------------------------------------------------------------ */

  function serializeEvent(el) {
    if (el.kind === 'silence') return { code: -1, kind: 'silence', label: null, melisma: null, variant: null, scope: null };
    if (el.kind === 'prolongation') return { code: -2, kind: 'prolongation', label: '–', melisma: null, variant: null, scope: null };
    const event = {
      code: el.code, kind: 'note', label: numericGraphy(el.label, el.octave),
      octave: el.octave, graphy: el.written,
      melisma: el.melisma ? { syllable: null, start: true, continue: true } : null,
      variant: el.transition ? { transition: el.transition } : null,
      scope: el.transition ? 'event' : null
    };
    return event;
  }

  function exportDocument(state) {
    const built = buildPartition(state);
    const partition = built.partition;
    const measuresOut = partition.measures.map(function (m) {
      const sectionInfo = {};
      if (m.placement === 'end') sectionInfo.type = 'pickup';
      if (m.systemEnd) sectionInfo.endOfSystem = true;
      if (m.endBar === '||') sectionInfo.barline = 'double';
      if (m.endBar === 'final') sectionInfo.barline = 'final';

      const voicesOut = partition.voices.map(function (v) {
        const unitsOut = [];
        for (const u of m.units) {
          const parsed = u.voices[v.id];
          const subunits = [];
          const seen = {};
          for (const cell of parsed.cells) {
            const el = cell.event;
            const position = cell.silence ? el.position : el.position;
            const key = fKey(position);
            if (seen[key]) continue;
            seen[key] = true;
            subunits.push({ position: key, event: serializeEvent(el) });
          }
          if (!subunits.length) subunits.push({ position: '0/1', event: { code: -1, kind: 'silence', label: null, melisma: null, variant: null, scope: null } });
          unitsOut.push({ index: u.index, source: (u.sources && u.sources[v.id]) || '', subunits: subunits });
        }
        return { id: v.id, name: v.name, referencePortee: { mode: 'numeric', value: v.referencePortee.value }, units: unitsOut };
      });

      /* Source textuelle par voix (compatibilité prototype v1). */
      return {
        index: m.index,
        signature: { numerator: m.signature.numerator, denominator: m.signature.denominator, display: m.signature.display },
        leadingColon: m.leadingColon,
        endBar: m.endBar,
        sectionInfo: sectionInfo,
        tempo: m.index === 1 && partition.meta.bpm ? { referenceNote: 'quarter', bpm: Number(partition.meta.bpm) || null, position: '0/1' } : null,
        voices: voicesOut
      };
    });

    const sourceByVoice = {};
    for (const v of partition.voices) {
      sourceByVoice[v.id] = partition.measures.map(function (m) {
        let out = m.leadingColon ? ':' : '';
        for (let u = 0; u < m.units.length; u += 1) {
          out += (m.units[u].sources && m.units[u].sources[v.id]) || '';
          if (u < m.units.length - 1) out += (m.units[u + 1].separatorBefore === '!' ? '!' : ':');
        }
        return out + (m.endBar === 'final' ? '||' : m.endBar);
      }).join('');
    }

    const annotations = {
      dynamics: [], tempo: [], articulations: [], ornaments: [], grace_notes: [], repeats: [], text: []
    };
    if (partition.meta.bpm) {
      annotations.tempo.push({
        id: 'tempo-1', type: 'tempo', position: '0/1', scope: 'partition',
        value: { note: 'quarter', bpm: Number(partition.meta.bpm) },
        presentation: { text: '♩ = ' + partition.meta.bpm },
        interpretation: { bpm: Number(partition.meta.bpm) }
      });
    }
    for (const kc of partition.keyChanges) {
      annotations.text.push({
        id: 'key-change-' + kc.measure, type: 'keyChange', measure: Number(kc.measure),
        position: '0/1', scope: 'partition', value: (partition.meta.keyLabel || 'Do dia') + ' ' + kc.tone
      });
    }

    const sharedLyrics = partition.lyrics.map(function (l, index) {
      const first = partition.measures.filter(function (m) { return m.systemEnd; });
      let start = 1;
      for (let k = 0; k < index; k += 1) start = (partition.layout.lineBreaks[k] || start) + 1;
      const end = partition.layout.lineBreaks[index] || partition.measures.length;
      return { systemIndex: index + 1, measureRange: [start, end], text: l.text };
    });

    return {
      document: {
        format: 'mrd',
        version: '0.1',
        partition: {
          id: 'p-' + (partition.meta.number || 'libre'),
          title: partition.meta.title || 'Partition sans titre',
          metadata: {
            number: partition.meta.number || '',
            lyricist: partition.meta.lyricist || '',
            composer: partition.meta.composer || '',
            poeticMeter: partition.meta.poeticMeter || '',
            key: partition.meta.key || 'C',
            keyLabel: partition.meta.keyLabel || 'Do dia',
            referenceTone: partition.meta.key || 'C',
            timeSignature: { numerator: partition.measures.length ? partition.measures[0].signature.numerator : 4, denominator: partition.measures.length ? partition.measures[0].signature.denominator : 4 },
            tempo: { referenceNote: 'quarter', bpm: Number(partition.meta.bpm) || null },
            graphyMode: partition.meta.graphyMode || 'numeric'
          },
          voices: partition.voices.map(function (v) {
            return { id: v.id, name: v.name, referencePortee: { mode: 'numeric', value: v.referencePortee.value } };
          }),
          notation: { sourceByVoice: sourceByVoice },
          measures: measuresOut,
          lyrics: { mode: 'under_notes', couplets: [], shared: sharedLyrics },
          annotations: annotations,
          layout: {
            barline: { style: 'single', start: '|', end: '|', doubleEndOfSection: true },
            showBracket: partition.layout.showBracket,
            showDoubleBarline: true,
            lineBreaks: partition.layout.lineBreaks,
            pageBreaks: [],
            octaveRender: partition.layout.octaveRender
          }
        }
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Import d'un fichier .mrd / JSON de travail                          */
  /* ------------------------------------------------------------------ */

  /*
   * Format du prototype v1 : la source textuelle par voix est la référence
   * éditoriale et le tableau measures peut être vide. On reconstruit alors
   * des mesures au format objet (document 06) à partir des sources, sans
   * perdre la disposition (« ! ») ni les anacrouses.
   */
  function synthesizeMeasuresFromSources(sourceByVoice, voiceDefs, meta, graphyMode) {
    const sig = (meta && meta.timeSignature) || { numerator: 4, denominator: 4 };
    const parsedByVoice = {};
    let measureCount = 0;
    for (const v of voiceDefs) {
      const parsed = parseVoiceSource(sourceByVoice[v.id] || '', graphyMode);
      parsedByVoice[v.id] = parsed.measures;
      measureCount = Math.max(measureCount, parsed.measures.length);
    }
    const measures = [];
    for (let i = 0; i < measureCount; i += 1) {
      const unitsPerVoice = voiceDefs.map(function (v) { return parsedByVoice[v.id][i]; });
      const leading = unitsPerVoice.some(function (m) { return m && m.leadingColon; });
      const endBars = unitsPerVoice.filter(Boolean).map(function (m) { return m.endBar || '|'; });
      const voicesOut = voiceDefs.map(function (v) {
        const m = parsedByVoice[v.id][i];
        const units = (m ? m.units : []).map(function (unit, u) {
          const parsedUnit = unit ? unit.parsed : parseUnit('', graphyMode);
          return {
            index: u + 1,
            separatorBefore: unit && unit.separatorBefore === '!' ? '!' : null,
            subunits: parsedUnit.elements.map(function (el) {
              const event = el.kind === 'prolongation'
                ? { code: -2, kind: 'prolongation', label: '–' }
                : { code: el.code, kind: 'note', label: numericGraphy(el.label, el.octave), octave: el.octave, written: el.written, melisma: el.melisma ? { start: true, continue: true } : null, variant: el.transition ? { transition: el.transition } : null };
              return { position: fKey(el.position), event: event };
            })
          };
        });
        return { id: v.id, name: v.name, referencePortee: { mode: 'numeric', value: 0 }, units: units };
      });
      measures.push({
        index: i + 1,
        signature: { numerator: sig.numerator, denominator: sig.denominator, display: sig.numerator + '/' + sig.denominator },
        leadingColon: leading,
        endBar: endBars.indexOf('||') !== -1 ? '||' : '|',
        sectionInfo: leading ? { type: 'pickup' } : null,
        voices: voicesOut
      });
    }
    return measures;
  }

  function importDocument(json) {
    let p = (json && json.document && json.document.partition) || (json && json.partition);
    if (!p || !Array.isArray(p.measures)) {
      throw new Error('Ce fichier ne contient pas une partition MireDo (document.partition.measures manquant).');
    }
    const meta = p.metadata || {};
    const annotations = p.annotations || {};
    const graphyModeEarly = meta.graphyMode === 'traditional' ? 'traditional' : 'numeric';

    /* Mesures vides mais sources par voix présentes (format v1). */
    if (!p.measures.length && p.notation && p.notation.sourceByVoice && Object.keys(p.notation.sourceByVoice).length) {
      const voicesEarly = Array.isArray(p.voices) && p.voices.length ? p.voices : null;
      p = Object.assign({}, p, {
        measures: synthesizeMeasuresFromSources(p.notation.sourceByVoice, voicesEarly || [
          { id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } },
          { id: 'alto', name: 'Alto', referencePortee: { mode: 'numeric', value: 0 } },
          { id: 'tenor', name: 'Ténor', referencePortee: { mode: 'numeric', value: -1 } },
          { id: 'bass', name: 'Basse', referencePortee: { mode: 'numeric', value: -1 } }
        ], meta, graphyModeEarly)
      });
    }

    /* Voix */
    let voiceDefs = null;
    if (Array.isArray(p.voices) && p.voices.length && p.voices[0] && p.voices[0].id) {
      voiceDefs = p.voices;
    } else if (Array.isArray(p.measures[0].voices) && p.measures[0].voices.length) {
      voiceDefs = p.measures[0].voices.map(function (v) { return { id: v.id, name: v.name, referencePortee: v.referencePortee }; });
    } else if (p.measures[0].units && p.measures[0].units[0] && p.measures[0].units[0].voices) {
      voiceDefs = Object.keys(p.measures[0].units[0].voices).map(function (id) {
        return { id: id, name: id, referencePortee: { mode: 'numeric', value: 0 } };
      });
    }
    if (!voiceDefs || !voiceDefs.length) voiceDefs = [
      { id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } },
      { id: 'alto', name: 'Alto', referencePortee: { mode: 'numeric', value: 0 } },
      { id: 'tenor', name: 'Ténor', referencePortee: { mode: 'numeric', value: -1 } },
      { id: 'bass', name: 'Basse', referencePortee: { mode: 'numeric', value: -1 } }
    ];

    /* Changements de tonalité (annotations). */
    const keyChanges = [];
    const annotationList = Array.isArray(annotations) ? annotations : [].concat(annotations.text || [], annotations.modulation || []);
    for (const a of annotationList) {
      if (!a) continue;
      if (a.type === 'keyChange' || a.type === 'modulation') {
        const tone = a.value && a.value.referenceTone ? a.value.referenceTone : String(a.value || '').replace(/^\s*Do dia\s*/i, '').trim();
        if (a.measure && tone) keyChanges.push({ measure: Number(a.measure), tone: tone });
      }
    }
    let bpm = null;
    const tempoList = Array.isArray(annotations) ? annotations.filter(function (a) { return a && a.type === 'tempo'; }) : (annotations.tempo || []);
    if (tempoList.length && tempoList[0].value) bpm = tempoList[0].value.bpm;
    if (bpm == null && meta.tempo) bpm = meta.tempo.bpm;
    if (bpm == null && p.measures[0] && p.measures[0].tempo && p.measures[0].tempo.bpm) bpm = p.measures[0].tempo.bpm;

    const graphyMode = meta.graphyMode === 'traditional' ? 'traditional' : 'numeric';

    /* Mesures. */
    const measures = [];
    const perVoiceUnits = {};   /* voiceId -> [ [unitText, ...], ... ] */
    for (const v of voiceDefs) perVoiceUnits[v.id] = [];

    for (const m of p.measures) {
      const sig = m.signature || {};
      const num = Number(sig.numerator) || 4;
      const den = Number(sig.denominator) || 4;
      const sectionInfo = m.sectionInfo || {};
      const placement = (sectionInfo.type === 'pickup' || m.leadingColon) ? 'end' : 'start';
      let endBar = m.endBar === '||' || sectionInfo.barline === 'double' ? '||' : (sectionInfo.barline === 'final' ? '||' : '|');
      if (m.endBar === 'final' || sectionInfo.barline === 'final') endBar = '||';

      /* Source par voix prioritaire (prototype v1). */
      const sourceByVoice = p.notation && p.notation.sourceByVoice;
      if (sourceByVoice && Object.keys(sourceByVoice).length) {
        for (const v of voiceDefs) {
          const full = String(sourceByVoice[v.id] || '');
          const parsed = parseVoiceSource(full, graphyMode);
          const measureIndex = (Number(m.index) || measures.length + 1) - 1;
          const measureParsed = parsed.measures[measureIndex];
          const units = measureParsed ? measureParsed.units.map(function (u) { return u.raw; }) : [];
          perVoiceUnits[v.id].push({ units: units, num: num, den: den, placement: placement, endBar: endBar, separators: null, systemEnd: false });
        }
        measures.push({ _sig: { num: num, den: den }, _placement: placement, _endBar: endBar });
        continue;
      }

      const unitCount = Math.max(1, (function () {
        if (Array.isArray(m.voices)) {
          return Math.max.apply(null, m.voices.map(function (v) { return (v.units || []).length; }).concat([1]));
        }
        if (Array.isArray(m.units)) return m.units.length;
        return num;
      })());

      const separators = [];
      const explicitSeparators = [];
      const cells = {};
      for (const v of voiceDefs) cells[v.id] = [];

      for (let u = 0; u < unitCount; u += 1) {
        /* Disposition inconnue dans ce format : null = défaut de la signature. */
        if (u > 0) separators.push(null);
        for (const v of voiceDefs) {
          let events = [];
          let explicitSeparator = null;
          if (Array.isArray(m.voices)) {
            const vDef = m.voices.find(function (x) { return x.id === v.id; }) || m.voices[u % m.voices.length];
            const unit = vDef && vDef.units && vDef.units[u];
            if (unit) {
              events = eventsFromSubunits(unit.subunits || (unit.event ? [{ position: '0/1', event: unit.event }] : []));
              if (unit.separatorBefore) explicitSeparator = unit.separatorBefore;
              if (explicitSeparator === '!') explicitSeparators[u - 1] = '!';
            }
          } else if (Array.isArray(m.units)) {
            const unit = m.units[u];
            if (unit) {
              if (unit.separatorBefore === '!') separators[u - 1] = '!';
              const raw = unit.voices && (unit.voices[v.id] !== undefined ? unit.voices[v.id] : null);
              if (raw && raw.events) {
                events = Object.keys(raw.events).map(function (key) {
                  const e = raw.events[key];
                  return { position: fParse(key), code: e ? e.code : -1, kind: e ? e.kind : 'silence', label: e ? e.label : null, octave: e ? e.octave : 0, melisma: e ? e.melisma : null, written: e ? e.written : '' };
                });
              } else if (raw && !raw.events) {
                events = Object.keys(raw).map(function (key) {
                  const e = raw[key];
                  return { position: fParse(key), code: e ? e.code : -1, kind: e ? e.kind : 'silence', label: e ? e.label : null, octave: e ? e.octave : 0, melisma: e ? e.melisma : null, written: e ? e.written : '' };
                });
              }
            }
          }
          cells[v.id].push(regenerateUnitSource(events));
        }
      }
      /* Les « ! » explicites trouvés dans les unités priment sur le défaut. */
      for (let u = 1; u < unitCount; u += 1) {
        if (explicitSeparators[u - 1] === '!') separators[u - 1] = '!';
      }
      for (const v of voiceDefs) {
        perVoiceUnits[v.id].push({ units: cells[v.id], num: num, den: den, placement: placement, endBar: endBar, separators: separators, systemEnd: false });
      }
      measures.push({ _sig: { num: num, den: den }, _placement: placement, _endBar: endBar });
    }

    /* Sauts de système depuis layout.lineBreaks. */
    const lineBreaks = (p.layout && Array.isArray(p.layout.lineBreaks)) ? p.layout.lineBreaks : [];
    const stateMeasures = measures.map(function (m, i) {
      const info = perVoiceUnits[voiceDefs[0].id][i] || { units: [], num: m._sig.num, den: m._sig.den, placement: m._placement, endBar: m._endBar };
      const unitCount = Math.max(1, info.units.length);
      return {
        id: 'm' + (i + 1) + '-' + Math.random().toString(36).slice(2, 8),
        num: info.num, den: info.den,
        unitCount: unitCount,
        placement: info.placement,
        endBar: info.endBar,
        systemEnd: lineBreaks.indexOf(i + 1) !== -1 || i === measures.length - 1,
        separators: info.separators || null,
        cells: (function () {
          const out = {};
          for (const v of voiceDefs) {
            const info2 = perVoiceUnits[v.id][i] || info;
            out[v.id] = info2.units.slice(0, unitCount).map(function (t) { return t || ''; });
            while (out[v.id].length < unitCount) out[v.id].push('');
          }
          return out;
        })()
      };
    });

    /* Paroles partagées. */
    const lyrics = [];
    const shared = (p.lyrics && Array.isArray(p.lyrics.shared)) ? p.lyrics.shared : [];
    for (const s of shared) lyrics.push({ text: String(s.text || '') });

    /* Séparateurs : les regroupements non connus suivent la disposition
     * habituelle de la signature ; les « ! » explicites sont conservés. */
    for (const m of stateMeasures) {
      const sig = { numerator: m.num, denominator: m.den };
      const given = Array.isArray(m.separators) ? m.separators : [];
      m.separators = [];
      for (let u = 1; u < m.unitCount; u += 1) {
        const explicit = given[u - 1];
        m.separators.push(explicit === '!' || explicit === ':' ? explicit : defaultSeparatorForSignature(sig, u));
      }
    }

    return {
      meta: {
        number: meta.number || (String(p.title || '').match(/^\s*(\d+)\./) ? String(p.title).match(/^\s*(\d+)\./)[1] : ''),
        title: p.title || 'Partition importée',
        lyricist: meta.lyricist || '',
        composer: meta.composer || '',
        poeticMeter: meta.poeticMeter || '',
        key: meta.key || meta.referenceTone || 'C',
        keyLabel: meta.keyLabel || 'Do dia',
        bpm: bpm || null,
        graphyMode: graphyMode
      },
      voices: voiceDefs.map(function (v, i) {
        return { id: v.id, name: v.name || ('Voix ' + (i + 1)), ref: v.referencePortee ? Number(v.referencePortee.value) || 0 : 0 };
      }),
      measures: stateMeasures,
      lyrics: lyrics,
      keyChanges: keyChanges,
      showBracket: !(p.layout && p.layout.showBracket === false),
      octaveRender: (p.layout && p.layout.octaveRender === 'numeric') ? 'numeric' : 'traditional'
    };
  }

  /* ------------------------------------------------------------------ */
  /* Rendu HTML (style des partitions FFPM réelles)                      */
  /* ------------------------------------------------------------------ */

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderEventHtml(el, octaveRender) {
    if (el.kind === 'silence') return '<span class="ev ev-silence" title="Silence (code ℤ : -1)"></span>';
    if (el.kind === 'prolongation') return '<span class="ev ev-hold" title="Prolongation (code ℤ : -2)">–</span>';
    const graphy = el.written || numericGraphy(el.label, el.octave);
    let body;
    if (octaveRender === 'numeric') {
      const o = Number(el.octave) || 0;
      body = escapeHtml(el.label) + (o > 0 ? '<sup class="oct sup">' + o + '</sup>' : o < 0 ? '<sub class="oct sub">' + Math.abs(o) + '</sub>' : '');
    } else {
      let marks = '';
      const o = Number(el.octave) || 0;
      if (o > 0) marks = '<sup class="oct sup">' + "'".repeat(o) + '</sup>';
      if (o < 0) marks = '<sub class="oct sub">' + ','.repeat(-o) + '</sub>';
      body = escapeHtml(el.label) + marks;
    }
    /* Indication de transition : l'ancienne syllabe en petit, avec ses
     * marques d'octave traditionnelles (ex. « s_1 » rendu « s, »). */
    let transition = '';
    if (el.transition) {
      const parsed = parseNoteToken(el.transition, 'numeric') || parseNoteToken(el.transition, 'traditional');
      transition = '<sup class="transition">' + escapeHtml(parsed ? traditionalGraphy(parsed.label, parsed.octave) : el.transition) + '</sup>';
    }
    const melisma = el.melisma ? ' ev-melisma' : '';
    const codeTitle = ' title="Note ' + escapeHtml(graphy) + ' — code ℤ : ' + el.code + '"';
    return '<span class="ev ev-note' + melisma + '"' + codeTitle + '>' + transition + body + '</span>';
  }

  function renderUnitHtml(parsed, octaveRender) {
    if (!parsed || (parsed.empty && !parsed.silences.length)) return '<span class="ev ev-silence"></span>';
    let html = '';
    let prevPos = { n: 0, d: 1 };
    const items = parsed.cells.slice().sort(function (a, b) {
      return fCmp(a.event.position, b.event.position);
    });
    if (parsed.implicit) {
      /* Répartition implicite : les éléments sont séparés par un espace,
       * sans signe de division inventé. */
      html = items.filter(function (c) { return !c.silence; }).map(function (c) {
        return renderEventHtml(c.event, octaveRender);
      }).join(' ');
    } else {
      for (const cell of items) {
        const el = cell.event;
        /* Signes de division entre les éléments, selon leur écart de position. */
        let remaining = fValue(fSub(el.position, prevPos));
        while (remaining > 1e-9) {
          if (remaining >= 0.5 - 1e-9) { html += '<span class="division-dot">.</span>'; remaining -= 0.5; }
          else { html += '<span class="division-comma">,</span>'; remaining -= 0.25; }
        }
        html += cell.silence ? '<span class="ev ev-silence" title="Silence (code ℤ : -1)"></span>' : renderEventHtml(el, octaveRender);
        prevPos = el.position;
      }
    }
    if (!html) html = '<span class="ev ev-silence"></span>';
    const sextuplet = parsed.sextuplet ? ' unit-sextuplet' : '';
    return '<span class="unit-content' + sextuplet + '">' + html + '</span>';
  }

  function renderPartitionHTML(partition) {
    const meta = partition.meta;
    const octaveRender = partition.layout.octaveRender;
    const flatGlyph = String(meta.key || '').replace(/b/g, '♭').replace(/#/g, '♯');
    const tempoText = meta.bpm ? '♩ = ' + meta.bpm : '';
    /* Éviter un doublon « 446. 446. » lorsque le titre contient déjà le numéro. */
    const titleText = meta.number && /^\s*\d+\s*[.:-—]\s*/.test(String(meta.title || ''))
      ? String(meta.title).replace(/^\s*\d+\s*[.:-—]\s*/, '')
      : meta.title;

    /* Systèmes */
    const systems = [];
    let current = [];
    for (const m of partition.measures) {
      current.push(m);
      if (m.systemEnd) { systems.push(current); current = []; }
    }
    if (current.length) systems.push(current);

    const systemHtml = systems.map(function (chunk, sysIndex) {
      const columns = [];
      const first = chunk[0];
      if (first.placement === 'end') columns.push({ type: 'leadsep' });
      for (const m of chunk) {
        columns.push({ type: 'bar', double: false });
        for (let u = 0; u < m.units.length; u += 1) {
          if (u > 0) columns.push({ type: 'sep', sep: m.units[u].separatorBefore });
          columns.push({ type: 'unit', measure: m, unitIndex: u });
        }
        if (m !== chunk[chunk.length - 1]) columns[columns.length - 1].afterBar = true;
      }
      columns.push({ type: 'bar', end: true, endBar: chunk[chunk.length - 1].endBar });

      /* Largeurs de colonnes */
      const widths = columns.map(function (col) {
        if (col.type === 'bar') return '12px';
        if (col.type === 'sep' || col.type === 'leadsep') return '16px';
        return 'var(--pu)';
      });

      /* Lignes de voix */
      const rows = partition.voices.map(function (v, vIndex) {
        const cells = columns.map(function (col, cIndex) {
          if (col.type === 'bar') {
            return '<div class="pbar" style="grid-column:' + (cIndex + 1) + ';grid-row:' + (vIndex + 1) + '"></div>';
          }
          if (col.type === 'sep' || col.type === 'leadsep') {
            const glyph = col.type === 'leadsep' ? ':' : (col.sep === '!' ? '<span class="small-bar">|</span>' : ':');
            return '<div class="psep" style="grid-column:' + (cIndex + 1) + ';grid-row:' + (vIndex + 1) + '">' + glyph + '</div>';
          }
          const parsed = col.measure.units[col.unitIndex].voices[v.id];
          return '<div class="punit' + (parsed && parsed.sextuplet ? ' punit-sext' : '') + '" style="grid-column:' + (cIndex + 1) + ';grid-row:' + (vIndex + 1) + '">' + renderUnitHtml(parsed, octaveRender) + '</div>';
        }).join('');
        return cells;
      });

      const voiceLabels = partition.voices.map(function (v, vIndex) {
        return '<div class="vlabel' + (vIndex === 2 && partition.voices.length > 2 ? ' vlabel-pair' : '') + '">' + escapeHtml((v.name || '?').charAt(0).toUpperCase()) + '</div>';
      }).join('');

      /* Badges de changement de tonalité portés par ce système. */
      const badges = partition.keyChanges.filter(function (kc) {
        return kc.measure >= chunk[0].index && kc.measure <= chunk[chunk.length - 1].index;
      }).map(function (kc) {
        return '<span class="key-badge">' + escapeHtml(partition.meta.keyLabel || 'Do dia') + ' ' + escapeHtml(String(kc.tone).replace(/b/g, '♭')) + '</span>';
      }).join('');

      const lyric = partition.lyrics[sysIndex];
      const lastEndBar = chunk[chunk.length - 1].endBar;
      const endClass = lastEndBar === 'final' ? ' system-final' : (lastEndBar === '||' ? ' system-double' : '');

      return '<section class="system' + endClass + '">' +
        (badges ? '<div class="system-badges">' + badges + '</div>' : '') +
        '<div class="system-body">' +
        '<div class="brace-col"><div class="brace">' + (partition.layout.showBracket ? '{' : '') + '</div>' +
        '<div class="vlabels">' + voiceLabels + '</div></div>' +
        '<div class="system-grid" style="grid-template-columns:' + widths.join(' ') + ';grid-template-rows:repeat(' + partition.voices.length + ', 34px)">' +
        rows.join('') +
        '</div></div>' +
        (lyric && lyric.text ? '<div class="system-lyrics">' + escapeHtml(lyric.text) + '</div>' : '') +
        '</section>';
    }).join('');

    return '<div class="partition-render">' +
      '<header class="pr-header">' +
      '<h1 class="pr-title">' + escapeHtml((meta.number ? meta.number + '. ' : '') + (titleText || '')) + '</h1>' +
      '<div class="pr-authors">' +
      '<span class="pr-left">' + escapeHtml(meta.lyricist || '') + '</span>' +
      '<span class="pr-center">' + escapeHtml(meta.poeticMeter || '') + '</span>' +
      '<span class="pr-right">' + escapeHtml(meta.composer || '') + '</span>' +
      '</div>' +
      '<div class="pr-meta-line">' +
      '<span class="pr-key"><strong>' + escapeHtml(meta.keyLabel || 'Do dia') + '</strong> <em class="pr-key-tone">' + escapeHtml(flatGlyph) + '</em></span>' +
      '<span class="pr-sig">' + escapeHtml(partition.measures.length ? partition.measures[0].signature.display : '4/4') + '</span>' +
      '<span class="pr-tempo">' + escapeHtml(tempoText) + '</span>' +
      '</div>' +
      '</header>' +
      '<div class="pr-body">' + systemHtml + '</div>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* API publique                                                        */
  /* ------------------------------------------------------------------ */

  const Miredo = {
    frac: frac, fAdd: fAdd, fSub: fSub, fKey: fKey, fValue: fValue, fCmp: fCmp, fParse: fParse,
    PITCH_OFFSETS: PITCH_OFFSETS,
    PITCH_LABELS: PITCH_LABELS,
    eventCode: eventCode,
    numericGraphy: numericGraphy,
    traditionalGraphy: traditionalGraphy,
    parseNoteToken: parseNoteToken,
    parseUnit: parseUnit,
    parseVoiceSource: parseVoiceSource,
    serializeVoiceMeasure: serializeVoiceMeasure,
    regenerateUnitSource: regenerateUnitSource,
    eventsFromSubunits: eventsFromSubunits,
    buildPartition: buildPartition,
    exportDocument: exportDocument,
    importDocument: importDocument,
    renderPartitionHTML: renderPartitionHTML,
    renderUnitHtml: renderUnitHtml,
    defaultSeparatorForSignature: defaultSeparatorForSignature,
    SIGNATURES: SIGNATURES,
    GROUP_BOUNDARIES: GROUP_BOUNDARIES
  };

  global.Miredo = Miredo;
  if (typeof module !== 'undefined' && module.exports) module.exports = Miredo;
})(typeof window !== 'undefined' ? window : globalThis);
