// Rendu Flutter de la partition MireDo (port lecture seule de render.js + CSS).
//
// Chaque système est une carte blanche ; la grille partage une colonne de
// libellé, une accolade optionnelle, puis des colonnes d'unités/séparateurs/
// barres à largeur fixe calculée par score_layout.dart. Les grandes barres et
// l'accolade sont peintes en surcouche sur l'étendue des rangées de voix.
import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:material_ui/material_ui.dart';

import '../audio/miredo_player.dart';
import '../mrd/model.dart';
import 'score_layout.dart';

// Palette de styles/main.css (mode rendu à l'écran).
const Color kPaper = Color(0xFFF4F6F2);
const Color kCard = Color(0xFFFFFFFF);
const Color kInk = Color(0xFF2D332B);
const Color kInkSoft = Color(0xFF6D746A);
const Color kLine = Color(0xFFE3E6DE);
const Color kAccent = Color(0xFF3C6E57);
const Color kAccentSoft = Color(0xFFE4EFE9);
const Color kLyric = Color(0xFF82724E);
const Color kHighlight = Color(0xFFF3E3B0);
const Color kHighlightBorder = Color(0xFFE6CD85);
const Color kDanger = Color(0xFFA04B3C);
const Color kLeadingSep = Color(0xFFB6BCB0);

const String kScoreFont = 'Georgia';

/// Hauteurs de rangée (facteur du corps de note), calquées sur les
/// min-height du CSS (1.9em cellules, 1.5em reprise, 1.2em paroles).
double _rowHeight(ScoreRowKind kind, double fontSize) => switch (kind) {
      ScoreRowKind.reprise => fontSize * 1.5,
      ScoreRowKind.voice => fontSize * 1.9,
      ScoreRowKind.lyric => fontSize * 1.35,
      ScoreRowKind.info => fontSize * 1.35,
    };

class ScoreView extends StatelessWidget {
  final Partition partition;
  final MireDoPlayer? player;
  final bool showNames;
  final int? selectedCouplet;
  final int selectedLyricPass;
  final double? noteSize;
  final double? lyricSize;

  const ScoreView({
    super.key,
    required this.partition,
    this.player,
    this.showNames = false,
    this.selectedCouplet,
    this.selectedLyricPass = 1,
    this.noteSize,
    this.lyricSize,
  });

  Set<String> _activeKeys() {
    final p = player;
    if (p == null || !p.isPlaying) return const {};
    final beat = p.currentBeat();
    return {
      for (final note in p.activeNotesAt(beat))
        '${note.voiceId}:${note.measureIndex}:${note.unitIndex}',
    };
  }

  Widget _buildScore(double width) {
    final activeKeys = _activeKeys();
    final systems = buildScoreSystems(
      partition,
      width: width,
      showNames: showNames,
      selectedCouplet: selectedCouplet,
      selectedLyricPass: selectedLyricPass,
      activeNoteKeys: activeKeys,
      noteSize: noteSize,
      lyricSize: lyricSize,
    );
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1400),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (partition.title.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Text(
                    partition.title,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontFamily: kScoreFont,
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: Colors.black,
                    ),
                  ),
                ),
              for (final system in systems)
                _ScoreSystemCard(system: system, partition: partition),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth.isFinite
            ? constraints.maxWidth
            : MediaQuery.sizeOf(context).width;
        final p = player;
        if (p == null) return _buildScore(width);
        return AnimatedBuilder(
          animation: p,
          builder: (context, _) => _buildScore(width),
        );
      },
    );
  }
}

// ---- Système ------------------------------------------------------------------

class _ScoreSystemCard extends StatelessWidget {
  final ScoreSystemLayout system;
  final Partition partition;
  const _ScoreSystemCard({required this.system, required this.partition});

  @override
  Widget build(BuildContext context) {
    final fontSize = system.fontSize;
    final rowHeights = [for (final row in system.rows) _rowHeight(row.kind, fontSize)];
    // Positions verticales cumulées pour les barres et l'accolade.
    final rowTops = <double>[];
    var acc = 0.0;
    for (final h in rowHeights) {
      rowTops.add(acc);
      acc += h;
    }
    final totalHeight = acc;
    final musicTop = system.musicRowStart < rowTops.length
        ? rowTops[system.musicRowStart]
        : 0.0;
    final musicBottom = system.musicRowEnd > system.musicRowStart &&
            system.musicRowEnd - 1 < rowTops.length
        ? rowTops[system.musicRowEnd - 1] + rowHeights[system.musicRowEnd - 1]
        : totalHeight;
    final musicHeight = math.max(0.0, musicBottom - musicTop);

    // Abscisses des colonnes (après libellé + accolade).
    final dataLeft = system.labelWidth + system.braceWidth;
    final columnLeft = <double>[];
    var x = dataLeft;
    for (final w in system.columnWidths) {
      columnLeft.add(x);
      x += w;
    }

    final barline = partition.layout['barline'] as Map?;
    final showBrace = system.showBrace &&
        '${barline?['showBracket']}' != 'false';

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: kCard,
        border: Border.all(color: kLine.withValues(alpha: 0.5), width: 0.5),
        borderRadius: BorderRadius.circular(4),
      ),
      padding: const EdgeInsets.fromLTRB(8, 8, 8, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // En-tête de système.
          Padding(
            padding: const EdgeInsets.fromLTRB(2, 0, 2, 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Système ${system.systemNumber} · mesures ${measureDisplayNumber(partition, system.startMeasure)}–${measureDisplayNumber(partition, system.endMeasure - 1)}',
                  style: const TextStyle(fontSize: 11, color: kInkSoft),
                ),
                Flexible(
                  child: Text(
                    systemSignatureText(partition, system.startMeasure, system.endMeasure),
                    textAlign: TextAlign.right,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11, color: kInkSoft),
                  ),
                ),
              ],
            ),
          ),
          // Grille.
          LayoutBuilder(
            builder: (context, constraints) => SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: SizedBox(
                width: math.max(x, constraints.maxWidth),
                height: totalHeight,
                child: Stack(
              clipBehavior: Clip.none,
              children: [
                // Rangées.
                Positioned.fill(
                  child: Column(
                    children: [
                      for (var i = 0; i < system.rows.length; i++)
                        SizedBox(
                          height: rowHeights[i],
                          child: _ScoreRowWidget(
                            row: system.rows[i],
                            system: system,
                            partition: partition,
                            fontSize: fontSize,
                            transitions: system.transitions,
                          ),
                        ),
                    ],
                  ),
                ),
                // Accolade et grandes barres (portées musicales uniquement).
                if (musicHeight > 0)
                  Positioned(
                    left: 0,
                    top: musicTop,
                    height: musicHeight,
                    child: CustomPaint(
                      size: Size(x, musicHeight),
                      painter: _BarsPainter(
                        columns: system.columns,
                        columnLeft: columnLeft,
                        columnWidths: system.columnWidths,
                        dataLeft: dataLeft,
                        braceWidth: system.braceWidth,
                        showBrace: showBrace,
                        musicHeight: musicHeight,
                        ink: kInk,
                      ),
                    ),
                  ),
              ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ---- Rangée -------------------------------------------------------------------

class _ScoreRowWidget extends StatelessWidget {
  final ScoreRow row;
  final ScoreSystemLayout system;
  final Partition partition;
  final double fontSize;
  final Map<String, String> transitions;
  const _ScoreRowWidget({
    required this.row,
    required this.system,
    required this.partition,
    required this.fontSize,
    required this.transitions,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Colonne de libellé.
        SizedBox(
          width: system.labelWidth,
          child: _labelWidget(),
        ),
        // Accolade (espace réservé, dessinée par le peintre de barres).
        SizedBox(width: system.braceWidth),
        // Colonnes.
        for (var i = 0; i < system.columns.length; i++)
          SizedBox(
            width: system.columnWidths[i],
            child: _cellFor(i),
          ),
      ],
    );
  }

  Widget _labelWidget() {
    if (system.labelWidth <= 0 || row.label == null) {
      return const SizedBox.shrink();
    }
    final isCouplet = row.coupletLabel || row.kind == ScoreRowKind.lyric;
    return Align(
      alignment: isCouplet ? Alignment.centerRight : Alignment.centerLeft,
      child: Padding(
        padding: EdgeInsets.only(right: isCouplet ? fontSize * 0.45 : fontSize * 0.4),
        child: Text(
          row.label!,
          maxLines: 1,
          overflow: TextOverflow.clip,
          style: TextStyle(
            fontFamily: kScoreFont,
            fontSize: fontSize * (isCouplet ? 0.9 : 0.75),
            fontWeight: FontWeight.w600,
            color: isCouplet ? kLyric : kInk,
          ),
        ),
      ),
    );
  }

  Widget _cellFor(int columnIndex) {
    final column = system.columns[columnIndex];
    // Les colonnes de barre ne portent pas de cellule (peintes en surcouche).
    if (column.kind == ScoreColumnKind.bar) return const SizedBox.shrink();
    final cell = row.cells[columnIndex];
    if (cell == null) return const SizedBox.shrink();
    return switch (cell.kind) {
      ScoreCellKind.unit => _UnitCell(
          cell: cell,
          partition: partition,
          fontSize: fontSize,
          transitions: transitions,
        ),
      ScoreCellKind.separator => _SeparatorCell(cell: cell, fontSize: fontSize),
      ScoreCellKind.lyric => _LyricCell(cell: cell, fontSize: fontSize),
      ScoreCellKind.reprise => _RepriseCell(
          cell: cell,
          width: system.columnWidths[columnIndex],
          fontSize: fontSize,
        ),
      ScoreCellKind.info => _InfoCell(cell: cell, fontSize: fontSize),
      ScoreCellKind.empty => const SizedBox.shrink(),
    };
  }
}

// ---- Cellules -----------------------------------------------------------------

class _UnitCell extends StatelessWidget {
  final ScoreCell cell;
  final Partition partition;
  final double fontSize;
  final Map<String, String> transitions;
  const _UnitCell({
    required this.cell,
    required this.partition,
    required this.fontSize,
    required this.transitions,
  });

  @override
  Widget build(BuildContext context) {
    final measureIndex = cell.measureIndex;
    final unitIndex = cell.unitIndex;
    final voiceId = cell.voiceId;
    if (measureIndex == null || unitIndex == null || voiceId == null) {
      return const SizedBox.shrink();
    }
    if (measureIndex >= partition.measures.length) return const SizedBox.shrink();
    final measure = partition.measures[measureIndex];
    if (unitIndex >= measure.units.length) return const SizedBox.shrink();
    final voiceData = measure.units[unitIndex].voices[voiceId];
    final tokens = visibleUnitTokens(voiceData, cell.clipStart, cell.clipEnd);

    Widget content;
    if (tokens.isEmpty) {
      content = const SizedBox.shrink();
    } else {
      content = Row(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          for (final token in tokens)
            _tokenWidget(token, voiceData, measure, unitIndex, voiceId),
        ],
      );
    }

    return Container(
      decoration: cell.active
          ? BoxDecoration(
              color: kHighlight,
              borderRadius: BorderRadius.circular(6),
              boxShadow: const [
                BoxShadow(color: kHighlightBorder, spreadRadius: 2),
              ],
            )
          : null,
      alignment: Alignment.center,
      child: content,
    );
  }

  Widget _tokenWidget(RhythmicToken token, UnitVoiceData? voiceData,
      ScoreMeasure measure, int unitIndex, String voiceId) {
    final baseStyle = TextStyle(
      fontFamily: kScoreFont,
      fontSize: fontSize,
      color: kInk,
      height: 1.25,
    );
    switch (token.type) {
      case 'hold':
        return Padding(
          padding: const EdgeInsets.symmetric(horizontal: 1),
          child: Text('–', style: baseStyle),
        );
      case 'dot':
      case 'comma':
        return Padding(
          padding: const EdgeInsets.symmetric(horizontal: 1),
          child: Text(token.written,
              style: baseStyle.copyWith(fontSize: fontSize * 0.9)),
        );
      case 'note':
        // Indication de transition automatique après modulation.
        final slot = voiceData?.slots
            .where((s) => s.tokenIndex == token.index)
            .firstOrNull;
        final position = slot?.position ?? '0/1';
        final transition = transitions['$voiceId:${measure.id}:$unitIndex:$position'];
        final marked = token.melisma ||
            (slot != null &&
                voiceData != null &&
                _eventHasMelisma(voiceData, position));
        final noteText = noteDisplayForToken(token);
        return _transitionNote(
          transition: transition,
          marked: marked,
          noteText: noteText,
          fontSize: fontSize,
        );
      default:
        return const SizedBox.shrink();
    }
  }

  bool _eventHasMelisma(UnitVoiceData voiceData, String position) {
    final event = voiceData.events[position];
    final melisma = event?['melisma'];
    return melisma is Map && (melisma['start'] == true || melisma['continue'] == true);
  }

  /// Note avec indication de transition éventuelle (exposant).
  Widget _transitionNote({
    required String? transition,
    required bool marked,
    required String noteText,
    required double fontSize,
  }) {
    final noteStyle = TextStyle(
      fontFamily: kScoreFont,
      fontSize: fontSize,
      color: kInk,
      height: 1.25,
      decoration: marked ? TextDecoration.underline : TextDecoration.none,
      decorationThickness: 1,
    );
    if (transition == null || transition.isEmpty) {
      return Text(noteText, style: noteStyle);
    }
    return Text.rich(
      TextSpan(children: [
        TextSpan(
          text: transition,
          style: TextStyle(
            fontFamily: kScoreFont,
            fontSize: fontSize * 0.68,
            fontWeight: FontWeight.w500,
            color: kInk,
          ),
        ),
        TextSpan(text: noteText, style: noteStyle),
      ]),
    );
  }
}

class _SeparatorCell extends StatelessWidget {
  final ScoreCell cell;
  final double fontSize;
  const _SeparatorCell({required this.cell, required this.fontSize});

  @override
  Widget build(BuildContext context) {
    final marker = cell.marker ?? '';
    if (marker == '!') {
      // Petite barre de groupe : tiret vertical court et épais.
      return Center(
        child: Container(
          width: 2,
          height: fontSize * 1.4,
          decoration: BoxDecoration(
            color: kInk,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
      );
    }
    return Center(
      child: Text(
        marker == ':' ? ':' : '',
        style: TextStyle(
          fontFamily: kScoreFont,
          fontSize: fontSize * 0.95,
          color: cell.leading ? kLeadingSep : kInkSoft,
        ),
      ),
    );
  }
}

class _LyricCell extends StatelessWidget {
  final ScoreCell cell;
  final double fontSize;
  const _LyricCell({required this.cell, required this.fontSize});

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: Padding(
        padding: EdgeInsets.only(top: fontSize * 0.1, bottom: fontSize * 0.15),
        child: Text(
          cell.text ?? '',
          maxLines: 1,
          softWrap: false,
          overflow: TextOverflow.visible,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontFamily: kScoreFont,
            fontSize: fontSize * kLyricScale,
            height: 1.3,
            color: kLyric,
          ),
        ),
      ),
    );
  }
}

class _RepriseCell extends StatelessWidget {
  final ScoreCell cell;
  final double width;
  final double fontSize;
  const _RepriseCell({
    required this.cell,
    required this.width,
    required this.fontSize,
  });

  @override
  Widget build(BuildContext context) {
    final marks = cell.marks ?? const <AnnotationMark>[];
    if (marks.isEmpty) return const SizedBox.shrink();
    final issueIds = cell.issueIds ?? const <String>{};
    final placements = <({AnnotationMark mark, double left})>[];
    var previousRight = 0.0;
    for (final mark in marks) {
      final markWidth = _repriseMarkWidth(mark, fontSize);
      var left = (mark.fractionOffset * width - 1)
          .clamp(0.0, math.max(0.0, width - markWidth))
          .toDouble();
      if (left < previousRight + 2) left = previousRight + 2;
      previousRight = left + markWidth;
      placements.add((mark: mark, left: left));
    }
    return SizedBox(
      width: width,
      height: fontSize * 1.5,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          for (final placement in placements)
            _RepriseMarkWidget(
              mark: placement.mark,
              fontSize: fontSize,
              left: placement.left,
              hasIssue: issueIds.contains(placement.mark.id),
            ),
        ],
      ),
    );
  }
}

double _repriseMarkWidth(AnnotationMark mark, double fontSize) =>
    textEm(mark.plain, 0.72) * fontSize + fontSize * 0.4 + 2;

class _RepriseMarkWidget extends StatelessWidget {
  final AnnotationMark mark;
  final double fontSize;
  final double left;
  final bool hasIssue;
  const _RepriseMarkWidget({
    required this.mark,
    required this.fontSize,
    required this.left,
    required this.hasIssue,
  });

  @override
  Widget build(BuildContext context) {
    final color = hasIssue ? kDanger : kAccent;
    return Positioned(
      left: left,
      top: 0,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: fontSize * 0.2),
        decoration: BoxDecoration(
          color: Colors.white,
          border: Border(
            left: BorderSide(color: color, width: 2),
            right: hasIssue ? BorderSide(color: color, width: 2) : BorderSide.none,
          ),
        ),
        child: Text(
          mark.displayText,
          maxLines: 1,
          style: TextStyle(
            fontFamily: kScoreFont,
            fontSize: fontSize * 0.72,
            fontWeight: FontWeight.w700,
            height: 1.5,
            color: color,
            decoration: hasIssue ? TextDecoration.underline : TextDecoration.none,
            decorationStyle: TextDecorationStyle.wavy,
          ),
        ),
      ),
    );
  }
}

class _InfoCell extends StatelessWidget {
  final ScoreCell cell;
  final double fontSize;
  const _InfoCell({required this.cell, required this.fontSize});

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: Padding(
        padding: EdgeInsets.only(top: fontSize * 0.1),
        child: Text(
          cell.text ?? '',
          maxLines: 1,
          softWrap: false,
          overflow: TextOverflow.visible,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontFamily: kScoreFont,
            fontSize: fontSize * kLyricScale,
            fontWeight: FontWeight.w700,
            color: kAccent,
          ),
        ),
      ),
    );
  }
}

// ---- Barres et accolade ---------------------------------------------------------

class _BarsPainter extends CustomPainter {
  final List<ScoreColumn> columns;
  final List<double> columnLeft;
  final List<double> columnWidths;
  final double dataLeft;
  final double braceWidth;
  final bool showBrace;
  final double musicHeight;
  final Color ink;

  const _BarsPainter({
    required this.columns,
    required this.columnLeft,
    required this.columnWidths,
    required this.dataLeft,
    required this.braceWidth,
    required this.showBrace,
    required this.musicHeight,
    required this.ink,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = ink
      ..strokeWidth = 2
      ..style = PaintingStyle.fill
      ..strokeCap = StrokeCap.round;

    // Accolade : chemin SVG du JS (viewBox 18×100) étiré sur braceWidth.
    if (showBrace && braceWidth > 0 && musicHeight > 0) {
      final path = Path()
        ..moveTo(braceWidth, 1)
        ..cubicTo(braceWidth * 6 / 18, 1, braceWidth * 9 / 18, musicHeight * 0.2,
            braceWidth * 9 / 18, musicHeight * 0.36)
        ..cubicTo(braceWidth * 9 / 18, musicHeight * 0.46,
            braceWidth * 5 / 18, musicHeight * 0.48, braceWidth * 1 / 18,
            musicHeight * 0.5)
        ..cubicTo(braceWidth * 5 / 18, musicHeight * 0.52,
            braceWidth * 9 / 18, musicHeight * 0.54, braceWidth * 9 / 18,
            musicHeight * 0.64)
        ..cubicTo(braceWidth * 9 / 18, musicHeight * 0.8, braceWidth * 6 / 18,
            musicHeight - 1, braceWidth, musicHeight - 1);
      canvas.drawPath(
        path,
        Paint()
          ..color = ink
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.4
          ..strokeJoin = StrokeJoin.round,
      );
    }

    // Grandes barres : une ou deux lignes verticales par colonne 'bar'.
    for (var i = 0; i < columns.length; i++) {
      final column = columns[i];
      if (column.kind != ScoreColumnKind.bar) continue;
      final w = columnWidths[i];
      if (w <= 0) continue;
      final cx = columnLeft[i] - dataLeft + w / 2;
      final top = 2.0;
      final bottom = musicHeight - 2;
      if (column.doubleBar) {
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromLTWH(cx - 4.5, top, 2, bottom - top),
            const Radius.circular(2),
          ),
          paint,
        );
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromLTWH(cx + 2.5, top, 2, bottom - top),
            const Radius.circular(2),
          ),
          paint,
        );
      } else {
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromLTWH(cx - 1, top, 2, bottom - top),
            const Radius.circular(2),
          ),
          paint,
        );
      }
    }
  }

  @override
  bool shouldRepaint(_BarsPainter old) =>
      old.musicHeight != musicHeight ||
      old.showBrace != showBrace ||
      old.braceWidth != braceWidth ||
      old.columnWidths != columnWidths;
}
