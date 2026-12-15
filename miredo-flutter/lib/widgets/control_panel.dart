import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../models/rhythmic_templates.dart';
import '../state/rhythmic_generator_controller.dart';
import 'editable_cell.dart' show ScoreColors;

/// Panneau de configuration : nombre de lignes et ajout de mesures.
///
/// Reproduit `.control-panel` : bloc « Nombre de lignes » avec stepper,
/// séparateur, puis formulaire « Ajouter des mesures » (signature + quantité).
class ControlPanel extends StatelessWidget {
  const ControlPanel({
    super.key,
    required this.controller,
    required this.selectedSignature,
    required this.onSignatureChanged,
    required this.onAddMeasures,
  });

  final RhythmicGeneratorController controller;
  final String selectedSignature;
  final ValueChanged<String> onSignatureChanged;
  final void Function(String signature, int quantity) onAddMeasures;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 720;
        final lineControl = _LineCountControl(controller: controller);
        final addControl = _AddMeasuresControl(
          controller: controller,
          selectedSignature: selectedSignature,
          onSignatureChanged: onSignatureChanged,
          onAddMeasures: onAddMeasures,
        );
        if (wide) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              SizedBox(width: 220, child: lineControl),
              Container(
                width: 1,
                height: 58,
                margin: const EdgeInsets.symmetric(horizontal: 25),
                color: ScoreColors.line,
              ),
              Expanded(child: addControl),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            lineControl,
            const SizedBox(height: 18),
            Container(height: 1, color: ScoreColors.line),
            const SizedBox(height: 18),
            addControl,
          ],
        );
      },
    );
  }
}

class _ControlHeading extends StatelessWidget {
  const _ControlHeading({required this.label, required this.hint});

  final String label;
  final String hint;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 11),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13.8,
                fontWeight: FontWeight.w700,
                color: ScoreColors.text,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Flexible(
            child: Text(
              hint,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.end,
              style: const TextStyle(fontSize: 11.8, color: ScoreColors.muted),
            ),
          ),
        ],
      ),
    );
  }
}

/// `−` [champ] `+` pour le nombre de lignes (1 à 30).
class _LineCountControl extends StatefulWidget {
  const _LineCountControl({required this.controller});

  final RhythmicGeneratorController controller;

  @override
  State<_LineCountControl> createState() => _LineCountControlState();
}

class _LineCountControlState extends State<_LineCountControl> {
  late final TextEditingController _textController;
  late final FocusNode _focusNode;
  int _seenRevision = -1;

  RhythmicGeneratorController get controller => widget.controller;

  @override
  void initState() {
    super.initState();
    _textController = TextEditingController(text: '${controller.lineCount}');
    _focusNode = FocusNode()..addListener(_onFocusChange);
  }

  @override
  void didUpdateWidget(_LineCountControl oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Le JS normalise `input.value = String(lineCount)` à chaque changement.
    // On ne réécrit le champ que si l'utilisateur n'est pas en train de taper.
    if (controller.lineCountRevision != _seenRevision &&
        !_focusNode.hasFocus) {
      _seenRevision = controller.lineCountRevision;
      _textController.text = '${controller.lineCount}';
    }
  }

  void _onFocusChange() {
    if (!_focusNode.hasFocus) _commit();
  }

  void _commit() {
    controller.setLineCount(_textController.text);
    _textController.text = '${controller.lineCount}';
    _seenRevision = controller.lineCountRevision;
  }

  void _step(int delta) {
    final next =
        RhythmicGeneratorController.clampInteger(
          controller.lineCount + delta,
          RhythmicGeneratorController.minLines,
          RhythmicGeneratorController.maxLines,
          controller.lineCount,
        );
    controller.setLineCount(next);
    _textController.text = '${controller.lineCount}';
    _seenRevision = controller.lineCountRevision;
  }

  @override
  void dispose() {
    _focusNode.dispose();
    _textController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _ControlHeading(
          label: 'Nombre de lignes',
          hint: 'De 1 à 30',
        ),
        SizedBox(
          width: 174,
          height: 42,
          child: Container(
            decoration: BoxDecoration(
              color: Colors.white,
              border: Border.all(color: ScoreColors.line),
              borderRadius: BorderRadius.circular(10),
            ),
            clipBehavior: Clip.antiAlias,
            child: Row(
              children: [
                _StepButton(
                  label: '−',
                  tooltip: 'Retirer une ligne',
                  onPressed: () => _step(-1),
                ),
                Expanded(
                  child: TextField(
                    controller: _textController,
                    focusNode: _focusNode,
                    textAlign: TextAlign.center,
                    keyboardType: TextInputType.number,
                    maxLines: 1,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: ScoreColors.text,
                    ),
                    decoration: const InputDecoration(
                      border: InputBorder.none,
                      isCollapsed: true,
                      contentPadding: EdgeInsets.zero,
                    ),
                    onSubmitted: (_) => _commit(),
                  ),
                ),
                _StepButton(
                  label: '+',
                  tooltip: 'Ajouter une ligne',
                  onPressed: () => _step(1),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _StepButton extends StatelessWidget {
  const _StepButton({
    required this.label,
    required this.tooltip,
    required this.onPressed,
  });

  final String label;
  final String tooltip;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onPressed,
        child: Container(
          width: 42,
          height: double.infinity,
          color: ScoreColors.surfaceSoft,
          alignment: Alignment.center,
          child: Text(
            label,
            style: const TextStyle(
              fontSize: 21,
              height: 1,
              color: Color(0xFF59657D),
            ),
          ),
        ),
      ),
    );
  }
}

/// Formulaire « Ajouter des mesures » : signature, quantité, bouton.
class _AddMeasuresControl extends StatefulWidget {
  const _AddMeasuresControl({
    required this.controller,
    required this.selectedSignature,
    required this.onSignatureChanged,
    required this.onAddMeasures,
  });

  final RhythmicGeneratorController controller;
  final String selectedSignature;
  final ValueChanged<String> onSignatureChanged;
  final void Function(String signature, int quantity) onAddMeasures;

  @override
  State<_AddMeasuresControl> createState() => _AddMeasuresControlState();
}

class _AddMeasuresControlState extends State<_AddMeasuresControl> {
  late final TextEditingController _quantityController;

  @override
  void initState() {
    super.initState();
    _quantityController = TextEditingController(text: '1');
  }

  void _submit() {
    final quantity = RhythmicGeneratorController.clampInteger(
      _quantityController.text,
      1,
      RhythmicGeneratorController.maxMeasuresPerAdd,
      1,
    );
    // Le JS réécrit le champ avec la quantité normalisée.
    _quantityController.text = '$quantity';
    widget.onAddMeasures(widget.selectedSignature, quantity);
  }

  @override
  void dispose() {
    _quantityController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _ControlHeading(
          label: 'Ajouter des mesures',
          hint: 'Choisissez une signature',
        ),
        Wrap(
          spacing: 9,
          runSpacing: 9,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            _dropdown(),
            const Text(
              'Quantité',
              style: TextStyle(fontSize: 11.8, color: ScoreColors.muted),
            ),
            SizedBox(
              width: 64,
              height: 42,
              child: TextField(
                controller: _quantityController,
                textAlign: TextAlign.center,
                keyboardType: TextInputType.number,
                maxLines: 1,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: ScoreColors.text,
                ),
                decoration: InputDecoration(
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(9),
                    borderSide: const BorderSide(color: ScoreColors.line),
                  ),
                  isDense: true,
                  contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                ),
                onSubmitted: (_) => _submit(),
              ),
            ),
            _AddButton(onPressed: _submit),
          ],
        ),
      ],
    );
  }

  Widget _dropdown() {
    return Container(
      height: 42,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: ScoreColors.line),
        borderRadius: BorderRadius.circular(9),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: widget.selectedSignature,
          isDense: true,
          icon: const Icon(Icons.keyboard_arrow_down,
              size: 18, color: ScoreColors.muted),
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w700,
            color: ScoreColors.text,
          ),
          items: [
            for (final signature in kSignatureOptions)
              DropdownMenuItem(value: signature, child: Text(signature)),
          ],
          onChanged: (value) {
            if (value != null) widget.onSignatureChanged(value);
          },
        ),
      ),
    );
  }
}

class _AddButton extends StatelessWidget {
  const _AddButton({required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return ElevatedButton.icon(
      onPressed: onPressed,
      icon: const Text('＋', style: TextStyle(fontSize: 17, height: 1)),
      label: const Text('Ajouter'),
      style: ElevatedButton.styleFrom(
        backgroundColor: ScoreColors.accent,
        foregroundColor: Colors.white,
        elevation: 0,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        minimumSize: const Size(0, 42),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(9),
        ),
        textStyle: const TextStyle(
          fontSize: 13.4,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}
