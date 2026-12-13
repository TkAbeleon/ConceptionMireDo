/// Point d'entrée de l'application MireDo Flutter.
///
/// Au démarrage : la partition réelle `partition-446.mrd` embarquée est
/// chargée en démo (fichier réel du dépôt, inchangé).
///
/// Robustesse (consigne : ne jamais masquer une erreur par un écran vide) :
/// - toute erreur de construction d'un widget est affichée par un écran
///   d'erreur explicite (`ErrorWidget.builder`), y compris en release ;
/// - les erreurs hors zone `runApp` sont capturées par `runZonedGuarded`
///   et tracées (elles apparaissent dans `logcat` sur Android et sur la
///   sortie standard sur Linux) ;
/// - l'échec du chargement de la partition de démonstration est signalé
///   dans le bandeau de statut au lieu de rester silencieux.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show FlutterErrorDetails;
import 'package:flutter/material.dart' show ErrorWidget;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;

import 'app/miredo_app.dart';
import 'domain/model/partition.dart';
import 'data/mrd/mrd_codec.dart';

Future<void> main() async {
  await runZonedGuarded(() async {
    WidgetsFlutterBinding.ensureInitialized();
    FlutterError.onError = (details) {
      FlutterError.presentError(details);
      debugPrint('MireDo — erreur de rendu : ${details.exception}');
    };
    ErrorWidget.builder = (details) => MireDoErrorView(details: details);

    Partition? initial;
    String? loadError;
    try {
      final raw = await rootBundle.loadString('assets/partitions/partition-446.mrd');
      initial = hydrate(jsonDecode(raw) as Map<String, dynamic>);
    } catch (error) {
      loadError = 'Partition de démonstration non chargée : $error';
    }
    runApp(MireDoApp(initialPartition: initial, loadError: loadError));
  }, (error, stack) {
    debugPrint('MireDo — erreur non interceptée : $error\n$stack');
  });
}

/// Écran d'erreur visible même en release : sans thème ni dépendance, pour
/// rester affichable quel que soit l'état de l'application.
class MireDoErrorView extends StatelessWidget {
  final FlutterErrorDetails details;
  const MireDoErrorView({super.key, required this.details});

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.ltr,
      child: Container(
        color: const Color(0xFF6D1313),
        padding: const EdgeInsets.all(24),
        alignment: Alignment.topLeft,
        child: DefaultTextStyle(
          style: const TextStyle(color: Color(0xFFFFE0E0), fontSize: 14, height: 1.4),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Une erreur MireDo est survenue',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 12),
                Text(details.exception.toString()),
                if (details.stack != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    details.stack.toString().split('\n').take(12).join('\n'),
                    style: const TextStyle(fontSize: 11, fontFamily: 'monospace'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
