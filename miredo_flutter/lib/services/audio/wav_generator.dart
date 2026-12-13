/// Génération audio PCM/WAV depuis la chronologie MireDo — portage du
/// moteur de `services/player.js`.
///
/// Le lecteur JavaScript programme des oscillateurs (triangle, sine, square,
/// sawtooth selon le rang de voix) avec enveloppe courte. Ici la même
/// synthèse est rendue hors ligne en PCM 16 bits, puis lue par un lecteur
/// multiplateforme (Android, iOS, macOS, Windows, Linux, Web).
/// La partition entière est rendue pour N couplets (règle MireDo : N couplets
/// = N lectures complètes).
library;

import 'dart:io' show File;

import 'dart:math' as math;

import '../../domain/model/partition.dart';
import '../../domain/pitch/pitch.dart';
import '../../domain/timeline/timeline.dart';

class WavRenderOptions {
  final int sampleRate;
  final double volume;
  final Set<String> mutedVoices;
  final int coupletCount;
  final bool collectCues;
  const WavRenderOptions({
    this.sampleRate = 22050,
    this.volume = 0.7,
    this.mutedVoices = const {},
    this.coupletCount = 1,
    this.collectCues = true,
  });
}

/// Point de repère de lecture : à cet instant du rendu, la mesure/unité
/// indiquée est en train de sonner. Sert à synchroniser le rendu de la
/// partition (curseur) avec la position audio, y compris à travers les
/// reprises et les couplets.
class WavCue {
  final double seconds;
  final int measureIndex;
  final int unitIndex;
  final int passNumber;
  final int coupletPass;
  const WavCue(
      this.seconds, this.measureIndex, this.unitIndex, this.passNumber, this.coupletPass);
}

/// Timbres par rang de voix, alignés sur `VOICE_TIMBRES` du lecteur JS.
enum Timbre { triangle, sine, square, sawtooth }

Timbre _timbreForRank(int rank) {
  switch (rank % 4) {
    case 0:
      return Timbre.triangle;
    case 1:
      return Timbre.sine;
    case 2:
      return Timbre.square;
    default:
      return Timbre.sawtooth;
  }
}

double _gainForRank(int rank) {
  const gains = [0.16, 0.18, 0.10, 0.09];
  return gains[rank % 4];
}

double _oscillator(Timbre timbre, double phase) {
  switch (timbre) {
    case Timbre.sine:
      return math.sin(phase * 2 * math.pi);
    case Timbre.triangle:
      final t = phase % 1.0;
      return t < 0.25
          ? 4 * t
          : t < 0.75
              ? 2 - 4 * t
              : 4 * t - 4;
    case Timbre.square:
      return (phase % 1.0) < 0.5 ? 0.6 : -0.6;
    case Timbre.sawtooth:
      return 2 * ((phase % 1.0)) - 1;
  }
}

class WavRenderResult {
  final List<int> samples; // PCM 16 bits
  final int sampleRate;
  final double totalSeconds;
  final List<WavCue> cues;
  const WavRenderResult(this.samples, this.sampleRate, this.totalSeconds, [this.cues = const []]);

  /// Enveloppe du fichier WAV (canal mono, 16 bits).
  List<int> wavBytes() {
    final dataLength = samples.length * 2;
    final bytes = <int>[];
    void ascii(String s) => bytes.addAll(s.codeUnits);
    void u32(int v) => bytes.addAll([v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >> 24) & 0xFF]);
    void u16(int v) => bytes.addAll([v & 0xFF, (v >> 8) & 0xFF]);
    ascii('RIFF');
    u32(36 + dataLength);
    ascii('WAVE');
    ascii('fmt ');
    u32(16);
    u16(1); // PCM
    u16(1); // mono
    u32(sampleRate);
    u32(sampleRate * 2);
    u16(2);
    u16(16);
    ascii('data');
    u32(dataLength);
    for (final sample in samples) {
      u16(sample & 0xFFFF);
    }
    return bytes;
  }

  Future<String> writeToFile(String path) async {
    final file = File(path);
    await file.writeAsBytes(wavBytes());
    return path;
  }
}

/// Rend la partition complète en PCM.
WavRenderResult renderPartitionToWav(Partition partition, WavRenderOptions options) {
  final timeline = buildTimeline(partition, repeatCount: options.coupletCount);
  final sampleRate = options.sampleRate;
  final totalSeconds = timeline.secondsAtBeat(timeline.totalBeats);
  final totalSamples = (totalSeconds * sampleRate).ceil() + sampleRate ~/ 4;
  final mix = List<double>.filled(totalSamples, 0.0);
  final cues = <WavCue>[];
  final attack = 0.024;
  final release = 0.055;
  final minDuration = 0.012;

  final rankByVoice = <String, int>{};
  for (var i = 0; i < partition.voices.length; i++) {
    rankByVoice[partition.voices[i].id] = i;
  }

  for (final note in timeline.notes) {
    if (options.mutedVoices.contains(note.voiceId)) continue;
    if (options.collectCues) {
      cues.add(WavCue(
        timeline.secondsAtBeat(note.startBeats),
        note.measureIndex,
        note.unitIndex,
        note.passNumber,
        note.coupletPass,
      ));
    }
    final rank = rankByVoice[note.voiceId] ?? 0;
    final timbre = _timbreForRank(rank);
    final gain = _gainForRank(rank);
    final frequency = midiToFrequency(note.midi);
    final startSeconds = timeline.secondsAtBeat(note.startBeats);
    final duration = math.max(minDuration, timeline.secondsAtBeat(note.startBeats + note.durationBeats) - startSeconds);
    final startSample = (startSeconds * sampleRate).round();
    final durationSamples = (duration * sampleRate).round();
    final phaseStep = frequency / sampleRate;
    for (var i = 0; i < durationSamples; i++) {
      final index = startSample + i;
      if (index >= totalSamples) break;
      final t = i / sampleRate;
      // Enveloppe : attaque rapide, sustain, release exponentiel court.
      var envelope = 1.0;
      if (t < attack) {
        envelope = t / attack;
      } else if (t > duration - release) {
        envelope = math.max(0.0, (duration - t) / release);
      }
      final phase = phaseStep * i;
      mix[index] += _oscillator(timbre, phase) * gain * envelope;
    }
  }

  final samples = List<int>.generate(totalSamples, (i) {
    final value = (mix[i] * options.volume * 32767).round();
    return value.clamp(-32768, 32767) & 0xFFFF;
  });
  cues.sort((a, b) => a.seconds.compareTo(b.seconds));
  return WavRenderResult(samples, sampleRate, totalSamples / sampleRate, cues);
}
