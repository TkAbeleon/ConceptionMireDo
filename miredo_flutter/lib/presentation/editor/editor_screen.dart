/// Éditeur MireDo Flutter — portage des écrans de `src/app.js`.
///
/// Fonctionnalités portées ici : ouverture/enregistrement `.mrd`, édition des
/// sources Tonic Sol-fa par voix (reconstruction du modèle via le parseur),
/// édition des paroles par cellule avec navigation clavier (Tab/←/→/↑/↓),
/// couplets et second passage, lecteur audio (N couplets = N lectures),
/// mise en sourdine des voix, visualiseur lecture seule.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:typed_data' show Uint8List;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show HardwareKeyboard, KeyDownEvent, KeyRepeatEvent, LogicalKeyboardKey;

import '../../data/mrd/mrd_codec.dart';
import '../../domain/model/partition.dart';
import '../../domain/notation/notation.dart';
import '../../domain/pitch/pitch.dart';
import '../../domain/timeline/timeline.dart';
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

  // Mode notes au clavier : les touches Sol-fa éditent l'unité sélectionnée.
  bool noteMode = false;
  late final FocusNode scoreFocus = FocusNode(onKeyEvent: _scoreKeyEvent);
  final GlobalKey scoreKey = GlobalKey();

  // Curseur de lecture (mesure/unité en cours de sonorité).
  int? cursorMeasure;
  int? cursorUnit;
  StreamSubscription<PlaybackStatus>? _playbackSub;
  int _lastScrolledMeasure = -1;

  // Indications de reprise invalides (issues de la chronologie).
  Set<String> repriseIssueIds = {};
  List<RepriseIssue> repriseIssues = [];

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
    _refreshRepriseIssues();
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
    _refreshRepriseIssues();
    setState(() {
      statusMessage = partition.diagnostics.isEmpty
          ? 'Reconstruction réussie.'
          : '${partition.diagnostics.length} diagnostic(s) : ${partition.diagnostics.first.message}';
    });
  }

  /// Recalcule les indications de reprise invalides (chronologie).
  void _refreshRepriseIssues() {
    try {
      final timeline = buildTimeline(partition);
      repriseIssues = timeline.repriseIssues;
      repriseIssueIds = {
        for (final issue in timeline.repriseIssues)
          if (issue.id != null) issue.id!,
      };
    } catch (_) {
      repriseIssues = [];
      repriseIssueIds = {};
    }
  }

  // ---- Sélection directe dans le rendu ----------------------------------

  /// Touche la partition : sélectionne l'unité (et la voix) sous le doigt.
  void _scoreTap(TapUpDetails details) {
    final renderObject = scoreKey.currentContext?.findRenderObject();
    if (renderObject is! RenderBox) return;
    final layout = ScoreLayout.of(
      partition,
      renderObject.size.width,
      const ScoreStyle(),
      16,
    );
    final hit = layout.hitTest(details.localPosition);
    if (hit == null) return;
    setState(() {
      selectedMeasure = hit.measureIndex;
      selectedUnit = hit.unitIndex;
      if (hit.voiceIndex >= 0 && hit.voiceIndex < partition.voices.length) {
        selectedVoiceId = partition.voices[hit.voiceIndex].id;
      }
      statusMessage =
          'Sélection : ${_selectionLabel()}';
    });
    if (noteMode) scoreFocus.requestFocus();
  }

  String _selectionLabel() {
    final voice = partition.voices.where((v) => v.id == selectedVoiceId).firstOrNull;
    return 'mesure ${selectedMeasure + 1}, unité ${selectedUnit + 1}, ${voice?.name ?? selectedVoiceId}';
  }

  // ---- Mode notes au clavier ---------------------------------------------

  KeyEventResult _scoreKeyEvent(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent && event is! KeyRepeatEvent) return KeyEventResult.ignored;
    final key = event.logicalKey;

    if (key == LogicalKeyboardKey.arrowRight) return _moveSelection(1);
    if (key == LogicalKeyboardKey.arrowLeft) return _moveSelection(-1);
    if (key == LogicalKeyboardKey.arrowDown) return _moveVoice(1);
    if (key == LogicalKeyboardKey.arrowUp) return _moveVoice(-1);

    if (!noteMode) return KeyEventResult.ignored;
    // Le caractère peut manquer selon la plateforme ou la disposition ; on
    // retombe sur la touche logique pour les symboles Sol-fa.
    final raw = event.character?.isEmpty == false
        ? event.character
        : _characterFromLogicalKey(key);
    if (raw == null) return KeyEventResult.ignored;
    final character = raw.toLowerCase();
    switch (character) {
      case 'd':
      case 'r':
      case 'm':
      case 'f':
      case 's':
      case 'l':
      case 't':
        return _editSelectedUnit((raw) => character);
      case 'i':
      case 'a':
      case 'e':
      case 'o':
        return _editSelectedUnit((raw) => _toggleVowel(raw, character));
      case '1':
      case '2':
      case '3':
        return _editSelectedUnit((raw) => _setOctave(raw, int.parse(character)));
      case '_':
        return _editSelectedUnit((raw) => _setOctave(raw, -1));
      case '-':
        return _editSelectedUnit(_toggleHold);
      case ' ':
      case '0':
        return _editSelectedUnit((raw) => '');
      case '[':
        return _editSelectedUnit(_toggleMelisma);
    }
    return KeyEventResult.ignored;
  }

  /// Caractère Sol-fa dérivé de la touche logique (secours quand
  /// `event.character` est absent).
  String? _characterFromLogicalKey(LogicalKeyboardKey key) {
    switch (key) {
      case LogicalKeyboardKey.keyD:
        return 'd';
      case LogicalKeyboardKey.keyR:
        return 'r';
      case LogicalKeyboardKey.keyM:
        return 'm';
      case LogicalKeyboardKey.keyF:
        return 'f';
      case LogicalKeyboardKey.keyS:
        return 's';
      case LogicalKeyboardKey.keyL:
        return 'l';
      case LogicalKeyboardKey.keyT:
        return 't';
      case LogicalKeyboardKey.keyI:
        return 'i';
      case LogicalKeyboardKey.keyA:
        return 'a';
      case LogicalKeyboardKey.keyE:
        return 'e';
      case LogicalKeyboardKey.keyO:
        return 'o';
      case LogicalKeyboardKey.digit1:
        return '1';
      case LogicalKeyboardKey.digit2:
        return '2';
      case LogicalKeyboardKey.digit3:
        return '3';
      case LogicalKeyboardKey.digit0:
        return '0';
      case LogicalKeyboardKey.minus:
        return '-';
      case LogicalKeyboardKey.underscore:
        return '_';
      case LogicalKeyboardKey.space:
        return ' ';
      case LogicalKeyboardKey.bracketLeft:
        return '[';
      case LogicalKeyboardKey.bracketRight:
        return ']';
    }
    return null;
  }

  KeyEventResult _moveSelection(int delta) {
    if (partition.measures.isEmpty) return KeyEventResult.handled;
    setState(() {
      var measureIndex = selectedMeasure.clamp(0, partition.measures.length - 1);
      var measure = partition.measures[measureIndex];
      var unit = selectedUnit + delta;
      if (unit < 0) {
        if (measureIndex > 0) {
          measureIndex--;
          measure = partition.measures[measureIndex];
          unit = measure.units.length - 1;
        } else {
          unit = 0;
        }
      } else if (measure.units.isNotEmpty && unit >= measure.units.length) {
        if (measureIndex + 1 < partition.measures.length) {
          measureIndex++;
          measure = partition.measures[measureIndex];
          unit = 0;
        } else {
          unit = measure.units.length - 1;
        }
      }
      selectedMeasure = measureIndex;
      selectedUnit = unit.clamp(0, measure.units.isEmpty ? 0 : measure.units.length - 1);
    });
    return KeyEventResult.handled;
  }

  KeyEventResult _moveVoice(int delta) {
    final index = partition.voices.indexWhere((v) => v.id == selectedVoiceId);
    if (index == -1) return KeyEventResult.handled;
    setState(() {
      selectedVoiceId =
          partition.voices[(index + delta).clamp(0, partition.voices.length - 1)].id;
    });
    return KeyEventResult.handled;
  }

  /// Applique une transformation à la source de l'unité sélectionnée pour la
  /// voix sélectionnée, puis reconstruit la partition (la source Sol-fa reste
  /// la vérité éditoriale, comme dans l'éditeur JS).
  KeyEventResult _editSelectedUnit(String Function(String raw) transform) {
    if (selectedMeasure >= partition.measures.length) return KeyEventResult.handled;
    final measure = partition.measures[selectedMeasure];
    if (selectedUnit >= measure.units.length) return KeyEventResult.handled;
    final source = partition.sourceByVoice[selectedVoiceId] ?? '';
    final parsed = parseVoiceNotation(source, selectedVoiceId);
    final raw = parsed.measures
            .elementAtOrNull(selectedMeasure)
            ?.units
            .elementAtOrNull(selectedUnit)
            ?.raw ??
        '';
    partition.sourceByVoice[selectedVoiceId] =
        replaceUnitSource(source, selectedMeasure, selectedUnit, transform(raw));
    rebuildPartitionFromNotation(partition);
    _syncControllers();
    setState(() {
      statusMessage = 'Édité : « ${transform(raw)} » à ${_selectionLabel()}'
          '${partition.diagnostics.isNotEmpty ? ' — ${partition.diagnostics.length} diagnostic(s)' : ''}';
    });
    return KeyEventResult.handled;
  }

  /// Bascule la voyelle d'altération sur la note courante (`d` → `di` → `d`).
  String _toggleVowel(String raw, String vowel) {
    final match = RegExp(r'^([drmfslt])(?:i|a|e|o)?').firstMatch(raw);
    if (match == null) return raw;
    final base = match.group(1)!;
    final rest = raw.substring(match.end);
    final current = raw.substring(base.length, match.end);
    return current == vowel ? '$base$rest' : '$base$vowel$rest';
  }

  /// Fixe l'octave de la note courante : `d` → `d1` (haut) / `d_1` (bas).
  String _setOctave(String raw, int octave) {
    final match = RegExp(r'^([drmfslt](?:i|a|e|o)?)((?:'+_octaveSuffix+r')*)').firstMatch(raw);
    if (match == null) return raw;
    final note = match.group(1)!;
    if (octave > 0) return '$note$octave';
    final down = -octave;
    return '${note}_$down';
  }

  static const String _octaveSuffix = r"'+|_?\d+";

  /// Bascule la prolongation (`-`) en fin d'unité.
  String _toggleHold(String raw) =>
      raw.endsWith('-') ? raw.substring(0, raw.length - 1) : '$raw-';

  /// Bascule le mélisme (`[ ]`) autour de l'unité.
  String _toggleMelisma(String raw) {
    if (raw.startsWith('[') && raw.endsWith(']')) {
      return raw.substring(1, raw.length - 1);
    }
    return '[$raw]';
  }

  // ---- Lecture synchronisée ----------------------------------------------

  Future<void> _startPlayback() async {
    audio.setCoupletCount(coupletCount);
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
    await audio.play(partition);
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

  /// Fait défiler le rendu pour garder le curseur visible.
  void _scrollToMeasure(int measureIndex) {
    final renderObject = scoreKey.currentContext?.findRenderObject();
    if (renderObject is! RenderBox || !scoreScroll.hasClients) return;
    final layout = ScoreLayout.of(partition, renderObject.size.width, const ScoreStyle(), 16);
    final top = layout.systemTopOfMeasure(measureIndex);
    if (top == null) return;
    final target = (top - 120).clamp(0.0, scoreScroll.position.maxScrollExtent);
    scoreScroll.animateTo(
      target,
      duration: const Duration(milliseconds: 250),
      curve: Curves.easeOut,
    );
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
          // Barre d'outils du rendu : mode notes clavier + sélection.
          _buildScoreToolbar(),
          Expanded(
            flex: 5,
            child: Focus(
              focusNode: scoreFocus,
              child: InteractiveViewer(
                maxScale: 3,
                child: SingleChildScrollView(
                  controller: scoreScroll,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTapUp: _scoreTap,
                    child: SizedBox(
                      key: scoreKey,
                      width: 900,
                      height: estimateScoreHeight(partition, 900, style, 16),
                      child: CustomPaint(
                        painter: ScorePainter(
                          partition: partition,
                          style: style,
                          selectedCouplet: selectedCouplet,
                          selectedPass: selectedPass,
                          highlightVoiceId: noteMode ? selectedVoiceId : null,
                          highlightMeasure: selectedMeasure,
                          highlightUnit: selectedUnit,
                          cursorMeasure: cursorMeasure,
                          cursorUnit: cursorUnit,
                          repriseIssueIds: repriseIssueIds,
                        ),
                      ),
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
              length: 4,
              child: Column(
                children: [
                  const TabBar(isScrollable: true, tabs: [
                    Tab(text: 'Sources Sol-fa'),
                    Tab(text: 'Paroles'),
                    Tab(text: 'Reprises'),
                    Tab(text: 'Infos'),
                  ]),
                  Expanded(
                    child: TabBarView(children: [
                      _buildSourcesTab(),
                      _buildLyricsTab(),
                      _buildReprisesTab(),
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

  /// Barre d'outils au-dessus du rendu : mode notes clavier, sélection.
  Widget _buildScoreToolbar() {
    final voice = partition.voices.where((v) => v.id == selectedVoiceId).firstOrNull;
    return Material(
      color: Theme.of(context).colorScheme.surfaceContainerLow,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        child: Wrap(
          spacing: 8,
          runSpacing: 2,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            FilterChip(
              label: Text(noteMode ? 'Clavier Sol-fa actif' : 'Clavier Sol-fa'),
              selected: noteMode,
              onSelected: (value) {
                setState(() => noteMode = value);
                if (value) scoreFocus.requestFocus();
              },
            ),
            if (noteMode)
              const Text(
                'd r m f s l t · i/a altérations · 1-3/_ octaves · - prolongation · espace silence · [ ] mélisme',
                style: TextStyle(fontSize: 11),
              )
            else
              Text(
                'Sélection : ${_selectionLabel()}',
                style: const TextStyle(fontSize: 11),
              ),
            if (noteMode)
              Text('· ${voice?.name ?? selectedVoiceId} : ${_selectionLabel()}',
                  style: const TextStyle(fontSize: 11)),
          ],
        ),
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
              onPressed: _startPlayback),
          IconButton(icon: const Icon(Icons.pause), tooltip: 'Pause', onPressed: () => audio.pause()),
          IconButton(icon: const Icon(Icons.stop), tooltip: 'Arrêter', onPressed: _stopPlayback),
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

  /// Onglet Reprises : D.C., S_x et D.S._x (ancres exactes, validation).
  Widget _buildReprisesTab() {
    final reprises = listReprises(partition);
    final measure = partition.measures[selectedMeasure.clamp(0, partition.measures.length - 1)];
    final anchorPositions = repriseAnchorPositions(partition, measure.id ?? '', selectedUnit);
    String newType = 'daCapo';
    int newNumber = 1;
    String newPosition = anchorPositions.isNotEmpty ? anchorPositions.first : '0/1';

    String typeLabel(String? type) =>
        type == 'daCapo' ? 'D.C.' : type == 'segno' ? 'Segno' : 'D.S.';

    return StatefulBuilder(
      builder: (context, setLocal) => ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Text(
            'Indications de reprise MireDo : D.C. unique, Segno numéroté, Dal Segno lié à son Segno. '
            'L\'ancre est la position exacte (frontière après l\'événement rythmique).',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 8),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Ajouter à la sélection (${_selectionLabel()})',
                      style: Theme.of(context).textTheme.titleSmall),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 10,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      DropdownButton<String>(
                        value: newType,
                        items: const [
                          DropdownMenuItem(value: 'daCapo', child: Text('D.C.')),
                          DropdownMenuItem(value: 'segno', child: Text('Segno (S_x)')),
                          DropdownMenuItem(value: 'dalSegno', child: Text('Dal Segno (D.S._x)')),
                        ],
                        onChanged: (value) => setLocal(() => newType = value ?? 'daCapo'),
                      ),
                      if (newType != 'daCapo')
                        SizedBox(
                          width: 110,
                          child: TextFormField(
                            initialValue: '1',
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(
                              labelText: 'Numéro', border: OutlineInputBorder(), isDense: true,
                            ),
                            onChanged: (value) =>
                                setLocal(() => newNumber = int.tryParse(value) ?? 1),
                          ),
                        ),
                      DropdownButton<String>(
                        value: newPosition,
                        items: [
                          for (final position in anchorPositions)
                            DropdownMenuItem(value: position, child: Text(position)),
                        ],
                        onChanged: (value) => setLocal(() => newPosition = value ?? newPosition),
                      ),
                      FilledButton.tonal(
                        onPressed: anchorPositions.isEmpty
                            ? null
                            : () {
                                final result = addReprise(partition, {
                                  'type': newType,
                                  'measureId': measure.id,
                                  'unitIndex': selectedUnit,
                                  'position': newPosition,
                                  'number': newNumber,
                                });
                                setState(() {
                                  _refreshRepriseIssues();
                                  statusMessage = result.ok
                                      ? '${typeLabel(newType)} ajouté (${result.id}).'
                                      : 'Ajout refusé : ${result.error}';
                                });
                              },
                        child: const Text('Ajouter'),
                      ),
                    ],
                  ),
                  if (anchorPositions.isEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(
                        'Aucune ancre valide sur cette unité (un silence final ne porte pas de reprise).',
                        style: TextStyle(color: Colors.orange.shade800, fontSize: 12),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          for (final reprise in reprises)
            Card(
              child: ListTile(
                dense: true,
                leading: Icon(
                  repriseIssueIds.contains(reprise['id'])
                      ? Icons.warning_amber_rounded
                      : Icons.replay_rounded,
                  color: repriseIssueIds.contains(reprise['id']) ? Colors.red.shade700 : null,
                ),
                title: Text(
                  reprise['type'] == 'daCapo'
                      ? 'D.C.'
                      : reprise['type'] == 'segno'
                          ? 'S_${reprise['number']}'
                          : 'D.S._${reprise['number']}',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                subtitle: Text(
                  'Mesure ${_measureNumberOf(reprise['measureId'])}, unité ${(reprise['unitIndex'] as num? ?? 0) + 1}, position ${reprise['position'] ?? '0/1'}'
                  '${repriseIssueIds.contains(reprise['id']) ? ' — indication invalide' : ''}',
                  style: TextStyle(fontSize: 12, color: repriseIssueIds.contains(reprise['id']) ? Colors.red.shade700 : null),
                ),
                trailing: IconButton(
                  tooltip: 'Supprimer',
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () {
                    setState(() {
                      removeReprise(partition, reprise['id'] as String);
                      _refreshRepriseIssues();
                    });
                  },
                ),
              ),
            ),
          if (repriseIssues.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('Problèmes détectés par la chronologie :',
                style: Theme.of(context).textTheme.titleSmall),
            for (final issue in repriseIssues)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Text('• ${issue.message}',
                    style: TextStyle(color: Colors.red.shade700, fontSize: 12)),
              ),
          ],
        ],
      ),
    );
  }

  int _measureNumberOf(String? measureId) {
    final index = partition.measures.indexWhere((m) => m.id == measureId);
    return index == -1 ? 0 : index + 1;
  }

  @override
  void dispose() {
    _playbackSub?.cancel();
    scoreFocus.dispose();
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
