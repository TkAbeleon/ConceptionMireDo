import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:miredo_flutter/state/rhythmic_generator_controller.dart';
import 'package:miredo_flutter/widgets/rhythmic_generator_page.dart';
import 'package:miredo_flutter/widgets/rhythmic_table.dart';

void main() {
  group('RhythmicTable', () {
    testWidgets('5 mesures 4/4, 4 lignes : 80 champs éditables',
        (tester) async {
      final controller = RhythmicGeneratorController();
      addTearDown(controller.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: RhythmicTable(controller: controller),
          ),
        ),
      );

      // 5 mesures × 4 cellules éditables × 4 lignes.
      expect(find.byType(TextField), findsNWidgets(80));
      // Repères ':' : 2 par mesure et par ligne → 40.
      expect(find.text(':'), findsNWidgets(40));
      // Petites barres '|' : 1 par mesure et par ligne → 20.
      expect(find.text('|'), findsNWidgets(20));
      // Grandes barres : 1 initiale + 1 par mesure = 6.
      final bars = tester.widgetList<Container>(find.byType(Container)).where(
        (c) {
          final d = c.decoration;
          return d is BoxDecoration &&
              d.color == const Color(0xFF26344B);
        },
      );
      expect(bars, hasLength(6));
      // Numéros de ligne 01 à 04.
      expect(find.text('01'), findsOneWidget);
      expect(find.text('04'), findsOneWidget);
    });

    testWidgets('la saisie met à jour le modèle, les marqueurs restent fixes',
        (tester) async {
      final controller = RhythmicGeneratorController();
      addTearDown(controller.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: RhythmicTable(controller: controller),
          ),
        ),
      );

      await tester.enterText(find.byType(TextField).first, 'd');
      expect(controller.measures.first.cells[0][0], 'd');

      // Les marqueurs fixes ne sont pas des champs de saisie :
      // le nombre de TextField reste exactement celui des cellules éditables.
      expect(find.byType(TextField), findsNWidgets(80));
    });

    testWidgets('signatures variées : 2/4 et 9/8', (tester) async {
      final controller = RhythmicGeneratorController();
      addTearDown(controller.dispose);
      controller.clearMeasures();
      controller.addMeasures('2/4', 1);
      controller.addMeasures('9/8', 1);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: RhythmicTable(controller: controller),
          ),
        ),
      );

      // 2/4 : 2 cellules × 4 lignes = 8 ; 9/8 : 9 cellules × 4 lignes = 36.
      expect(find.byType(TextField), findsNWidgets(44));
      // 9/8 : 2 petites barres par ligne → 8 '|' ; 2/4 : aucun.
      expect(find.text('|'), findsNWidgets(8));
      // 2/4 : 1 ':' par ligne (4) ; 9/8 : 6 ':' par ligne (24) → 28.
      expect(find.text(':'), findsNWidgets(28));
    });
  });

  group('RhythmicGeneratorPage', () {
    void useLargeSurface(WidgetTester tester) {
      tester.view.physicalSize = const Size(1400, 4000);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
    }

    testWidgets('affiche la structure complète et les 5 mesures initiales',
        (tester) async {
      useLargeSurface(tester);
      await tester.pumpWidget(const MaterialApp(home: RhythmicGeneratorPage()));
      await tester.pumpAndSettle();

      expect(find.text('Générateur de tableaux rythmiques'), findsOneWidget);
      expect(find.text('Séquence des mesures'), findsOneWidget);
      expect(find.text('Aperçu du tableau'), findsOneWidget);
      expect(find.text('4 lignes · 5 mesures'), findsOneWidget);
      expect(find.text('Mesure 1'), findsOneWidget);
      expect(find.text('Mesure 5'), findsOneWidget);
      expect(find.text('Imprimer / PDF'), findsOneWidget);
      expect(find.text('Ajouter'), findsOneWidget);
    });

    testWidgets('ajouter une mesure 4/4 via le bouton', (tester) async {
      useLargeSurface(tester);
      await tester.pumpWidget(const MaterialApp(home: RhythmicGeneratorPage()));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();

      expect(find.text('Mesure 6'), findsOneWidget);
      expect(find.text('4 lignes · 6 mesures'), findsOneWidget);
    });

    testWidgets('le stepper + ajoute une ligne', (tester) async {
      useLargeSurface(tester);
      await tester.pumpWidget(const MaterialApp(home: RhythmicGeneratorPage()));
      await tester.pumpAndSettle();

      await tester.tap(find.text('+'));
      await tester.pumpAndSettle();

      expect(find.text('5 lignes · 5 mesures'), findsOneWidget);
      expect(find.text('05'), findsOneWidget);
    });

    testWidgets('tout effacer affiche l’état vide', (tester) async {
      useLargeSurface(tester);
      await tester.pumpWidget(const MaterialApp(home: RhythmicGeneratorPage()));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Tout effacer'));
      await tester.pumpAndSettle();

      expect(find.text('Aucune mesure pour le moment'), findsOneWidget);
      // Il ne reste que les 2 champs du panneau (lignes + quantité),
      // plus aucune cellule éditable du tableau.
      expect(find.byType(TextField), findsNWidgets(2));
    });
  });
}
