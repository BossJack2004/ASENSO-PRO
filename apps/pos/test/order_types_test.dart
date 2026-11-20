// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/core/industries.dart';
import 'package:precodes_pos/data/models.dart';
import 'package:precodes_pos/ui/screens/pos_screen.dart';

Business biz(String id) {
  final i = industryById(id)!;
  return Business(name: id, address: '', businessType: i.base, industry: i.id, modules: i.modules);
}

void main() {
  test('order types follow the kind of business', () {
    expect(orderTypes(biz('restaurant')).keys, ['dine_in', 'takeout', 'delivery', 'pickup']);
    expect(orderTypes(biz('cafe')).keys, contains('dine_in'));
    // A rice dealer that delivers: walk-in or delivery, no dine-in.
    expect(orderTypes(biz('rice_dealer')).keys, ['other', 'delivery']);
    // A boutique with no delivery: nothing to choose.
    expect(orderTypes(biz('retail')), isEmpty);
    expect(orderTypes(biz('pharmacy')), isEmpty);
    expect(orderTypes(biz('freelance_tech')), isEmpty);
    // Catering has no tables to sit at.
    expect(orderTypes(biz('catering')).keys, isNot(contains('dine_in')));
    // A resort with a restaurant and tables gets dine-in.
    expect(orderTypes(biz('resort')).keys, contains('dine_in'));
  });
}
