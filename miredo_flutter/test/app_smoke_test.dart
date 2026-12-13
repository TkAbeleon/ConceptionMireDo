/// Test de fumée de démarrage de l'application : la partition réelle
/// `partition-446.mrd` embarquée doit se charger et l'éditeur s'afficher.
///
/// Ne remplace pas le harnais AOT (`tool/aot_smoke.dart`) : `flutter test`
/// s'exécute en JIT et ne détecte pas les erreurs de sous-typage AOT ; il
/// vérifie en revanche que l'arbre de widgets se construit.
library;

import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart' show LogicalKeyboardKey;
import 'package:flutter_test/flutter_test.dart';

import 'package:miredo_flutter/app/miredo_app.dart';
import 'package:miredo_flutter/data/mrd/mrd_codec.dart';
import 'package:miredo_flutter/domain/model/partition.dart';
import 'package:miredo_flutter/presentation/editor/editor_screen.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('L\'application démarre avec la partition 446 et affiche l\'éditeur',
      (tester) async {
    final raw = File('assets/partitions/partition-446.mrd').readAsStringSync();
    final partition = hydrate(jsonDecode(raw) as Map<String, dynamic>);

    await tester.pumpWidget(MireDoApp(initialPartition: partition));
    // Pumps à durée fixe : certains widgets matériels (chips, onglets)
    // replanifient des trames et rendent pumpAndSettle interminable.
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.byType(EditorScreen), findsOneWidget);
    expect(find.text('446. Atolotro anao ny tenako, ry Raiko'), findsOneWidget);
    // Le bandeau de statut confirme le chargement.
    expect(find.textContaining('chargée'), findsOneWidget);
    // Aucune erreur de construction ne doit être signalée.
    expect(tester.takeException(), isNull);
  });

  testWidgets('Erreur de chargement visible au lieu d\'un écran vide', (tester) async {
    await tester.pumpWidget(const MireDoApp(
      initialPartition: null,
      loadError: 'Partition de démonstration non chargée : test',
    ));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.byType(EditorScreen), findsOneWidget);
    expect(find.textContaining('non chargée'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Toucher la partition sélectionne l\'unité touchée', (tester) async {
    final raw = File('assets/partitions/partition-446.mrd').readAsStringSync();
    final partition = hydrate(jsonDecode(raw) as Map<String, dynamic>);
    await tester.pumpWidget(MireDoApp(initialPartition: partition));
    await tester.pump(const Duration(milliseconds: 100));

    // Touche la zone de rendu (en haut de l'écran).
    await tester.tapAt(const Offset(450, 220));
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.textContaining('Sélection :'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Mode notes clavier : la touche m édite l\'unité sélectionnée', (tester) async {
    await tester.pumpWidget(const MireDoApp(initialPartition: null));
    await tester.pump(const Duration(milliseconds: 100));

    // Active le clavier Sol-fa.
    await tester.tap(find.text('Clavier Sol-fa'));
    await tester.pump(const Duration(milliseconds: 100));

    // Saisit « m » : l'unité sélectionnée (mesure 1, unité 1, soprano) passe
    // de « d » à « m » — la source reste la vérité éditoriale. Le bandeau de
    // statut (toujours visible) confirme l'édition.
    await tester.sendKeyDownEvent(LogicalKeyboardKey.keyM);
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.textContaining('Édité : « m »'), findsOneWidget);
    expect(tester.takeException(), isNull);

    // Flèche droite puis « s » : l'unité suivante devient « s ».
    await tester.sendKeyDownEvent(LogicalKeyboardKey.arrowRight);
    await tester.pump(const Duration(milliseconds: 50));
    await tester.sendKeyDownEvent(LogicalKeyboardKey.keyS);
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.textContaining('Édité : « s » à mesure 1, unité 2'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
