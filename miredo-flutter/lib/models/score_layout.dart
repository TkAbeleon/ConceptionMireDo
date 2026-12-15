import 'measure.dart';
import 'rhythmic_templates.dart';

/// Description des colonnes de la grille du tableau rythmique.
///
/// Port de la construction de `columns` dans `renderScore()` du JS :
/// - une grande barre au début ;
/// - pour chaque mesure : colonnes éditables entrelacées avec les marqueurs
///   fixes (`:` séparateur, `|` petite barre), puis une grande barre de fin.
///
/// Les grandes barres traversent toutes les lignes ; les marqueurs fixes et
/// les cellules éditables occupent chacun une colonne et chaque ligne.
sealed class ScoreColumn {
  const ScoreColumn();
}

/// Grande barre verticale traversant toutes les lignes.
final class BarColumn extends ScoreColumn {
  const BarColumn(this.key);
  final String key;
}

/// Marqueur fixe non éditable (`':'` ou `'|'`).
final class MarkerColumn extends ScoreColumn {
  const MarkerColumn(this.marker);
  final String marker;
}

/// Cellule éditable : une par ligne et par unité rythmique.
final class EditableColumn extends ScoreColumn {
  const EditableColumn({
    required this.measureId,
    required this.measureIndex,
    required this.cellIndex,
  });

  final int measureId;

  /// Index de la mesure dans la liste (base 0), pour les libellés.
  final int measureIndex;

  /// Index de la cellule éditable dans la ligne de la mesure (base 0).
  final int cellIndex;
}

/// Construit la liste ordonnée des colonnes, comme le JS.
List<ScoreColumn> buildScoreColumns(List<Measure> measures) {
  final columns = <ScoreColumn>[const BarColumn('start')];
  for (var measureIndex = 0; measureIndex < measures.length; measureIndex++) {
    final measure = measures[measureIndex];
    final markers = templateForSignature(measure.signature);
    for (var cellIndex = 0; cellIndex <= markers.length; cellIndex++) {
      columns.add(EditableColumn(
        measureId: measure.id,
        measureIndex: measureIndex,
        cellIndex: cellIndex,
      ));
      if (cellIndex < markers.length) {
        columns.add(MarkerColumn(markers[cellIndex]));
      }
    }
    columns.add(BarColumn('end-${measure.id}'));
  }
  return columns;
}
