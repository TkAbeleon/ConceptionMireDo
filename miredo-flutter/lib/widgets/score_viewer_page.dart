// Page de visualisation et de lecture d'une partition MireDo (.mrd).
//
// Lecture seule : ouverture de fichier, affichage de la partition Tonic
// Sol-fa, écoute via SoundFont .sf2 temps réel, contrôles de transport,
// tempo, volume et voix.
import 'dart:convert';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../audio/miredo_player.dart';
import '../mrd/model.dart';
import '../mrd/notation.dart';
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

  List<int> get _coupletIds {
    final ids = <int>{};
    for (final couplet in (_partition?.lyrics['couplets'] as List? ?? [])) {
      if (couplet is Map) {
        final id = (couplet['id'] as num?)?.toInt() ?? int.tryParse('${couplet['id']}');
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
        title: Text(partition == null
            ? 'MireDo — Lecteur de partitions'
            : (partition.title.isNotEmpty ? partition.title : _fileName)),
        actions: [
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
                TextButton(onPressed: () => setState(() => _loadError = null), child: const Text('OK')),
              ],
            ),
          if (_player.error != null)
            MaterialBanner(
              content: Text(_player.error!),
              actions: [
                TextButton(onPressed: _player.reset, child: const Text('Réessayer')),
              ],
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
          if (partition != null) _TransportBar(player: _player),
          if (partition != null) _SettingsPanel(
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
  const _TransportBar({required this.player});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: player,
      builder: (context, _) {
        final state = player.state;
        final totalSeconds = player.totalSeconds;
        return Material(
          color: kCard,
          elevation: 8,
          child: SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      IconButton.filledTonal(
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
                      ),
                      IconButton(
                        tooltip: 'Arrêter',
                        icon: const Icon(Icons.stop),
                        onPressed: state.hasNotes ? () => player.stop() : null,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        _positionLabel(state),
                        style: const TextStyle(fontSize: 12, color: kInkSoft),
                      ),
                      Expanded(
                        child: Slider(
                          value: state.progress.clamp(0.0, 1.0),
                          onChanged: state.hasNotes && totalSeconds > 0
                              ? (v) => player.previewSeek(v * state.totalBeats)
                              : null,
                          onChangeEnd: state.hasNotes && totalSeconds > 0
                              ? (v) => player.seekToBeat(v * state.totalBeats)
                              : null,
                        ),
                      ),
                      Text(
                        _format(totalSeconds),
                        style: const TextStyle(fontSize: 12, color: kInkSoft),
                      ),
                    ],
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

// ---- Panneau de réglages ----------------------------------------------------------

class _SettingsPanel extends StatelessWidget {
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

  const _SettingsPanel({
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
        return Material(
          color: kCard,
          child: SafeArea(
            top: false,
            child: ExpansionTile(
              initiallyExpanded: true,
              tilePadding: const EdgeInsets.symmetric(horizontal: 16),
              title: const Text('Réglages de lecture', style: TextStyle(fontSize: 14)),
              childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              children: [
                // Tempo.
                Row(
                  children: [
                    const Icon(Icons.speed, size: 18, color: kInkSoft),
                    const SizedBox(width: 8),
                    const Text('Tempo', style: TextStyle(fontSize: 13)),
                    Expanded(
                      child: Slider(
                        value: state.bpm.clamp(30, 208),
                        min: 30,
                        max: 208,
                        divisions: 178,
                        label: '${state.bpm.round()}',
                        onChanged: (v) => player.setBpm(v),
                      ),
                    ),
                    SizedBox(
                      width: 44,
                      child: Text('${state.bpm.round()}',
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: 13)),
                    ),
                    IconButton(
                      tooltip: 'Tempo de la partition',
                      icon: const Icon(Icons.restart_alt, size: 18),
                      onPressed: player.resetBpm,
                    ),
                  ],
                ),
                // Volume global.
                Row(
                  children: [
                    const Icon(Icons.volume_up, size: 18, color: kInkSoft),
                    const SizedBox(width: 8),
                    const Text('Volume', style: TextStyle(fontSize: 13)),
                    Expanded(
                      child: Slider(
                        value: state.volume,
                        onChanged: player.setVolume,
                      ),
                    ),
                  ],
                ),
                // Instrument.
                Row(
                  children: [
                    const Icon(Icons.piano, size: 18, color: kInkSoft),
                    const SizedBox(width: 8),
                    const Text('Instrument', style: TextStyle(fontSize: 13)),
                    const SizedBox(width: 8),
                    DropdownButton<String>(
                      value: player.instrumentId,
                      isDense: true,
                      underline: const SizedBox.shrink(),
                      items: [
                        for (final inst in kAvailableInstruments)
                          DropdownMenuItem(
                            value: inst.id,
                            child: Text(inst.name, style: const TextStyle(fontSize: 13)),
                          ),
                      ],
                      onChanged: (v) {
                        if (v != null) player.setInstrument(v);
                      },
                    ),
                  ],
                ),
                // Taille des notes.
                Row(
                  children: [
                    const Icon(Icons.text_fields, size: 18, color: kInkSoft),
                    const SizedBox(width: 8),
                    const Text('Notes', style: TextStyle(fontSize: 13)),
                    Expanded(
                      child: Slider(
                        value: noteSize,
                        min: 10,
                        max: 36,
                        divisions: 26,
                        label: '${noteSize.round()}',
                        onChanged: onNoteSizeChanged,
                      ),
                    ),
                    SizedBox(
                      width: 40,
                      child: Text('${noteSize.round()}',
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: 13)),
                    ),
                  ],
                ),
                // Taille des paroles.
                Row(
                  children: [
                    const Icon(Icons.music_note, size: 18, color: kInkSoft),
                    const SizedBox(width: 8),
                    const Text('Paroles', style: TextStyle(fontSize: 13)),
                    Expanded(
                      child: Slider(
                        value: lyricSize,
                        min: 8,
                        max: 30,
                        divisions: 22,
                        label: '${lyricSize.round()}',
                        onChanged: onLyricSizeChanged,
                      ),
                    ),
                    SizedBox(
                      width: 40,
                      child: Text('${lyricSize.round()}',
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: 13)),
                    ),
                  ],
                ),
                // Voix : muet uniquement.
                const Divider(height: 16),
                for (final voice in partition.voices)
                  _VoiceRow(
                    voice: voice,
                    player: player,
                    state: state,
                  ),
                const Divider(height: 16),
                // Couplet + passage de paroles.
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    const Text('Couplet', style: TextStyle(fontSize: 13)),
                    ChoiceChip(
                      label: const Text('Tous'),
                      selected: selectedCouplet == null,
                      onSelected: (_) => onSelectCouplet(null),
                    ),
                    for (final id in coupletIds)
                      ChoiceChip(
                        label: Text('$id'),
                        selected: selectedCouplet == id,
                        onSelected: (_) => onSelectCouplet(id),
                      ),
                    if (hasSecondPass) ...[
                      const SizedBox(width: 8),
                      const Text('Paroles', style: TextStyle(fontSize: 13)),
                      ChoiceChip(
                        label: const Text('1ʳᵉ'),
                        selected: lyricPass == 1,
                        onSelected: (_) => onSelectPass(1),
                      ),
                      ChoiceChip(
                        label: const Text('2ᵉ'),
                        selected: lyricPass == 2,
                        onSelected: (_) => onSelectPass(2),
                      ),
                    ],
                    const SizedBox(width: 8),
                    FilterChip(
                      label: const Text('Noms des voix'),
                      selected: showNames,
                      onSelected: (_) => onToggleNames(),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _VoiceRow extends StatelessWidget {
  final MrdVoice voice;
  final MireDoPlayer player;
  final MireDoPlayerState state;
  const _VoiceRow({required this.voice, required this.player, required this.state});

  @override
  Widget build(BuildContext context) {
    final muted = state.mutedVoices.contains(voice.id);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          SizedBox(
            width: 120,
            child: Text(
              voice.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 13,
                color: muted ? kInkSoft : kInk,
                decoration: muted ? TextDecoration.lineThrough : null,
              ),
            ),
          ),
          IconButton(
            tooltip: muted ? 'Réactiver la voix' : 'Couper la voix',
            icon: Icon(muted ? Icons.volume_off : Icons.volume_up,
                size: 18, color: muted ? kInkSoft : kAccent),
            onPressed: () => player.setVoiceMuted(voice.id, !muted),
          ),
        ],
      ),
    );
  }
}
