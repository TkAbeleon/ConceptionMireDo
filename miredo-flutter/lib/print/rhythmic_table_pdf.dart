import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../models/rhythmic_templates.dart';
import '../models/score_layout.dart';
import '../state/rhythmic_generator_controller.dart';

/// Hauteur d'une ligne du tableau dans le PDF (points).
const double _pdfRowHeight = 24;

/// Génère le PDF du tableau rythmique pour « Imprimer / PDF ».
///
/// Reproduit la structure du tableau écran : grandes barres continues,
/// marqueurs `:` et `|` fixes par ligne, cellules éditables centrées.
Future<Uint8List> buildRhythmicTablePdf(
  RhythmicGeneratorController controller,
) async {
  final columns = buildScoreColumns(controller.measures);
  final lineCount = controller.lineCount;

  double widthOf(ScoreColumn column) => switch (column) {
        BarColumn() => 7,
        MarkerColumn(:final marker) => marker == kSmallBarMarker ? 9 : 10,
        EditableColumn() => 30,
      };

  pw.Widget cellFor(ScoreColumn column, int row) {
    return switch (column) {
      BarColumn() => pw.Container(
          height: _pdfRowHeight,
          alignment: pw.Alignment.center,
          child: pw.Container(
            width: 1.4,
            height: _pdfRowHeight - 4,
            color: PdfColors.grey900,
          ),
        ),
      MarkerColumn(:final marker) => pw.Container(
          height: _pdfRowHeight,
          alignment: pw.Alignment.center,
          child: pw.Text(
            marker,
            style: pw.TextStyle(
              font: marker == kSmallBarMarker
                  ? pw.Font.courierBold()
                  : pw.Font.timesBold(),
              fontSize: marker == kSmallBarMarker ? 13 : 14,
            ),
          ),
        ),
      EditableColumn(
        :final measureId,
        :final cellIndex,
      ) =>
        pw.Container(
          height: _pdfRowHeight,
          alignment: pw.Alignment.center,
          padding: const pw.EdgeInsets.symmetric(horizontal: 2),
          child: pw.Text(
            _cellValue(controller, measureId, row, cellIndex),
            maxLines: 1,
            overflow: pw.TextOverflow.clip,
            textAlign: pw.TextAlign.center,
            style: const pw.TextStyle(fontSize: 10),
          ),
        ),
    };
  }

  final doc = pw.Document();
  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4.landscape,
      margin: const pw.EdgeInsets.all(28),
      build: (context) => [
        pw.Text(
          'Générateur de tableaux rythmiques',
          style: pw.TextStyle(
            fontSize: 16,
            fontWeight: pw.FontWeight.bold,
          ),
        ),
        pw.SizedBox(height: 4),
        pw.Text(
          '${controller.lineCount} ligne'
          '${controller.lineCount > 1 ? 's' : ''} · '
          '${controller.measureCount} mesure'
          '${controller.measureCount > 1 ? 's' : ''}',
          style: const pw.TextStyle(fontSize: 10, color: PdfColors.grey700),
        ),
        pw.SizedBox(height: 12),
        pw.Table(
          columnWidths: {
            for (var i = 0; i < columns.length; i++)
              i: pw.FixedColumnWidth(widthOf(columns[i])),
          },
          defaultVerticalAlignment: pw.TableCellVerticalAlignment.middle,
          children: [
            for (var row = 0; row < lineCount; row++)
              pw.TableRow(
                children: [
                  for (final column in columns) cellFor(column, row),
                ],
              ),
          ],
        ),
      ],
    ),
  );
  return doc.save();
}

String _cellValue(
  RhythmicGeneratorController controller,
  int measureId,
  int row,
  int cellIndex,
) {
  for (final measure in controller.measures) {
    if (measure.id == measureId &&
        row < measure.cells.length &&
        cellIndex < measure.cells[row].length) {
      return measure.cells[row][cellIndex];
    }
  }
  return '';
}
