/// Disposition des paroles de MireDo — portage de `lyrics-layout.js`.
///
/// Modes : `common` (une ligne commune, sous la dernière voix ou entre les
/// groupes), `groups` (voix hautes / voix basses), `partial` (voix
/// indépendantes listées), `independent` (une ligne par voix). Une section
/// `layouts = [{from, mode, position?, independent?}]` vaut à partir d'une
/// mesure et jusqu'à la section suivante.
library;

import '../model/partition.dart';

const List<String> lyricModes = ['common', 'groups', 'partial', 'independent'];
const List<String> lyricPositions = ['below', 'between'];

const Map<String, String> lyricModeLabels = {
  'common': 'Paroles communes à toutes les voix',
  'groups': 'Communes par groupes (voix hautes / voix basses)',
  'partial': 'Indépendantes pour certaines voix',
  'independent': 'Indépendantes pour toutes les voix',
};

class LyricGroup {
  final List<String> voices;
  final String after;
  final String owner;
  const LyricGroup(this.voices, this.after, this.owner);
}

class LyricLayoutResult {
  final int from;
  final int to;
  final Map<String, dynamic> spec;
  final List<LyricGroup> groups;
  final bool inferred;
  const LyricLayoutResult(this.from, this.to, this.spec, this.groups, this.inferred);
}

/// Normalise une spécification de disposition (`normalizeLyricSpec`).
/// Typage fort exigé : jamais `dynamic` pour le domaine MireDo (les fermetures
/// non typées provoquent des erreurs de sous-typage en AOT, voir
/// `tool/aot_smoke.dart`).
Map<String, dynamic> normalizeLyricSpec(dynamic spec, List<Voice> voices) {
  final ids = voices.map((v) => v.id).toList();
  final mode = spec is Map && lyricModes.contains(spec['mode']) ? spec['mode'] as String : 'common';
  final normalized = <String, dynamic>{'mode': mode};
  if (mode == 'common') {
    normalized['position'] =
        spec is Map && lyricPositions.contains(spec['position']) ? spec['position'] : 'below';
  }
  if (mode == 'partial') {
    final wanted = spec is Map && spec['independent'] is List ? (spec['independent'] as List) : [];
    normalized['independent'] = ids.where((id) => wanted.contains(id)).toList();
  }
  return normalized;
}

/// Groupes de voix partageant une ligne de paroles (`buildLyricGroups`).
/// Chaque voix appartient à exactement un groupe ; `after` est la voix sous
/// laquelle la ligne est écrite.
List<LyricGroup> buildLyricGroups(List<Voice> voices, dynamic spec) {
  final ids = voices.map((v) => v.id).toList();
  final count = ids.length;
  if (count == 0) return [];
  final normalized = normalizeLyricSpec(spec, voices);
  final mode = normalized['mode'] as String;

  LyricGroup group(List<String> members) =>
      LyricGroup(members, members.last, members.last);

  if (mode == 'independent') return ids.map((id) => group([id])).toList();

  if (mode == 'groups') {
    if (count < 2) return [group(ids)];
    final cut = (count / 2).ceil();
    return [group(ids.sublist(0, cut)), group(ids.sublist(cut))];
  }

  if (mode == 'partial') {
    final own = (normalized['independent'] as List<String>).toSet();
    final groups = <LyricGroup>[];
    var run = <String>[];
    for (final id in ids) {
      if (own.contains(id)) {
        if (run.isNotEmpty) groups.add(group(run));
        run = [];
        groups.add(group([id]));
      } else {
        run.add(id);
      }
    }
    if (run.isNotEmpty) groups.add(group(run));
    return groups;
  }

  // common : une seule ligne ; entre les voix hautes et basses ou sous la dernière.
  final between = normalized['position'] == 'between' && count >= 2;
  final after = between ? ids[(count / 2).ceil() - 1] : ids[count - 1];
  return [LyricGroup(ids, after, after)];
}

Set<String> _voicesWithText(Partition partition) {
  final withText = <String>{};
  for (final couplet in partition.lyrics.couplets) {
    if (couplet.entries.any((entry) => (entry.text ?? '').trim().isNotEmpty)) {
      withText.add(couplet.voice);
    }
  }
  return withText;
}

/// Disposition déduite pour un fichier sans section déclarée.
Map<String, dynamic> inferLyricSpec(Partition partition) {
  final owners = _voicesWithText(partition)
      .where((id) => partition.voices.any((v) => v.id == id))
      .toList();
  if (owners.length <= 1) return {'mode': 'common', 'position': 'below'};
  if (owners.length >= partition.voices.length) return {'mode': 'independent'};
  return {'mode': 'partial', 'independent': owners};
}

List<Map<String, dynamic>> lyricLayoutSections(Partition partition) {
  final sections = [
    for (final item in partition.lyrics.layouts) {...item}
  ]..sort((a, b) => (a['from'] as int).compareTo(b['from'] as int));
  if (sections.isEmpty || (sections.first['from'] as int) > 1) {
    sections.insert(0, {'from': 1, ...inferLyricSpec(partition), 'inferred': true});
  }
  return sections;
}

String _groupOwner(Partition partition, LyricGroup group, int fromMeasure, int toMeasure) {
  bool hasText(String voiceId) => partition.lyrics.couplets.any((couplet) =>
      couplet.voice == voiceId &&
      couplet.entries.any((entry) =>
          entry.measure >= fromMeasure &&
          entry.measure <= toMeasure &&
          (entry.text ?? '').trim().isNotEmpty));
  return group.voices.firstWhere(hasText, orElse: () => group.voices.first);
}

/// Disposition en vigueur à la mesure `measureNumber` (1-based).
LyricLayoutResult resolveLyricLayout(Partition partition, int measureNumber) {
  final sections = lyricLayoutSections(partition);
  var index = 0;
  for (var i = 0; i < sections.length; i++) {
    if ((sections[i]['from'] as int) <= measureNumber) index = i;
  }
  final section = sections[index];
  final to = index + 1 < sections.length
      ? (sections[index + 1]['from'] as int) - 1
      : (partition.measures.length > measureNumber ? partition.measures.length : measureNumber);
  final spec = normalizeLyricSpec(section, partition.voices);
  final groups = buildLyricGroups(partition.voices, spec)
      .map((g) => LyricGroup(g.voices, g.after, _groupOwner(partition, g, section['from'] as int, to)))
      .toList();
  return LyricLayoutResult(section['from'] as int, to, spec, groups, section['inferred'] == true);
}

/// Voix qui porte le texte visible sous `voiceId` à la mesure donnée.
String lyricOwnerFor(Partition partition, int measureNumber, String voiceId) {
  final layout = resolveLyricLayout(partition, measureNumber);
  for (final group in layout.groups) {
    if (group.voices.contains(voiceId)) return group.owner;
  }
  return voiceId;
}

Map<String, dynamic> setLyricLayout(Partition partition, int from, dynamic spec) {
  final start = from < 1 ? 1 : from;
  final normalized = {'from': start, ...normalizeLyricSpec(spec, partition.voices)};
  if (partition.lyrics.layouts.isEmpty && start > 1) {
    partition.lyrics.layouts.add({'from': 1, ...inferLyricSpec(partition)});
  }
  partition.lyrics.layouts = [
    for (final item in partition.lyrics.layouts) if (item['from'] != start) item
  ];
  partition.lyrics.layouts.add(normalized);
  partition.lyrics.layouts.sort((a, b) => (a['from'] as int).compareTo(b['from'] as int));
  return normalized;
}

void removeLyricLayout(Partition partition, int from) {
  partition.lyrics.layouts = [
    for (final item in partition.lyrics.layouts) if (item['from'] != from) item
  ];
}

/// Portage de `normalizeLyricLayouts` (hybridation des fichiers).
List<Map<String, dynamic>> normalizeLyricLayouts(dynamic source, List<Voice> voices) {
  if (source is! List) return [];
  final seen = <int>{};
  final result = <Map<String, dynamic>>[];
  for (final item in source) {
    if (item is! Map) continue;
    final from = ((item['from'] as num?)?.toInt() ?? 1) < 1 ? 1 : ((item['from'] as num?)?.toInt() ?? 1);
    if (seen.contains(from)) continue;
    seen.add(from);
    result.add({'from': from, ...normalizeLyricSpec(item, voices)});
  }
  result.sort((a, b) => (a['from'] as int).compareTo(b['from'] as int));
  return result;
}

String describeLyricSpec(Map<String, dynamic> spec, List<Voice> voices) {
  if (spec['mode'] == 'common') {
    return spec['position'] == 'between' && voices.length > 1
        ? 'Communes, entre les voix hautes et basses'
        : 'Communes, sous la dernière voix';
  }
  if (spec['mode'] == 'partial') {
    final own = ((spec['independent'] as List?) ?? [])
        .map((id) => voices.where((v) => v.id == id).firstOrNull?.name)
        .whereType<String>()
        .toList();
    if (own.isNotEmpty) return 'Propres à : ${own.join(', ')} ; les autres voix en commun';
    return lyricModeLabels['common']!;
  }
  return lyricModeLabels[spec['mode']] ?? lyricModeLabels['common']!;
}
