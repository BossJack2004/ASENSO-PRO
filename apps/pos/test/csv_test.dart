// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/data/csv.dart';

void main() {
  test('reads Excel exports with BOM, quotes, peso signs and Filipino headers (same case as the web test)', () {
    const excel = '﻿Product Name,SKU,Category,SRP,Puhunan,Qty,Notes\r\n"Bear Brand 33g, sachet",BB33,Milk,"₱1,234.50",10,12,x\r\n"He said ""hi""",Q1,,5,,,\r\n,,,,,,\r\n';
    final r = csvToRows(excel);
    expect(r.rows.length, 2);
    expect(r.rows[0], {'name': 'Bear Brand 33g, sachet', 'sku': 'BB33', 'category': 'Milk', 'selling_price': 123450, 'cost_price': 1000, 'opening_stock': 12.0});
    expect(r.rows[1]['name'], 'He said "hi"');
    expect(r.unknown, ['Notes']);
    expect(parseCsv('a,"b\nc",d'), [
      ['a', 'b\nc', 'd'],
    ]);
  });
}
