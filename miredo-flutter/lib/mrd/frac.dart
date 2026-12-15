// Arithmétique rationnelle exacte — port des helpers de notation.js.
// Les positions rythmiques sont des fractions entières à dénominateur positif.
class Frac {
  final int numerator;
  final int denominator;
  const Frac._(this.numerator, this.denominator);

  static int gcd(int a, int b) {
    a = a.abs();
    b = b.abs();
    while (b != 0) {
      final t = a % b;
      a = b;
      b = t;
    }
    return a == 0 ? 1 : a;
  }

  static int lcm(int a, int b) {
    if (a == 0 || b == 0) return 1;
    return (a.abs() ~/ gcd(a, b)) * b.abs();
  }

  factory Frac(int numerator, int denominator) {
    if (denominator <= 0) {
      throw ArgumentError('Dénominateur de fraction invalide : $denominator');
    }
    final g = gcd(numerator, denominator);
    return Frac._(numerator ~/ g, denominator ~/ g);
  }

  /// Fraction NON simplifiée (comme fraction() du JS).
  factory Frac.raw(int numerator, int denominator) {
    if (denominator <= 0) {
      throw ArgumentError('Dénominateur de fraction invalide : $denominator');
    }
    return Frac._(numerator, denominator);
  }

  static Frac of(int value) => Frac(value, 1);

  static Frac parse(String key) {
    final parts = key.split('/');
    final num = int.tryParse(parts[0]) ?? 0;
    final den = parts.length > 1 ? (int.tryParse(parts[1]) ?? 1) : 1;
    if (den <= 0) return Frac.zero;
    return Frac(num, den);
  }

  static const Frac zero = Frac._(0, 1);
  static const Frac one = Frac._(1, 1);

  // Alias courts utilisés par le port.
  int get n => numerator;
  int get d => denominator;

  double get value => numerator / denominator;

  Frac operator +(Frac other) {
    final common = lcm(denominator, other.denominator);
    return Frac.raw(
      numerator * (common ~/ denominator) +
          other.numerator * (common ~/ other.denominator),
      common,
    );
  }

  Frac operator -(Frac other) => this + Frac(-other.numerator, other.denominator);

  /// Multiplication par un scalaire entier ou une autre fraction.
  Frac operator *(Object other) {
    if (other is Frac) {
      return Frac.raw(numerator * other.numerator, denominator * other.denominator);
    }
    return Frac.raw(numerator * (other as int), denominator);
  }

  bool operator <(Frac other) =>
      numerator * other.denominator < other.numerator * denominator;
  bool operator >(Frac other) => other < this;
  bool operator <=(Frac other) => this < other || this == other;
  bool operator >=(Frac other) => other <= this;

  @override
  bool operator ==(Object other) =>
      other is Frac && numerator * other.denominator == other.numerator * denominator;

  @override
  int get hashCode => numerator.hashCode ^ denominator.hashCode;

  @override
  String toString() => '$numerator/$denominator';
}
