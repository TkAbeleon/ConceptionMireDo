import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/services.dart';
import 'package:soundfont_kit/soundfont_kit.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  
  test('list soundfont presets', () async {
    final sf = await SoundFontFile.fromAsset('assets/soundfonts/miredo.sf2');
    print('Presets count: ${sf.presets.length}');
    
    // Afficher les presets avec "organ" ou "choir" ou "piano"
    for (final p in sf.presets) {
      final name = p.name.toLowerCase();
      if (name.contains('organ') || name.contains('choir') || name.contains('piano') || 
          name.contains('drawbar') || name.contains('pipe')) {
        print('  bank=${p.bank} program=${p.program} name=${p.name}');
      }
    }
    
    // Afficher les 30 premiers presets
    print('First 30 presets:');
    for (var i = 0; i < 30 && i < sf.presets.length; i++) {
      final p = sf.presets[i];
      print('  bank=${p.bank} program=${p.program} name=${p.name}');
    }
  });
}
