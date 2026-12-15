import 'package:material_ui/material_ui.dart';
import 'package:printing/printing.dart';

import '../print/rhythmic_table_pdf.dart';
import '../state/rhythmic_generator_controller.dart';
import 'control_panel.dart';
import 'editable_cell.dart' show ScoreColors;
import 'measure_list.dart';
import 'rhythmic_table.dart';

/// Page principale du générateur de tableaux rythmiques.
///
/// Reproduit `index.html` + `style.css` : en-tête, panneau de contrôle,
/// séquence des mesures, aperçu du tableau et légende.
class RhythmicGeneratorPage extends StatefulWidget {
  const RhythmicGeneratorPage({super.key});

  @override
  State<RhythmicGeneratorPage> createState() => _RhythmicGeneratorPageState();
}

class _RhythmicGeneratorPageState extends State<RhythmicGeneratorPage> {
  final RhythmicGeneratorController _controller =
      RhythmicGeneratorController();
  String _selectedSignature = '4/4';

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _print() async {
    await Printing.layoutPdf(
      name: 'tableau-rythmique.pdf',
      onLayout: (_) => buildRhythmicTablePdf(_controller),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F7FB),
      body: Container(
        decoration: const BoxDecoration(
          gradient: RadialGradient(
            center: Alignment(-0.76, -1),
            radius: 1.4,
            colors: [Color(0x12425BD5), Color(0x00F5F7FB)],
            stops: [0, 0.55],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1120),
              child: ListenableBuilder(
                listenable: _controller,
                builder: (context, _) {
                  return ListView(
                    padding: const EdgeInsets.fromLTRB(20, 48, 20, 30),
                    children: [
                      const _PageHeader(),
                      const SizedBox(height: 28),
                      _Card(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 24,
                          vertical: 22,
                        ),
                        child: ControlPanel(
                          controller: _controller,
                          selectedSignature: _selectedSignature,
                          onSignatureChanged: (value) =>
                              setState(() => _selectedSignature = value),
                          onAddMeasures: (signature, quantity) =>
                              _controller.addMeasures(signature, quantity),
                        ),
                      ),
                      const SizedBox(height: 34),
                      MeasureList(
                        controller: _controller,
                        onClear: _controller.clearMeasures,
                      ),
                      const SizedBox(height: 35),
                      _PreviewSection(
                        controller: _controller,
                        onPrint: _print,
                      ),
                      const SizedBox(height: 38),
                      const _PageFooter(),
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Carte blanche avec bordure et ombre (`.control-panel`, `.preview-card`).
class _Card extends StatelessWidget {
  const _Card({required this.child, this.padding = EdgeInsets.zero});

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: ScoreColors.line),
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [
          BoxShadow(
            color: Color(0x12264A4E),
            blurRadius: 34,
            offset: Offset(0, 12),
          ),
        ],
      ),
      child: child,
    );
  }
}

class _PageHeader extends StatelessWidget {
  const _PageHeader();

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Row(
          children: [
            _EyebrowDot(),
            SizedBox(width: 9),
            Text(
              'OUTIL DE MISE EN PAGE',
              style: TextStyle(
                color: ScoreColors.accent,
                fontSize: 11,
                fontWeight: FontWeight.w800,
                letterSpacing: 1.4,
              ),
            ),
          ],
        ),
        const SizedBox(height: 13),
        Text(
          'Générateur de tableaux rythmiques',
          style: TextStyle(
            fontSize: _titleSize(context),
            height: 1.12,
            letterSpacing: -1.2,
            fontWeight: FontWeight.w700,
            color: ScoreColors.text,
          ),
        ),
        const SizedBox(height: 12),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: const Text(
            'Composez une succession de mesures sur plusieurs lignes, '
            'avec des grandes barres communes et des petites barres '
            'propres à chaque ligne.',
            style: TextStyle(
              fontSize: 15.7,
              height: 1.65,
              color: ScoreColors.muted,
            ),
          ),
        ),
      ],
    );
  }

  static double _titleSize(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    // clamp(1.8rem, 4vw, 2.65rem) en CSS.
    return (width * 0.04).clamp(28.8, 42.4);
  }
}

class _EyebrowDot extends StatelessWidget {
  const _EyebrowDot();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 7,
      height: 7,
      decoration: const BoxDecoration(
        color: ScoreColors.accent,
        shape: BoxShape.circle,
      ),
    );
  }
}

class _PreviewSection extends StatelessWidget {
  const _PreviewSection({
    required this.controller,
    required this.onPrint,
  });

  final RhythmicGeneratorController controller;
  final VoidCallback onPrint;

  @override
  Widget build(BuildContext context) {
    final hasMeasures = controller.measureCount > 0;
    final lineCount = controller.lineCount;
    final measureCount = controller.measureCount;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final stacked = constraints.maxWidth < 420;
            final heading = Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Aperçu du tableau',
                  style: TextStyle(
                    fontSize: 16.6,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.3,
                    color: ScoreColors.text,
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  '$lineCount ligne${lineCount > 1 ? 's' : ''} · '
                  '$measureCount mesure${measureCount > 1 ? 's' : ''}',
                  style: const TextStyle(
                    fontSize: 12.8,
                    color: ScoreColors.muted,
                  ),
                ),
              ],
            );
            final printButton = _SecondaryButton(
              icon: Icons.print_outlined,
              label: 'Imprimer / PDF',
              onPressed: onPrint,
            );
            if (stacked) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [heading, const SizedBox(height: 10), printButton],
              );
            }
            return Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [heading, printButton],
            );
          },
        ),
        const SizedBox(height: 15),
        ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: Container(
            decoration: BoxDecoration(
              color: Colors.white,
              border: Border.all(color: ScoreColors.line),
              borderRadius: BorderRadius.circular(16),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x12264A4E),
                  blurRadius: 34,
                  offset: Offset(0, 12),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  constraints: const BoxConstraints(minHeight: 168),
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(25, 24, 25, 17),
                  child: hasMeasures
                      ? RhythmicTable(controller: controller)
                      : const _EmptyState(),
                ),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 21,
                    vertical: 12,
                  ),
                  decoration: const BoxDecoration(
                    color: Color(0xFFFCFDFF),
                    border: Border(
                      top: BorderSide(color: Color(0xFFEDF0F5)),
                    ),
                  ),
                  child: const Wrap(
                    spacing: 24,
                    runSpacing: 6,
                    children: [
                      _LegendItem(
                        label: 'Grande barre : traverse toutes les lignes',
                        child: _LegendMajorBar(),
                      ),
                      _LegendItem(
                        label: 'Petite barre fixe : concerne une seule ligne',
                        child: Text(
                          '|',
                          style: TextStyle(
                            fontFamily: 'monospace',
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                            color: ScoreColors.marker,
                          ),
                        ),
                      ),
                      _LegendItem(
                        label: 'Repère fixe',
                        child: Text(
                          ':',
                          style: TextStyle(
                            fontFamily: 'serif',
                            fontSize: 17.6,
                            fontWeight: FontWeight.w700,
                            color: ScoreColors.marker,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        const Padding(
          padding: EdgeInsets.symmetric(horizontal: 2),
          child: Text.rich(
            TextSpan(
              children: [
                TextSpan(
                  text: '✦ ',
                  style: TextStyle(color: ScoreColors.accent),
                ),
                TextSpan(
                  text: 'Seuls les espaces vides sont éditables : cliquez '
                      'dans ces champs pour y saisir du texte. Les repères ',
                  style: TextStyle(color: Color(0xFF8791A3), fontSize: 12),
                ),
                TextSpan(
                  text: ':',
                  style: TextStyle(
                    color: Color(0xFF5B6680),
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                TextSpan(
                  text: ' et les petites barres ',
                  style: TextStyle(color: Color(0xFF8791A3), fontSize: 12),
                ),
                TextSpan(
                  text: '|',
                  style: TextStyle(
                    color: Color(0xFF5B6680),
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                TextSpan(
                  text: ' sont des cellules séparées et non modifiables.',
                  style: TextStyle(color: Color(0xFF8791A3), fontSize: 12),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _SecondaryButton extends StatelessWidget {
  const _SecondaryButton({
    required this.icon,
    required this.label,
    required this.onPressed,
  });

  final IconData icon;
  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: onPressed,
      icon: Icon(icon, size: 16),
      label: Text(label),
      style: OutlinedButton.styleFrom(
        foregroundColor: const Color(0xFF526078),
        backgroundColor: Colors.white,
        side: const BorderSide(color: Color(0xFFDCE2EE)),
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

class _LegendItem extends StatelessWidget {
  const _LegendItem({required this.child, required this.label});

  final Widget child;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        child,
        const SizedBox(width: 7),
        Text(
          label,
          style: const TextStyle(fontSize: 11.5, color: Color(0xFF778197)),
        ),
      ],
    );
  }
}

class _LegendMajorBar extends StatelessWidget {
  const _LegendMajorBar();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 3,
      height: 17,
      decoration: BoxDecoration(
        color: ScoreColors.lineStrong,
        borderRadius: BorderRadius.circular(2),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 29,
            height: 29,
            decoration: BoxDecoration(
              color: ScoreColors.accentSoft,
              borderRadius: BorderRadius.circular(9),
            ),
            alignment: Alignment.center,
            child: const Text(
              '＋',
              style: TextStyle(
                fontSize: 17.6,
                color: ScoreColors.accent,
              ),
            ),
          ),
          const SizedBox(height: 9),
          const Text(
            'Aucune mesure pour le moment',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: Color(0xFF4B5870),
            ),
          ),
          const SizedBox(height: 5),
          const Text(
            'Choisissez une signature puis cliquez sur « Ajouter ».',
            style: TextStyle(fontSize: 12.2, color: ScoreColors.muted),
          ),
        ],
      ),
    );
  }
}

class _PageFooter extends StatelessWidget {
  const _PageFooter();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.only(top: 16),
      decoration: const BoxDecoration(
        border: Border(top: BorderSide(color: Color(0xFFE4E9F1))),
      ),
      child: const Center(
        child: Text(
          'Application locale · Les modifications restent dans cette '
          'page pendant son utilisation.',
          style: TextStyle(fontSize: 11.2, color: Color(0xFF9AA3B2)),
        ),
      ),
    );
  }
}
