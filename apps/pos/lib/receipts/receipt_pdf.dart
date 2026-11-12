// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:typed_data';

import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../core/money.dart';
import '../core/rules.dart';
import '../data/models.dart';
import '../data/store.dart';

/// Receipt widths supported by common thermal printers.
enum PaperWidth { mm58, mm80 }

final _manila = DateFormat('MMM d, yyyy h:mm a');

String receiptTime(DateTime utc) => _manila.format(utc.toUtc().add(const Duration(hours: 8)));

/// Builds the receipt as a PDF. The same document is shown on screen, shared
/// as a file, or sent to a printer, so every channel prints the same thing.
///
/// The title says "Receipt", not "Official Receipt" or "Sales Invoice":
/// those BIR terms are used only after the business's settings are validated
/// and an accreditation (or permit) number is configured.
Future<Uint8List> buildReceiptPdf(Business b, SaleReceipt r, {PaperWidth width = PaperWidth.mm80}) async {
  final doc = pw.Document(title: r.docNumber, author: b.name);
  final format = width == PaperWidth.mm58 ? PdfPageFormat.roll57 : PdfPageFormat.roll80;
  final base = width == PaperWidth.mm58 ? 7.0 : 8.0;
  final t = pw.TextStyle(fontSize: base);
  final bold = pw.TextStyle(fontSize: base, fontWeight: pw.FontWeight.bold);

  pw.Widget row(String l, String v, {pw.TextStyle? style}) => pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [pw.Text(l, style: style ?? t), pw.Text(v, style: style ?? t)]);
  final divider = pw.Divider(thickness: 0.5, height: 6);
  final tot = r.totals;
  int v(String k) => tot[k] ?? 0;

  doc.addPage(pw.Page(
    pageFormat: format.copyWith(marginLeft: 6, marginRight: 6, marginTop: 8, marginBottom: 8),
    build: (_) => pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.stretch, children: [
      pw.Text(b.name, style: bold.copyWith(fontSize: base + 3), textAlign: pw.TextAlign.center),
      pw.Text(b.address, style: t, textAlign: pw.TextAlign.center),
      if (b.tin != null) pw.Text('${b.vatRegistered ? 'VAT Reg' : 'Non-VAT Reg'} TIN ${b.tin}', style: t, textAlign: pw.TextAlign.center),
      if (b.receiptHeader != null) pw.Text(b.receiptHeader!, style: t, textAlign: pw.TextAlign.center),
      pw.SizedBox(height: 4),
      pw.Text(r.reprintNumber > 0 ? 'RECEIPT (REPRINT #${r.reprintNumber})' : 'RECEIPT', style: bold, textAlign: pw.TextAlign.center),
      row('No.', r.docNumber),
      row('Date', receiptTime(r.createdAt)),
      row('Cashier', r.cashierName),
      row('Order', r.channel.replaceAll('_', ' ')),
      divider,
      for (final l in r.lines) ...[
        pw.Text(l.name, style: t),
        row('  ${_qty(l.quantity)} x ${formatPHP(l.unitPrice)}', formatPHP(l.gross)),
        if (l.lineDiscount > 0) row('  Discount', '-${formatPHP(l.lineDiscount)}'),
      ],
      divider,
      row('Subtotal', formatPHP(v('grossSales'))),
      if (v('lineDiscounts') + v('orderDiscount') > 0) row('Discounts', '-${formatPHP(v('lineDiscounts') + v('orderDiscount'))}'),
      if (v('scPwdVatRemoved') > 0) row('Less VAT (SC/PWD)', '-${formatPHP(v('scPwdVatRemoved'))}'),
      if (v('scPwdDiscount') > 0) row('SC/PWD discount 20%', '-${formatPHP(v('scPwdDiscount'))}'),
      row('TOTAL', formatPHP(v('total')), style: bold.copyWith(fontSize: base + 2)),
      divider,
      for (final p in r.payments) ...[
        row(paymentLabels[p.method] ?? p.method, formatPHP(p.tendered)),
        if (p.reference != null) row('  Ref', p.reference!),
      ],
      if (r.change > 0) row('Change', formatPHP(r.change), style: bold),
      divider,
      if (b.vatRegistered) ...[
        row('VATable sales', formatPHP(v('vatableSales'))),
        row('VAT 12%', formatPHP(v('vatAmount'))),
        row('VAT-exempt sales', formatPHP(v('vatExemptSales'))),
        row('Zero-rated sales', formatPHP(0)),
      ],
      for (final c in r.scPwd) ...[
        divider,
        row(c.type == 'SC' ? 'Senior Citizen' : 'PWD', c.name),
        row('ID No.', c.idNumber),
        pw.SizedBox(height: 10),
        pw.Text('Signature: ______________________', style: t),
      ],
      pw.SizedBox(height: 6),
      if (b.receiptFooter != null) pw.Text(b.receiptFooter!, style: t, textAlign: pw.TextAlign.center),
      if (r.payments.any((p) => referenceRequired.contains(p.method)))
        pw.Text('E-wallet and transfer references were entered by the cashier.', style: t.copyWith(fontSize: base - 1), textAlign: pw.TextAlign.center),
    ]),
  ));
  return doc.save();
}

String _qty(double q) => q == q.roundToDouble() ? q.toStringAsFixed(0) : q.toStringAsFixed(3);

/// Opens the platform share sheet (Messenger, Viber, email, Files...).
Future<void> shareReceipt(Business b, SaleReceipt r, {PaperWidth width = PaperWidth.mm80}) async {
  await Printing.sharePdf(bytes: await buildReceiptPdf(b, r, width: width), filename: '${r.docNumber}.pdf');
}

/// Sends to any printer the OS knows: Android print services, AirPrint,
/// desktop USB and network printers. Bluetooth ESC/POS printers that do not
/// register with the OS need the adapter described in docs/pos-app.md.
Future<void> printReceipt(Business b, SaleReceipt r, {PaperWidth width = PaperWidth.mm80}) async {
  await Printing.layoutPdf(name: r.docNumber, format: width == PaperWidth.mm58 ? PdfPageFormat.roll57 : PdfPageFormat.roll80, onLayout: (_) => buildReceiptPdf(b, r, width: width));
}
