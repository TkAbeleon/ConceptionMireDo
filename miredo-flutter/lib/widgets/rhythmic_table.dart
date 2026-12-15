import 'package:material_ui/material_ui.dart';

import '../models/rhythmic_templates.dart';
import '../models/score_layout.dart';
import '../state/rhythmic_generator_controller.dart';
import 'editable_cell.dart';

/// Rendu du tableau rythmique.
///
/// Port de `renderScore()` : les grandes barres traversent toutes les lignes,
/// les marqueurs fixes (`:` et `|`) ont leur propre colonne répétée sur chaque
/// ligne, et les cellules éditables sont des champs de saisie indépendants.
///
/// Le tableau défile horizontalement si le contenu dépasse la largeur
/// disponible, comme `.preview-scroll` en CSS.
class RhythmicTable extends StatelessWidget {
  const RhythmicTable({super.key, required this.controller});

  final RhythmicGeneratorController controller;

  static const double _barWidth = 17;
  static const double _lineNumberWidth = 40;

  double _columnWidth(ScoreColumn column) => switch (column) {
        BarColumn() => _barWidth,
        MarkerColumn(:final marker) =>
          marker == kSmallBarMarker ? 20 : 22,
        EditableColumn() => kEditableCellWidth,
      };

  @override
  Widget build(BuildContext context) {
    final lineCount = controller.lineCount;
    final totalHeight = lineCount * kScoreRowHeight;
    final columns = buildScoreColumns(controller.measures);

    return SizedBox(
      height: totalHeight,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _LineNumbers(lineCount: lineCount),
            for (final column in columns) _buildColumn(column, lineCount),
          ],
        ),
      ),
    );
  }

  Widget _buildColumn(ScoreColumn column, int lineCount) {
    return SizedBox(
      width: _columnWidth(column),
      height: lineCount * kScoreRowHeight,
      child: switch (column) {
        BarColumn() => const _MajorBar(),
        MarkerColumn(:final marker) => _MarkerColumn(
            marker: marker,
            lineCount: lineCount,
          ),
        EditableColumn(
          :final measureId,
          :final measureIndex,
          :final cellIndex
        ) =>
          _EditableColumn(
            controller: controller,
            measureId: measureId,
            measureIndex: measureIndex,
            cellIndex: cellIndex,
            lineCount: lineCount,
          ),
      },
    );
  }
}

/// Numéros de ligne (`01`, `02`, …) alignés sur les lignes du tableau.
class _LineNumbers extends StatelessWidget {
  const _LineNumbers({required this.lineCount});

  final int lineCount;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: RhythmicTable._lineNumberWidth,
      height: lineCount * kScoreRowHeight,
      child: Column(
        children: [
          for (var row = 0; row < lineCount; row++)
            SizedBox(
              height: kScoreRowHeight,
              child: Align(
                alignment: Alignment.centerLeft,
                child: Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: Text(
                    '${row + 1}'.padLeft(2, '0'),
                    style: const TextStyle(
                      fontSize: 10.9,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFFA0A9B8),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Grande barre : trait vertical continu traversant toutes les lignes.
class _MajorBar extends StatelessWidget {
  const _MajorBar();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        width: 3,
        // `margin: 7px 0` du ::before CSS, rapporté à toute la hauteur.
        margin: const EdgeInsets.symmetric(vertical: 7),
        decoration: BoxDecoration(
          color: ScoreColors.lineStrong,
          borderRadius: BorderRadius.circular(2),
        ),
      ),
    );
  }
}

/// Colonne de marqueurs fixes répétés sur chaque ligne.
class _MarkerColumn extends StatelessWidget {
  const _MarkerColumn({required this.marker, required this.lineCount});

  final String marker;
  final int lineCount;

  @override
  Widget build(BuildContext context) {
    final isSmallBar = marker == kSmallBarMarker;
    return Column(
      children: [
        for (var row = 0; row < lineCount; row++)
          SizedBox(
            height: kScoreRowHeight,
            child: Center(
              child: Semantics(
                label: isSmallBar
                    ? 'Petite barre, ligne ${row + 1}'
                    : 'Repère deux-points, ligne ${row + 1}',
                readOnly: true,
                child: Text(
                  marker,
                  style: TextStyle(
                    fontFamily: isSmallBar ? 'monospace' : 'serif',
                    fontSize: isSmallBar ? 20.8 : 20,
                    fontWeight: FontWeight.w700,
                    height: 1.2,
                    color: ScoreColors.marker,
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// Colonne de cellules éditables pour une unité rythmique.
class _EditableColumn extends StatelessWidget {
  const _EditableColumn({
    required this.controller,
    required this.measureId,
    required this.measureIndex,
    required this.cellIndex,
    required this.lineCount,
  });

  final RhythmicGeneratorController controller;
  final int measureId;
  final int measureIndex;
  final int cellIndex;
  final int lineCount;

  @override
  Widget build(BuildContext context) {
    final measure = controller.measures
        .where((m) => m.id == measureId)
        .firstOrNull;
    return Column(
      children: [
        for (var row = 0; row < lineCount; row++)
          Builder(
            builder: (context) {
              final value =
                  measure != null &&
                          row < measure.cells.length &&
                          cellIndex < measure.cells[row].length
                      ? measure.cells[row][cellIndex]
                      : '';
              return EditableCell(
                key: ValueKey('$measureId-$row-$cellIndex'),
                measureId: measureId,
                rowIndex: row,
                cellIndex: cellIndex,
                measureIndex: measureIndex,
                value: value,
                onChanged: (text) => controller.updateCell(
                  measureId,
                  row,
                  cellIndex,
                  text,
                ),
              );
            },
          ),
      ],
    );
  }
}
