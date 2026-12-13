/// Application MireDo Flutter : thème et navigation.
library;

import 'package:flutter/material.dart';

import '../presentation/editor/editor_screen.dart';
import '../domain/model/partition.dart';

class MireDoApp extends StatelessWidget {
  final Partition? initialPartition;
  final String? loadError;
  const MireDoApp({super.key, this.initialPartition, this.loadError});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MireDo',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF3F51B5)),
        useMaterial3: true,
        fontFamily: 'Roboto',
      ),
      home: EditorScreen(initialPartition: initialPartition, initialError: loadError),
    );
  }
}
