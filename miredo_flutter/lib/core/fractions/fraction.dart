/// Fraction rationnelle exacte — portage du calcul de `notation.js`.
///
/// Règle MireDo : les positions sont des fractions entières exactes ;
/// le dénominateur commun d'une unité est conservé (0/3 n'est jamais
/// normalisé en 0/1). [Fraction] normalise toujours à la construction ;
/// [rescale] change de dénominateur sans perte pour assembler un
/// dénominateur commun.
class Fraction implements Comparable<Fraction> {
  final int numerator;
  final int denominator;

  const Fraction._(this.numerator, this.denominator);

  factory Fraction(int numerator, [int denominator = 1]) {
    if (denominator == 0) {
      throw RangeError("Le dénominateur d'une fraction ne peut être nul.");
    }
    if (denominator < 0) {
      numerator = -numerator;
      denominator = -denominator;
    }
    final g = _gcd(numerator.abs(), denominator.abs());
    return Fraction._(numerator ~/ g, denominator ~/ g);
  }

  static int _gcd(int a, int b) {
    while (b != 0) {
      final t = a % b;
      a = b;
      b = t;
    }
    return a == 0 ? 1 : a;
  }

  /// Même valeur, dénominateur imposé (doit être un multiple).
  Fraction rescale(int targetDenominator) {
    if (targetDenominator % denominator != 0) {
      throw ArgumentError('$this ne se recale pas sur $targetDenominator');
    }
    return Fraction._(numerator * (targetDenominator ~/ denominator), targetDenominator);
  }

  Fraction add(Fraction other) {
    final l = lcm(denominator, other.denominator);
    final a = rescale(l);
    final b = other.rescale(l);
    return Fraction(a.numerator + b.numerator, l);
  }

  Fraction subtract(Fraction other) => add(Fraction(-other.numerator, other.denominator));

  Fraction multiply(int scalar) => Fraction(numerator * scalar, denominator);

  double get value => numerator / denominator;

  static int lcm(int a, int b) {
    a = a.abs();
    b = b.abs();
    if (a == 0 || b == 0) return 1;
    final g = _gcd(a, b);
    return (a ~/ g) * b;
  }

  static Fraction parse(String source) {
    final parts = source.split('/');
    final n = int.tryParse(parts[0].trim());
    final d = parts.length > 1 ? int.tryParse(parts[1].trim()) ?? 1 : 1;
    if (n == null || d <= 0) throw FormatException('Position invalide : $source');
    return Fraction(n, d);
  }

  @override
  int compareTo(Fraction other) =>
      numerator * other.denominator - other.numerator * denominator;

  @override
  bool operator ==(Object other) =>
      other is Fraction && numerator == other.numerator && denominator == other.denominator;

  @override
  int get hashCode => Object.hash(numerator, denominator);

  @override
  String toString() => '$numerator/$denominator';
}
