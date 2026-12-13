/// Rendu de la partition — portage de `ui/render.js` vers `CustomPainter`.
///
/// Règles de rendu conservées :
/// - toutes les voix alignées horizontalement sur les mêmes unités ;
/// - les séparateurs `:` et `!` positionnés entre les colonnes partagées ;
/// - les barres de mesure traversant toutes les portées du système ;
/// - les doubles barres de fin de phrase ; l'accolade de système ;
/// - les paroles alignées avec les unités, disposées par groupes de voix ;
/// - les exposants/indices d'octave (`d1` → d¹, `d_1` → d₁) sans modifier
///   la graphie stockée ; les mélismes ; les prolongations ; les silences ;
/// - l'anacrouse et la mesure finale compensée découpées comme au rendu JS ;
/// - les indications de reprise (D.C., S_x, D.S._x) dans une rangée commune
///   au-dessus de la première voix, alignées sur l'unité et la sous-position
///   exacte (`left = fraction`), en indice comme au rendu JS, marquées
///   d'invalidité selon `repriseIssues` de la chronologie.
///
/// La géométrie est centralisée dans [ScoreLayout] : le peintre et le test
/// de toucher (sélection directe dans le rendu) partagent les mêmes calculs.
library;

import 'package:flutter/foundation.dart' show setEquals;
import 'package:flutter/material.dart';

import '../../core/fractions/fraction.dart';
import '../../domain/lyrics/lyrics_layout.dart';
import '../../domain/model/events.dart';
import '../../domain/model/partition.dart';
import '../../domain/pitch/pitch.dart';

class ScoreStyle {
  final double noteSize;
  final Color noteColor;
  final Color barColor;
  final Color separatorColor;
  final Color lyricColor;
  final Color selectionColor;
  final Color cursorColor;
  final Color repriseColor;
  final Color repriseIssueColor;
  const ScoreStyle({
    this.noteSize = 18,
    this.noteColor = const Color(0xFF1A1A1A),
    this.barColor = const Color(0xFF1A1A1A),
    this.separatorColor = const Color(0xFF555555),
    this.lyricColor = const Color(0xFF333333),
    this.selectionColor = const Color(0x332196F3),
    this.cursorColor = const Color(0x2EF57C00),
    this.repriseColor = const Color(0xFF3F51B5),
    this.repriseIssueColor = const Color(0xFFB00020),
  });
}

/// Découpe les mesures en systèmes (retours à la ligne).
List<List<int>> systemRanges(Partition partition, int unitsPerSystem) {
  final breaks = partition.layout['lineBreaks'];
  if (breaks is List && breaks.isNotEmpty) {
    final systems = <List<int>>[];
    var start = 0;
    for (final raw in breaks) {
      final end = ((raw as num).toInt()).clamp(0, partition.measures.length);
      if (end > start) systems.add([for (var i = start; i < end; i++) i]);
      start = end;
      if (start >= partition.measures.length) break;
    }
    if (start < partition.measures.length) {
      systems.add([for (var i = start; i < partition.measures.length; i++) i]);
    }
    return systems.isEmpty ? [[0]] : systems;
  }
  final systems = <List<int>>[];
  var current = <int>[];
  var units = 0;
  for (var i = 0; i < partition.measures.length; i++) {
    final measureUnits = partition.measures[i].units.length;
    if (units + measureUnits > unitsPerSystem && current.isNotEmpty) {
      systems.add(current);
      current = [];
      units = 0;
    }
    current.add(i);
    units += measureUnits;
  }
  if (current.isNotEmpty) systems.add(current);
  return systems.isEmpty ? [[0]] : systems;
}

/// Indications de reprise attachées à une unité (`repriseMarksAt` du JS).
List<Map<String, dynamic>> repriseMarksAt(Partition partition, String? measureId, int unitIndex) {
  return partition.annotations
      .where((item) =>
          isRepriseType(item['type'] as String?) &&
          item['measureId'] == measureId &&
          (item['unitIndex'] as num? ?? 0) == unitIndex)
      .toList();
}

/// Fenêtre visible d'une unité pour l'anacrouse et la mesure finale
/// (`unitClipWindow` du rendu JS) : [début, fin] dans l'unité.
List<double> unitClipWindow(Partition partition, int measureIndex, int unitIndex) {
  final first = partition.measures.firstOrNull;
  if (first == null || !first.isPickup || partition.measures.length < 2) return [0, 1];
  final pickupAt = pickupPositionValue(first);
  final whole = pickupAt.floor();
  final fraction = pickupAt - whole;

  if (measureIndex == 0) {
    final signatureUnits = first.signature['numerator'] as int? ?? 4;
    final sourceStartUnit = (signatureUnits - first.units.length).clamp(0, 1 << 30);
    final firstPartialUnit = whole - sourceStartUnit;
    if (unitIndex < firstPartialUnit) return [0, 0];
    if (fraction > 1e-9 && unitIndex == firstPartialUnit) return [fraction, 1];
  }
  if (measureIndex == partition.measures.length - 1) {
    if (fraction > 1e-9) {
      if (unitIndex > whole) return [0, 0];
      if (unitIndex == whole) return [0, fraction];
    } else if (unitIndex >= whole) {
      return [0, 0];
    }
  }
  return [0, 1];
}

/// Texte affiché d'un événement (graphie conservée, octave typographique).
String eventDisplay(Event? event) {
  if (event == null || event.isSilence) return '·';
  if (event.isProlongation) return '–';
  return formatPitch(event.label ?? 'd', event.octave);
}

/// Décalage horizontal (0..1) d'une sous-position fractionnaire.
double fractionOffset(String? position) {
  final parts = '${position ?? '0/1'}'.split('/');
  final n = double.tryParse(parts[0]) ?? 0;
  final d = parts.length > 1 ? double.tryParse(parts[1]) ?? 1 : 1;
  if (d <= 0) return 0;
  return (n / d).clamp(0.0, 1.0);
}

/// Une cellule du rendu atteinte par un toucher.
class ScoreHit {
  final int measureIndex;
  final int unitIndex;
  /// Index de voix sous le doigt, ou -1 si hors des portées.
  final int voiceIndex;
  const ScoreHit(this.measureIndex, this.unitIndex, this.voiceIndex);
}

/// Système (ligne de portées) avec sa géométrie partagée peintre/toucher.
class ScoreLayoutSystem {
  final List<int> measureIndexes;
  final double marksTop;
  final double stavesTop;
  final double stavesBottom;
  final double bottom;
  final double left;
  final double right;
  final double columnWidth;
  final List<int> columnMeasure;
  final List<int> columnUnit;
  final bool hasMarks;
  const ScoreLayoutSystem({
    required this.measureIndexes,
    required this.marksTop,
    required this.stavesTop,
    required this.stavesBottom,
    required this.bottom,
    required this.left,
    required this.right,
    required this.columnWidth,
    required this.columnMeasure,
    required this.columnUnit,
    required this.hasMarks,
  });

  int get totalColumns => columnMeasure.length;
}

/// Géométrie complète du rendu, partagée entre le peintre et la sélection.
class ScoreLayout {
  final Partition partition;
  final ScoreStyle style;
  final List<ScoreLayoutSystem> systems;
  final double height;
  final double rowHeight;
  const ScoreLayout(this.partition, this.style, this.systems, this.height, this.rowHeight);

  static const double braceLeft = 8;
  static const double contentLeft = 26;
  static const double rightMargin = 12;
  static const double topPadding = 8;
  static const double systemBottomPadding = 14;

  factory ScoreLayout.of(Partition partition, double width, ScoreStyle style, int unitsPerSystem) {
    final ranges = systemRanges(partition, unitsPerSystem);
    final rowHeight = style.noteSize * 1.9;
    final lyricLineHeight = style.noteSize * 1.5;
    final markRowHeight = style.noteSize * 1.3;
    final lyricLayout = resolveLyricLayout(partition, 1);
    final visibleCouplets = <int>{
      for (final c in partition.lyrics.couplets) c.id,
    }.length;
    final systems = <ScoreLayoutSystem>[];
    var y = topPadding;
    for (final range in ranges) {
      final measures = [for (final i in range) partition.measures[i]];
      final totalUnits = measures.fold(0, (sum, m) => sum + m.units.length);
      if (totalUnits == 0) continue;
      final hasMarks = measures.any((m) =>
          repriseMarksAt(partition, m.id, -1).isNotEmpty ||
          m.units.asMap().entries.any((e) => repriseMarksAt(partition, m.id, e.key).isNotEmpty));
      final marksTop = y;
      final stavesTop = y + (hasMarks ? markRowHeight : 0);
      final stavesBottom = stavesTop + partition.voices.length * rowHeight;
      final bottom = stavesBottom +
          lyricLayout.groups.length *
              (visibleCouplets == 0 ? 1 : visibleCouplets) *
              lyricLineHeight +
          systemBottomPadding;
      final left = contentLeft;
      final right = width - rightMargin;
      final columnMeasure = <int>[];
      final columnUnit = <int>[];
      for (final measureIndex in range) {
        final measure = partition.measures[measureIndex];
        for (final unit in measure.units) {
          columnMeasure.add(measureIndex);
          columnUnit.add(unit.index);
        }
      }
      systems.add(ScoreLayoutSystem(
        measureIndexes: range,
        marksTop: marksTop,
        stavesTop: stavesTop,
        stavesBottom: stavesBottom,
        bottom: bottom,
        left: left,
        right: right,
        columnWidth: totalUnits == 0 ? 0 : (right - left) / totalUnits,
        columnMeasure: columnMeasure,
        columnUnit: columnUnit,
        hasMarks: hasMarks,
      ));
      y = bottom;
    }
    return ScoreLayout(partition, style, systems, y + 8, rowHeight);
  }

  /// Test de toucher : quelle unité (et quelle voix) se trouve sous le point.
  ScoreHit? hitTest(Offset point) {
    for (final system in systems) {
      if (point.dy < system.marksTop || point.dy >= system.bottom) continue;
      if (point.dx < system.left || point.dx >= system.right) continue;
      final column = ((point.dx - system.left) / system.columnWidth).floor();
      if (column < 0 || column >= system.totalColumns) continue;
      var voiceIndex = -1;
      if (point.dy >= system.stavesTop && point.dy < system.stavesBottom) {
        voiceIndex =
            ((point.dy - system.stavesTop) / rowHeight).floor().clamp(0, partition.voices.length - 1);
      }
      return ScoreHit(system.columnMeasure[column], system.columnUnit[column], voiceIndex);
    }
    return null;
  }

  /// Ordonnée du haut du système contenant la mesure (pour le défilement).
  double? systemTopOfMeasure(int measureIndex) {
    for (final system in systems) {
      if (system.measureIndexes.contains(measureIndex)) return system.marksTop;
    }
    return null;
  }
}

class ScorePainter extends CustomPainter {
  final Partition partition;
  final ScoreStyle style;
  final int selectedCouplet;
  final int selectedPass;
  final int unitsPerSystem;
  final String? highlightVoiceId;
  final int? highlightMeasure;
  final int? highlightUnit;
  final int? cursorMeasure;
  final int? cursorUnit;

  /// Identifiants des indications de reprise invalides (issues de la
  /// chronologie) — affichées en couleur d'alerte, comme `has-issue` du JS.
  final Set<String> repriseIssueIds;

  ScorePainter({
    required this.partition,
    this.style = const ScoreStyle(),
    this.selectedCouplet = 1,
    this.selectedPass = 1,
    this.unitsPerSystem = 16,
    this.highlightVoiceId,
    this.highlightMeasure,
    this.highlightUnit,
    this.cursorMeasure,
    this.cursorUnit,
    this.repriseIssueIds = const {},
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (partition.measures.isEmpty) return;
    final layout = ScoreLayout.of(partition, size.width, style, unitsPerSystem);
    final paint = Paint()
      ..color = style.barColor
      ..strokeWidth = 1.4
      ..style = PaintingStyle.stroke;
    final thinPaint = Paint()
      ..color = style.separatorColor
      ..strokeWidth = 1.0
      ..style = PaintingStyle.stroke;
    final rowHeight = layout.rowHeight;
    final voices = partition.voices;
    final lyricLayout = resolveLyricLayout(partition, 1);
    final visibleCouplets = <int>{
      for (final c in partition.lyrics.couplets) c.id,
    }.toList()
      ..sort();

    for (var systemIndex = 0; systemIndex < layout.systems.length; systemIndex++) {
      final system = layout.systems[systemIndex];
      final measures = [for (final i in system.measureIndexes) partition.measures[i]];
      final totalUnits = system.totalColumns;
      if (totalUnits == 0) continue;
      final systemTop = system.stavesTop;
      final left = system.left;
      final columnWidth = system.columnWidth;

      // Accolade de système.
      final bracePath = Path()
        ..moveTo(ScoreLayout.braceLeft + 6, systemTop + 2)
        ..quadraticBezierTo(ScoreLayout.braceLeft, systemTop + (system.stavesBottom - systemTop) * 0.25,
            ScoreLayout.braceLeft + 2, systemTop + (system.stavesBottom - systemTop) / 2)
        ..quadraticBezierTo(ScoreLayout.braceLeft, systemTop + (system.stavesBottom - systemTop) * 0.75,
            ScoreLayout.braceLeft + 6, system.stavesBottom - 2);
      canvas.drawPath(bracePath, paint);

      // Noms de voix.
      for (var v = 0; v < voices.length; v++) {
        _drawText(canvas, voices[v].name, Offset(left - 4, systemTop + v * rowHeight + rowHeight / 2),
            fontSize: style.noteSize * 0.62, alignRight: true, color: style.separatorColor);
      }

      // Rangée des indications de reprise (commune, au-dessus de la première
      // voix), alignée sur l'unité et la sous-position exacte.
      if (system.hasMarks) {
        for (var c = 0; c < totalUnits; c++) {
          final measureIndex = system.columnMeasure[c];
          final unitIndex = system.columnUnit[c];
          final measure = partition.measures[measureIndex];
          final clip = unitClipWindow(partition, measureIndex, unitIndex);
          if (clip[1] <= clip[0] + 1e-9) continue;
          final marks = repriseMarksAt(partition, measure.id, unitIndex);
          for (final mark in marks) {
            final x = left + c * columnWidth + fractionOffset(mark['position'] as String?) * columnWidth;
            _drawRepriseMark(canvas, mark, Offset(x, system.marksTop + style.noteSize * 0.65));
          }
        }
      }

      // Cellules.
      var column = 0;
      for (final measure in measures) {
        for (final unit in measure.units) {
          final measureIndex = partition.measures.indexOf(measure);
          final clip = unitClipWindow(partition, measureIndex, unit.index);
          final visible = clip[1] > clip[0] + 1e-9;
          final x = left + column * columnWidth;
          if (visible) {
            if (highlightMeasure == measureIndex && highlightUnit == unit.index) {
              canvas.drawRect(
                Rect.fromLTWH(x + 1, systemTop + 4, columnWidth - 2,
                    voices.length * rowHeight - 6),
                Paint()..color = style.selectionColor,
              );
            }
            // Curseur de lecture (position sonore actuelle).
            if (cursorMeasure == measureIndex && cursorUnit == unit.index) {
              canvas.drawRect(
                Rect.fromLTWH(x + 1, systemTop + 2, columnWidth - 2,
                    voices.length * rowHeight + 4),
                Paint()..color = style.cursorColor,
              );
            }
            for (var v = 0; v < voices.length; v++) {
              final voice = voices[v];
              final data = unit.voices[voice.id];
              final sortedKeys = (data?.events.keys ?? const <String>[]).toList()
                ..sort((a, b) => Fraction.parse(a).compareTo(Fraction.parse(b)));
              final within = sortedKeys
                  .where((k) => Fraction.parse(k).value >= clip[0] - 1e-9 && Fraction.parse(k).value < clip[1] - 1e-9);
              final centerY = systemTop + v * rowHeight + rowHeight / 2 + 2;
              final span = (clip[1] - clip[0]).clamp(0.0001, 1.0);
              for (final key in within) {
                // Un événement null est un placeholder de mesure fraîche
                // (cf. createMeasure) : le rendu JS ne dessine rien pour une
                // cellule sans jeton — idem ici.
                final event = data!.events[key];
                if (event == null) continue;
                final startFraction = Fraction.parse(key).value;
                final relative = ((startFraction - clip[0]) / span).clamp(0.0, 1.0);
                final eventX = x + relative * columnWidth * 0.8;
                final isHighlighted = highlightVoiceId == voice.id &&
                    highlightMeasure == measureIndex &&
                    highlightUnit == unit.index;
                _drawText(canvas, eventDisplay(event), Offset(eventX + 2, centerY),
                    fontSize: style.noteSize,
                    bold: isHighlighted,
                    color: event.isSilence ? style.separatorColor : style.noteColor);
                // Mélisme : soulignement de la note.
                if (event.melisma != null) {
                  canvas.drawLine(
                    Offset(eventX + 1, centerY + style.noteSize * 0.62),
                    Offset(eventX + columnWidth * 0.7, centerY + style.noteSize * 0.62),
                    thinPaint,
                  );
                }
              }
            }
          }
          // Séparateur avant l'unité suivante.
          final next = column + 1 < totalUnits ? _separatorBefore(measure, unit) : null;
          if (next == '!') {
            final sx = left + (column + 1) * columnWidth;
            canvas.drawLine(Offset(sx, systemTop + 4), Offset(sx, system.stavesBottom), thinPaint);
          }
          column++;
        }
        // Barre de mesure traversant toutes les portées.
        final barX = left + column * columnWidth;
        final isLastMeasureOfSystem = identical(measure, measures.last);
        final endBar = measure.endBar;
        final barPaint = Paint()
          ..color = style.barColor
          ..strokeWidth = endBar == '||' || endBar == 'final' ? 2.0 : 1.4
          ..style = PaintingStyle.stroke;
        canvas.drawLine(
            Offset(isLastMeasureOfSystem && endBar == '||' ? barX - 3 : barX, systemTop + 2),
            Offset(isLastMeasureOfSystem && endBar == '||' ? barX - 3 : barX, system.stavesBottom + 6),
            barPaint);
        if (endBar == '||' || endBar == 'final') {
          canvas.drawLine(Offset(barX, systemTop + 2), Offset(barX, system.stavesBottom + 6), barPaint);
        }
        if (measure.units.isNotEmpty &&
            measure.units.first.separatorBefore == 'start' &&
            measure.leadingColon &&
            identical(measure, measures.first)) {
          final sx = left;
          canvas.drawLine(Offset(sx, systemTop + 2), Offset(sx, system.stavesBottom + 6), thinPaint);
        }
      }

      // Paroles : une ligne par groupe × couplet visible.
      var lyricY = system.stavesBottom + 8;
      final lyricLineHeight = style.noteSize * 1.5;
      for (final group in lyricLayout.groups) {
        for (final coupletId in visibleCouplets) {
          var column2 = 0;
          for (final measure in measures) {
            for (final unit in measure.units) {
              final measureNumber = partition.measures.indexOf(measure) + 1;
              final owner = lyricOwnerFor(partition, measureNumber, group.owner);
              final entry = partition.lyrics.couplets
                  .where((c) => c.id == coupletId && c.voice == owner)
                  .firstOrNull
                  ?.entries
                  .where((e) => e.measure == measureNumber && e.unit == unit.index + 1)
                  .firstOrNull;
              final text = entry == null
                  ? ''
                  : (selectedPass == 2 && entry.hasSecondPassText
                      ? (entry.secondPassText ?? '')
                      : entry.text);
              if (text.isNotEmpty) {
                final x = left + column2 * columnWidth;
                _drawText(canvas, text, Offset(x + 2, lyricY),
                    fontSize: style.noteSize * 0.66, color: style.lyricColor);
              }
              column2++;
            }
          }
          lyricY += lyricLineHeight;
        }
      }
    }
  }

  String? _separatorBefore(Measure measure, Unit unit) {
    final index = measure.units.indexOf(unit);
    if (index + 1 < measure.units.length) {
      return measure.units[index + 1].separatorBefore;
    }
    return null;
  }

  /// Marque de reprise : `D.C.`, `S_x`, `D.S._x` avec le numéro en indice,
  /// comme le rendu JS (`renderRepriseMark`).
  void _drawRepriseMark(Canvas canvas, Map<String, dynamic> mark, Offset anchor) {
    final type = mark['type'] as String;
    final number = (mark['number'] as num?)?.toInt();
    final hasIssue = repriseIssueIds.contains(mark['id']);
    final color = hasIssue ? style.repriseIssueColor : style.repriseColor;
    final fontSize = style.noteSize * 0.65;
    final prefix = type == 'daCapo' ? 'D.C.' : type == 'segno' ? 'S' : 'D.S.';
    var x = anchor.dx;
    if (type == 'daCapo') {
      _drawText(canvas, prefix, Offset(x, anchor.dy), fontSize: fontSize, color: color, bold: true);
      return;
    }
    _drawText(canvas, prefix, Offset(x, anchor.dy), fontSize: fontSize, color: color, bold: true);
    final painter = TextPainter(
      text: TextSpan(text: prefix, style: TextStyle(fontSize: fontSize, color: color, fontWeight: FontWeight.w700)),
      textDirection: TextDirection.ltr,
    )..layout();
    x += painter.width;
    _drawText(canvas, '$number', Offset(x, anchor.dy + fontSize * 0.28),
        fontSize: fontSize * 0.72, color: color);
  }

  void _drawText(Canvas canvas, String text, Offset anchor,
      {required double fontSize, bool alignRight = false, bool bold = false, Color? color}) {
    final painter = TextPainter(
      text: TextSpan(
        text: text,
        style: TextStyle(
          fontSize: fontSize,
          color: color ?? const Color(0xFF1A1A1A),
          fontWeight: bold ? FontWeight.w700 : FontWeight.w400,
          fontFamily: 'Roboto',
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout(maxWidth: 400);
    final offset = alignRight
        ? Offset(anchor.dx - painter.width, anchor.dy - painter.height / 2)
        : Offset(anchor.dx, anchor.dy - painter.height / 2);
    painter.paint(canvas, offset);
  }

  @override
  bool shouldRepaint(covariant ScorePainter oldDelegate) =>
      oldDelegate.partition != partition ||
      oldDelegate.style != style ||
      oldDelegate.selectedCouplet != selectedCouplet ||
      oldDelegate.selectedPass != selectedPass ||
      oldDelegate.highlightMeasure != highlightMeasure ||
      oldDelegate.highlightUnit != highlightUnit ||
      oldDelegate.highlightVoiceId != highlightVoiceId ||
      oldDelegate.cursorMeasure != cursorMeasure ||
      oldDelegate.cursorUnit != cursorUnit ||
      !setEquals(oldDelegate.repriseIssueIds, repriseIssueIds);
}

/// Mesure la hauteur nécessaire pour dessiner la partition.
double estimateScoreHeight(Partition partition, double width, ScoreStyle style, int unitsPerSystem) {
  if (partition.measures.isEmpty) return 120;
  return ScoreLayout.of(partition, width, style, unitsPerSystem).height;
}
