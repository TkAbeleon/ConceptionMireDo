// Page de visualisation et de lecture d'une partition MireDo (.mrd).
//
// Lecture seule : ouverture de fichier, affichage de la partition Tonic
// Sol-fa, écoute via SoundFont .sf2 temps réel, contrôles de transport,
// tempo, volume et voix.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/services.dart';
import 'package:file_picker/file_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../audio/miredo_player.dart';
import '../mrd/model.dart';
import '../mrd/notation.dart';
import '../score/score_layout.dart';
import '../score/score_view.dart';
import 'rhythmic_generator_page.dart';

class ScoreViewerPage extends StatefulWidget {
  const ScoreViewerPage({super.key});

  @override
  State<ScoreViewerPage> createState() => _ScoreViewerPageState();
}

class _ScoreViewerPageState extends State<ScoreViewerPage> {
  final MireDoPlayer _player = MireDoPlayer();
  Partition? _partition;
  String _fileName = '';
  String? _loadError;
  bool _showNames = false;
  int? _selectedCouplet;
  int _lyricPass = 1;
  double _noteSize = 16;
  double _lyricSize = 12;

  @override
  void dispose() {
    _player.dispose();
    super.dispose();
  }

  Future<void> _openFile() async {
    final files = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['mrd', 'json'],
    );
    final file = files.firstOrNull;
    if (file == null) return;
    final Uint8List bytes;
    try {
      bytes = await file.readAsBytes();
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadError = 'Impossible de lire « ${file.name} » : $e');
      return;
    }
    try {
      var partition = parsePartitionString(utf8.decode(bytes));
      // Reconstruit les unités à partir de la notation source (comme viewer.js)
      if (partition.sourceByVoice.isNotEmpty) {
        partition = rebuildPartitionFromNotation(partition);
      }
      _player.stop();
      await _player.loadPartition(partition);
      if (!mounted) return;
      setState(() {
        _partition = partition;
        _fileName = file.name;
        _loadError = null;
        _selectedCouplet = null;
        _lyricPass = 1;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadError = 'Fichier .mrd invalide : $e');
    }
  }

  Future<void> _openLibrary() async {
    try {
      final index = jsonDecode(
        await rootBundle.loadString('assets/partitions_mrd/index.json'),
      ) as List;
      if (!mounted) return;
      final selected = await showModalBottomSheet<String>(
        context: context,
        isScrollControlled: true,
        builder: (context) => SafeArea(
          child: SizedBox(
            height: MediaQuery.sizeOf(context).height * 0.75,
            child: Column(
              children: [
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Text(
                    'Bibliothèque de partitions',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
                  ),
                ),
                Expanded(
                  child: ListView.builder(
                    itemCount: index.length,
                    itemBuilder: (context, i) {
                      final name = index[i] as String;
                      return ListTile(
                        leading: const Icon(Icons.music_note),
                        title: Text(
                          name.replaceAll('.mrd', '').replaceAll('_', ' '),
                        ),
                        subtitle: Text(name),
                        onTap: () => Navigator.pop(context, name),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ),
      );
      if (selected == null) return;
      final source = await rootBundle.loadString(
        'assets/partitions_mrd/$selected',
      );
      var partition = parsePartitionString(source);
      if (partition.sourceByVoice.isNotEmpty) {
        partition = rebuildPartitionFromNotation(partition);
      }
      await _player.stop();
      await _player.loadPartition(partition);
      if (!mounted) return;
      setState(() {
        _partition = partition;
        _fileName = selected;
        _loadError = null;
        _selectedCouplet = null;
        _lyricPass = 1;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadError = 'Impossible de charger la bibliothèque : $e');
    }
  }

  List<int> get _coupletIds {
    final ids = <int>{};
    for (final couplet in (_partition?.lyrics['couplets'] as List? ?? [])) {
      if (couplet is Map) {
        final id =
            (couplet['id'] as num?)?.toInt() ??
            int.tryParse('${couplet['id']}');
        if (id != null) ids.add(id);
      }
    }
    return ids.toList()..sort();
  }

  bool get _hasSecondPass {
    for (final couplet in (_partition?.lyrics['couplets'] as List? ?? [])) {
      if (couplet is! Map) continue;
      for (final entry in (couplet['entries'] as List? ?? [])) {
        if (entry is Map &&
            entry.containsKey('secondPassText') &&
            '${entry['secondPassText'] ?? ''}'.trim().isNotEmpty) {
          return true;
        }
      }
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final partition = _partition;
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text(
          partition == null
              ? 'MireDo — Lecteur de partitions'
              : (partition.title.isNotEmpty ? partition.title : _fileName),
        ),
        actions: [
          IconButton(
            tooltip: 'Bibliothèque de partitions intégrée',
            icon: const Icon(Icons.library_music),
            onPressed: _openLibrary,
          ),
          IconButton(
            tooltip: 'Ouvrir une partition .mrd',
            icon: const Icon(Icons.folder_open),
            onPressed: _openFile,
          ),
          IconButton(
            tooltip: 'Générateur de tableaux rythmiques',
            icon: const Icon(Icons.grid_on),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const RhythmicGeneratorPage()),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          if (_loadError != null)
            MaterialBanner(
              content: Text(_loadError!),
              actions: [
                TextButton(
                  onPressed: () => setState(() => _loadError = null),
                  child: const Text('OK'),
                ),
              ],
            ),
          if (_player.error != null)
            MaterialBanner(
              content: Text(_player.error!),
              actions: [
                TextButton(
                  onPressed: _player.reset,
                  child: const Text('Réessayer'),
                ),
              ],
            ),
          if (partition != null)
            _TransportBar(
              player: _player,
              partition: partition,
              showNames: _showNames,
              onToggleNames: () => setState(() => _showNames = !_showNames),
              coupletIds: _coupletIds,
              selectedCouplet: _selectedCouplet,
              onSelectCouplet: (v) => setState(() => _selectedCouplet = v),
              lyricPass: _lyricPass,
              hasSecondPass: _hasSecondPass,
              onSelectPass: (v) => setState(() => _lyricPass = v),
              noteSize: _noteSize,
              onNoteSizeChanged: (v) => setState(() => _noteSize = v),
              lyricSize: _lyricSize,
              onLyricSizeChanged: (v) => setState(() => _lyricSize = v),
            ),
          Expanded(
            child: partition == null
                ? _EmptyState(onOpen: _openFile)
                : ScoreView(
                    partition: partition,
                    player: _player,
                    showNames: _showNames,
                    selectedCouplet: _selectedCouplet,
                    selectedLyricPass: _lyricPass,
                    noteSize: _noteSize,
                    lyricSize: _lyricSize,
                  ),
          ),
        ],
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  final VoidCallback onOpen;
  const _EmptyState({required this.onOpen});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.music_note, size: 64, color: kInkSoft),
          const SizedBox(height: 16),
          const Text(
            'Ouvrez une partition MireDo (.mrd)',
            style: TextStyle(fontSize: 18, color: kInk),
          ),
          const SizedBox(height: 8),
          const Text(
            'La lecture audio utilise le SoundFont miredo.sf2 en temps réel.',
            style: TextStyle(fontSize: 13, color: kInkSoft),
          ),
          const SizedBox(height: 20),
          FilledButton.icon(
            onPressed: onOpen,
            icon: const Icon(Icons.folder_open),
            label: const Text('Choisir un fichier .mrd'),
          ),
        ],
      ),
    );
  }
}

// ---- Barre de transport ---------------------------------------------------------

class _TransportBar extends StatelessWidget {
  final MireDoPlayer player;
  final Partition partition;
  final bool showNames;
  final VoidCallback onToggleNames;
  final List<int> coupletIds;
  final int? selectedCouplet;
  final ValueChanged<int?> onSelectCouplet;
  final int lyricPass;
  final bool hasSecondPass;
  final ValueChanged<int> onSelectPass;
  final double noteSize;
  final ValueChanged<double> onNoteSizeChanged;
  final double lyricSize;
  final ValueChanged<double> onLyricSizeChanged;

  const _TransportBar({
    required this.player,
    required this.partition,
    required this.showNames,
    required this.onToggleNames,
    required this.coupletIds,
    required this.selectedCouplet,
    required this.onSelectCouplet,
    required this.lyricPass,
    required this.hasSecondPass,
    required this.onSelectPass,
    required this.noteSize,
    required this.onNoteSizeChanged,
    required this.lyricSize,
    required this.onLyricSizeChanged,
  });

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: player,
      builder: (context, _) {
        final state = player.state;
        final totalSeconds = player.totalSeconds;
        final compact = MediaQuery.sizeOf(context).width < 780;
        final playButton = IconButton(
          visualDensity: VisualDensity.compact,
          tooltip: state.playing ? 'Pause' : 'Lecture',
          icon: Icon(state.playing ? Icons.pause : Icons.play_arrow),
          onPressed: state.hasNotes
              ? () async {
                  if (state.playing) {
                    await player.pause();
                  } else {
                    await player.play();
                  }
                }
              : null,
        );
        final stopButton = IconButton(
          visualDensity: VisualDensity.compact,
          tooltip: 'Arrêter',
          icon: const Icon(Icons.stop),
          onPressed: state.hasNotes ? () => player.stop() : null,
        );
        Widget progressSlider() => Slider(
          value: state.progress.clamp(0.0, 1.0),
          onChanged: state.hasNotes && totalSeconds > 0
              ? (v) => player.previewSeek(v * state.totalBeats)
              : null,
          onChangeEnd: state.hasNotes && totalSeconds > 0
              ? (v) => player.seekToBeat(v * state.totalBeats)
              : null,
          activeColor: kAccent,
        );
        Widget volumeField() => _NumericSetting(
          label: 'Volume %',
          value: state.volume * 100,
          min: 0,
          max: 100,
          onChanged: (value) => player.setVolume(value / 100),
        );
        Widget tempoField() => _NumericSetting(
          label: 'Tempo BPM',
          value: state.bpm,
          min: 30,
          max: 208,
          onChanged: player.setBpm,
        );
        final resetTempoButton = IconButton(
          visualDensity: VisualDensity.compact,
          tooltip: 'Tempo de la partition',
          icon: const Icon(Icons.restart_alt, size: 17),
          onPressed: player.resetBpm,
        );
        final selectedCoupletValue = selectedCouplet?.toString() ?? 'all';
        final secondaryControls = Wrap(
          spacing: 10,
          runSpacing: 4,
          children: [
            volumeField(),
            tempoField(),
            resetTempoButton,
            const Tooltip(
              message: 'Instrument',
              child: Icon(Icons.piano, size: 17, color: kInkSoft),
            ),
            DropdownButton<String>(
              value: player.instrumentId,
              isDense: true,
              underline: const SizedBox.shrink(),
              items: [
                for (final instrument in kAvailableInstruments)
                  DropdownMenuItem(
                    value: instrument.id,
                    child: Text(
                      instrument.name,
                      style: const TextStyle(fontSize: 12),
                    ),
                  ),
              ],
              onChanged: (value) {
                if (value != null) player.setInstrument(value);
              },
            ),
            const SizedBox(width: 8),
            const Tooltip(
              message: 'Taille des notes',
              child: Icon(Icons.text_fields, size: 17, color: kInkSoft),
            ),
            _NumericSetting(
              label: 'Notes',
              value: noteSize,
              min: 10,
              max: 36,
              onChanged: onNoteSizeChanged,
            ),
            const Tooltip(
              message: 'Taille des paroles',
              child: Icon(Icons.textsms_outlined, size: 17, color: kInkSoft),
            ),
            _NumericSetting(
              label: 'Paroles',
              value: lyricSize,
              min: 8,
              max: 30,
              onChanged: onLyricSizeChanged,
            ),
            for (final voice in partition.voices)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 2),
                child: FilterChip(
                  tooltip: voice.name,
                  visualDensity: VisualDensity.compact,
                  label: Text(voiceAbbreviation(voice.name)),
                  selected: !state.mutedVoices.contains(voice.id),
                  onSelected: (active) =>
                      player.setVoiceMuted(voice.id, !active),
                  selectedColor: kAccentSoft,
                  checkmarkColor: kAccent,
                  labelStyle: const TextStyle(fontSize: 11, color: kInk),
                ),
              ),
            const Tooltip(
              message: 'Couplet affiché',
              child: Icon(
                Icons.format_list_numbered,
                size: 17,
                color: kInkSoft,
              ),
            ),
            DropdownButton<String>(
              value: selectedCoupletValue,
              isDense: true,
              underline: const SizedBox.shrink(),
              items: [
                const DropdownMenuItem(value: 'all', child: Text('Tous')),
                for (final id in coupletIds)
                  DropdownMenuItem(value: '$id', child: Text('$id')),
              ],
              onChanged: (value) => onSelectCouplet(
                value == null || value == 'all' ? null : int.tryParse(value),
              ),
            ),
            if (hasSecondPass) ...[
              const Tooltip(
                message: 'Passage des paroles',
                child: Icon(Icons.repeat, size: 17, color: kInkSoft),
              ),
              DropdownButton<int>(
                value: lyricPass,
                isDense: true,
                underline: const SizedBox.shrink(),
                items: const [
                  DropdownMenuItem(value: 1, child: Text('1ʳᵉ')),
                  DropdownMenuItem(value: 2, child: Text('2ᵉ')),
                ],
                onChanged: (value) {
                  if (value != null) onSelectPass(value);
                },
              ),
            ],
            Tooltip(
              message: 'Afficher les noms complets des voix',
              child: IconButton(
                visualDensity: VisualDensity.compact,
                isSelected: showNames,
                tooltip: 'Afficher les noms des voix',
                icon: const Icon(Icons.badge_outlined, size: 18),
                onPressed: onToggleNames,
              ),
            ),
          ],
        );
        final currentTime = _format(totalSeconds * state.progress);
        final duration = _format(totalSeconds);
        return Material(
          color: kCard,
          child: SafeArea(
            top: false,
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(8, 0, 12, 2),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (compact) ...[
                    Row(
                      children: [
                        playButton,
                        stopButton,
                        Expanded(
                          child: Text(
                            _positionLabel(state).isEmpty
                                ? 'Prêt'
                                : _positionLabel(state),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12,
                              color: kInkSoft,
                            ),
                          ),
                        ),
                        Text(
                          '$currentTime / $duration',
                          style: const TextStyle(fontSize: 10, color: kInkSoft),
                        ),
                      ],
                    ),
                    Row(
                      children: [
                        Expanded(child: progressSlider()),
                        Text(
                          '$currentTime / $duration',
                          style: const TextStyle(fontSize: 10, color: kInkSoft),
                        ),
                      ],
                    ),
                  ] else
                    Row(
                      children: [
                        playButton,
                        stopButton,
                        SizedBox(
                          width: 150,
                          child: Text(
                            _positionLabel(state),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12,
                              color: kInkSoft,
                            ),
                          ),
                        ),
                        Expanded(child: progressSlider()),
                        Text(
                          '$currentTime / $duration',
                          style: const TextStyle(fontSize: 11, color: kInkSoft),
                        ),
                        volumeField(),
                        tempoField(),
                        resetTempoButton,
                      ],
                    ),
                  Padding(
                    padding: const EdgeInsets.only(top: 4, bottom: 4),
                    child: secondaryControls,
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  String _format(double seconds) {
    final s = seconds.round();
    return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
  }

  String _positionLabel(MireDoPlayerState state) {
    final parts = <String>[];
    if (state.measureIndex != null) {
      parts.add('Mesure ${state.measureIndex! + 1}');
    }
    if (state.unitNumber != null) parts.add('Unité ${state.unitNumber}');
    if (state.passNumber > 1) parts.add('Passage ${state.passNumber}');
    return parts.join(' · ');
  }
}

class _NumericSetting extends StatefulWidget {
  final String label;
  final double value;
  final double min;
  final double max;
  final ValueChanged<double> onChanged;

  const _NumericSetting({
    required this.label,
    required this.value,
    required this.min,
    required this.max,
    required this.onChanged,
  });

  @override
  State<_NumericSetting> createState() => _NumericSettingState();
}

class _NumericSettingState extends State<_NumericSetting> {
  late final TextEditingController _controller;
  late final FocusNode _focusNode;

  String _display(double value) => value.round().toString();

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: _display(widget.value));
    _focusNode = FocusNode();
  }

  @override
  void didUpdateWidget(covariant _NumericSetting oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_focusNode.hasFocus && oldWidget.value != widget.value) {
      _controller.text = _display(widget.value);
    }
  }

  void _commit(String text) {
    final parsed = double.tryParse(text.replaceAll(',', '.'));
    if (parsed == null) {
      _controller.text = _display(widget.value);
      return;
    }
    final value = parsed.clamp(widget.min, widget.max).toDouble();
    _controller.text = _display(value);
    widget.onChanged(value);
  }

  @override
  void dispose() {
    _controller.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SizedBox(
    width: 82,
    child: TextField(
      controller: _controller,
      focusNode: _focusNode,
      keyboardType: const TextInputType.numberWithOptions(decimal: false),
      textAlign: TextAlign.center,
      style: const TextStyle(fontSize: 12),
      decoration: InputDecoration(
        labelText: widget.label,
        labelStyle: const TextStyle(fontSize: 10, color: kInkSoft),
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
        border: const OutlineInputBorder(),
      ),
      onChanged: (text) {
        final value = double.tryParse(text);
        if (value != null) {
          widget.onChanged(value.clamp(widget.min, widget.max).toDouble());
        }
      },
      onSubmitted: _commit,
      onEditingComplete: () => _commit(_controller.text),
    ),
  );
}
