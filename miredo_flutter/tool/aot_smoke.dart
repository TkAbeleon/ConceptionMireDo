/// Harnais de fumée AOT — exécute les chemins de rendu du domaine MireDo
/// compilés en AOT (`dart compile exe`), comme les builds Android/Linux en
/// release. Reproduit hors Flutter les erreurs de sous-typage runtime qui
/// n'apparaissent pas en JIT (`flutter test`) ni toujours sur le Web.
///
/// Usage :
///   dart run tool/aot_smoke.dart            # JIT (référence)
///   dart compile exe tool/aot_smoke.dart -o /tmp/aot_smoke && /tmp/aot_smoke
library;

import 'dart:convert';
import 'dart:io';

import 'package:miredo_flutter/data/mrd/mrd_codec.dart';
import 'package:miredo_flutter/domain/lyrics/lyrics_layout.dart';
import 'package:miredo_flutter/domain/model/partition.dart';
import 'package:miredo_flutter/domain/notation/notation.dart';
import 'package:miredo_flutter/domain/timeline/timeline.dart';
import 'package:miredo_flutter/services/audio/wav_generator.dart';

void main(List<String> args) {
  final dir = args.isNotEmpty ? args[0] : 'assets/partitions';
  final files = Directory(dir)
      .listSync()
      .whereType<File>()
      .where((f) => f.path.endsWith('.mrd'))
      .toList()
    ..sort((a, b) => a.path.compareTo(b.path));
  if (files.isEmpty) {
    stderr.writeln('Aucun fichier .mrd dans $dir');
    exit(2);
  }
  var checked = 0;
  for (final file in files) {
    final partition =
        hydrate(jsonDecode(file.readAsStringSync()) as Map<String, dynamic>);
    _exercise(partition, file.path);
    checked++;
  }
  stdout.writeln('AOT SMOKE OK — $checked partition(s) exercée(s).');
}

void _exercise(Partition partition, String label) {
  // Chemins de rendu des paroles (celui qui plantait en AOT).
  inferLyricSpec(partition);
  for (var m = 1; m <= partition.measures.length; m++) {
    resolveLyricLayout(partition, m);
    for (final voice in partition.voices) {
      lyricOwnerFor(partition, m, voice.id);
    }
  }
  // Ancres de reprise et transitions automatiques.
  for (final measure in partition.measures) {
    for (var u = 0; u < measure.units.length; u++) {
      repriseAnchorPositions(partition, measure.id ?? '', u);
    }
  }
  automaticTransitions(partition);
  // Chronologie complète (reprises incluses) et rendu PCM.
  final timeline = buildTimeline(partition, repeatCount: 2);
  if (timeline.notes.isEmpty && partition.measures.isNotEmpty) {
    throw StateError('chronologie vide pour $label');
  }
  final wav = renderPartitionToWav(
    partition,
    WavRenderOptions(coupletCount: 1),
  );
  if (wav.wavBytes().isEmpty) {
    throw StateError('rendu WAV vide pour $label');
  }
  // Édition : reconstruction depuis les sources.
  for (final voice in partition.voices) {
    partition.sourceByVoice[voice.id] ??= '';
  }
  rebuildPartitionFromNotation(partition);
  stdout.writeln(
    '  OK $label — ${partition.measures.length} mesures, '
    '${partition.voices.length} voix, ${partition.lyrics.couplets.length} couplet(s), '
    '${timeline.notes.length} notes, ${wav.wavBytes().length} octets WAV',
  );
}
