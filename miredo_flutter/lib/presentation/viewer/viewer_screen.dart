/// Visualiseur portable lecture seule — portage de `src/viewer/`.
///
/// Consultation d'une partition `.mrd` (rendu + lecteur) sans exposer les
/// outils d'édition. Compatible avec le cycle de vie du visualiseur JS
/// (`parsePartition` / `mount` / `destroy`).
library;

import 'dart:async';

import 'package:flutter/material.dart';

import '../../domain/model/partition.dart';
import '../../domain/timeline/timeline.dart';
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
  StreamSubscription<PlaybackStatus>? _playbackSub;
  int? cursorMeasure;
  int? cursorUnit;
  int _lastScrolledMeasure = -1;
  final ScrollController scoreScroll = ScrollController();
  final GlobalKey scoreKey = GlobalKey();
  Set<String> repriseIssueIds = {};

  @override
  void initState() {
    super.initState();
    selectedCouplet = widget.partition.lyrics.couplets.firstOrNull?.id ?? 1;
    _refreshRepriseIssues();
  }

  void _refreshRepriseIssues() {
    try {
      final timeline = buildTimeline(widget.partition);
      repriseIssueIds = {
        for (final issue in timeline.repriseIssues)
          if (issue.id != null) issue.id!,
      };
    } catch (_) {
      repriseIssueIds = {};
    }
  }

  Future<void> _startPlayback() async {
    _playbackSub?.cancel();
    _playbackSub = audio.statusStream.listen((status) {
      if (!mounted) return;
      if (status.cursorMeasure != cursorMeasure || status.cursorUnit != cursorUnit) {
        setState(() {
          cursorMeasure = status.cursorMeasure;
          cursorUnit = status.cursorUnit;
        });
        final measure = status.cursorMeasure;
        if (measure != null && measure != _lastScrolledMeasure) {
          _lastScrolledMeasure = measure;
          _scrollToMeasure(measure);
        }
      }
    });
    await audio.play(widget.partition);
  }

  Future<void> _stopPlayback() async {
    await audio.stop();
    await _playbackSub?.cancel();
    _playbackSub = null;
    if (!mounted) return;
    setState(() {
      cursorMeasure = null;
      cursorUnit = null;
      _lastScrolledMeasure = -1;
    });
  }

  void _scrollToMeasure(int measureIndex) {
    final renderObject = scoreKey.currentContext?.findRenderObject();
    if (renderObject is! RenderBox || !scoreScroll.hasClients) return;
    final layout =
        ScoreLayout.of(widget.partition, renderObject.size.width, ScoreStyle(noteSize: noteSize), 16);
    final top = layout.systemTopOfMeasure(measureIndex);
    if (top == null) return;
    final target = (top - 100).clamp(0.0, scoreScroll.position.maxScrollExtent);
    scoreScroll.animateTo(target,
        duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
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
              child: Wrap(
                spacing: 4,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  const Icon(Icons.headphones, size: 18),
                  const SizedBox(width: 8),
                  IconButton(
                      icon: const Icon(Icons.play_arrow),
                      tooltip: 'Lire',
                      onPressed: _startPlayback),
                  IconButton(icon: const Icon(Icons.pause), tooltip: 'Pause', onPressed: () => audio.pause()),
                  IconButton(
                      icon: const Icon(Icons.stop), tooltip: 'Arrêter', onPressed: _stopPlayback),
                  const SizedBox(width: 12),
                  const Text('Couplet'),
                  DropdownButton<int>(
                    value: coupletIds.contains(selectedCouplet) ? selectedCouplet : coupletIds.firstOrNull,
                    items: [
                      for (final id in coupletIds) DropdownMenuItem(value: id, child: Text('$id')),
                    ],
                    onChanged: (value) => setState(() => selectedCouplet = value ?? 1),
                  ),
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
                controller: scoreScroll,
                child: SizedBox(
                  key: scoreKey,
                  width: 900,
                  height: estimateScoreHeight(widget.partition, 900, style, 16),
                  child: CustomPaint(
                    painter: ScorePainter(
                      partition: widget.partition,
                      style: style,
                      selectedCouplet: selectedCouplet,
                      cursorMeasure: cursorMeasure,
                      cursorUnit: cursorUnit,
                      repriseIssueIds: repriseIssueIds,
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
    _playbackSub?.cancel();
    scoreScroll.dispose();
    _audioInstance?.dispose();
    super.dispose();
  }
}
