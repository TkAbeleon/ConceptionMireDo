// Disposition des paroles de MireDo v2.
//
// Règles du dépôt (02 - Notation Tonic Sol-fa/06 - Voix et portées §7.1 ;
// 04 - Architecture/…/05 - Organisation temporelle §8.4 ; 02 - Exigences §8 :
// « les paroles peuvent être affichées dessous ou entre des groupes de
// portées »). Elles sont confirmées par les partitions réelles du dossier
// `01 - Vision/` (111, 210, 445, 446, 451) :
//
//  1. paroles COMMUNES : un seul texte partagé par les voix, sans duplication,
//     placé sous la dernière voix (la basse) ou entre deux groupes de voix
//     (entre l'alto et le ténor) ;
//  2. paroles INDÉPENDANTES pour certaines voix : ces voix ont leur ligne
//     propre juste sous leur portée ; les autres voix partagent une ligne
//     commune (voix hautes / voix basses, ou voix restantes) ;
//  3. paroles INDÉPENDANTES pour toutes les voix : une ligne sous chaque voix.
//
// Le mode peut changer d'un passage à l'autre (451 : voix hautes et basses
// d'abord, puis une ligne par voix). Une « section de disposition » est donc
// valable à partir d'une mesure et jusqu'à la section suivante.
//
// Stockage : `lyrics.layouts = [{ from, mode, position?, independent? }]`
// (`from` = numéro de mesure 1-based, comme `entry.measure`). Le texte reste
// dans les couplets, rattaché à une voix « propriétaire » de la ligne ; la
// musique n'est jamais dupliquée. Sans section déclarée, la disposition est
// déduite des paroles déjà saisies (fichiers existants).

export const LYRIC_MODES = ['common', 'groups', 'partial', 'independent'];
export const LYRIC_POSITIONS = ['below', 'between'];

export function normalizeLyricSpec(spec, voices) {
  const ids = voices.map((voice) => voice.id);
  const mode = LYRIC_MODES.includes(spec?.mode) ? spec.mode : 'common';
  const normalized = { mode };
  if (mode === 'common') {
    normalized.position = LYRIC_POSITIONS.includes(spec?.position) ? spec.position : 'below';
  }
  if (mode === 'partial') {
    const wanted = Array.isArray(spec?.independent) ? spec.independent : [];
    normalized.independent = ids.filter((id) => wanted.includes(id));
  }
  return normalized;
}

// Groupes de voix partageant une ligne de paroles. Chaque voix appartient à
// exactement un groupe ; `after` est la voix sous laquelle la ligne est écrite.
export function buildLyricGroups(voices, spec) {
  const ids = voices.map((voice) => voice.id);
  const count = ids.length;
  if (!count) return [];
  const { mode, position, independent } = normalizeLyricSpec(spec, voices);
  const group = (members) => ({ voices: members, after: members[members.length - 1] });

  if (mode === 'independent') return ids.map((id) => group([id]));

  if (mode === 'groups') {
    if (count < 2) return [group(ids)];
    const cut = Math.ceil(count / 2);
    return [group(ids.slice(0, cut)), group(ids.slice(cut))];
  }

  if (mode === 'partial') {
    const own = new Set(independent);
    const groups = [];
    let run = [];
    ids.forEach((id) => {
      if (own.has(id)) {
        if (run.length) groups.push(group(run));
        run = [];
        groups.push(group([id]));
      } else {
        run.push(id);
      }
    });
    if (run.length) groups.push(group(run));
    return groups;
  }

  // common : une seule ligne ; entre les voix hautes et basses ou sous la dernière.
  const between = position === 'between' && count >= 2;
  const after = between ? ids[Math.ceil(count / 2) - 1] : ids[count - 1];
  return [{ voices: ids, after }];
}

function voicesWithText(partition) {
  const withText = new Set();
  for (const couplet of partition.lyrics?.couplets ?? []) {
    if ((couplet.entries ?? []).some((entry) => String(entry?.text ?? '').trim())) withText.add(couplet.voice);
  }
  return partition.voices.map((voice) => voice.id).filter((id) => withText.has(id));
}

// Disposition déduite pour un fichier sans section déclarée : une seule voix
// porteuse de texte = paroles communes ; toutes = indépendantes ; sinon les
// voix porteuses de texte sont indépendantes.
export function inferLyricSpec(partition) {
  const owners = voicesWithText(partition);
  if (owners.length <= 1) return { mode: 'common', position: 'below' };
  if (owners.length >= partition.voices.length) return { mode: 'independent' };
  return { mode: 'partial', independent: owners };
}

export function lyricLayoutSections(partition) {
  const sections = (partition.lyrics?.layouts ?? [])
    .map((item) => ({ ...item, from: Math.max(1, Math.floor(Number(item.from)) || 1) }))
    .sort((a, b) => a.from - b.from);
  if (!sections.length || sections[0].from > 1) {
    // Avant la première section déclarée, la disposition déduite s'applique.
    sections.unshift({ from: 1, ...inferLyricSpec(partition), inferred: true });
  }
  return sections;
}

// Voix qui porte le texte d'un groupe dans la plage de mesures donnée : la
// première voix du groupe qui a des paroles, sinon la première du groupe.
function groupOwner(partition, group, fromMeasure, toMeasure) {
  const hasText = (voiceId) => (partition.lyrics?.couplets ?? []).some((couplet) =>
    couplet.voice === voiceId && (couplet.entries ?? []).some((entry) =>
      entry.measure >= fromMeasure && entry.measure <= toMeasure && String(entry.text ?? '').trim()));
  return group.voices.find(hasText) ?? group.voices[0];
}

// Disposition en vigueur à la mesure `measureNumber` (1-based).
export function resolveLyricLayout(partition, measureNumber) {
  const sections = lyricLayoutSections(partition);
  let index = 0;
  sections.forEach((section, i) => { if (section.from <= measureNumber) index = i; });
  const section = sections[index];
  const to = sections[index + 1] ? sections[index + 1].from - 1 : Math.max(partition.measures.length, measureNumber);
  const spec = normalizeLyricSpec(section, partition.voices);
  const groups = buildLyricGroups(partition.voices, spec).map((group) => ({
    ...group, owner: groupOwner(partition, group, section.from, to),
  }));
  return { from: section.from, to, spec, groups, inferred: Boolean(section.inferred) };
}

// Voix qui porte le texte visible sous `voiceId` à la mesure donnée.
export function lyricOwnerFor(partition, measureNumber, voiceId) {
  const layout = resolveLyricLayout(partition, measureNumber);
  return layout.groups.find((group) => group.voices.includes(voiceId))?.owner ?? voiceId;
}

export function setLyricLayout(partition, from, spec) {
  partition.lyrics.layouts ??= [];
  const start = Math.max(1, Math.floor(Number(from)) || 1);
  const normalized = { from: start, ...normalizeLyricSpec(spec, partition.voices) };
  if (!partition.lyrics.layouts.length && start > 1) {
    // Conserver la disposition actuelle pour les mesures qui précèdent.
    partition.lyrics.layouts.push({ from: 1, ...inferLyricSpec(partition) });
  }
  partition.lyrics.layouts = partition.lyrics.layouts.filter((item) => Number(item.from) !== start);
  partition.lyrics.layouts.push(normalized);
  partition.lyrics.layouts.sort((a, b) => a.from - b.from);
  return normalized;
}

export function removeLyricLayout(partition, from) {
  const start = Number(from);
  partition.lyrics.layouts = (partition.lyrics.layouts ?? []).filter((item) => Number(item.from) !== start);
}

export function normalizeLyricLayouts(source, voices) {
  if (!Array.isArray(source)) return [];
  const seen = new Set();
  return source
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      from: Math.max(1, Math.floor(Number(item.from)) || 1),
      ...normalizeLyricSpec(item, voices),
    }))
    .filter((item) => (seen.has(item.from) ? false : (seen.add(item.from), true)))
    .sort((a, b) => a.from - b.from);
}

export const LYRIC_MODE_LABELS = {
  common: 'Paroles communes à toutes les voix',
  groups: 'Communes par groupes (voix hautes / voix basses)',
  partial: 'Indépendantes pour certaines voix',
  independent: 'Indépendantes pour toutes les voix',
};

export function describeLyricSpec(spec, voices) {
  const names = new Map(voices.map((voice) => [voice.id, voice.name]));
  if (spec.mode === 'common') {
    return spec.position === 'between' && voices.length > 1
      ? 'Communes, entre les voix hautes et basses'
      : 'Communes, sous la dernière voix';
  }
  if (spec.mode === 'partial') {
    const own = (spec.independent ?? []).map((id) => names.get(id)).filter(Boolean);
    return own.length ? `Propres à : ${own.join(', ')} ; les autres voix en commun` : LYRIC_MODE_LABELS.common;
  }
  return LYRIC_MODE_LABELS[spec.mode] ?? LYRIC_MODE_LABELS.common;
}
