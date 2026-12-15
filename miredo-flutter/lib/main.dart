import 'package:material_ui/material_ui.dart';

import 'widgets/rhythmic_generator_page.dart';

void main() {
  runApp(const MireDoApp());
}

/// Application MireDo — port Flutter du générateur de tableaux rythmiques.
class MireDoApp extends StatelessWidget {
  const MireDoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MireDo — Générateur de tableaux rythmiques',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF425BD5),
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: const Color(0xFFF5F7FB),
        fontFamily: 'Inter',
      ),
      home: const RhythmicGeneratorPage(),
    );
  }
}
