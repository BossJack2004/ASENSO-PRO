// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/core/i18n.dart';

void main() {
  tearDown(() => appLanguage = 'en');

  test('Filipino shows for cashier words, English stays the default', () {
    expect(tr('Change'), 'Change');
    appLanguage = 'fil';
    expect(tr('Change'), 'Sukli');
    expect(tr('Something not translated'), 'Something not translated');
  });

  test('every Filipino entry is used on a cashier screen or as a tab', () {
    final screens = [for (final d in ['lib/ui/screens', 'lib/ui/widgets']) ...Directory(d).listSync().whereType<File>().map((f) => f.readAsStringSync())].join('\n');
    final tabs = File('lib/core/industries.dart').readAsStringSync() + screens;
    for (final k in filipino.keys) {
      expect(tabs.contains("'$k'"), isTrue, reason: '"$k" is not used anywhere');
    }
  });
}
