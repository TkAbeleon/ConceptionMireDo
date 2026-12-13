/// Service audio MireDo : interface commune et adaptateur multiplateforme.
///
/// Le moteur musical (chronologie, synthèse PCM) est indépendant de
/// l'interface ; l'adaptateur de lecture s'appuie sur `audioplayers`,
/// disponible sur Android, iOS, macOS, Windows, Linux et Web. Le rendu WAV
/// de la partition (N couplets = N lectures complètes) est mis en cache
/// tant que la partition et les réglages ne changent pas.
library;

import 'dart:async';
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';

import '../../domain/model/partition.dart';
import 'wav_generator.dart';

enum PlaybackState { stopped, playing, paused }

/// État exposé à l'interface : position, durée, état, position musicale.
class PlaybackStatus {
  final PlaybackState state;
  final Duration position;
  final Duration duration;
  final bool playing;

  /// Mesure/unité en cours de sonorité (synchronisation du rendu), en
  /// traversant reprises et couplets ; null si rien ne sonne.
  final int? cursorMeasure;
  final int? cursorUnit;
  const PlaybackStatus({
    required this.state,
    required this.position,
    required this.duration,
    required this.playing,
    this.cursorMeasure,
    this.cursorUnit,
  });
}

class MireDoAudioService {
  final AudioPlayer _player = AudioPlayer();
  PlaybackState _state = PlaybackState.stopped;
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;
  double _volume = 0.7;
  final Set<String> _mutedVoices = {};
  int _coupletCount = 1;
  Partition? _cachedPartition;
  Uint8List? _cachedWav;
  List<WavCue> _cues = const [];
  StreamSubscription? _positionSub;
  StreamSubscription? _durationSub;
  final _statusController = StreamController<PlaybackStatus>.broadcast();

  /// Flux d'état pour l'interface (position, durée, état, curseur musical).
  Stream<PlaybackStatus> get statusStream => _statusController.stream;

  PlaybackStatus get status {
    final cue = _cueAt(_position);
    return PlaybackStatus(
      state: _state,
      position: _position,
      duration: _duration,
      playing: _state == PlaybackState.playing,
      cursorMeasure: cue?.measureIndex,
      cursorUnit: cue?.unitIndex,
    );
  }

  /// Dernier point de repère avant `position` (recherche binaire).
  WavCue? _cueAt(Duration position) {
    if (_cues.isEmpty) return null;
    final seconds = position.inMicroseconds / 1e6;
    var low = 0;
    var high = _cues.length - 1;
    if (seconds < _cues[0].seconds) return _cues[0];
    while (low < high) {
      final mid = (low + high + 1) ~/ 2;
      if (_cues[mid].seconds <= seconds) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    return _cues[low];
  }

  MireDoAudioService() {
    _positionSub = _player.onPositionChanged.listen((position) {
      _position = position;
      _statusController.add(status);
    });
    _durationSub = _player.onDurationChanged.listen((duration) {
      _duration = duration;
      _statusController.add(status);
    });
    _player.onPlayerComplete.listen((_) {
      _state = PlaybackState.stopped;
      _statusController.add(status);
    });
  }

  double get volume => _volume;
  Set<String> get mutedVoices => Set.unmodifiable(_mutedVoices);
  int get coupletCount => _coupletCount;

  void setVolume(double volume) {
    _volume = volume.clamp(0.0, 1.0);
    _player.setVolume(_volume);
    _statusController.add(status);
  }

  /// Vitesse de lecture (0,25 à 2,5) : ajuste le tempo sans recalculer le
  /// rendu, à la manière du réglage d'interprétation du lecteur JS.
  Future<void> setTempoScale(double scale) =>
      _player.setPlaybackRate(scale.clamp(0.25, 2.5).toDouble());

  void setCoupletCount(int count) {
    final next = count < 1 ? 1 : count;
    if (next != _coupletCount) {
      _coupletCount = next;
      _invalidate();
    }
  }

  void toggleMutedVoice(String voiceId) {
    if (!_mutedVoices.add(voiceId)) {
      _mutedVoices.remove(voiceId);
    }
    _invalidate();
  }

  void _invalidate() {
    if (_state == PlaybackState.playing) {
      stop();
    }
    _cachedWav = null;
    _cachedPartition = null;
    _cues = const [];
    _statusController.add(status);
  }

  /// Prépare le rendu PCM de la partition (N couplets) et le met en cache.
  Future<void> _prepare(Partition partition) async {
    if (_cachedWav != null && identical(_cachedPartition, partition)) return;
    final render = renderPartitionToWav(
      partition,
      WavRenderOptions(
        volume: _volume,
        mutedVoices: _mutedVoices,
        coupletCount: _coupletCount,
      ),
    );
    _cachedWav = Uint8List.fromList(render.wavBytes());
    _cues = render.cues;
    _cachedPartition = partition;
    await _player.setReleaseMode(ReleaseMode.stop);
    await _player.setSourceBytes(_cachedWav!);
  }

  /// Lecture depuis le début (ou reprise après pause).
  Future<void> play(Partition partition) async {
    if (_state == PlaybackState.paused) {
      await _player.resume();
      _state = PlaybackState.playing;
      _statusController.add(status);
      return;
    }
    await _prepare(partition);
    await _player.resume();
    _state = PlaybackState.playing;
    _statusController.add(status);
  }

  Future<void> pause() async {
    if (_state == PlaybackState.playing) {
      await _player.pause();
      _state = PlaybackState.paused;
      _statusController.add(status);
    }
  }

  Future<void> stop() async {
    await _player.stop();
    _state = PlaybackState.stopped;
    _position = Duration.zero;
    _statusController.add(status);
  }

  Future<void> seek(Duration position) => _player.seek(position);

  void dispose() {
    _positionSub?.cancel();
    _durationSub?.cancel();
    _statusController.close();
    _player.dispose();
  }
}
