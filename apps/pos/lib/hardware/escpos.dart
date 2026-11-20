// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

// ESC/POS bytes for the cheap 58 mm and 80 mm thermal printers sold in the
// Philippines (Bluetooth, USB or LAN). Pure Dart so it is tested on any machine.

import '../core/money.dart';
import '../core/rules.dart';
import '../data/models.dart';
import '../data/store.dart' show SaleReceipt;
import '../receipts/receipt_pdf.dart' show PaperWidth, orderTypeLabel, receiptTime, receiptTitle;

class EscPos {
  EscPos(this.width) : cols = width == PaperWidth.mm58 ? 32 : 48;
  final PaperWidth width;

  /// Characters per line in the printer's default font.
  final int cols;
  final List<int> _b = [0x1B, 0x40]; // ESC @ initialise

  List<int> get bytes => List.unmodifiable(_b);

  /// Printers only know a basic code page; keep text to plain ASCII.
  static String ascii(String s) {
    const map = {'₱': 'P', 'ñ': 'n', 'Ñ': 'N', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '•': '*', '·': '-', '…': '...', 'é': 'e', 'á': 'a', 'í': 'i', 'ó': 'o', 'ú': 'u'};
    final out = StringBuffer();
    for (final r in s.runes) {
      final ch = String.fromCharCode(r);
      if (map.containsKey(ch)) {
        out.write(map[ch]);
      } else if (r >= 0x20 && r < 0x7F) {
        out.write(ch);
      } else if (r == 0x0A) {
        out.write('\n');
      } else {
        out.write('?');
      }
    }
    return out.toString();
  }

  void align(int a) => _b.addAll([0x1B, 0x61, a]); // 0 left, 1 center, 2 right
  void bold(bool on) => _b.addAll([0x1B, 0x45, on ? 1 : 0]);
  void doubleSize(bool on) => _b.addAll([0x1D, 0x21, on ? 0x11 : 0x00]);

  void text(String s) {
    for (final line in _wrap(ascii(s), cols)) {
      _b.addAll(line.codeUnits);
      _b.add(0x0A);
    }
  }

  void center(String s, {bool strong = false, bool big = false}) {
    align(1);
    if (strong) bold(true);
    if (big) doubleSize(true);
    for (final line in _wrap(ascii(s), big ? cols ~/ 2 : cols)) {
      _b.addAll(line.codeUnits);
      _b.add(0x0A);
    }
    if (big) doubleSize(false);
    if (strong) bold(false);
    align(0);
  }

  /// Label on the left, amount on the right, on one line when it fits.
  void row(String left, String right, {bool strong = false}) {
    final l = ascii(left), r = ascii(right);
    if (strong) bold(true);
    if (l.length + r.length + 1 <= cols) {
      _b.addAll('$l${' ' * (cols - l.length - r.length)}$r'.codeUnits);
      _b.add(0x0A);
    } else {
      text(l);
      _b.addAll('${' ' * (cols - r.length).clamp(0, cols)}$r'.codeUnits);
      _b.add(0x0A);
    }
    if (strong) bold(false);
  }

  void divider() {
    _b.addAll(('-' * cols).codeUnits);
    _b.add(0x0A);
  }

  void feed(int lines) => _b.addAll([0x1B, 0x64, lines]);

  /// Feed past the tear bar and cut where the printer has a cutter.
  void cut() {
    feed(3);
    _b.addAll([0x1D, 0x56, 0x42, 0x00]);
  }

  static List<String> _wrap(String s, int width) {
    final out = <String>[];
    for (final para in s.split('\n')) {
      var line = '';
      for (final word in para.split(' ')) {
        var w = word;
        while (w.length > width) {
          if (line.isNotEmpty) {
            out.add(line);
            line = '';
          }
          out.add(w.substring(0, width));
          w = w.substring(width);
        }
        if (line.isEmpty) {
          line = w;
        } else if (line.length + 1 + w.length <= width) {
          line = '$line $w';
        } else {
          out.add(line);
          line = w;
        }
      }
      out.add(line);
    }
    return out;
  }
}

String _qty(double q) => q == q.roundToDouble() ? q.toStringAsFixed(0) : q.toStringAsFixed(3);

/// The same receipt as the PDF, as printer bytes.
List<int> receiptEscPos(Business b, SaleReceipt r, {PaperWidth width = PaperWidth.mm58}) {
  final p = EscPos(width);
  final tot = r.totals;
  int v(String k) => tot[k] ?? 0;

  p.center(b.name, strong: true, big: true);
  p.center(b.address);
  if (b.tin != null) p.center('${b.vatRegistered ? 'VAT Reg' : 'Non-VAT Reg'} TIN ${b.tin}');
  if (b.receiptHeader != null) p.center(b.receiptHeader!);
  p.feed(1);
  p.center(r.reprintNumber > 0 ? '${receiptTitle(b)} (REPRINT #${r.reprintNumber})' : receiptTitle(b), strong: true);
  if (r.orderNumber != null) p.center('ORDER #${r.orderNumber}', strong: true, big: true);
  p.row('No.', r.docNumber);
  p.row('Date', receiptTime(r.createdAt));
  p.row('Cashier', r.cashierName);
  if (orderTypeLabel(r.channel) != null) p.row('Order', orderTypeLabel(r.channel)!);
  p.divider();
  for (final l in r.lines) {
    p.text(l.name);
    p.row('  ${_qty(l.quantity)} x ${formatPHP(l.unitPrice)}', formatPHP(l.gross));
    if (l.lineDiscount > 0) p.row('  Discount', '-${formatPHP(l.lineDiscount)}');
  }
  if (r.notes != null && r.notes!.trim().isNotEmpty) {
    p.divider();
    p.text(r.notes!);
  }
  p.divider();
  p.row('Subtotal', formatPHP(v('grossSales')));
  if (v('lineDiscounts') + v('orderDiscount') > 0) p.row('Discounts', '-${formatPHP(v('lineDiscounts') + v('orderDiscount'))}');
  if (v('scPwdVatRemoved') > 0) p.row('Less VAT (SC/PWD)', '-${formatPHP(v('scPwdVatRemoved'))}');
  if (v('scPwdDiscount') > 0) p.row('SC/PWD discount 20%', '-${formatPHP(v('scPwdDiscount'))}');
  p.row('TOTAL', formatPHP(v('total')), strong: true);
  p.divider();
  for (final pay in r.payments) {
    p.row(paymentLabels[pay.method] ?? pay.method, formatPHP(pay.tendered));
    if (pay.reference != null) p.row('  Ref', pay.reference!);
  }
  if (r.change > 0) p.row('Change', formatPHP(r.change), strong: true);
  if (b.vatRegistered) {
    p.divider();
    p.row('VATable sales', formatPHP(v('vatableSales')));
    p.row('VAT 12%', formatPHP(v('vatAmount')));
    p.row('VAT-exempt sales', formatPHP(v('vatExemptSales')));
    p.row('Zero-rated sales', formatPHP(0));
  }
  for (final c in r.scPwd) {
    p.divider();
    p.row(c.type == 'SC' ? 'Senior Citizen' : 'PWD', c.name);
    p.row('ID No.', c.idNumber);
    p.feed(2);
    p.text('Signature: ____________________');
  }
  p.feed(1);
  if (b.receiptFooter != null) p.center(b.receiptFooter!);
  if (r.payments.any((x) => referenceRequired.contains(x.method))) p.center('E-wallet and transfer references were entered by the cashier.');
  p.cut();
  return p.bytes;
}

/// A short page to check the printer, paper width and characters.
List<int> testPageEscPos(String businessName, PaperWidth width) {
  final p = EscPos(width);
  p.center(businessName, strong: true, big: true);
  p.center('Printer test');
  p.divider();
  p.row('Paper', width == PaperWidth.mm58 ? '58 mm' : '80 mm');
  p.row('Characters per line', '${p.cols}');
  p.row('Sample item', formatPHP(12345));
  p.divider();
  p.center('If this prints clearly, you are ready to sell.');
  p.cut();
  return p.bytes;
}
