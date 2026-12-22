// Mise en page de la partition MireDo — port lecture seule de render.js.
//
// Produit une description de grille (colonnes en em, rangées, cellules) que
// les widgets consomment. Le mode « render » correspond à l'affichage partition
// imprimée : pas d'édition, noms de voix en abrégé, en-têtes de système.
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:collection/collection.dart';
import 'package:flutter/painting.dart';

import '../mrd/model.dart';
import '../mrd/notation.dart';
import '../mrd/pitch.dart';
import '../mrd/lyrics_layout.dart';
import '../mrd/timeline.dart';

// Constantes de render.js.
const int kMaxSystemMeasures = 4;
const double kMinFont = 13;
const double kMaxFont = 16;
const double kSystemPadding = 26;
const double kNarrowWidth = 560;
const double kBraceEm = 1.25;
const double kBarEm = 0.95;
const double kSepEm = 0.95;
const double kLyricScale = 0.78;
const double kMinUnitEm = 2.2;

/// Largeur (em) minimale d'une unité en mode rendu.
double scoreFontSize(double width) => math.min(
  kMaxFont,
  math.max(kMinFont, 9 + (width > 0 ? width : 960) * 0.008),
);

/// Abréviation d'une voix pour les petits écrans (S, A, T, B…).
String voiceAbbreviation(String name) {
  final text = name.trim();
  if (text.isEmpty) return '·';
  final words = text.split(RegExp(r'\s+'));
  if (words.length > 1) {
    final initials = words
        .map(
          (w) => w.isEmpty
              ? ''
              : w[0].toUpperCase() +
                    (RegExp(r'^\d+$').hasMatch(w) ? w.substring(1) : ''),
        )
        .join();
    return initials.substring(0, math.min(3, initials.length));
  }
  return text.length <= 2 ? text : text[0].toUpperCase();
}

// Mesure de texte réelle (em rapportée à une police 100 px), avec cache.
final Map<String, double> _widthCache = {};
const String _measureFontFamily = 'Georgia';

/// Mesure la largeur d'un texte en em (base 100 px), comme `textEm` du JS.
double textEm(String text, [double scale = 1]) {
  if (text.isEmpty) return 0;
  final key = '$scale|$text';
  final cached = _widthCache[key];
  if (cached != null) return cached;
  double em;
  try {
    final painter = TextPainter(
      text: TextSpan(
        text: text,
        style: const TextStyle(fontFamily: _measureFontFamily, fontSize: 100),
      ),
      textDirection: ui.TextDirection.ltr,
    )..layout();
    em = painter.width / 100 * scale;
    painter.dispose();
  } catch (_) {
    em = text.length * 0.5 * scale;
  }
  _widthCache[key] = em;
  return em;
}

// ---- Fenêtres de découpe (anacrouse / mesure finale raccourcie) --------------

/// Fenêtre [clipStart, clipEnd] visible d'une unité en mode rendu.
List<double> unitClipWindow(
  Partition partition,
  int measureIndex,
  int unitIndex,
) {
  final first = partition.measures.isNotEmpty ? partition.measures.first : null;
  if (first == null ||
      first.isPickup != true ||
      partition.measures.length < 2) {
    return const [0, 1];
  }
  final pickupAt = pickupPositionValue(first);
  final whole = pickupAt.floor();
  final fraction = pickupAt - whole;

  if (measureIndex == 0) {
    final signatureUnits = first.signature.numerator;
    final sourceStartUnit = math.max(0, signatureUnits - first.units.length);
    final firstPartialUnit = whole - sourceStartUnit;
    if (unitIndex < firstPartialUnit) return const [0, 0];
    if (fraction > 1e-9 && unitIndex == firstPartialUnit) return [fraction, 1];
  }

  if (measureIndex == partition.measures.length - 1) {
    if (fraction > 1e-9) {
      if (unitIndex > whole) return const [0, 0];
      if (unitIndex == whole) return [0, fraction];
    } else if (unitIndex >= whole) {
      return const [0, 0];
    }
  }
  return const [0, 1];
}

/// Tokens visibles dans la fenêtre de découpe (notes, prolongations et
/// points/virgules accrochés à des notes visibles).
List<RhythmicToken> visibleUnitTokens(
  UnitVoiceData? voiceData,
  double clipStart,
  double clipEnd,
) {
  final tokens = voiceData?.tokens ?? const <RhythmicToken>[];
  if (clipStart <= 1e-9 && clipEnd >= 1 - 1e-9) return tokens;
  final visible = <int>{};
  for (final slot in voiceData?.slots ?? const <RhythmicSlot>[]) {
    if (slot.tokenIndex != null &&
        math.min(clipEnd, slot.start.value + slot.duration.value) >
            math.max(clipStart, slot.start.value) + 1e-9) {
      visible.add(slot.tokenIndex!);
    }
  }
  return [
    for (var index = 0; index < tokens.length; index++)
      if ((tokens[index].type == 'note' || tokens[index].type == 'hold')
          ? visible.contains(index)
          : (tokens[index].type == 'dot' || tokens[index].type == 'comma') &&
                _attachedToVisible(tokens, index, visible))
        tokens[index],
  ];
}

bool _attachedToVisible(
  List<RhythmicToken> tokens,
  int index,
  Set<int> visible,
) {
  var previous = index - 1;
  while (previous >= 0 &&
      tokens[previous].type != 'note' &&
      tokens[previous].type != 'hold') {
    previous--;
  }
  var next = index + 1;
  while (next < tokens.length &&
      tokens[next].type != 'note' &&
      tokens[next].type != 'hold') {
    next++;
  }
  return previous >= 0 &&
      next < tokens.length &&
      visible.contains(previous) &&
      visible.contains(next);
}

// ---- Paroles -----------------------------------------------------------------

/// Couplets affichés : sélection unique ou tous (triés).
List<int> displayedCoupletIds(Partition partition, int? selectedCouplet) {
  if (selectedCouplet != null) return [selectedCouplet];
  final ids = <int>{};
  for (final couplet in (partition.lyrics['couplets'] as List? ?? [])) {
    if (couplet is Map) {
      final id =
          (couplet['id'] as num?)?.toInt() ?? int.tryParse('${couplet['id']}');
      if (id != null) ids.add(id);
    }
  }
  final sorted = ids.toList()..sort();
  return sorted.isEmpty ? const [1] : sorted;
}

/// Voix porteuse du texte d'un couplet dans un groupe.
String coupletOwnerForGroup(
  Partition partition,
  LyricGroup group,
  int coupletId,
) {
  bool recordHasText(Map couplet) {
    if ((couplet['id'] as num?)?.toInt() != coupletId) return false;
    return (couplet['entries'] as List? ?? []).any(
      (e) =>
          e is Map &&
          ('${e['text'] ?? ''}'.trim().isNotEmpty ||
              '${e['secondPassText'] ?? ''}'.trim().isNotEmpty),
    );
  }

  final records = [
    for (final c in (partition.lyrics['couplets'] as List? ?? []))
      if (c is Map && (c['id'] as num?)?.toInt() == coupletId) c,
  ];
  for (final voiceId in group.voices) {
    if (records.any((c) => '${c['voice']}' == voiceId && recordHasText(c))) {
      return voiceId;
    }
  }
  return group.voices.isNotEmpty ? group.voices.first : group.owner;
}

/// Texte d'une entrée pour un passage (1 ou 2). Une variante vide signifie
/// qu'aucune parole n'est chantée au second passage.
String lyricTextForPass(Map entry, int pass) {
  if (pass == 2 && entry.containsKey('secondPassText')) {
    return '${entry['secondPassText'] ?? ''}'.trim();
  }
  return '${entry['text'] ?? ''}'.trim();
}

/// Texte des paroles à une position (mesure.index 1-based, unité 1-based).
String lyricTextAt(
  Partition partition,
  String voiceId,
  int coupletId,
  int measureNumber,
  int unitNumber, {
  int pass = 1,
}) {
  final texts = <String>[];
  for (final couplet in (partition.lyrics['couplets'] as List? ?? [])) {
    if (couplet is! Map) continue;
    if ((couplet['id'] as num?)?.toInt() != coupletId) continue;
    if ('${couplet['voice']}' != voiceId) continue;
    for (final entry in (couplet['entries'] as List? ?? [])) {
      if (entry is! Map) continue;
      final measure =
          (entry['measure'] as num?)?.toInt() ??
          int.tryParse('${entry['measure']}') ??
          0;
      final unit =
          (entry['unit'] as num?)?.toInt() ??
          int.tryParse('${entry['unit']}') ??
          0;
      if (measure == measureNumber && unit == unitNumber) {
        final text = lyricTextForPass(entry, pass);
        if (text.isNotEmpty) texts.add(text);
      }
    }
  }
  return texts.join(' ');
}

bool hasLyrics(
  Partition partition,
  String voiceId,
  List<ScoreMeasure> measures,
  int selectedCouplet, {
  int pass = 1,
}) {
  for (final measure in measures) {
    for (var unitIndex = 0; unitIndex < measure.units.length; unitIndex++) {
      for (final couplet in (partition.lyrics['couplets'] as List? ?? [])) {
        if (couplet is! Map) continue;
        if ((couplet['id'] as num?)?.toInt() != selectedCouplet) continue;
        if ('${couplet['voice']}' != voiceId) continue;
        for (final entry in (couplet['entries'] as List? ?? [])) {
          if (entry is! Map) continue;
          final em =
              (entry['measure'] as num?)?.toInt() ??
              int.tryParse('${entry['measure']}') ??
              0;
          final eu =
              (entry['unit'] as num?)?.toInt() ??
              int.tryParse('${entry['unit']}') ??
              0;
          if (em == measure.index &&
              eu == unitIndex + 1 &&
              lyricTextForPass(entry, pass).isNotEmpty) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

// ---- Largeurs -----------------------------------------------------------------

double _lyricEm(String text) =>
    text.isEmpty ? 0 : textEm(text, kLyricScale) + 0.8;

/// Largeur (em) des événements musicaux d'une unité pour une voix.
double noteEm(
  UnitVoiceData? voiceData,
  double clipStart,
  double clipEnd, {
  Map<String, String> transitions = const {},
  String transitionPrefix = '',
}) {
  final tokens = visibleUnitTokens(voiceData, clipStart, clipEnd);
  if (tokens.isEmpty) return 0;
  var sum = 0.0;
  for (final token in tokens) {
    if (token.type == 'note') {
      final slot = voiceData?.slots
          .where((slot) => slot.tokenIndex == token.index)
          .firstOrNull;
      final transition = slot == null
          ? null
          : transitions['$transitionPrefix${slot.position}'];
      sum +=
          math.max(0.9, textEm(noteDisplayForToken(token))) +
          (transition == null ? 0 : textEm(transition, 0.68)) +
          0.2;
    } else {
      sum += token.type == 'hold'
          ? textEm('–') + 0.12
          : textEm(token.written, 0.9) + 0.12;
    }
  }
  return sum + 0.9;
}

/// Graphie affichée d'un token de note (label + octave typographique).
String noteDisplayForToken(RhythmicToken token) =>
    formatPitch(token.label ?? 'd', token.octave);

/// Contexte de calcul des largeurs.
class ScoreLayoutContext {
  final double size;
  final double innerWidth;
  final bool showNames;
  final int? selectedCouplet;
  final int selectedLyricPass;
  final Map<String, String> transitions;
  final Set<String> repriseIssueIds;
  final Partition partition;
  final double? noteSize;
  final double? lyricSize;
  ScoreLayoutContext({
    required this.size,
    required this.innerWidth,
    required this.showNames,
    required this.partition,
    this.selectedCouplet,
    this.selectedLyricPass = 1,
    required this.transitions,
    required this.repriseIssueIds,
    this.noteSize,
    this.lyricSize,
  });
}

List<AnnotationMark> repriseMarksAt(
  Partition partition,
  String measureId,
  int unitIndex,
) {
  return [
    for (final item in partition.annotations)
      if (isRepriseType(item['type']) &&
          item['measureId'] == measureId &&
          ((item['unitIndex'] as num?)?.toInt() ?? 0) == unitIndex)
        AnnotationMark.from(item),
  ];
}

/// Indication de reprise (D.C., S_x, D.S._x) sur une unité.
class AnnotationMark {
  final String type;
  final String? id;
  final int? number;
  final String position;
  final String? issueMessage;
  const AnnotationMark({
    required this.type,
    this.id,
    this.number,
    this.position = '0/1',
    this.issueMessage,
  });

  factory AnnotationMark.from(Map<String, dynamic> item) => AnnotationMark(
    type: '${item['type']}',
    id: item['id']?.toString(),
    number:
        (item['number'] as num?)?.toInt() ?? int.tryParse('${item['number']}'),
    position: '${item['position'] ?? '0/1'}',
  );

  /// Position horizontale relative dans l'unité (0–1).
  double get fractionOffset {
    final parts = position.split('/');
    final n = double.tryParse(parts.isNotEmpty ? parts[0] : '0') ?? 0;
    final d = parts.length > 1 ? (double.tryParse(parts[1]) ?? 1) : 1.0;
    if (d <= 0) return 0;
    return (n / d).clamp(0.0, 1.0);
  }

  String get plain => type == 'daCapo'
      ? 'D.C.'
      : type == 'segno'
      ? 'S_$number'
      : 'D.S.$number';

  /// Texte affiché (avec indice pour S_x / D.S._x).
  String get displayText => type == 'daCapo'
      ? 'D.C.'
      : type == 'segno'
      ? 'S$number'
      : 'D.S.$number';
}

String repriseText(AnnotationMark item) => item.plain;

/// Identifiants d'indications de reprise invalides (errours de timeline).
Set<String> repriseIssueIds(Partition partition) {
  final has = partition.annotations.any((a) => isRepriseType(a['type']));
  if (!has) return const {};
  try {
    return {
      for (final issue in buildTimeline(partition).repriseIssues)
        if (issue.id != null) issue.id!,
    };
  } catch (_) {
    return const {};
  }
}

bool hasLeadingSeparator(ScoreMeasure measure) {
  // leadingColon is a source-format marker used to preserve empty initial
  // units; measure boundaries are rendered by the barline, never by ':'.
  return false;
}

String separatorForBoundary(
  Partition partition,
  ScoreMeasure measure,
  int boundary,
) {
  final unit = boundary >= 0 && boundary < measure.units.length
      ? measure.units[boundary]
      : null;
  final stored = unit?.separatorBefore ?? '';
  if ('${partition.layout['notationDisposition']}' == 'linear') return ':';
  if (stored == '!' || stored == ':') return stored;
  return defaultSeparatorForSignature(measure.signature, boundary);
}

bool hasModulationBar(Partition partition, String measureId, int unitIndex) {
  if ('${(partition.layout['barline'] as Map?)?['showModulation']}' ==
          'false' ||
      unitIndex <= 0) {
    return false;
  }
  return partition.annotations.any(
    (item) =>
        item['type'] == 'modulation' &&
        item['measureId'] == measureId &&
        ((item['unitIndex'] as num?)?.toInt() ?? 0) == unitIndex,
  );
}

/// Largeur (em) d'une unité : notes + marques + paroles.
double unitContentEm(
  Partition partition,
  ScoreMeasure measure,
  int unitIndex,
  ScoreLayoutContext context,
  LyricLayout layout,
) {
  final measureIndex = partition.measures.indexOf(measure);
  final clip = unitClipWindow(partition, measureIndex, unitIndex);
  final clipStart = clip[0], clipEnd = clip[1];
  if (clipEnd <= clipStart) return 0;
  final unitMarks = repriseMarksAt(partition, measure.id, unitIndex);
  var notes = 0.0;
  for (var voiceIndex = 0; voiceIndex < partition.voices.length; voiceIndex++) {
    final voice = partition.voices[voiceIndex];
    var extra = 0.0;
    final prefix = '${voice.id}:${measure.id}:$unitIndex:';
    if (voiceIndex == 0 && unitMarks.isNotEmpty) {
      extra += unitMarks.fold<double>(
        0,
        (sum, item) => sum + textEm(repriseText(item), 0.72) + 0.6,
      );
    }
    final base = noteEm(
      measure.units[unitIndex].voices[voice.id],
      clipStart,
      clipEnd,
      transitions: context.transitions,
      transitionPrefix: prefix,
    );
    if (base > 0) {
      notes = math.max(notes, base + extra);
    } else {
      notes = math.max(notes, extra);
    }
  }
  final coupletIds = displayedCoupletIds(partition, context.selectedCouplet);
  var lyrics = 0.0;
  if (clipEnd > clipStart) {
    for (final group in layout.groups) {
      for (final coupletId in coupletIds) {
        final owner = coupletOwnerForGroup(partition, group, coupletId);
        // Les deux passages participent à la largeur (comme le JS).
        for (final pass in [1, 2]) {
          lyrics = math.max(
            lyrics,
            _lyricEm(
              lyricTextAt(
                partition,
                owner,
                coupletId,
                measure.index,
                unitIndex + 1,
                pass: pass,
              ),
            ),
          );
        }
      }
    }
  }
  final minimum = kMinUnitEm * (clipEnd - clipStart);
  return math.max(minimum, math.max(notes, lyrics));
}

double measureWidthEm(
  Partition partition,
  ScoreMeasure measure,
  ScoreLayoutContext context,
) {
  final layout = resolveLyricLayout(partition, measure.index);
  final measureIndex = partition.measures.indexOf(measure);
  var units = 0.0;
  for (var index = 0; index < measure.units.length; index++) {
    final clip = unitClipWindow(partition, measureIndex, index);
    if (clip[1] <= clip[0]) continue;
    var nextVisible = index < measure.units.length - 1;
    if (nextVisible) {
      final nextClip = unitClipWindow(partition, measureIndex, index + 1);
      nextVisible = nextClip[1] > nextClip[0];
    }
    units += unitContentEm(partition, measure, index, context, layout);
    if (nextVisible) units += kSepEm;
  }
  return kBarEm + units + (hasLeadingSeparator(measure) ? kSepEm : 0);
}

double labelWidthPx(ScoreLayoutContext context, bool showNames) {
  if (!showNames) return 0;
  return context.size * 1.8; // mode rendu
}

/// Répartit les mesures en systèmes (fins de ligne imposées + largeur).
List<List<int>> systemRanges(
  Partition partition,
  ScoreLayoutContext context, {
  required bool showBrace,
}) {
  final limit = math.max(
    context.size * 11,
    context.innerWidth -
        labelWidthPx(context, context.showNames) -
        (showBrace ? kBraceEm * context.size : 0) -
        6,
  );

  final breakBefore = <int>{};
  for (final value in (partition.layout['lineBreaks'] as List? ?? [])) {
    final after = value is num ? value.toInt() : int.tryParse('$value');
    if (after != null && after >= 1) breakBefore.add(after);
  }
  for (final section in lyricLayoutSections(partition)) {
    final from =
        (section['from'] as num?)?.toInt() ??
        int.tryParse('${section['from']}') ??
        1;
    if (from > 1) breakBefore.add(from - 1);
  }

  final count = partition.measures.length;
  final widths = [
    for (final measure in partition.measures)
      measureWidthEm(partition, measure, context) * context.size,
  ];
  bool fits(int from, int to) =>
      to - from <= kMaxSystemMeasures &&
      (to - from <= 1 ||
          widths.sublist(from, to).fold<double>(0, (a, b) => a + b) <= limit);

  List<List<int>> splitSegment(int from, int to) {
    List<List<int>> greedy() {
      final parts = <List<int>>[];
      var start = from;
      while (start < to) {
        var end = start + 1;
        while (end < to && fits(start, end + 1)) {
          end++;
        }
        parts.add([start, end]);
        start = end;
      }
      return parts;
    }

    final lines = greedy().length;
    if (lines <= 1)
      return [
        [from, to],
      ];
    final base = ((to - from) / lines).floor();
    final extra = (to - from) % lines;
    final parts = <List<int>>[];
    var start = from;
    for (var line = 0; line < lines; line++) {
      final end = start + base + (line < extra ? 1 : 0);
      parts.add([start, end]);
      start = end;
    }
    return parts.every((p) => p[1] > p[0] && fits(p[0], p[1]))
        ? parts
        : greedy();
  }

  final ranges = <List<int>>[];
  var segmentStart = 0;
  for (var index = 1; index <= count; index++) {
    if (index < count && !breakBefore.contains(index)) continue;
    ranges.addAll(splitSegment(segmentStart, index));
    segmentStart = index;
  }
  return ranges;
}

// ---- Description de la grille -------------------------------------------------

/// Types de colonnes de la grille (hors colonne de libellé et accolade).
enum ScoreColumnKind { unit, separator, bar }

class ScoreColumn {
  final ScoreColumnKind kind;
  final double em; // largeur minimale en em (unité) ou fixe (barre/séparateur)
  final int? measureIndex; // index de tableau (0-based)
  final int? unitIndex;
  final String? marker; // ':' ou '!'
  final String? barEdge; // 'start' | 'end' | 'phrase' | 'modulation'
  final bool doubleBar;
  final bool compensatingFinal;
  const ScoreColumn({
    required this.kind,
    required this.em,
    this.measureIndex,
    this.unitIndex,
    this.marker,
    this.barEdge,
    this.doubleBar = false,
    this.compensatingFinal = false,
  });
}

enum ScoreCellKind { unit, separator, lyric, reprise, info, empty }

class ScoreCell {
  final ScoreCellKind kind;
  // Unité musicale.
  final String? voiceId;
  final int? measureIndex;
  final int? unitIndex;
  final String? measureId;
  final double clipStart;
  final double clipEnd;
  // Séparateur.
  final String? marker;
  final bool leading;
  // Paroles / info.
  final String? text;
  final int? coupletId;
  final bool coupletLabel;
  // Reprise.
  final List<AnnotationMark>? marks;
  final Set<String>? issueIds;
  // Surlignage lecture.
  final bool active;

  const ScoreCell({
    required this.kind,
    this.voiceId,
    this.measureIndex,
    this.unitIndex,
    this.measureId,
    this.clipStart = 0,
    this.clipEnd = 1,
    this.marker,
    this.leading = false,
    this.text,
    this.coupletId,
    this.coupletLabel = false,
    this.marks,
    this.issueIds,
    this.active = false,
  });
}

enum ScoreRowKind { reprise, voice, lyric, info }

class ScoreRow {
  final ScoreRowKind kind;
  final String? label;
  final String? labelTitle;
  final bool coupletLabel;

  /// Cellules indexées par colonne de grille (0-based, sans libellé/accolade).
  final Map<int, ScoreCell> cells;
  const ScoreRow({
    required this.kind,
    this.label,
    this.labelTitle,
    this.coupletLabel = false,
    required this.cells,
  });
}

class ScoreSystemLayout {
  final int systemNumber;
  final int startMeasure;
  final int endMeasure; // exclu
  final List<ScoreColumn> columns;
  final List<ScoreRow> rows;
  final bool showBrace;
  final double labelWidth; // px
  final double braceWidth; // px
  final List<double> columnWidths; // px, aligné sur columns
  final double fontSize;
  final int musicRowStart; // index de rangée (0-based) de la première voix
  final int musicRowEnd; // exclu : dernière rangée de voix + 1
  final Map<String, String> transitions;
  const ScoreSystemLayout({
    required this.systemNumber,
    required this.startMeasure,
    required this.endMeasure,
    required this.columns,
    required this.rows,
    required this.showBrace,
    required this.labelWidth,
    required this.braceWidth,
    required this.columnWidths,
    required this.fontSize,
    required this.musicRowStart,
    required this.musicRowEnd,
    required this.transitions,
  });
}

/// Construit la description complète d'un système (port de renderSystem).
ScoreSystemLayout buildSystemLayout(
  Partition partition,
  int start,
  int end,
  int systemNumber,
  ScoreLayoutContext context, {
  required bool showBrace,
  required double gridWidthPx,
  int? selectedCouplet,
  int selectedLyricPass = 1,
  Set<String> activeNoteKeys = const {},
}) {
  final measures = partition.measures.sublist(start, end);
  final showInitialBar = !showBrace && !hasLeadingSeparator(measures.first);
  final lyricLayout = resolveLyricLayout(partition, measures.first.index);

  final columns = <ScoreColumn>[];
  if (showInitialBar) {
    columns.add(
      const ScoreColumn(
        kind: ScoreColumnKind.bar,
        em: kBarEm,
        barEdge: 'start',
      ),
    );
  }

  final measureMaps = <_MeasureColumnMap>[];
  for (var local = 0; local < measures.length; local++) {
    final measure = measures[local];
    final map = _MeasureColumnMap();
    if (hasLeadingSeparator(measure)) {
      columns.add(
        const ScoreColumn(
          kind: ScoreColumnKind.separator,
          em: kSepEm,
          marker: ':',
        ),
      );
      map.leading = columns.length - 1;
    }

    for (var unitIndex = 0; unitIndex < measure.units.length; unitIndex++) {
      final clip = unitClipWindow(partition, start + local, unitIndex);
      final visible = clip[1] > clip[0];
      if (!visible) {
        map.units.add(null);
        if (unitIndex < measure.units.length - 1) map.separators.add(null);
        continue;
      }
      final em = unitContentEm(
        partition,
        measure,
        unitIndex,
        context,
        lyricLayout,
      );
      columns.add(
        ScoreColumn(
          kind: ScoreColumnKind.unit,
          em: em,
          measureIndex: start + local,
          unitIndex: unitIndex,
        ),
      );
      map.units.add(columns.length - 1);

      if (unitIndex < measure.units.length - 1) {
        final nextClip = unitClipWindow(
          partition,
          start + local,
          unitIndex + 1,
        );
        if (nextClip[1] <= nextClip[0]) {
          map.separators.add(null);
          continue;
        }
        final modulationBar = hasModulationBar(
          partition,
          measure.id,
          unitIndex + 1,
        );
        final phraseBar =
            unitIndex + 1 < measure.units.length &&
            measure.units[unitIndex + 1].phraseBarBefore;
        final showPhraseBar =
            phraseBar &&
            '${(partition.layout['barline'] as Map?)?['showPhraseBars']}' !=
                'false';
        final marker = separatorForBoundary(partition, measure, unitIndex + 1);
        if (showPhraseBar) {
          columns.add(
            const ScoreColumn(
              kind: ScoreColumnKind.bar,
              em: kBarEm,
              barEdge: 'phrase',
              doubleBar: false,
            ),
          );
        } else if (modulationBar) {
          columns.add(
            const ScoreColumn(
              kind: ScoreColumnKind.bar,
              em: kBarEm,
              barEdge: 'modulation',
            ),
          );
        } else {
          columns.add(
            ScoreColumn(
              kind: ScoreColumnKind.separator,
              em: kSepEm,
              marker: marker,
            ),
          );
        }
        map.separators.add(columns.length - 1);
      }
    }

    final phraseDouble = measure.endBar == '||';
    final isCompensatingFinal =
        partition.measures.isNotEmpty &&
        partition.measures.first.isPickup &&
        partition.measures.length > 1 &&
        start + local == partition.measures.length - 1;
    columns.add(
      ScoreColumn(
        kind: ScoreColumnKind.bar,
        em: kBarEm,
        barEdge: 'end',
        doubleBar:
            (phraseDouble &&
                '${(partition.layout['barline'] as Map?)?['showPhraseBars']}' !=
                    'false') ||
            measure.endBar == 'final',
        compensatingFinal: isCompensatingFinal,
      ),
    );
    map.endBar = columns.length - 1;
    measureMaps.add(map);
  }

  // ---- Rangées -----------------------------------------------------------------
  final rows = <ScoreRow>[];
  final systemMarks = [
    for (final item in partition.annotations)
      if (isRepriseType(item['type']) &&
          measures.any((m) => m.id == item['measureId']))
        item,
  ];
  if (systemMarks.isNotEmpty) {
    for (var local = 0; local < measures.length; local++) {
      final measure = measures[local];
      final map = measureMaps[local];
      final cells = <int, ScoreCell>{};
      for (var unitIndex = 0; unitIndex < measure.units.length; unitIndex++) {
        final col = map.units[unitIndex];
        if (col == null) continue;
        final clip = unitClipWindow(partition, start + local, unitIndex);
        final marks = clip[1] > clip[0]
            ? repriseMarksAt(partition, measure.id, unitIndex)
            : const <AnnotationMark>[];
        if (marks.isEmpty) continue;
        cells[col] = ScoreCell(
          kind: ScoreCellKind.reprise,
          measureIndex: start + local,
          unitIndex: unitIndex,
          marks: marks,
          issueIds: context.repriseIssueIds,
        );
      }
      rows.add(ScoreRow(kind: ScoreRowKind.reprise, cells: cells));
    }
  }

  for (final voice in partition.voices) {
    final cells = <int, ScoreCell>{};
    for (var local = 0; local < measures.length; local++) {
      final measure = measures[local];
      final map = measureMaps[local];
      // Séparateur de début de système.
      if (map.leading != null) {
        final marked =
            measure.leadingColonByVoice[voice.id] ?? measure.leadingColon;
        final visible =
            marked &&
            !measure.syntheticLeadingColon &&
            !(measure.syntheticLeadingColonByVoice[voice.id] ?? false);
        cells[map.leading!] = ScoreCell(
          kind: ScoreCellKind.separator,
          marker: visible ? ':' : '',
          leading: true,
        );
      }
      for (var unitIndex = 0; unitIndex < measure.units.length; unitIndex++) {
        final col = map.units[unitIndex];
        if (col == null) continue;
        final globalMeasure = start + local;
        final clip = unitClipWindow(partition, globalMeasure, unitIndex);
        cells[col] = ScoreCell(
          kind: ScoreCellKind.unit,
          voiceId: voice.id,
          measureIndex: globalMeasure,
          unitIndex: unitIndex,
          measureId: measure.id,
          clipStart: clip[0],
          clipEnd: clip[1],
          active: activeNoteKeys.contains(
            '${voice.id}:$globalMeasure:$unitIndex',
          ),
        );
        // Séparateur après l'unité.
        if (unitIndex < measure.units.length - 1 &&
            unitIndex < map.separators.length &&
            map.separators[unitIndex] != null) {
          final sepCol = map.separators[unitIndex]!;
          final sepColumn = columns[sepCol];
          if (sepColumn.kind != ScoreColumnKind.bar) {
            cells[sepCol] = ScoreCell(
              kind: ScoreCellKind.separator,
              marker: sepColumn.marker,
            );
          }
        }
      }
    }
    rows.add(
      ScoreRow(
        kind: ScoreRowKind.voice,
        label: context.showNames ? voice.name : voiceAbbreviation(voice.name),
        labelTitle: voice.name,
        cells: cells,
      ),
    );

    for (final group in lyricLayout.groups.where((g) => g.after == voice.id)) {
      final coupletIds = displayedCoupletIds(partition, selectedCouplet);
      for (final coupletId in coupletIds) {
        final owner = coupletOwnerForGroup(partition, group, coupletId);
        if (!hasLyrics(
          partition,
          owner,
          measures,
          coupletId,
          pass: selectedLyricPass,
        )) {
          continue;
        }
        final lyricCells = <int, ScoreCell>{};
        for (var local = 0; local < measures.length; local++) {
          final measure = measures[local];
          final map = measureMaps[local];
          for (
            var unitIndex = 0;
            unitIndex < measure.units.length;
            unitIndex++
          ) {
            final col = map.units[unitIndex];
            if (col == null) continue;
            final clip = unitClipWindow(partition, start + local, unitIndex);
            final text = clip[1] > clip[0]
                ? lyricTextAt(
                    partition,
                    owner,
                    coupletId,
                    measure.index,
                    unitIndex + 1,
                    pass: selectedLyricPass,
                  )
                : '';
            lyricCells[col] = ScoreCell(
              kind: ScoreCellKind.lyric,
              text: text,
              coupletId: coupletId,
            );
          }
        }
        rows.add(
          ScoreRow(
            kind: ScoreRowKind.lyric,
            label: '$coupletId',
            coupletLabel: true,
            labelTitle: 'Couplet $coupletId',
            cells: lyricCells,
          ),
        );
      }
    }
  }

  // Rangée d'informations (annotations category 'information').
  final informationItems = [
    for (final item in partition.annotations)
      if (item['category'] == 'information' &&
          measures.any((m) => m.id == item['measureId']))
        item,
  ];
  if (informationItems.isNotEmpty) {
    final cells = <int, ScoreCell>{};
    for (var local = 0; local < measures.length; local++) {
      final measure = measures[local];
      final map = measureMaps[local];
      for (var unitIndex = 0; unitIndex < measure.units.length; unitIndex++) {
        final col = map.units[unitIndex];
        if (col == null) continue;
        final clip = unitClipWindow(partition, start + local, unitIndex);
        if (clip[1] <= clip[0]) continue;
        final texts = [
          for (final item in informationItems)
            if (item['measureId'] == measure.id &&
                ((item['unitIndex'] as num?)?.toInt() ?? 0) == unitIndex)
              '${(item['value'] as Map?)?['text'] ?? ''}',
        ];
        if (texts.isNotEmpty) {
          cells[col] = ScoreCell(
            kind: ScoreCellKind.info,
            text: texts.join(' · '),
          );
        }
      }
    }
    rows.add(ScoreRow(kind: ScoreRowKind.info, label: 'ℹ', cells: cells));
  }

  // Largeurs de colonnes en px.
  final labelW = labelWidthPx(context, context.showNames);
  final braceW = showBrace ? kBraceEm * context.size : 0.0;
  final fixedPx = columns
      .where((c) => c.kind != ScoreColumnKind.unit)
      .fold<double>(0, (sum, c) => sum + c.em * context.size);
  final unitColumns = [
    for (var i = 0; i < columns.length; i++)
      if (columns[i].kind == ScoreColumnKind.unit) i,
  ];
  final totalEm = unitColumns.fold<double>(0, (s, i) => s + columns[i].em);
  var remaining = gridWidthPx - labelW - braceW - fixedPx;
  if (remaining < 0) remaining = 0;
  final widths = List<double>.filled(columns.length, 0);
  if (unitColumns.isEmpty || totalEm <= 0) {
    for (var i = 0; i < columns.length; i++) {
      widths[i] = columns[i].kind == ScoreColumnKind.unit
          ? 0
          : columns[i].em * context.size;
    }
  } else {
    // minmax(min, em fr) : part proportionnelle, plancher = em*size.
    final mins = {for (final i in unitColumns) i: columns[i].em * context.size};
    var free = remaining;
    final active = unitColumns.toSet();
    final assigned = <int, double>{};
    // Itération de clamp : distribue le reste au prorata des em.
    for (var iter = 0; iter < 4; iter++) {
      final weightSum = active.fold<double>(
        0,
        (s, i) => s + (assigned.containsKey(i) ? 0 : columns[i].em),
      );
      if (weightSum <= 0 || free <= 0) break;
      var changed = false;
      for (final i in active.toList()) {
        if (assigned.containsKey(i)) continue;
        final share = free * columns[i].em / weightSum;
        if (share < mins[i]! - 0.01) {
          assigned[i] = mins[i]!;
          free -= mins[i]!;
          active.remove(i);
          changed = true;
        }
      }
      if (!changed) break;
    }
    for (final i in active) {
      final weightSum = active.fold<double>(0, (s, j) => s + columns[j].em);
      assigned[i] = weightSum > 0 ? free * columns[i].em / weightSum : 0;
    }
    for (var i = 0; i < columns.length; i++) {
      if (columns[i].kind == ScoreColumnKind.unit) {
        widths[i] = math.max(assigned[i] ?? 0, mins[i] ?? 0);
      } else {
        widths[i] = columns[i].em * context.size;
      }
    }
  }

  // Position verticale des rangées de musique pour les barres/accolade.
  var musicRowStartIdx = 0;
  var musicRowEndIdx = rows.length;
  final voiceRowIndices = [
    for (var i = 0; i < rows.length; i++)
      if (rows[i].kind == ScoreRowKind.voice) i,
  ];
  if (voiceRowIndices.isNotEmpty) {
    musicRowStartIdx = voiceRowIndices.first;
    musicRowEndIdx = voiceRowIndices.last + 1;
  }

  return ScoreSystemLayout(
    systemNumber: systemNumber,
    startMeasure: start,
    endMeasure: end,
    columns: columns,
    rows: rows,
    showBrace: showBrace,
    labelWidth: labelW,
    braceWidth: braceW,
    columnWidths: widths,
    fontSize: context.size,
    musicRowStart: musicRowStartIdx,
    musicRowEnd: musicRowEndIdx,
    transitions: context.transitions,
  );
}

class _MeasureColumnMap {
  int? leading;
  final List<int?> units = [];
  final List<int?> separators = [];
  int? endBar;
}

/// Construit tous les systèmes d'une partition pour une largeur donnée (px).
/// Mode rendu / lecture seule : `showNames` affiche les noms complets des voix.
List<ScoreSystemLayout> buildScoreSystems(
  Partition partition, {
  required double width,
  bool showNames = false,
  int? selectedCouplet,
  int selectedLyricPass = 1,
  Map<String, String>? transitions,
  Set<String>? issueIds,
  Set<String> activeNoteKeys = const {},
  double? noteSize,
  double? lyricSize,
}) {
  if (partition.measures.isEmpty) return const [];
  final size = noteSize ?? scoreFontSize(width);
  final showBrace =
      '${(partition.layout['barline'] as Map?)?['showBracket']}' != 'false';
  final context = ScoreLayoutContext(
    size: size,
    innerWidth: math.max(0.0, width - kSystemPadding),
    showNames: showNames,
    partition: partition,
    selectedCouplet: selectedCouplet,
    selectedLyricPass: selectedLyricPass,
    transitions: transitions ?? automaticTransitions(partition),
    repriseIssueIds: issueIds ?? repriseIssueIds(partition),
    noteSize: noteSize,
    lyricSize: lyricSize,
  );
  final ranges = systemRanges(partition, context, showBrace: showBrace);
  return [
    for (var i = 0; i < ranges.length; i++)
      buildSystemLayout(
        partition,
        ranges[i][0],
        ranges[i][1],
        i + 1,
        context,
        showBrace: showBrace,
        gridWidthPx: context.innerWidth,
        selectedCouplet: selectedCouplet,
        selectedLyricPass: selectedLyricPass,
        activeNoteKeys: activeNoteKeys,
      ),
  ];
}

/// En-tête descriptif d'un système (signatures, voix, modulations).
String systemSignatureText(Partition partition, int start, int end) {
  final measures = partition.measures.sublist(start, end);
  final hasPickup =
      partition.measures.isNotEmpty && partition.measures.first.isPickup;
  final double pickupAt = hasPickup
      ? pickupPositionValue(partition.measures.first)
      : 0.0;
  String fmt(double v) {
    var s = v.toStringAsFixed(4).replaceAll('.', ',');
    s = s.replaceAll(RegExp(r'0+$'), '').replaceAll(RegExp(r',+$'), '');
    return s.isEmpty || s == ',' ? '0' : s;
  }

  final parts = <String>[];
  for (var i = 0; i < measures.length; i++) {
    final absolute = start + i;
    final measure = measures[i];
    var base =
        'M${measureDisplayNumber(partition, absolute)} ${measure.signature.display.isEmpty ? '${measure.signature.numerator}/${measure.signature.denominator}' : measure.signature.display}';
    if (hasPickup && absolute == 0) {
      base += ' · anacrouse à ${fmt(pickupAt)}';
    } else if (hasPickup &&
        partition.measures.length > 1 &&
        absolute == partition.measures.length - 1) {
      base += ' · fin à ${fmt(pickupAt)}';
    }
    parts.add(base);
  }
  var text = parts.join(' · ');
  text += ' · ${partition.voices.length} voix';
  final changes = <String>[];
  for (final item in partition.annotations) {
    if (item['type'] != 'modulation') continue;
    if (!measures.any((m) => m.id == item['measureId'])) continue;
    final measureIndex = partition.measures.indexWhere(
      (m) => m.id == item['measureId'],
    );
    final tone = (item['value'] as Map?)?['referenceTone']?.toString() ?? '';
    changes.add(
      'M${measureDisplayNumber(partition, measureIndex)} U${((item['unitIndex'] as num?)?.toInt() ?? 0) + 1} → $tone',
    );
  }
  if (changes.isNotEmpty) {
    changes.sort((a, b) {
      // tri comme le JS : par mesure puis unité — approximé par la chaîne
      return a.compareTo(b);
    });
    text += ' · ${changes.join(' · ')}';
  }
  return text;
}
