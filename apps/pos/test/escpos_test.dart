// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/data/models.dart';
import 'package:precodes_pos/data/store.dart';
import 'package:precodes_pos/hardware/escpos.dart';
import 'package:precodes_pos/receipts/receipt_pdf.dart';

void main() {
  const biz = Business(name: 'Aling Nena Sari-Sari', address: 'Brgy. Malinis, QC', businessType: 'grocery', vatRegistered: true, tin: '123-456-789-00000', receiptHeader: 'Salamat po!');
  final receipt = SaleReceipt(
    saleId: 's1',
    docNumber: 'SI-T01-00000042',
    cashierName: 'Joy',
    channel: 'dine_in',
    createdAt: DateTime.utc(2026, 11, 13, 2),
    lines: const [ReceiptLine('Coke 290ml extra long product name that wraps', 2, 2500, 5000, 0), ReceiptLine('Pandesal', 10, 300, 3000, 0)],
    totals: const {'grossSales': 8000, 'total': 8000, 'vatableSales': 7143, 'vatAmount': 857, 'vatExemptSales': 0},
    payments: const [(method: 'gcash', amount: 8000, tendered: 8000, reference: '1234567890')],
    change: 0,
    scPwd: const [(type: 'SC', idNumber: 'QC-12345', name: 'Lola Rosa')],
  );

  /// The text the printer would print: drops ESC and GS commands with their parameters.
  String printable(List<int> bytes) {
    final out = <int>[];
    var i = 0;
    while (i < bytes.length) {
      final b = bytes[i];
      if (b == 0x1B) {
        i += bytes[i + 1] == 0x40 ? 2 : 3; // ESC @ | ESC a n, ESC E n, ESC d n
      } else if (b == 0x1D) {
        i += bytes[i + 1] == 0x56 ? 4 : 3; // GS V m n | GS ! n
      } else {
        out.add(b);
        i++;
      }
    }
    return latin1.decode(out);
  }

  test('58 mm receipt fits 32 columns, is plain ASCII, and starts with init and ends with cut', () {
    final bytes = receiptEscPos(biz, receipt, width: PaperWidth.mm58);
    expect(bytes.take(2), [0x1B, 0x40]);
    expect(bytes.sublist(bytes.length - 4), [0x1D, 0x56, 0x42, 0x00]);
    expect(bytes.every((b) => b < 0x80), isTrue, reason: 'no characters outside ASCII');
    final text = printable(bytes);
    for (final line in text.split('\n')) {
      expect(line.length, lessThanOrEqualTo(32), reason: 'line too long: "$line"');
    }
    expect(text, contains('SI-T01-00000042'));
    expect(text, contains('P80.00'));
    expect(text, contains('VAT 12%'));
    expect(text, contains('Senior Citizen'));
    expect(text, contains('Ref'));
  });

  test('80 mm uses 48 columns and the peso sign becomes P', () {
    final p = EscPos(PaperWidth.mm80);
    expect(p.cols, 48);
    expect(EscPos.ascii('₱1,234.50 Niño'), 'P1,234.50 Nino');
    p.row('Total', '₱99.00');
    final line = printable(p.bytes).split('\n').first;
    expect(line.length, 48);
    expect(line.endsWith('P99.00'), isTrue);
  });

  test('test page names the paper width', () {
    expect(printable(testPageEscPos('Shop', PaperWidth.mm58)), contains('58 mm'));
  });
}
