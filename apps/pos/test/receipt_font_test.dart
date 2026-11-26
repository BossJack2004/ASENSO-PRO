// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/data/models.dart';
import 'package:precodes_pos/data/store.dart';
import 'package:precodes_pos/receipts/receipt_pdf.dart';

/// PDF's built-in Helvetica has no peso sign, so receipts showed a box instead of ₱.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('receipts are set in Work Sans, which has the peso sign', () async {
    const b = Business(name: 'Jalibing', address: 'Quezon City', businessType: 'restaurant', vatRegistered: true, tin: '054-465-555-4596');
    final r = SaleReceipt(saleId: 's1', docNumber: 'SI-T03-00000001', cashierName: 'Emman', channel: 'takeout', createdAt: DateTime.utc(2026, 11, 26, 14, 33), lines: const [], totals: const {'grossSales': 36000, 'total': 36000, 'vatableSales': 32142, 'vatAmount': 3858}, payments: const [(method: 'cash', amount: 36000, tendered: 50000, reference: null)], change: 14000, scPwd: const []);
    expect(await receiptTheme(), isNotNull);
    final pdf = latin1.decode(await buildReceiptPdf(b, r));
    expect(pdf, contains('WorkSans'));
    expect(pdf, isNot(contains('/Helvetica')));
  });
}
