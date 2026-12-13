/// Visualiseur portable lecture seule — portage de `src/viewer/`.
///
/// Consultation d'une partition `.mrd` (rendu + lecteur) sans exposer les
/// outils d'édition. Compatible avec le cycle de vie du visualiseur JS
/// (`parsePartition` / `mount` / `destroy`).
library;

import 'package:flutter/material.dart';

import '../../domain/model/partition.dart';
import '../../services/audio/audio_service.dart';
import '../score/score_painter.dart';

class ViewerScreen extends StatefulWidget {
  final Partition partition;
  const ViewerScreen({super.key, required this.partition});

  @override
  State<ViewerScreen> createState() => _ViewerScreenState();
}

class _ViewerScreenState extends State<ViewerScreen> {
  MireDoAudioService? _audioInstance;
  MireDoAudioService get audio => _audioInstance ??= MireDoAudioService();
  int selectedCouplet = 1;
  bool showNames = true;
  double noteSize = 18;

  @override
  void initState() {
    super.initState();
    selectedCouplet = widget.partition.lyrics.couplets.firstOrNull?.id ?? 1;
  }

  @override
  Widget build(BuildContext context) {
    final style = ScoreStyle(noteSize: noteSize);
    final coupletIds = widget.partition.lyrics.couplets.map((c) => c.id).toSet().toList()..sort();
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.partition.title),
        actions: [
          IconButton(
            tooltip: showNames ? 'Masquer les noms de voix' : 'Afficher les noms de voix',
            icon: Icon(showNames ? Icons.visibility : Icons.visibility_off),
            onPressed: () => setState(() => showNames = !showNames),
          ),
          IconButton(
            tooltip: 'Taille des notes',
            icon: const Icon(Icons.format_size),
            onPressed: () async {
              final value = await showDialog<double>(
                context: context,
                builder: (context) => SimpleDialog(
                  title: const Text('Taille des notes'),
                  children: [14.0, 16.0, 18.0, 22.0, 26.0]
                      .map((size) => SimpleDialogOption(
                            onPressed: () => Navigator.pop(context, size),
                            child: Text('$size pt'),
                          ))
                      .toList(),
                ),
              );
              if (value != null) setState(() => noteSize = value);
            },
          ),
        ],
      ),
      body: Column(
        children: [
          Material(
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Row(
                children: [
                  const Icon(Icons.headphones, size: 18),
                  const SizedBox(width: 8),
                  IconButton(icon: const Icon(Icons.play_arrow), onPressed: () => audio.play(widget.partition)),
                  IconButton(icon: const Icon(Icons.pause), onPressed: audio.pause),
                  IconButton(icon: const Icon(Icons.stop), onPressed: audio.stop),
                  const SizedBox(width: 12),
                  const Text('Couplet'),
                  DropdownButton<int>(
                    value: coupletIds.contains(selectedCouplet) ? selectedCouplet : coupletIds.firstOrNull,
                    items: [
                      for (final id in coupletIds) DropdownMenuItem(value: id, child: Text('$id')),
                    ],
                    onChanged: (value) => setState(() => selectedCouplet = value ?? 1),
                  ),
                  const Spacer(),
                  Text(
                    '${widget.partition.voices.length} voix · ${widget.partition.measures.length} mesures',
                    style: Theme.of(context).textTheme.labelSmall,
                  ),
                ],
              ),
            ),
          ),
          Expanded(
            child: InteractiveViewer(
              maxScale: 4,
              child: SingleChildScrollView(
                child: SizedBox(
                  width: 900,
                  height: estimateScoreHeight(widget.partition, 900, style, 16),
                  child: CustomPaint(
                    painter: ScorePainter(
                      partition: widget.partition,
                      style: style,
                      selectedCouplet: selectedCouplet,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    _audioInstance?.dispose();
    super.dispose();
  }
}
