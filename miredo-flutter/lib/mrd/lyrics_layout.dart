// Disposition des paroles de MireDo v2 — port de lyrics-layout.js.
//
// Règles : paroles communes (une ligne), par groupes de voix, indépendantes
// pour certaines voix ou pour toutes. Sections par mesure (`lyrics.layouts`).
import 'model.dart';

const List<String> lyricModes = ['common', 'groups', 'partial', 'independent'];
const List<String> lyricPositions = ['below', 'between'];

class LyricSpec {
  final String mode;
  final String? position;
  final List<String> independent;
  const LyricSpec({required this.mode, this.position, this.independent = const []});
}

LyricSpec normalizeLyricSpec(Map<String, dynamic>? spec, List<MrdVoice> voices) {
  final ids = voices.map((v) => v.id).toList();
  final mode = spec != null && lyricModes.contains(spec['mode'])
      ? spec['mode'] as String
      : 'common';
  if (mode == 'common') {
    return LyricSpec(
      mode: mode,
      position: spec != null && lyricPositions.contains(spec['position'])
          ? spec['position'] as String
          : 'below',
    );
  }
  if (mode == 'partial') {
    final wanted = spec?['independent'] is List ? spec!['independent'] as List : const [];
    return LyricSpec(
      mode: mode,
      independent: ids.where(wanted.contains).toList(),
    );
  }
  return LyricSpec(mode: mode);
}

class LyricGroup {
  final List<String> voices;
  final String after;
  final String owner;
  const LyricGroup({required this.voices, required this.after, this.owner = ''});
}

class LyricLayout {
  final int from;
  final int to;
  final LyricSpec spec;
  final List<LyricGroup> groups;
  final bool inferred;
  const LyricLayout({
    required this.from,
    required this.to,
    required this.spec,
    required this.groups,
    this.inferred = false,
  });
}

/// Groupes de voix partageant une ligne de paroles.
List<LyricGroup> buildLyricGroups(List<MrdVoice> voices, LyricSpec spec) {
  final ids = voices.map((v) => v.id).toList();
  final count = ids.length;
  if (count == 0) return [];
  LyricGroup group(List<String> members) =>
      LyricGroup(voices: members, after: members.last);

  switch (spec.mode) {
    case 'independent':
      return [for (final id in ids) group([id])];
    case 'groups':
      if (count < 2) return [group(ids)];
      final cut = (count / 2).ceil();
      return [group(ids.sublist(0, cut)), group(ids.sublist(cut))];
    case 'partial':
      final own = spec.independent.toSet();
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
    default:
      // common : une seule ligne ; entre les voix hautes et basses ou sous la
      // dernière.
      final between = spec.position == 'between' && count >= 2;
      final after = between ? ids[(count / 2).ceil() - 1] : ids[count - 1];
      return [LyricGroup(voices: ids, after: after)];
  }
}

Set<String> _voicesWithText(Partition partition) {
  final withText = <String>{};
  for (final couplet in (partition.lyrics['couplets'] as List? ?? [])) {
    if (couplet is Map &&
        (couplet['entries'] as List? ?? []).any((e) =>
            e is Map && '${e['text'] ?? ''}'.trim().isNotEmpty)) {
      withText.add('${couplet['voice']}');
    }
  }
  return partition.voices.map((v) => v.id).where(withText.contains).toSet();
}

/// Disposition déduite pour un fichier sans section déclarée.
LyricSpec inferLyricSpec(Partition partition) {
  final owners = _voicesWithText(partition).toList();
  if (owners.length <= 1) {
    return const LyricSpec(mode: 'common', position: 'below');
  }
  if (owners.length >= partition.voices.length) {
    return const LyricSpec(mode: 'independent');
  }
  return LyricSpec(mode: 'partial', independent: owners);
}

List<Map<String, dynamic>> lyricLayoutSections(Partition partition) {
  final sections = <Map<String, dynamic>>[
    for (final raw in (partition.lyrics['layouts'] as List? ?? []))
      if (raw is Map)
        {
          ...Map<String, dynamic>.from(raw),
          'from': ((raw['from'] as num?)?.toInt() ??
                  int.tryParse('${raw['from']}') ??
                  1)
              .clamp(1, 1 << 30),
        },
  ]..sort((a, b) => (a['from'] as int).compareTo(b['from'] as int));
  if (sections.isEmpty || (sections.first['from'] as int) > 1) {
    sections.insert(0, {'from': 1, ..._specToMap(inferLyricSpec(partition)), 'inferred': true});
  }
  return sections;
}

Map<String, dynamic> _specToMap(LyricSpec spec) => {
      'mode': spec.mode,
      if (spec.position != null) 'position': spec.position,
      if (spec.independent.isNotEmpty) 'independent': spec.independent,
    };

/// Voix qui porte le texte d'un groupe dans la plage de mesures.
String _groupOwner(Partition partition, LyricGroup group, int fromMeasure, int toMeasure) {
  bool hasText(String voiceId) => (partition.lyrics['couplets'] as List? ?? []).any((couplet) {
        if (couplet is! Map || '${couplet['voice']}' != voiceId) return false;
        return (couplet['entries'] as List? ?? []).any((entry) {
          if (entry is! Map) return false;
          final measure = (entry['measure'] as num?)?.toInt() ?? int.tryParse('${entry['measure']}') ?? 0;
          return measure >= fromMeasure &&
              measure <= toMeasure &&
              '${entry['text'] ?? ''}'.trim().isNotEmpty;
        });
      });
  for (final id in group.voices) {
    if (hasText(id)) return id;
  }
  return group.voices.first;
}

/// Disposition en vigueur à la mesure `measureNumber` (1-based).
LyricLayout resolveLyricLayout(Partition partition, int measureNumber) {
  final sections = lyricLayoutSections(partition);
  var index = 0;
  for (var i = 0; i < sections.length; i++) {
    if ((sections[i]['from'] as int) <= measureNumber) index = i;
  }
  final section = sections[index];
  final to = index + 1 < sections.length
      ? (sections[index + 1]['from'] as int) - 1
      : (partition.measures.length > measureNumber ? partition.measures.length : measureNumber);
  final spec = normalizeLyricSpec(
    Map<String, dynamic>.from(section)..remove('from')..remove('inferred'),
    partition.voices,
  );
  final groups = [
    for (final group in buildLyricGroups(partition.voices, spec))
      LyricGroup(
        voices: group.voices,
        after: group.after,
        owner: _groupOwner(partition, group, section['from'] as int, to),
      ),
  ];
  return LyricLayout(
    from: section['from'] as int,
    to: to,
    spec: spec,
    groups: groups,
    inferred: section['inferred'] == true,
  );
}

/// Normalise `lyrics.layouts` à l'hydratation.
List<Map<String, dynamic>> normalizeLyricLayouts(Object? source, List<MrdVoice> voices) {
  if (source is! List) return [];
  final seen = <int>{};
  final result = <Map<String, dynamic>>[];
  for (final raw in source) {
    if (raw is! Map) continue;
    final from = ((raw['from'] as num?)?.toInt() ??
            int.tryParse('${raw['from']}') ??
            1)
        .clamp(1, 1 << 30);
    if (!seen.add(from)) continue;
    result.add({
      'from': from,
      ..._specToMap(normalizeLyricSpec(Map<String, dynamic>.from(raw), voices)),
    });
  }
  result.sort((a, b) => (a['from'] as int).compareTo(b['from'] as int));
  return result;
}
