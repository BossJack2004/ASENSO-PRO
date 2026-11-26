// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import 'receipt_pdf.dart' show PaperWidth, receiptTheme;

/// One row on a slip: a label and a value, or a full-width note when value is null.
typedef SlipRow = (String, String?);

/// Claim stubs, deposit slips, membership passes, quotations and booking
/// receipts all print the same way: business header, title and number, rows,
/// a QR with the Asenso Code, and the AsensoPro line. The QR opens the record
/// when scanned at any POS of the business.
class Slip {
  final String businessName, businessAddress, title, number, code;
  final String? businessContact, trackUrl, footer;
  final List<SlipRow> rows;
  const Slip({required this.businessName, required this.businessAddress, this.businessContact, required this.title, required this.number, required this.code, required this.rows, this.trackUrl, this.footer});
}

Future<Uint8List> buildSlipPdf(Slip s, {PaperWidth width = PaperWidth.mm80}) async {
  final doc = pw.Document(title: s.number, author: s.businessName, theme: await receiptTheme());
  final format = width == PaperWidth.mm58 ? PdfPageFormat.roll57 : PdfPageFormat.roll80;
  final base = width == PaperWidth.mm58 ? 7.0 : 8.0;
  final t = pw.TextStyle(fontSize: base);
  final bold = pw.TextStyle(fontSize: base, fontWeight: pw.FontWeight.bold);
  final divider = pw.Divider(thickness: 0.5, height: 6, borderStyle: pw.BorderStyle.dashed);
  doc.addPage(pw.Page(
    pageFormat: format.copyWith(marginLeft: 6, marginRight: 6, marginTop: 8, marginBottom: 8),
    build: (_) => pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.stretch, children: [
      pw.Text(s.businessName, style: bold.copyWith(fontSize: base + 3), textAlign: pw.TextAlign.center),
      pw.Text(s.businessAddress, style: t, textAlign: pw.TextAlign.center),
      if (s.businessContact != null) pw.Text(s.businessContact!, style: t, textAlign: pw.TextAlign.center),
      divider,
      pw.Text('${s.title.toUpperCase()}  ${s.number}', style: bold.copyWith(fontSize: base + 2), textAlign: pw.TextAlign.center),
      divider,
      for (final r in s.rows)
        r.$2 == null
            ? pw.Padding(padding: const pw.EdgeInsets.symmetric(vertical: 1), child: pw.Text(r.$1, style: t))
            : pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [pw.Expanded(child: pw.Text(r.$1, style: t)), pw.Text(r.$2!, style: t)]),
      pw.SizedBox(height: 6),
      pw.Center(child: pw.BarcodeWidget(barcode: pw.Barcode.qrCode(), data: s.code, width: 110, height: 110)),
      pw.SizedBox(height: 2),
      pw.Text(s.code, style: t.copyWith(fontSize: base - 1), textAlign: pw.TextAlign.center),
      if (s.trackUrl != null) pw.Text('Check status: ${s.trackUrl}', style: t.copyWith(fontSize: base - 1), textAlign: pw.TextAlign.center),
      if (s.footer != null) pw.Padding(padding: const pw.EdgeInsets.only(top: 4), child: pw.Text(s.footer!, style: t.copyWith(fontSize: base - 1), textAlign: pw.TextAlign.center)),
      pw.SizedBox(height: 4),
      pw.Text('AsensoPro by Precodes IT Solutions', style: t.copyWith(fontSize: base - 1), textAlign: pw.TextAlign.center),
    ]),
  ));
  return doc.save();
}

Future<void> printSlip(Slip s, {PaperWidth width = PaperWidth.mm80}) => Printing.layoutPdf(name: s.number, format: width == PaperWidth.mm58 ? PdfPageFormat.roll57 : PdfPageFormat.roll80, onLayout: (_) => buildSlipPdf(s, width: width));

Future<void> shareSlip(Slip s) async => Printing.sharePdf(bytes: await buildSlipPdf(s), filename: '${s.number}.pdf');
