import 'rhythmic_templates.dart';

/// Une mesure du tableau rythmique.
///
/// Port de l'objet `measure` de `generateur-tableaux-rythmiques/script.js` :
/// - [id] : identifiant unique.
/// - [signature] : signature rythmique (ex. `4/4`).
/// - [cells] : `cells[row][cellIndex]` — une ligne par portée et une colonne
///   éditable par unité rythmique. Les marqueurs fixes (`:` et `|`) n'y figurent
///   pas : ils occupent leurs propres colonnes hors de cette matrice.
class Measure {
  Measure({
    required this.id,
    required this.signature,
    required this.cells,
  });

  final int id;
  String signature;
  List<List<String>> cells;

  /// Nombre de cellules éditables par ligne pour cette mesure.
  int get editableCellCount =>
      templateForSignature(signature).length + 1;

  /// Construit une mesure vierge avec [lineCount] lignes.
  factory Measure.empty({
    required int id,
    required String signature,
    required int lineCount,
  }) {
    final width = templateForSignature(signature).length + 1;
    return Measure(
      id: id,
      signature: signature,
      cells: List.generate(
        lineCount,
        (_) => List<String>.filled(width, ''),
      ),
    );
  }

  /// Réinitialise les cellules (changement de signature).
  void resetCells(int lineCount) {
    cells = Measure.empty(
      id: id,
      signature: signature,
      lineCount: lineCount,
    ).cells;
  }

  /// Ajuste le nombre de lignes en conservant les valeurs des lignes
  /// restantes, comme `setLineCount` dans le JS.
  void resizeLines(int lineCount) {
    final width = templateForSignature(signature).length + 1;
    while (cells.length < lineCount) {
      cells.add(List<String>.filled(width, ''));
    }
    if (cells.length > lineCount) {
      cells.length = lineCount;
    }
  }
}
