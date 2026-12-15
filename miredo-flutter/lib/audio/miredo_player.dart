// Lecteur audio MireDo — synthèse SoundFont .sf2 en temps réel.
//
// Chaîne : partition .mrd → buildTimeline → événements note on/off →
// SoundFontPlayer (soundfont_kit / flutter_soloud) → bus de mixage par voix.
//
// Un SoundFontPlayer par voix de portée : noteOff par clé ne coupe que la
// voix concernée, et chaque bus offre un volume/mute indépendant.
// La planification utilise l'horloge moteur SoLoud (getEngineTime) avec une
// fenêtre glissante de 180 ms toutes les 25 ms — pas de Future.delayed.
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter_soloud/flutter_soloud.dart';
import 'package:soundfont_kit/soundfont_kit.dart';

import '../mrd/model.dart';
import '../mrd/timeline.dart';

const String kSoundFontAsset = 'assets/soundfonts/miredo.sf2';

/// Instruments disponibles dans le SoundFont (banque GM 0).
class InstrumentPreset {
  final String id;
  final String name;
  final int program;
  const InstrumentPreset(this.id, this.name, this.program);
}

const List<InstrumentPreset> kAvailableInstruments = [
  InstrumentPreset('organ', 'Orgues', 16), // Organ 1
  InstrumentPreset('choir', 'Chœur', 52), // Choir Aahs
  InstrumentPreset('piano', 'Piano', 0), // Piano 1
  InstrumentPreset('strings', 'Cordes', 48), // String Ensemble 1
  InstrumentPreset('flute', 'Flûte', 73), // Flute
];

/// Preset par défaut : Orgues (banque GM 0, programme 16 « Organ 1 »).
const int kDefaultPresetBank = 0;
const int kDefaultPresetProgram = 16;

const Duration _schedulerInterval = Duration(milliseconds: 25);
const double _scheduleAheadSeconds = 0.18;
const double _minNoteSeconds = 0.012;
const Duration _playStartDelay = Duration(milliseconds: 80);
const Duration _releaseFade = Duration(milliseconds: 90);
const int _velocity = 95;

class VoiceChannel {
  final String voiceId;
  int index;
  late final SoundFontPlayer player;
  late final Bus bus;
  double _volume = 1.0;
  bool _muted = false;
  final List<({SoundFontVoice voice, Duration start, Duration end})> _scheduled = [];

  VoiceChannel({required this.voiceId, required this.index, required SoundFontFile soundFont, required Preset preset}) {
    player = SoundFontPlayer(soundFont: soundFont);
    bus = player.enableMixingBus(name: 'miredo-$voiceId');
    player.options = const SoundFontPlayerOptions(
      synthMode: SoundFontSynthMode.soloudVoices,
      useScheduledPlayback: true,
      cacheAudioSources: true,
    );
    // Préchargement des échantillons du preset utilisé.
    unawaited(player.preloadPreset(preset));
  }

  double get volume => _volume;
  bool get muted => _muted;

  void setVolume(double value) {
    _volume = value.clamp(0.0, 1.0);
    _applyBusVolume();
  }

  void setMuted(bool muted) {
    _muted = muted;
    _applyBusVolume();
  }

  void _applyBusVolume() {
    final handle = bus.soundHandle;
    if (handle != null && SoLoud.instance.isInitialized) {
      SoLoud.instance.setVolume(handle, _muted ? 0.0 : _volume);
    }
  }

  void track(SoundFontVoice voice, Duration start, Duration end) {
    _scheduled.add((voice: voice, start: start, end: end));
  }

  void pruneFinished(Duration now) {
    _scheduled.removeWhere((entry) => entry.end <= now);
  }

  /// Relâche toutes les notes schedulées/sonnant de cette voix.
  Future<void> silenceAll() async {
    final now = SoLoud.instance.isInitialized ? SoLoud.instance.getEngineTime() : Duration.zero;
    for (final entry in _scheduled) {
      for (final handle in entry.voice.handles) {
        if (!SoLoud.instance.getIsValidVoiceHandle(handle)) continue;
        try {
          if (entry.start > now) {
            // Note pas encore commencée : stop planifié maintenant l'annule.
            SoLoud.instance.stopScheduled(handle, now);
          } else {
            SoLoud.instance.fadeScheduled(
              handle,
              now,
              0.0,
              _releaseFade,
              thenStop: true,
            );
          }
        } catch (_) {
          try {
            SoLoud.instance.stop(handle);
          } catch (_) {}
        }
      }
    }
    _scheduled.clear();
    await player.allNotesOff(releaseDuration: _releaseFade);
  }

  Future<void> dispose() async {
    await player.dispose();
    try {
      bus.dispose();
    } catch (_) {}
  }
}

class MireDoPlayerState {
  final bool playing;
  final bool ended;
  final double beat;
  final double scoreBeat;
  final double progress;
  final double totalBeats;
  final int? measureIndex;
  final int? unitNumber;
  final double pass;
  final int passNumber;
  final bool hasReprise;
  final double bpm;
  final double volume;
  final Set<String> mutedVoices;
  final Map<String, double> voiceVolumes;
  final bool hasNotes;
  final String? error;

  const MireDoPlayerState({
    required this.playing,
    this.ended = false,
    required this.beat,
    required this.scoreBeat,
    required this.progress,
    required this.totalBeats,
    this.measureIndex,
    this.unitNumber,
    this.pass = 1,
    this.passNumber = 1,
    this.hasReprise = false,
    required this.bpm,
    required this.volume,
    required this.mutedVoices,
    this.voiceVolumes = const {},
    this.hasNotes = false,
    this.error,
  });
}

class MireDoPlayer extends ChangeNotifier {
  Partition? _partition;
  BuiltTimeline? _timeline;
  SoundFontFile? _soundFont;
  Preset? _preset;
  final Map<String, VoiceChannel> _channels = {};
  Timer? _scheduler;
  Timer? _uiTicker;
  bool _engineReady = false;
  bool _loading = false;
  int _playbackGeneration = 0;

  bool _playing = false;
  bool _ended = false;
  double _pausedBeat = 0;
  int _nextNoteIndex = 0;
  double _bpm = 0; // 0 = tempo de la partition
  double _volume = 0.7;
  final Set<String> _mutedVoices = {};
  final Map<String, double> _voiceVolumes = {};

  Duration _originEngine = Duration.zero;
  double _originScoreSeconds = 0;
  double _tempoScale = 1;

  String? _error;
  String _instrumentId = 'organ';

  bool get isPlaying => _playing;
  bool get isLoading => _loading;
  String? get error => _error;
  String get instrumentId => _instrumentId;

  // ---- Initialisation --------------------------------------------------------

  /// Initialise SoLoud et charge le SoundFont (à appeler après un geste
  /// utilisateur, exigence des navigateurs).
  Future<void> ensureEngine() async {
    if (_engineReady) return;
    if (_loading) return;
    _loading = true;
    try {
      if (!SoLoud.instance.isInitialized) {
        await SoLoud.instance.init();
      }
      _soundFont ??= await SoundFontFile.fromAsset(kSoundFontAsset);
      if (_soundFont == null) {
        throw Exception('Échec du chargement du SoundFont');
      }
      _preset ??= _pickPreset(_soundFont!);
      if (_preset == null) {
        throw Exception('Aucun preset trouvé dans le SoundFont');
      }
      _engineReady = true;
      SoLoud.instance.setGlobalVolume(_volume);
      _error = null;
    } catch (e) {
      _error = 'Moteur audio indisponible : $e';
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Preset _pickPreset(SoundFontFile sf, [String? instrumentId]) {
    final target = instrumentId ?? _instrumentId;
    final instrument = kAvailableInstruments.firstWhere(
      (i) => i.id == target,
      orElse: () => kAvailableInstruments.first,
    );
    for (final preset in sf.presets) {
      if (preset.bank == kDefaultPresetBank && preset.program == instrument.program) {
        return preset;
      }
    }
    // Repli : chercher par nom si le programme n'existe pas
    for (final preset in sf.presets) {
      if (preset.bank == kDefaultPresetBank && preset.name.toLowerCase().contains(instrument.name.toLowerCase())) {
        return preset;
      }
    }
    // Dernier repli : premier preset mélodique
    for (final preset in sf.presets) {
      if (preset.bank == kDefaultPresetBank && preset.program < 128) {
        return preset;
      }
    }
    return sf.presets.first;
  }

  /// Change l'instrument (preset SoundFont) utilisé pour la lecture.
  /// Nécessite de recharger le moteur si déjà initialisé.
  Future<void> setInstrument(String instrumentId) async {
    if (_instrumentId == instrumentId) return;
    _instrumentId = instrumentId;
    // Si le moteur est déjà prêt, recharger le preset
    if (_engineReady && _soundFont != null) {
      _preset = _pickPreset(_soundFont!, instrumentId);
      // Recharger les presets sur tous les canaux existants
      for (final channel in _channels.values) {
        channel.player.preloadPreset(_preset!);
      }
      notifyListeners();
    }
  }

  // ---- Canaux par voix --------------------------------------------------------

  Future<void> _ensureChannels(Partition partition) async {
    await ensureEngine();
    if (!_engineReady || _soundFont == null || _preset == null) return;
    var index = 0;
    for (final voice in partition.voices) {
      final existing = _channels[voice.id];
      if (existing != null) {
        existing.index = index;
        index++;
        continue;
      }
      final channel = VoiceChannel(
        voiceId: voice.id,
        index: index,
        soundFont: _soundFont!,
        preset: _preset!,
      );
      channel.setVolume(_voiceVolumes[voice.id] ?? 1.0);
      if (_mutedVoices.contains(voice.id)) channel.setMuted(true);
      _channels[voice.id] = channel;
      index++;
    }
  }

  VoiceChannel? _channelFor(String voiceId) => _channels[voiceId];

  // ---- Transport ---------------------------------------------------------------

  /// Charge une partition et prépare la lecture. N'initialise PAS le moteur
  /// audio : sur le Web, SoLoud exige un geste utilisateur — l'initialisation
  /// a lieu dans [play] (ou [ensureEngine] appelé depuis un geste).
  Future<void> loadPartition(Partition partition) async {
    _playbackGeneration++;
    _scheduler?.cancel();
    _scheduler = null;
    await _silenceAllChannels();
    _partition = partition;
    _bpm = 0;
    // Libère les canaux de voix absents de la nouvelle partition.
    final ids = partition.voices.map((v) => v.id).toSet();
    for (final entry in _channels.entries.toList()) {
      if (!ids.contains(entry.key)) {
        _channels.remove(entry.key);
        unawaited(entry.value.dispose());
      }
    }
    _pausedBeat = 0;
    _previewBeat = null;
    _playing = false;
    _ended = false;
    _timeline = buildTimeline(partition, repeatCount: _coupletCount(partition));
    _emitState();
  }

  int _coupletCount(Partition partition) {
    final ids = <String>{};
    for (final couplet in (partition.lyrics['couplets'] as List? ?? [])) {
      if (couplet is Map) ids.add('${couplet['id'] ?? '1'}');
    }
    return math.max(1, ids.length);
  }

  Future<bool> play() async {
    final partition = _partition;
    if (partition == null) return false;
    if (!_engineReady) await ensureEngine();
    if (!_engineReady) {
      _emitState();
      return false;
    }
    await _ensureChannels(partition);
    _timeline ??= buildTimeline(partition, repeatCount: _coupletCount(partition));
    final timeline = _timeline!;
    if (timeline.notes.isEmpty) {
      _emitState();
      return false;
    }
    if (_bpm <= 0) _bpm = timeline.initialTempo;
    _tempoScale = _bpm / timeline.initialTempo;
    if (_playing) return true;

    _playbackGeneration++;

    final resumeBeat = currentBeat();
    final originBeat = resumeBeat >= timeline.totalBeats - 1e-9 ? 0.0 : resumeBeat;
    _originScoreSeconds = timeline.secondsAtBeat(originBeat);
    _originEngine = SoLoud.instance.getEngineTime() + _playStartDelay;
    _nextNoteIndex = timeline.notes.indexWhere(
      (note) => note.startBeats + note.durationBeats > originBeat + 1e-9,
    );
    if (_nextNoteIndex < 0) _nextNoteIndex = timeline.notes.length;
    for (final channel in _channels.values) {
      channel._scheduled.clear();
    }
    _playing = true;
    _ended = false;
    _previewBeat = null;
    _scheduler?.cancel();
    _scheduler = Timer.periodic(_schedulerInterval, (_) => _schedulerTick());
    _uiTicker ??= Timer.periodic(const Duration(milliseconds: 100), (_) => _emitState());
    _schedulerTick();
    _emitState();
    return true;
  }

  Future<void> pause() async {
    if (!_playing) return;
    _playbackGeneration++;
    _pausedBeat = currentBeat();
    _playing = false;
    _scheduler?.cancel();
    _scheduler = null;
    await _silenceAllChannels();
    _emitState();
  }

  Future<void> stop() async {
    _playbackGeneration++;
    final wasPlaying = _playing;
    _pausedBeat = 0;
    _previewBeat = null;
    _playing = false;
    _scheduler?.cancel();
    _scheduler = null;
    if (wasPlaying || _channels.values.any((c) => c._scheduled.isNotEmpty)) {
      await _silenceAllChannels();
    }
    _emitState();
  }

  /// Pendant le glissement du curseur : met à jour la position affichée
  /// sans relancer la lecture (le seek réel a lieu dans [seekToBeat]).
  void previewSeek(double beat) {
    final timeline = _timeline;
    if (timeline == null) return;
    _previewBeat = beat.clamp(0.0, timeline.totalBeats);
    _emitState();
  }

  double? _previewBeat;

  /// Seek : arrêt puis reprise à la battue donnée (secondes de score).
  Future<void> seekToBeat(double beat) async {
    _previewBeat = null;
    final timeline = _timeline;
    if (timeline == null) return;
    final wasPlaying = _playing;
    if (wasPlaying) {
      await pause();
    } else {
      _pausedBeat = beat.clamp(0.0, timeline.totalBeats);
      _emitState();
      return;
    }
    _pausedBeat = beat.clamp(0.0, timeline.totalBeats);
    if (_pausedBeat >= timeline.totalBeats - 1e-9) _pausedBeat = 0;
    // Reprendre immédiatement à la nouvelle position.
    await play();
  }

  Future<void> _silenceAllChannels() async {
    for (final channel in _channels.values) {
      await channel.silenceAll();
    }
  }

  // ---- Planification -------------------------------------------------------------

  Duration _beatToEngine(double beat) {
    final timeline = _timeline;
    if (timeline == null) return Duration.zero;
    final scoreSeconds = timeline.secondsAtBeat(beat);
    final delta = (scoreSeconds - _originScoreSeconds) / _tempoScale;
    return _originEngine + Duration(microseconds: (delta * 1e6).round());
  }

  double get _engineNowSeconds {
    if (!SoLoud.instance.isInitialized) return 0;
    return SoLoud.instance.getEngineTime().inMicroseconds / 1e6;
  }

  Duration get _engineNow => Duration(microseconds: (_engineNowSeconds * 1e6).round());

  double currentBeat() {
    final timeline = _timeline;
    if (timeline == null) return 0;
    if (_playing) {
      final scoreSeconds =
          _originScoreSeconds + (_engineNowSeconds - _originEngine.inMicroseconds / 1e6) * _tempoScale;
      final beat = timeline.beatAtSeconds(scoreSeconds);
      return beat.clamp(0.0, timeline.totalBeats);
    }
    return _previewBeat ?? _pausedBeat;
  }

  int? _measureIndexAtScoreBeat(double scoreBeat) {
    final timeline = _timeline;
    if (timeline == null || timeline.measureStarts.isEmpty) return null;
    MeasureStart? found = timeline.measureStarts.first;
    for (final measure in timeline.measureStarts) {
      if (measure.startBeats <= scoreBeat + 1e-9) {
        found = measure;
      } else {
        break;
      }
    }
    return found?.index;
  }

  void _schedulerTick() {
    final timeline = _timeline;
    if (!_playing || timeline == null || !_engineReady) return;
    final now = _engineNow;
    for (final channel in _channels.values) {
      channel.pruneFinished(now);
    }
    final ahead = now + Duration(microseconds: (_scheduleAheadSeconds * 1e6).round());
    while (_nextNoteIndex < timeline.notes.length) {
      final note = timeline.notes[_nextNoteIndex];
      final startEngine = _beatToEngine(note.startBeats);
      if (startEngine >= ahead) break;
      final channel = _channelFor(note.voiceId);
      _nextNoteIndex++;
      if (channel == null || channel.muted) continue;
      _scheduleNote(note, channel, startEngine, now, _playbackGeneration);
    }
    if (_nextNoteIndex >= timeline.notes.length &&
        now >= _beatToEngine(timeline.totalBeats) + const Duration(milliseconds: 60)) {
      _finishPlayback();
    }
  }

  void _scheduleNote(
    TimelineNote note,
    VoiceChannel channel,
    Duration startEngine,
    Duration now,
    int generation,
  ) {
    final timeline = _timeline;
    if (timeline == null) return;
    final rawEnd = _beatToEngine(note.startBeats + note.durationBeats);
    final at = startEngine > now + const Duration(milliseconds: 5)
        ? startEngine
        : now + const Duration(milliseconds: 5);
    final durationMicros = rawEnd.inMicroseconds - at.inMicroseconds;
    if (durationMicros / 1e6 < _minNoteSeconds) return;
    final midi = note.midi.clamp(0, 127);
    // Log pour vérifier la correspondance note affichée / note jouée
    debugPrint('Note: ${note.label ?? note.midi} MIDI=$midi voice=${note.voiceId} '
        'measure=${note.measureIndex} unit=${note.unitIndex} '
        'start=${note.startBeats.toStringAsFixed(2)} dur=${note.durationBeats.toStringAsFixed(2)}');
    final voice = channel.player
        .noteOn(
          midi,
          preset: _preset,
          velocity: _velocity,
          atTime: at,
          duration: Duration(microseconds: durationMicros),
        )
        .then((v) {
      if (v.handles.isNotEmpty) {
        if (generation != _playbackGeneration || !_playing) {
          for (final handle in v.handles) {
            if (SoLoud.instance.getIsValidVoiceHandle(handle)) {
              SoLoud.instance.stopScheduled(handle, SoLoud.instance.getEngineTime());
            }
          }
        } else {
          channel.track(v, at, rawEnd);
        }
      }
      return v;
    }).catchError((Object e) {
      debugPrint('noteOn failed: $e');
      return SoundFontVoice(key: midi, velocity: _velocity, handles: const []);
    });
    unawaited(voice);
  }

  void _finishPlayback() {
    _playing = false;
    _pausedBeat = 0;
    _ended = true;
    _scheduler?.cancel();
    _scheduler = null;
    _emitState();
  }

  // ---- Réglages ------------------------------------------------------------------

  void setBpm(double value) {
    final timeline = _timeline;
    final next = value.round().clamp(30, 208).toDouble();
    if (next == _bpm) return;
    if (_playing && timeline != null) {
      final current = currentBeat();
      _pausedBeat = current;
      // Réaligne l'origine sur la position courante.
      _originScoreSeconds = timeline.secondsAtBeat(current);
      _originEngine = _engineNow;
    }
    _bpm = next;
    if (timeline != null) _tempoScale = _bpm / timeline.initialTempo;
    _emitState();
  }

  double get bpm => _bpm > 0 ? _bpm : (_timeline?.initialTempo ?? 80);

  void setVolume(double value) {
    _volume = value.clamp(0.0, 1.0);
    if (SoLoud.instance.isInitialized) {
      SoLoud.instance.setGlobalVolume(_volume);
    }
    _emitState();
  }

  /// Retour au tempo de la partition (équivalent bpm = null du JS).
  void resetBpm() {
    final timeline = _timeline;
    if (_playing && timeline != null) {
      final current = currentBeat();
      _pausedBeat = current;
      _originScoreSeconds = timeline.secondsAtBeat(current);
      _originEngine = _engineNow;
    }
    _bpm = 0;
    _tempoScale = 1;
    _emitState();
  }

  void setVoiceMuted(String voiceId, bool muted) {
    if (muted) {
      _mutedVoices.add(voiceId);
    } else {
      _mutedVoices.remove(voiceId);
    }
    _channels[voiceId]?.setMuted(muted);
    _emitState();
  }

  void setVoiceVolume(String voiceId, double volume) {
    _voiceVolumes[voiceId] = volume.clamp(0.0, 1.0);
    _channels[voiceId]?.setVolume(_voiceVolumes[voiceId]!);
    _emitState();
  }

  bool isVoiceMuted(String voiceId) => _mutedVoices.contains(voiceId);

  void reset() {
    _playbackGeneration++;
    _partition = null;
    _timeline = null;
    _pausedBeat = 0;
    _playing = false;
    _ended = false;
    _bpm = 0;
    _tempoScale = 1;
    _nextNoteIndex = 0;
    _mutedVoices.clear();
    _scheduler?.cancel();
    _scheduler = null;
    unawaited(_silenceAllChannels());
    _emitState();
  }

  // ---- État pour l'UI -------------------------------------------------------------

  MireDoPlayerState get state => _buildState(ended: _ended);

  void _emitState() {
    notifyListeners();
  }

  MireDoPlayerState _buildState({required bool ended}) {
    final timeline = _timeline;
    final beat = currentBeat();
    final scoreBeat = timeline?.scoreBeatAtPlaybackBeat(beat) ?? beat;
    final measureIndex = _measureIndexAtScoreBeat(scoreBeat);
    int? unitNumber;
    if (timeline != null && measureIndex != null) {
      final measure = timeline.measureStarts.where((m) => m.index == measureIndex).firstOrNull;
      if (measure != null && measure.unitBeats > 0) {
        unitNumber = measure.unitNumberOffset +
            ((scoreBeat - measure.startBeats) / measure.unitBeats).floor() +
            1;
        if (unitNumber > measure.unitCount) unitNumber = measure.unitCount;
      }
    }
    return MireDoPlayerState(
      playing: _playing,
      ended: ended,
      beat: beat,
      scoreBeat: scoreBeat,
      progress: timeline != null && timeline.totalBeats > 0
          ? (beat / timeline.totalBeats).clamp(0.0, 1.0)
          : 0,
      totalBeats: timeline?.totalBeats ?? 0,
      measureIndex: measureIndex,
      unitNumber: unitNumber,
      pass: timeline?.passAtPlaybackBeat(beat) ?? 1,
      passNumber: timeline?.passNumberAtPlaybackBeat(beat).round() ?? 1,
      hasReprise: timeline?.hasReprise ?? false,
      bpm: bpm,
      volume: _volume,
      mutedVoices: Set.of(_mutedVoices),
      voiceVolumes: Map.of(_voiceVolumes),
      hasNotes: (timeline?.notes.isNotEmpty ?? false),
      error: _error,
    );
  }

  /// Snapshot de la timeline pour le surlignage des notes en cours.
  BuiltTimeline? get timeline => _timeline;

  /// Notes actuellement jouées à la position donnée (pour highlight).
  List<TimelineNote> activeNotesAt(double beat) {
    final timeline = _timeline;
    if (timeline == null) return const [];
    return [
      for (final note in timeline.notes)
        if (note.startBeats <= beat + 1e-9 &&
            beat < note.startBeats + note.durationBeats &&
            !_mutedVoices.contains(note.voiceId))
          note,
    ];
  }

  /// Durée totale en secondes (pour la barre de progression).
  double get totalSeconds {
    final timeline = _timeline;
    if (timeline == null) return 0;
    return timeline.secondsAtBeat(timeline.totalBeats);
  }

  /// Positions actives rejouées : la partition est reconstruite à chaque
  /// lecture (comme le JS).
  void refreshTimeline() {
    final partition = _partition;
    if (partition == null) return;
    _timeline = buildTimeline(partition, repeatCount: _coupletCount(partition));
    _emitState();
  }

  @override
  Future<void> dispose() async {
    _playbackGeneration++;
    _scheduler?.cancel();
    _uiTicker?.cancel();
    await _silenceAllChannels();
    for (final channel in _channels.values) {
      await channel.dispose();
    }
    _channels.clear();
    if (SoLoud.instance.isInitialized) {
      try {
        SoLoud.instance.deinit();
      } catch (_) {}
    }
    _engineReady = false;
    super.dispose();
  }
}
