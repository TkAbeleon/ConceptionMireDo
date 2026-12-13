/// Éditeur MireDo Flutter — portage des écrans de `src/app.js`.
///
/// Fonctionnalités portées ici : ouverture/enregistrement `.mrd`, édition des
/// sources Tonic Sol-fa par voix (reconstruction du modèle via le parseur),
/// édition des paroles par cellule avec navigation clavier (Tab/←/→/↑/↓),
/// couplets et second passage, lecteur audio (N couplets = N lectures),
/// mise en sourdine des voix, visualiseur lecture seule.
library;

import 'dart:convert';
import 'dart:typed_data' show Uint8List;
import 'dart:io' show File;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show HardwareKeyboard, KeyDownEvent, KeyRepeatEvent, LogicalKeyboardKey;

import '../../data/mrd/mrd_codec.dart';
import '../../domain/model/partition.dart';
import '../../domain/pitch/pitch.dart';
import '../../services/audio/audio_service.dart';
import '../score/score_painter.dart';
import '../viewer/viewer_screen.dart';

class EditorScreen extends StatefulWidget {
  final Partition? initialPartition;
  final String? initialError;
  const EditorScreen({super.key, this.initialPartition, this.initialError});

  @override
  State<EditorScreen> createState() => _EditorScreenState();
}

class _EditorScreenState extends State<EditorScreen> {
  Partition partition = createPartition();
  MireDoAudioService? _audioInstance;
  int coupletCount = 1;
  final Set<String> mutedVoices = {};

  /// Service audio créé paresseusement à la première lecture : le démarrage
  /// de l'application n'initialise pas le moteur audio (utile aussi bien sur
  /// appareil que dans les tests de widgets).
  MireDoAudioService get audio => _audioInstance ??= MireDoAudioService();
  final ScrollController scoreScroll = ScrollController();
  final Map<String, TextEditingController> sourceControllers = {};
  final List<TextEditingController> lyricControllers = [];
  final List<FocusNode> lyricFocusNodes = [];
  int selectedCouplet = 1;
  int selectedPass = 1;
  String selectedVoiceId = 'soprano';
  int selectedMeasure = 0;
  int selectedUnit = 0;
  String statusMessage = 'Partition prête.';

  @override
  void initState() {
    super.initState();
    if (widget.initialPartition != null) {
      partition = widget.initialPartition!;
      statusMessage = widget.initialError ?? 'Partition « ${partition.title} » chargée.';
    } else {
      statusMessage = widget.initialError ?? 'Partition vide.';
    }
    _syncControllers();
    // Marqueur de démarrage pour les tests de fumée CI (logcat Android,
    // sortie standard Linux) : la première trame a été construite.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      debugPrint('MireDoReady: ${partition.measures.length} mesures, ${partition.voices.length} voix');
    });
  }

  void _syncControllers() {
    for (final controller in sourceControllers.values) {
      controller.dispose();
    }
    sourceControllers.clear();
    for (final voice in partition.voices) {
      sourceControllers[voice.id] = TextEditingController(text: partition.sourceByVoice[voice.id] ?? '');
    }
    for (final controller in lyricControllers) {
      controller.dispose();
    }
    for (final node in lyricFocusNodes) {
      node.dispose();
    }
    lyricControllers.clear();
    lyricFocusNodes.clear();
    for (final measure in partition.measures) {
      for (final unit in measure.units) {
        final entry = partition.lyrics.couplets
            .where((c) => c.id == selectedCouplet && c.voice == selectedVoiceId)
            .firstOrNull
            ?.entries
            .where((e) => e.measure == measure.index && e.unit == unit.index + 1)
            .firstOrNull;
        final text = entry == null
            ? ''
            : (selectedPass == 2 && entry.hasSecondPassText ? (entry.secondPassText ?? '') : entry.text);
        lyricControllers.add(TextEditingController(text: text));
        lyricFocusNodes.add(FocusNode(onKeyEvent: _lyricKeyEvent));
      }
    }
  }

  KeyEventResult _lyricKeyEvent(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent && event is! KeyRepeatEvent) return KeyEventResult.ignored;
    final index = lyricFocusNodes.indexOf(node);
    if (index == -1) return KeyEventResult.ignored;
    final columns = _currentMeasureColumns();
    LogicalKeyboardKey? next;
    if (event.logicalKey == LogicalKeyboardKey.arrowRight ||
        (event.logicalKey == LogicalKeyboardKey.tab &&
            !HardwareKeyboard.instance.isShiftPressed)) {
      next = LogicalKeyboardKey.arrowRight;
    } else if (event.logicalKey == LogicalKeyboardKey.arrowLeft ||
        (event.logicalKey == LogicalKeyboardKey.tab &&
            HardwareKeyboard.instance.isShiftPressed)) {
      next = LogicalKeyboardKey.arrowLeft;
    } else if (event.logicalKey == LogicalKeyboardKey.arrowUp) {
      next = LogicalKeyboardKey.arrowUp;
    } else if (event.logicalKey == LogicalKeyboardKey.arrowDown) {
      next = LogicalKeyboardKey.arrowDown;
    }
    if (next == null) return KeyEventResult.ignored;
    if (next == LogicalKeyboardKey.arrowRight && index + 1 < lyricControllers.length) {
      _commitLyric(index);
      lyricFocusNodes[index + 1].requestFocus();
    } else if (next == LogicalKeyboardKey.arrowLeft && index - 1 >= 0) {
      _commitLyric(index);
      lyricFocusNodes[index - 1].requestFocus();
    } else if (next == LogicalKeyboardKey.arrowUp && index - columns >= 0) {
      _commitLyric(index);
      lyricFocusNodes[index - columns].requestFocus();
    } else if (next == LogicalKeyboardKey.arrowDown && index + columns < lyricControllers.length) {
      _commitLyric(index);
      lyricFocusNodes[index + columns].requestFocus();
    }
    return KeyEventResult.handled;
  }

  int _currentMeasureColumns() {
    final measure = partition.measures.where((m) => m.index == selectedMeasure + 1).firstOrNull;
    return measure?.units.length ?? 4;
  }

  void _commitLyric(int index) {
    var flat = 0;
    for (final measure in partition.measures) {
      for (final unit in measure.units) {
        if (flat == index) {
          setLyric(partition, {
            'measureIndex': partition.measures.indexOf(measure),
            'unitIndex': unit.index,
            'voiceId': selectedVoiceId,
            'position': '0/1',
          }, lyricControllers[index].text, selectedCouplet, selectedPass);
          return;
        }
        flat++;
      }
    }
  }

  void _rebuild() {
    for (final entry in sourceControllers.entries) {
      partition.sourceByVoice[entry.key] = entry.value.text;
    }
    rebuildPartitionFromNotation(partition);
    _syncControllers();
    setState(() {
      statusMessage = partition.diagnostics.isEmpty
          ? 'Reconstruction réussie.'
          : '${partition.diagnostics.length} diagnostic(s) : ${partition.diagnostics.first.message}';
    });
  }

  Future<void> _openFile() async {
    final files = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['mrd', 'json'],
    );
    if (files.isEmpty) return;
    try {
      final single = files.first;
      String content;
      final bytes = await single.readAsBytes();
      content = utf8.decode(bytes);
      final loaded = hydrate(jsonDecode(content) as Map<String, dynamic>);
      setState(() {
        partition = loaded;
        selectedVoiceId = partition.voices.first.id;
        selectedCouplet = partition.lyrics.couplets.firstOrNull?.id ?? 1;
        statusMessage = 'Ouvert : ${partition.title}';
        _syncControllers();
      });
    } catch (error) {
      setState(() => statusMessage = 'Erreur d\'ouverture : $error');
    }
  }

  Future<void> _saveFile() async {
    final json = const JsonEncoder.withIndent('  ').convert(serialize(partition));
    final suggested = '${partition.title.replaceAll(RegExp(r'[^\w\-]+'), '_')}.mrd';
    final saved = await FilePicker.saveFile(
      fileName: suggested,
      bytes: Uint8List.fromList(utf8.encode(json)),
    );
    final savedPath = saved?.toFilePath(windows: false) ?? suggested;
    setState(() => statusMessage = 'Enregistré : $savedPath');
  }

  @override
  Widget build(BuildContext context) {
    final style = ScoreStyle();
    return Scaffold(
      appBar: AppBar(
        title: Text(partition.title),
        actions: [
          IconButton(tooltip: 'Ouvrir un .mrd', icon: const Icon(Icons.folder_open), onPressed: _openFile),
          IconButton(tooltip: 'Enregistrer (.mrd)', icon: const Icon(Icons.save), onPressed: _saveFile),
          IconButton(
            tooltip: 'Visualiseur lecture seule',
            icon: const Icon(Icons.slideshow),
            onPressed: () {
              Navigator.of(context).push(MaterialPageRoute(
                builder: (_) => ViewerScreen(partition: partition),
              ));
            },
          ),
        ],
      ),
      body: Column(
        children: [
          // Bandeau de statut + diagnostics.
          Material(
            color: partition.diagnostics.isEmpty ? Colors.green.shade50 : Colors.orange.shade50,
            child: SizedBox(
              width: double.infinity,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                child: Text(statusMessage, style: const TextStyle(fontSize: 12)),
              ),
            ),
          ),
          Expanded(
            flex: 5,
            child: InteractiveViewer(
              maxScale: 3,
              child: SingleChildScrollView(
                controller: scoreScroll,
                child: SizedBox(
                  width: 900,
                  height: estimateScoreHeight(partition, 900, style, 16),
                  child: CustomPaint(
                    painter: ScorePainter(
                      partition: partition,
                      style: style,
                      selectedCouplet: selectedCouplet,
                      selectedPass: selectedPass,
                    ),
                  ),
                ),
              ),
            ),
          ),
          // Lecteur audio.
          _buildPlayerBar(),
          Expanded(
            flex: 4,
            child: DefaultTabController(
              length: 3,
              child: Column(
                children: [
                  const TabBar(tabs: [
                    Tab(text: 'Sources Sol-fa'),
                    Tab(text: 'Paroles'),
                    Tab(text: 'Infos'),
                  ]),
                  Expanded(
                    child: TabBarView(children: [
                      _buildSourcesTab(),
                      _buildLyricsTab(),
                      _buildInfoTab(),
                    ]),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPlayerBar() {
    final theme = Theme.of(context);
    return Container(
      color: theme.colorScheme.surfaceContainerHighest,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      // Wrap : la barre s'enroule sur les écrans étroits (mobile) au lieu de
      // déborder.
      child: Wrap(
        spacing: 4,
        runSpacing: 4,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          IconButton(
              icon: const Icon(Icons.play_arrow),
              tooltip: 'Lire',
              onPressed: () {
                audio.setCoupletCount(coupletCount);
                audio.play(partition);
              }),
          IconButton(icon: const Icon(Icons.pause), tooltip: 'Pause', onPressed: audio.pause),
          IconButton(icon: const Icon(Icons.stop), tooltip: 'Arrêter', onPressed: audio.stop),
          const SizedBox(width: 8),
          Text('Couplets', style: theme.textTheme.labelSmall),
          DropdownButton<int>(
            value: coupletCount.clamp(1, 9),
            items: [for (var i = 1; i <= 9; i++) DropdownMenuItem(value: i, child: Text('$i'))],
            onChanged: (value) => setState(() => coupletCount = value ?? 1),
          ),
          const SizedBox(width: 8),
          for (final voice in partition.voices)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 2),
              child: FilterChip(
                label: Text(voice.name, style: const TextStyle(fontSize: 11)),
                selected: !mutedVoices.contains(voice.id),
                onSelected: (_) => setState(() {
                  if (!mutedVoices.add(voice.id)) {
                    mutedVoices.remove(voice.id);
                  }
                  audio.toggleMutedVoice(voice.id);
                }),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildSourcesTab() {
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        FilledButton.icon(
          onPressed: _rebuild,
          icon: const Icon(Icons.refresh),
          label: const Text('Reconstruire la partition'),
        ),
        const SizedBox(height: 6),
        Text(
          'La source Tonic Sol-fa est la vérité éditoriale : `:` unités, `!` groupes, `.`/`,` divisions, `-` prolongations, `[ ]` mélismes.',
          style: Theme.of(context).textTheme.bodySmall,
        ),
        const SizedBox(height: 8),
        for (final voice in partition.voices)
          Card(
            margin: const EdgeInsets.symmetric(vertical: 6),
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(voice.name, style: Theme.of(context).textTheme.titleSmall),
                      const Spacer(),
                      Text(
                        'Portée ${voice.referencePortee?['value'] ?? 0}',
                        style: Theme.of(context).textTheme.labelSmall,
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  TextField(
                    controller: sourceControllers[voice.id],
                    maxLines: 2,
                    style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
                    decoration: const InputDecoration(
                      border: OutlineInputBorder(),
                      isDense: true,
                      hintText: '|d:d!d:d|',
                    ),
                  ),
                ],
              ),
            ),
          ),
        if (partition.diagnostics.isNotEmpty)
          for (final diagnostic in partition.diagnostics.take(10))
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Text(
                '${diagnostic.voiceId ?? ''} — ${diagnostic.message}',
                style: TextStyle(color: diagnostic.severity == 'error' ? Colors.red.shade700 : Colors.orange.shade800, fontSize: 12),
              ),
            ),
      ],
    );
  }

  Widget _buildLyricsTab() {
    final couplets = partition.lyrics.couplets;
    final ids = couplets.map((c) => c.id).toSet().toList()..sort();
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          child: Wrap(
            spacing: 8,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              DropdownButton<int>(
                value: ids.contains(selectedCouplet) ? selectedCouplet : ids.firstOrNull,
                items: [
                  for (final id in ids) DropdownMenuItem(value: id, child: Text('Couplet $id')),
                ],
                onChanged: (value) {
                  setState(() {
                    selectedCouplet = value ?? 1;
                    _syncControllers();
                  });
                },
              ),
              DropdownButton<String>(
                value: partition.voices.any((v) => v.id == selectedVoiceId)
                    ? selectedVoiceId
                    : partition.voices.first.id,
                items: [
                  for (final voice in partition.voices) DropdownMenuItem(value: voice.id, child: Text(voice.name)),
                ],
                onChanged: (value) {
                  setState(() {
                    selectedVoiceId = value ?? 'soprano';
                    _syncControllers();
                  });
                },
              ),
              SegmentedButton<int>(
                segments: const [
                  ButtonSegment(value: 1, label: Text('Passage 1')),
                  ButtonSegment(value: 2, label: Text('Passage 2 (D.C.)')),
                ],
                selected: {selectedPass},
                onSelectionChanged: (selection) {
                  setState(() {
                    selectedPass = selection.first;
                    _syncControllers();
                  });
                },
              ),
              FilledButton.tonal(
                onPressed: () {
                  setState(() {
                    addCouplet(partition);
                    selectedCouplet = ids.isEmpty ? 1 : (ids.last + 1);
                    _syncControllers();
                  });
                },
                child: const Text('Nouveau couplet'),
              ),
            ],
          ),
        ),
        Expanded(
          child: GridView.builder(
            padding: const EdgeInsets.all(12),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: _currentMeasureColumns(),
              childAspectRatio: 3.2,
              mainAxisSpacing: 6,
              crossAxisSpacing: 6,
            ),
            itemCount: lyricControllers.length,
            itemBuilder: (context, index) {
              return TextField(
                controller: lyricControllers[index],
                focusNode: lyricFocusNodes[index],
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 13),
                decoration: InputDecoration(
                  border: const OutlineInputBorder(),
                  isDense: true,
                  label: Text('M${index ~/ _currentMeasureColumns() + 1}.${index % _currentMeasureColumns() + 1}',
                      style: const TextStyle(fontSize: 9)),
                ),
                onChanged: (_) => _commitLyric(index),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildInfoTab() {
    final metadata = partition.metadata;
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        TextFormField(
          initialValue: partition.title,
          decoration: const InputDecoration(labelText: 'Titre', border: OutlineInputBorder()),
          onChanged: (value) => setState(() => partition.title = value),
        ),
        const SizedBox(height: 10),
        DropdownButtonFormField<String>(
          initialValue: normalizeReferenceTone(metadata['referenceTone'] as String?) ?? 'C',
          decoration: const InputDecoration(
            labelText: 'Référence tonale (ne détermine pas le mode)',
            border: OutlineInputBorder(),
          ),
          items: [
            for (final tone in references) DropdownMenuItem(value: tone, child: Text(tone)),
          ],
          onChanged: (value) => setState(() => metadata['referenceTone'] = value),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            for (final numerator in [2, 3, 4, 6, 9])
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text('$numerator/4'),
                  selected: (metadata['timeSignature']?['numerator'] ?? 4) == numerator,
                  onSelected: (_) {
                    setState(() {
                      metadata['timeSignature'] = {'numerator': numerator, 'denominator': 4};
                      for (final measure in partition.measures) {
                        measure.signature = {
                          'numerator': numerator,
                          'denominator': 4,
                          'display': '$numerator/4',
                        };
                      }
                      _rebuild();
                    });
                  },
                ),
              ),
          ],
        ),
        const SizedBox(height: 10),
        SwitchListTile(
          title: const Text('Anacrouse (levée) sur la première mesure'),
          value: partition.measures.firstOrNull?.isPickup == true,
          onChanged: (value) {
            setState(() {
              setPickup(partition, value, value ? '3/1' : null);
            });
          },
        ),
        if (partition.measures.firstOrNull?.isPickup == true)
          TextFormField(
            initialValue: partition.measures.first.pickupPosition ?? '3/1',
            decoration: const InputDecoration(
              labelText: 'Position d\'anacrouse (ex. 3/1, 5/2)',
              border: OutlineInputBorder(),
            ),
            onChanged: (value) => setState(() => setPickup(partition, true, value)),
          ),
        const SizedBox(height: 10),
        Row(
          children: [
            FilledButton.tonal(
              onPressed: () {
                setState(() {
                  addMeasure(partition, (partition.metadata['timeSignature']?['numerator'] ?? 4) as int, 4);
                  _syncControllers();
                });
              },
              child: const Text('Ajouter une mesure'),
            ),
            const SizedBox(width: 8),
            OutlinedButton(
              onPressed: partition.measures.length <= 1
                  ? null
                  : () {
                      setState(() {
                        removeMeasure(partition, partition.measures.length - 1);
                        _syncControllers();
                      });
                    },
              child: const Text('Retirer la dernière'),
            ),
          ],
        ),
      ],
    );
  }

  @override
  void dispose() {
    _audioInstance?.dispose();
    scoreScroll.dispose();
    for (final controller in sourceControllers.values) {
      controller.dispose();
    }
    for (final controller in lyricControllers) {
      controller.dispose();
    }
    for (final node in lyricFocusNodes) {
      node.dispose();
    }
    super.dispose();
  }
}
