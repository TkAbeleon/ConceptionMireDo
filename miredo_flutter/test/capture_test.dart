/// Capture visuelle de l'application (rendu du moteur de test, sans GPU) :
/// produit une image PNG de l'éditeur avec la partition 446 chargée, pour
/// contrôle visuel humain et preuve de rendu. Ce test ne compare pas à un
/// golden figé (généré une fois puis copié hors des tests).
library;

import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:miredo_flutter/app/miredo_app.dart';
import 'package:miredo_flutter/data/mrd/mrd_codec.dart';

void main() {
  testWidgets('Capture de l\'éditeur avec la partition 446', (tester) async {
    tester.view.physicalSize = const Size(1400, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final raw = File('assets/partitions/partition-446.mrd').readAsStringSync();
    final partition = hydrate(jsonDecode(raw) as Map<String, dynamic>);
    await tester.pumpWidget(RepaintBoundary(child: MireDoApp(initialPartition: partition)));
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pump(const Duration(milliseconds: 200));

    expect(tester.takeException(), isNull);

    final element = find.byType(RepaintBoundary).first.evaluate().single;
    final boundary = element.renderObject! as RenderRepaintBoundary;
    // toImage/toByteData sont de vrais appels asynchrones du moteur :
    // ils doivent passer par runAsync pour ne pas bloquer la zone de test.
    await tester.runAsync(() async {
      final image = await boundary.toImage(pixelRatio: 1.0);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      File('capture-editor-446.png').writeAsBytesSync(bytes!.buffer.asUint8List());
    });
  });
}
