/// Événements du modèle MireDo : note, silence, prolongation.
///
/// Codes (06 - Échelle numérique des événements) : -1 silence, -2
/// prolongation, ≥ 0 hauteur, ≤ -3 hauteur grave (coordonnée = code + 2).
/// La graphie écrite (`label`, `written`, `octave`) est conservée telle quelle.
library;

import '../pitch/pitch.dart';

export '../pitch/pitch.dart' show eventCode, parsePitch;

/// Événement d'une sous-unité.
class Event {
  final int code;
  final String kind; // 'note' | 'silence' | 'prolongation'
  final String? label;
  final int octave;
  final String? written;
  final Map<String, dynamic>? melisma;
  final Map<String, dynamic>? extra;

  const Event({
    required this.code,
    required this.kind,
    this.label,
    this.octave = 0,
    this.written,
    this.melisma,
    this.extra,
  });

  const Event.silence() : this(code: -1, kind: 'silence');
  const Event.prolongation([String? written])
      : this(code: -2, kind: 'prolongation', written: written);

  bool get isSilence => kind == 'silence' || code == -1;
  bool get isProlongation => kind == 'prolongation' || code == -2;
  bool get isNote => kind == 'note';

  Event copyWith({String? label, int? octave, String? written, Map<String, dynamic>? melisma}) =>
      Event(
        code: code,
        kind: kind,
        label: label ?? this.label,
        octave: octave ?? this.octave,
        written: written ?? this.written,
        melisma: melisma ?? this.melisma,
        extra: extra,
      );

  Map<String, dynamic> toJson() {
    final map = <String, dynamic>{'code': code, 'kind': kind};
    if (kind == 'note') {
      map['label'] = label;
      map['octave'] = octave;
      map['written'] = written;
      map['melisma'] = melisma;
    } else if (kind == 'prolongation' && written != null) {
      map['written'] = written;
    }
    if (extra != null) map.addAll(extra!);
    return map;
  }

  /// Normalisation d'un événement chargé (portage de `normalizeEvent`) :
  /// graphie conservée, octave séparée de l'ancien label, `variant` filtré
  /// de sa clé `transition`.
  static Event? normalize(Map<String, dynamic>? event) {
    if (event == null) return null;
    final kind = (event['kind'] as String?) ??
        (event['code'] == -1
            ? 'silence'
            : event['code'] == -2
                ? 'prolongation'
                : 'note');
    final extra = <String, dynamic>{
      for (final entry in event.entries)
        if (!['code', 'kind', 'label', 'octave', 'written', 'melisma', 'transition', 'variant']
            .contains(entry.key))
          entry.key: entry.value,
    };
    final variant = event['variant'];
    if (variant is Map && variant.isNotEmpty) {
      extra['variant'] = {
        for (final entry in variant.entries)
          if (entry.key != 'transition') entry.key: entry.value,
      };
    }
    if (kind != 'note') {
      return Event(
        code: (event['code'] as num?)?.toInt() ?? (kind == 'silence' ? -1 : -2),
        kind: kind,
        written: event['written'] as String?,
        extra: extra.isEmpty ? null : extra,
      );
    }
    var label = event['label'] as String?;
    int? octave = (event['octave'] as num?)?.toInt();
    if (label != null) {
      final legacy = RegExp(r"^\([^)]*\)([drmfslt](?:i|a|e|o)?(?:_?\d+|\'+)?)$").firstMatch(label);
      final writtenLabel = legacy?.group(1) ?? label;
      final parsed = parsePitch(writtenLabel);
      label = parsed?.label ?? writtenLabel;
      if (parsed != null && parsed.octave != 0) octave = parsed.octave;
    }
    int code = (event['code'] as num?)?.toInt() ?? 0;
    if (event['code'] == null) {
      try {
        code = eventCode(label ?? 'd', octave ?? 0);
      } on FormatException {
        code = 0;
      }
    }
    return Event(
      code: code,
      kind: kind,
      label: label,
      octave: octave ?? 0,
      written: event['written'] as String?,
      melisma: event['melisma'] is Map ? Map<String, dynamic>.from(event['melisma'] as Map) : null,
      extra: extra.isEmpty ? null : extra,
    );
  }
}

