// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../core/money.dart';
import 'receipt_pdf.dart' show receiptTheme;

/// A4 quotation, the same layout as the web print page. The QR opens it
/// online, where the customer can accept.
Future<Uint8List> buildQuotePdf(Map<String, dynamic> q) async {
  final biz = (q['business'] as Map?)?.cast<String, dynamic>() ?? {};
  final items = (q['items'] as List).cast<Map<String, dynamic>>();
  final doc = pw.Document(title: q['number'] as String, author: '${biz['name'] ?? ''}', theme: await receiptTheme());
  const t = pw.TextStyle(fontSize: 10);
  final b = pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold);
  pw.Widget cell(String s, {bool right = false, pw.TextStyle style = t}) => pw.Padding(padding: const pw.EdgeInsets.symmetric(vertical: 3), child: pw.Text(s, style: style, textAlign: right ? pw.TextAlign.right : pw.TextAlign.left));
  pw.Widget sum(String l, String v, {bool bold = false}) => pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [pw.Text(l, style: bold ? b : t), pw.Text(v, style: bold ? b : t)]);
  doc.addPage(pw.Page(
    pageFormat: PdfPageFormat.a4.copyWith(marginLeft: 40, marginRight: 40, marginTop: 40, marginBottom: 40),
    build: (_) => pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.stretch, children: [
      pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.start, mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
        pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
          pw.Text('${biz['name'] ?? ''}', style: b.copyWith(fontSize: 16)),
          pw.Text('${biz['address'] ?? ''}', style: t),
          pw.Text([biz['contact_number'], biz['email']].where((x) => x != null).join(' · '), style: t),
        ]),
        pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.end, children: [
          pw.Text('QUOTATION', style: b.copyWith(fontSize: 20)),
          pw.Text(q['number'] as String, style: t),
          if (q['valid_until'] != null) pw.Text('Valid until: ${q['valid_until']}', style: t),
        ]),
      ]),
      pw.SizedBox(height: 18),
      pw.Text('For: ${q['customer_name']}${q['contact_number'] != null ? ' · ${q['contact_number']}' : ''}', style: t),
      pw.SizedBox(height: 10),
      pw.Table(
        columnWidths: {0: const pw.FlexColumnWidth(5), 1: const pw.FlexColumnWidth(1), 2: const pw.FlexColumnWidth(2), 3: const pw.FlexColumnWidth(2)},
        border: const pw.TableBorder(top: pw.BorderSide(width: 0.8), bottom: pw.BorderSide(width: 0.5), horizontalInside: pw.BorderSide(width: 0.3)),
        children: [
          pw.TableRow(children: [cell('Description', style: b), cell('Qty', right: true, style: b), cell('Price', right: true, style: b), cell('Amount', right: true, style: b)]),
          for (final i in items)
            pw.TableRow(children: [cell('${i['name']}'), cell('${i['quantity']}', right: true), cell(formatPHP((i['unitPrice'] as num).toInt()), right: true), cell(formatPHP(((i['unitPrice'] as num) * (i['quantity'] as num)).round()), right: true)]),
        ],
      ),
      pw.SizedBox(height: 6),
      pw.Align(
        alignment: pw.Alignment.centerRight,
        child: pw.SizedBox(width: 200, child: pw.Column(children: [
          sum('Subtotal', formatPHP((q['subtotal'] as num).toInt())),
          if ((q['discount'] as num) > 0) sum('Discount', '-${formatPHP((q['discount'] as num).toInt())}'),
          pw.Divider(thickness: 0.8, height: 6),
          sum('Total', formatPHP((q['total'] as num).toInt()), bold: true),
        ])),
      ),
      if (q['terms'] != null) pw.Padding(padding: const pw.EdgeInsets.only(top: 14), child: pw.Text('Terms: ${q['terms']}', style: t)),
      if (q['notes'] != null) pw.Text('Notes: ${q['notes']}', style: t),
      pw.Spacer(),
      pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.end, mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
        pw.Expanded(child: pw.Text('This is a quotation, not an official receipt.\nScan the QR or open ${q['link'] ?? ''} to view and accept.', style: t.copyWith(fontSize: 8))),
        pw.Column(children: [pw.BarcodeWidget(barcode: pw.Barcode.qrCode(), data: q['code'] as String, width: 80, height: 80), pw.Text(q['code'] as String, style: t.copyWith(fontSize: 7))]),
      ]),
      pw.SizedBox(height: 24),
      pw.Row(children: [
        pw.Expanded(child: pw.Column(children: [pw.Divider(thickness: 0.6), pw.Text('Prepared by', style: t)])),
        pw.SizedBox(width: 40),
        pw.Expanded(child: pw.Column(children: [pw.Divider(thickness: 0.6), pw.Text('Conforme (customer)', style: t)])),
      ]),
      pw.SizedBox(height: 10),
      pw.Text('AsensoPro by Precodes IT Solutions', style: t.copyWith(fontSize: 7), textAlign: pw.TextAlign.center),
    ]),
  ));
  return doc.save();
}

Future<void> shareQuote(Map<String, dynamic> q) async => Printing.sharePdf(bytes: await buildQuotePdf(q), filename: '${q['number']}.pdf');
Future<void> printQuote(Map<String, dynamic> q) => Printing.layoutPdf(name: q['number'] as String, onLayout: (_) => buildQuotePdf(q));
