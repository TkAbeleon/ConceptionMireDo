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
/// - l'anacrouse et la mesure finale compensée découpées comme au rendu JS.
library;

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
  const ScoreStyle({
    this.noteSize = 18,
    this.noteColor = const Color(0xFF1A1A1A),
    this.barColor = const Color(0xFF1A1A1A),
    this.separatorColor = const Color(0xFF555555),
    this.lyricColor = const Color(0xFF333333),
    this.selectionColor = const Color(0x332196F3),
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

class ScorePainter extends CustomPainter {
  final Partition partition;
  final ScoreStyle style;
  final int selectedCouplet;
  final int selectedPass;
  final int unitsPerSystem;
  final String? highlightVoiceId;
  final int? highlightMeasure;
  final int? highlightUnit;

  ScorePainter({
    required this.partition,
    this.style = const ScoreStyle(),
    this.selectedCouplet = 1,
    this.selectedPass = 1,
    this.unitsPerSystem = 16,
    this.highlightVoiceId,
    this.highlightMeasure,
    this.highlightUnit,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (partition.measures.isEmpty) return;
    final systems = systemRanges(partition, unitsPerSystem);
    final paint = Paint()
      ..color = style.barColor
      ..strokeWidth = 1.4
      ..style = PaintingStyle.stroke;
    final thinPaint = Paint()
      ..color = style.separatorColor
      ..strokeWidth = 1.0
      ..style = PaintingStyle.stroke;

    final voices = partition.voices;
    final lyricLayout = resolveLyricLayout(partition, 1);
    final visibleCouplets = <int>{
      for (final c in partition.lyrics.couplets) c.id,
    }.toList()
      ..sort();

    double y = 8;
    for (var systemIndex = 0; systemIndex < systems.length; systemIndex++) {
      final measureIndexes = systems[systemIndex];
      final measures = [for (final i in measureIndexes) partition.measures[i]];
      final totalUnits = measures.fold(0, (sum, m) => sum + m.units.length);
      if (totalUnits == 0) continue;
      final systemTop = y;
      final braceLeft = 8.0;
      final left = braceLeft + 18;
      final right = size.width - 12;
      final columnWidth = (right - left) / totalUnits;

      // Hauteurs : portées des voix + lignes de paroles des groupes.
      final rowHeight = style.noteSize * 1.9;
      final lyricLineHeight = style.noteSize * 1.5;
      final systemHeight =
          voices.length * rowHeight + lyricLayout.groups.length * visibleCouplets.length * lyricLineHeight + 14;

      // Accolade de système.
      final bracePath = Path()
        ..moveTo(braceLeft + 6, systemTop + 2)
        ..quadraticBezierTo(braceLeft, systemTop + systemHeight * 0.25, braceLeft + 2, systemTop + systemHeight / 2)
        ..quadraticBezierTo(braceLeft, systemTop + systemHeight * 0.75, braceLeft + 6, systemTop + systemHeight - 2);
      canvas.drawPath(bracePath, paint);

      // Noms de voix.
      for (var v = 0; v < voices.length; v++) {
        _drawText(canvas, voices[v].name, Offset(left - 4, systemTop + v * rowHeight + rowHeight / 2),
            fontSize: style.noteSize * 0.62, alignRight: true, color: style.separatorColor);
      }

      // Cellules.
      var column = 0;
      for (final measure in measures) {
        final measureStartColumn = column;
        for (final unit in measure.units) {
          final measureIndex = measureIndexes[measures.indexOf(measure)];
          final clip = unitClipWindow(partition, partition.measures.indexOf(measure), unit.index);
          final visible = clip[1] > clip[0] + 1e-9;
          final x = left + column * columnWidth;
          if (visible) {
            if (highlightMeasure == partition.measures.indexOf(measure) && highlightUnit == unit.index) {
              canvas.drawRect(
                Rect.fromLTWH(x + 1, systemTop + 4, columnWidth - 2, voices.length * rowHeight - 6),
                Paint()..color = style.selectionColor,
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
                    highlightMeasure == partition.measures.indexOf(measure) &&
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
          final next = column + 1 < totalUnits ? _separatorBefore(partition, measures, measure, unit) : null;
          if (next == '!') {
            final sx = left + (column + 1) * columnWidth;
            canvas.drawLine(Offset(sx, systemTop + 4), Offset(sx, systemTop + voices.length * rowHeight),
                thinPaint);
          }
          column++;
        }
        // Barre de mesure traversant toutes les portées.
        final barX = left + (column) * columnWidth;
        final isLastMeasureOfSystem = identical(measure, measures.last);
        final endBar = measure.endBar;
        final barPaint = Paint()
          ..color = style.barColor
          ..strokeWidth = endBar == '||' || endBar == 'final' ? 2.0 : 1.4
          ..style = PaintingStyle.stroke;
        canvas.drawLine(
            Offset(isLastMeasureOfSystem && endBar == '||' ? barX - 3 : barX, systemTop + 2),
            Offset(isLastMeasureOfSystem && endBar == '||' ? barX - 3 : barX,
                systemTop + voices.length * rowHeight + 6),
            barPaint);
        if (endBar == '||' || endBar == 'final') {
          canvas.drawLine(Offset(barX, systemTop + 2), Offset(barX, systemTop + voices.length * rowHeight + 6),
              barPaint);
        }
        if (measure.units.isNotEmpty && measure.units.first.separatorBefore == 'start' && measure.leadingColon && identical(measure, measures.first)) {
          final sx = left;
          canvas.drawLine(Offset(sx, systemTop + 2), Offset(sx, systemTop + voices.length * rowHeight + 6),
              thinPaint);
        }
      }

      // Paroles : une ligne par groupe × couplet visible.
      var lyricY = systemTop + voices.length * rowHeight + 8;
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

      y = systemTop + systemHeight;
    }
  }

  String? _separatorBefore(Partition partition, List<Measure> measures, Measure measure, Unit unit) {
    final index = measure.units.indexOf(unit);
    if (index + 1 < measure.units.length) {
      return measure.units[index + 1].separatorBefore;
    }
    return null;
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
    final offset = alignRight ? Offset(anchor.dx - painter.width, anchor.dy - painter.height / 2) : Offset(anchor.dx, anchor.dy - painter.height / 2);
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
      oldDelegate.highlightVoiceId != highlightVoiceId;
}

/// Mesure la hauteur nécessaire pour dessiner la partition.
double estimateScoreHeight(Partition partition, double width, ScoreStyle style, int unitsPerSystem) {
  if (partition.measures.isEmpty) return 120;
  final systems = systemRanges(partition, unitsPerSystem);
  final lyricLayout = resolveLyricLayout(partition, 1);
  final coupletIds = <int>{for (final c in partition.lyrics.couplets) c.id}.length;
  final rowHeight = style.noteSize * 1.9;
  final lyricLineHeight = style.noteSize * 1.5;
  var height = 8.0;
  for (final _ in systems) {
    height += partition.voices.length * rowHeight +
        lyricLayout.groups.length * (coupletIds == 0 ? 1 : coupletIds) * lyricLineHeight +
        14;
  }
  return height + 16;
}
