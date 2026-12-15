import 'package:material_ui/material_ui.dart';

/// Largeur fixe d'une cellule éditable (76 px dans le JS).
const double kEditableCellWidth = 76;

/// Hauteur fixe d'une ligne du tableau (52 px dans le JS).
const double kScoreRowHeight = 52;

/// Couleurs issues de `style.css`.
abstract final class ScoreColors {
  static const text = Color(0xFF172033);
  static const muted = Color(0xFF758096);
  static const surface = Color(0xFFFFFFFF);
  static const surfaceSoft = Color(0xFFF8FAFF);
  static const accentSoft = Color(0xFFEEF1FF);
  static const accent = Color(0xFF425BD5);
  static const line = Color(0xFFE3E8F1);
  static const lineStrong = Color(0xFF26344B);
  static const dashedBorder = Color(0xFFD8DEEB);
  static const hoverBorder = Color(0xFFAEB4F4);
  static const focusBorder = Color(0xFF8395EB);
  static const focusBackground = Color(0xFFF8F9FF);
  static const marker = Color(0xFF26344B);
}

/// Cellule éditable du tableau rythmique.
///
/// Reproduit `<input class="editable-cell">` : champ texte centré,
/// bordure pointillée grise, états survol/focus, contenu qui défile
/// horizontalement si trop long (comme un input HTML).
class EditableCell extends StatefulWidget {
  const EditableCell({
    super.key,
    required this.measureId,
    required this.rowIndex,
    required this.cellIndex,
    required this.measureIndex,
    required this.value,
    required this.onChanged,
  });

  final int measureId;
  final int rowIndex;
  final int cellIndex;
  final int measureIndex;
  final String value;
  final ValueChanged<String> onChanged;

  @override
  State<EditableCell> createState() => _EditableCellState();
}

class _EditableCellState extends State<EditableCell> {
  late final TextEditingController _controller;
  late final FocusNode _focusNode;
  bool _hovered = false;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.value);
    _focusNode = FocusNode()..addListener(_onFocusChange);
  }

  @override
  void didUpdateWidget(EditableCell oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Synchronise le champ quand la valeur change de l'extérieur
    // (réinitialisation de signature, ajout/retrait de lignes).
    // Pendant la saisie, le parent ne notifie pas, donc pas d'écrasement.
    if (widget.value != _controller.text) {
      _controller.value = TextEditingValue(
        text: widget.value,
        selection: TextSelection.collapsed(offset: widget.value.length),
      );
    }
  }

  void _onFocusChange() => setState(() {});

  @override
  void dispose() {
    _focusNode.dispose();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final focused = _focusNode.hasFocus;
    final Color borderColor;
    final Color background;
    final bool dashed;
    if (focused) {
      borderColor = ScoreColors.focusBorder;
      background = ScoreColors.focusBackground;
      dashed = false;
    } else if (_hovered) {
      borderColor = ScoreColors.hoverBorder;
      background = ScoreColors.accentSoft;
      dashed = true;
    } else {
      borderColor = ScoreColors.dashedBorder;
      background = ScoreColors.surface;
      dashed = true;
    }

    return SizedBox(
      width: kEditableCellWidth,
      height: kScoreRowHeight,
      child: MouseRegion(
        onEnter: (_) => setState(() => _hovered = true),
        onExit: (_) => setState(() => _hovered = false),
        child: Container(
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.circular(7),
            boxShadow: focused
                ? const [
                    BoxShadow(
                      color: Color(0x17425BD5),
                      blurRadius: 0,
                      spreadRadius: 2,
                      offset: Offset.zero,
                    ),
                  ]
                : null,
          ),
          child: CustomPaint(
            foregroundPainter: _DashedBorderPainter(
              color: borderColor,
              radius: 7,
              dashed: dashed,
            ),
            child: Semantics(
              label:
                  'Ligne ${widget.rowIndex + 1}, mesure ${widget.measureIndex + 1}, '
                  'espace éditable ${widget.cellIndex + 1}',
              textField: true,
              child: TextField(
                controller: _controller,
                focusNode: _focusNode,
                maxLines: 1,
                textAlign: TextAlign.center,
                textAlignVertical: TextAlignVertical.center,
                style: const TextStyle(
                  fontSize: 14.4,
                  height: 1.2,
                  color: ScoreColors.text,
                ),
                decoration: const InputDecoration(
                  border: InputBorder.none,
                  isDense: true,
                  contentPadding: EdgeInsets.symmetric(horizontal: 5),
                ),
                onChanged: widget.onChanged,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Dessine une bordure arrondie en pointillés (style `border: 1px dashed`).
class _DashedBorderPainter extends CustomPainter {
  const _DashedBorderPainter({
    required this.color,
    required this.radius,
    required this.dashed,
  });

  final Color color;
  final double radius;
  final bool dashed;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    final rect = Offset.zero & size;
    final rrect = RRect.fromRectAndRadius(
      rect.deflate(0.5),
      Radius.circular(radius),
    );
    final path = Path()..addRRect(rrect);
    if (!dashed) {
      canvas.drawPath(path, paint);
      return;
    }
    // Tirets de ~4 px avec intervalles de ~3 px, proche du `dashed` CSS.
    const dashLength = 4.0;
    const gapLength = 3.0;
    for (final metric in path.computeMetrics()) {
      var distance = 0.0;
      while (distance < metric.length) {
        final next = distance + dashLength;
        canvas.drawPath(
          metric.extractPath(distance, next.clamp(0, metric.length)),
          paint,
        );
        distance = next + gapLength;
      }
    }
  }

  @override
  bool shouldRepaint(_DashedBorderPainter oldDelegate) =>
      oldDelegate.color != color ||
      oldDelegate.radius != radius ||
      oldDelegate.dashed != dashed;
}
