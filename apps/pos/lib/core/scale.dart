// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

/// Weighing scale lines, the same rules as packages/core/src/scale.ts.
library;

class ScaleReading {
  final double grams;
  final bool stable;
  const ScaleReading(this.grams, this.stable);
}

const _unitGrams = {'kg': 1000.0, 'g': 1.0, 'gr': 1.0, 'lb': 453.59237, 'oz': 28.349523125};
final _re = RegExp(r'([+-])?\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gr|lb|oz)?\b', caseSensitive: false);

ScaleReading? parseScaleLine(String line) {
  final s = line.replaceAll(RegExp(r'[\x00-\x1f]'), ' ').trim();
  if (s.isEmpty) return null;
  final m = _re.firstMatch(s);
  if (m == null) return null;
  final unit = (m.group(3) ?? 'kg').toLowerCase();
  final value = double.tryParse(m.group(2)!.replaceAll(',', '.'));
  if (value == null) return null;
  final grams = (value * _unitGrams[unit]! * 10).round() / 10 * (m.group(1) == '-' ? -1 : 1);
  final up = s.toUpperCase();
  final stable = !(up.startsWith('US') || up.contains(',US,') || up.contains('UNST') || up.contains('MOTION'));
  return ScaleReading(grams, stable);
}

/// Grams as a quantity in the product's unit, or null when the unit is not a weight.
double? gramsToUnit(double grams, String unit) {
  final per = _unitGrams[unit.toLowerCase()];
  if (per == null) return null;
  return (grams / per * 1000).round() / 1000;
}
