// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

/// Dart port of packages/core/src/money.ts. Keep the two in step: the API
/// recomputes every sale with the TypeScript version and rejects mismatches.
///
/// All money is integer centavos (1 PHP = 100 centavos).
library;

/// Round half away from zero. Dart's [double.round] already does this.
int roundCentavos(num value) {
  final r = value.round();
  return r == 0 ? 0 : r;
}

String formatPHP(int amount) {
  final sign = amount < 0 ? '-' : '';
  final abs = amount.abs();
  final pesos = (abs ~/ 100).toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
  final cents = (abs % 100).toString().padLeft(2, '0');
  return '$sign₱$pesos.$cents';
}

int pesosToCentavos(num pesos) => roundCentavos(pesos * 100);

/// Split [total] across [weights] so the parts sum exactly to [total].
/// Leftover centavos go to the largest remainders first; ties keep the
/// original order, matching the stable sort in the TypeScript version.
List<int> allocate(int total, List<num> weights) {
  final weightSum = weights.fold<num>(0, (a, b) => a + b);
  if (weightSum == 0) return List.filled(weights.length, 0);
  final raw = [for (final w in weights) (total * w) / weightSum];
  final parts = [for (final r in raw) r.truncate()];
  var remainder = total - parts.fold<int>(0, (a, b) => a + b);
  final order = List<int>.generate(raw.length, (i) => i)
    ..sort((a, b) {
      final fa = (raw[a] - raw[a].truncate()).abs();
      final fb = (raw[b] - raw[b].truncate()).abs();
      final c = fb.compareTo(fa);
      return c != 0 ? c : a.compareTo(b);
    });
  final step = remainder.sign;
  var k = 0;
  while (remainder != 0) {
    parts[order[k]] += step;
    remainder -= step;
    k = (k + 1) % order.length;
  }
  return parts;
}
