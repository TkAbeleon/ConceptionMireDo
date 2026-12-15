import 'package:material_ui/material_ui.dart';

import 'widgets/score_viewer_page.dart';

void main() {
  runApp(const MireDoApp());
}

/// Application MireDo — lecteur de partitions .mrd et générateur de
/// tableaux rythmiques.
class MireDoApp extends StatelessWidget {
  const MireDoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MireDo — Lecteur de partitions',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF3C6E57),
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: const Color(0xFFF4F6F2),
      ),
      home: const ScoreViewerPage(),
    );
  }
}
