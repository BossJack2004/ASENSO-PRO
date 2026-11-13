// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/sync/update_check.dart';
import 'package:precodes_pos/version.dart';

void main() {
  test('version.dart matches pubspec.yaml', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final v = RegExp(r'^version:\s*([0-9.]+)', multiLine: true).firstMatch(pubspec)!.group(1);
    expect(appVersion, v);
  });

  test('versions compare by number, not text', () {
    expect(compareVersions('0.10.0', '0.9.3'), 1);
    expect(compareVersions('0.2.0', '0.2.0+5'), 0);
    expect(compareVersions('0.1.9', '0.2.0'), -1);
  });

  test('only a newer release for this platform is offered', () {
    final m = {
      'items': [
        {'platform': 'windows', 'version': '0.3.0'},
        {'platform': 'android', 'version': '0.2.0'},
      ],
    };
    final w = newerRelease(m, 'windows', '0.2.0', 'https://asensopro.pages.dev');
    expect(w?.version, '0.3.0');
    expect(w?.downloadUrl, 'https://asensopro.pages.dev/downloads');
    expect(newerRelease(m, 'android', '0.2.0', 'https://asensopro.pages.dev'), isNull);
    expect(newerRelease(m, 'ios', '0.1.0', 'https://asensopro.pages.dev'), isNull);
  });
}
