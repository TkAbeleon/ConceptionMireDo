import 'package:flutter/foundation.dart';

import '../models/measure.dart';
import '../models/rhythmic_templates.dart';

/// État du générateur de tableaux rythmiques.
///
/// Port fidèle de la logique de `generateur-tableaux-rythmiques/script.js` :
/// nombre de lignes, liste de mesures, signatures par mesure, cellules
/// éditables. Toute mutation appelle [notifyListeners] (équivalent des
/// appels à `render()` du JS).
class RhythmicGeneratorController extends ChangeNotifier {
  RhythmicGeneratorController() {
    // Exemple initial du JS : cinq mesures en 4/4.
    addMeasures(kDefaultSignature, 5);
  }

  static const int minLines = 1;
  static const int maxLines = 30;
  static const int maxMeasuresPerAdd = 30;

  int _lineCount = 4;
  int _nextMeasureId = 1;
  final List<Measure> measures = [];

  int get lineCount => _lineCount;
  int get measureCount => measures.length;

  /// Équivalent de `clampInteger` : parse, borne, ou [fallback] si invalide.
  static int clampInteger(Object? value, int min, int max, int fallback) {
    final parsed = switch (value) {
      int v => v,
      String s => int.tryParse(s.trim()),
      _ => null,
    };
    if (parsed == null) return fallback;
    return parsed.clamp(min, max);
  }

  Measure _createMeasure(String signature) => Measure.empty(
        id: _nextMeasureId++,
        signature: signature,
        lineCount: _lineCount,
      );

  /// `setLineCount` : ajuste le nombre de lignes de toutes les mesures en
  /// conservant les valeurs des lignes restantes.
  void setLineCount(Object? value) {
    final newCount = clampInteger(value, minLines, maxLines, _lineCount);
    if (newCount == _lineCount) {
      _syncLineCountDisplay();
      return;
    }
    _lineCount = newCount;
    for (final measure in measures) {
      measure.resizeLines(_lineCount);
    }
    _syncLineCountDisplay();
    notifyListeners();
  }

  void _syncLineCountDisplay() {
    lineCountRevision++;
  }

  /// Incrémenté quand [lineCount] change pour que les champs de saisie
  /// reflètent la valeur normalisée (comme `input.value = String(lineCount)`).
  int lineCountRevision = 0;

  /// `addMeasures` : ajoute [quantity] mesures d'une signature.
  void addMeasures(String signature, Object? quantity) {
    final count = clampInteger(quantity, 1, maxMeasuresPerAdd, 1);
    for (var i = 0; i < count; i++) {
      measures.add(_createMeasure(signature));
    }
    notifyListeners();
  }

  /// `changeMeasureSignature` : change la signature et réinitialise les
  /// cellules de la mesure. Refuse les signatures sans modèle.
  void changeMeasureSignature(int measureId, String newSignature) {
    final measure = measures.where((m) => m.id == measureId).firstOrNull;
    if (measure == null || !hasRhythmicTemplate(newSignature)) return;
    measure.signature = newSignature;
    measure.resetCells(_lineCount);
    notifyListeners();
  }

  /// `removeMeasure`.
  void removeMeasure(int measureId) {
    measures.removeWhere((m) => m.id == measureId);
    notifyListeners();
  }

  /// `updateEditableCell` : écrit dans une cellule éditable.
  void updateCell(int measureId, int rowIndex, int cellIndex, String value) {
    final measure = measures.where((m) => m.id == measureId).firstOrNull;
    if (measure == null ||
        rowIndex < 0 ||
        rowIndex >= measure.cells.length ||
        cellIndex < 0 ||
        cellIndex >= measure.cells[rowIndex].length) {
      return;
    }
    measure.cells[rowIndex][cellIndex] = value;
  }

  /// Bouton « Tout effacer ».
  void clearMeasures() {
    measures.clear();
    notifyListeners();
  }
}
