import 'package:material_ui/material_ui.dart';

import '../models/measure.dart';
import '../models/rhythmic_templates.dart';
import '../state/rhythmic_generator_controller.dart';
import 'editable_cell.dart' show ScoreColors;

/// « Séquence des mesures » : un chip par mesure avec choix de signature
/// et bouton de suppression. Port de `renderMeasureList()`.
class MeasureList extends StatelessWidget {
  const MeasureList({
    super.key,
    required this.controller,
    required this.onClear,
  });

  final RhythmicGeneratorController controller;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Séquence des mesures',
                  style: TextStyle(
                    fontSize: 16.6,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.3,
                    color: ScoreColors.text,
                  ),
                ),
                SizedBox(height: 5),
                Text(
                  'Chaque mesure peut avoir sa propre signature.',
                  style: TextStyle(fontSize: 12.8, color: ScoreColors.muted),
                ),
              ],
            ),
            TextButton(
              onPressed: onClear,
              style: TextButton.styleFrom(
                foregroundColor: const Color(0xFF7B8598),
                padding: const EdgeInsets.symmetric(horizontal: 0, vertical: 7),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: const Text(
                'Tout effacer',
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 14),
        Wrap(
          spacing: 9,
          runSpacing: 9,
          children: [
            for (var i = 0; i < controller.measures.length; i++)
              _MeasureChip(
                index: i,
                measure: controller.measures[i],
                controller: controller,
              ),
          ],
        ),
      ],
    );
  }
}

class _MeasureChip extends StatelessWidget {
  const _MeasureChip({
    required this.index,
    required this.measure,
    required this.controller,
  });

  final int index;
  final Measure measure;
  final RhythmicGeneratorController controller;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(11, 5, 6, 5),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: const Color(0xFFDFE4F3)),
        borderRadius: BorderRadius.circular(9),
        boxShadow: const [
          BoxShadow(
            color: Color(0x096B2B4E),
            blurRadius: 10,
            offset: Offset(0, 3),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Mesure ${index + 1}',
            style: const TextStyle(
              fontSize: 12.3,
              fontWeight: FontWeight.w800,
              color: Color(0xFF4A5874),
            ),
          ),
          const SizedBox(width: 8),
          DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              value: measure.signature,
              isDense: true,
              icon: const Icon(Icons.keyboard_arrow_down,
                  size: 16, color: ScoreColors.accent),
              style: const TextStyle(
                fontSize: 12.3,
                fontWeight: FontWeight.w800,
                color: ScoreColors.accent,
              ),
              items: [
                for (final signature in kSignatureOptions)
                  DropdownMenuItem(value: signature, child: Text(signature)),
              ],
              onChanged: (value) {
                if (value != null) {
                  controller.changeMeasureSignature(measure.id, value);
                }
              },
            ),
          ),
          const SizedBox(width: 2),
          Tooltip(
            message: 'Supprimer la mesure ${index + 1}',
            child: InkWell(
              borderRadius: BorderRadius.circular(6),
              onTap: () => controller.removeMeasure(measure.id),
              child: SizedBox(
                width: 25,
                height: 25,
                child: Icon(
                  Icons.close,
                  size: 17,
                  color: const Color(0xFF9AA3B3),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
