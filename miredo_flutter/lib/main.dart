/// Point d'entrée de l'application MireDo Flutter.
///
/// Au démarrage : la partition réelle `partition-446.mrd` embarquée est
/// chargée en démo (fichier réel du dépôt, inchangé).
library;

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;

import 'app/miredo_app.dart';
import 'domain/model/partition.dart';
import 'data/mrd/mrd_codec.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  Partition? initial;
  try {
    final raw = await rootBundle.loadString('assets/partitions/partition-446.mrd');
    initial = hydrate(jsonDecode(raw) as Map<String, dynamic>);
  } catch (_) {
    initial = null;
  }
  runApp(MireDoApp(initialPartition: initial));
}
