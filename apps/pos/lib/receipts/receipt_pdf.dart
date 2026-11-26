// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../core/industries.dart';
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
/// "BILLING STATEMENT" for freelancers' clients; "RECEIPT" for everyone else.
/// BIR terms such as "Sales Invoice" need an accreditation number first.
String receiptTitle(Business b) => isFreelanceIndustry(b.industry) ? 'BILLING STATEMENT' : 'RECEIPT';

/// How the order type reads on paper; walk-in sales leave it out.
String? orderTypeLabel(String channel) => switch (channel) { 'other' => null, 'dine_in' => 'Dine-in', 'takeout' => 'Takeout', 'delivery' => 'Delivery', 'pickup' => 'Pickup', _ => channel.replaceAll('_', ' ') };

/// The receipt font. PDF's built-in Helvetica has no peso sign (it printed as a box),
/// so the app carries Work Sans (SIL Open Font License, assets/fonts/OFL.txt).
Future<pw.ThemeData?>? _theme;
Future<pw.ThemeData?> receiptTheme() => _theme ??= () async {
      try {
        final regular = pw.Font.ttf(await rootBundle.load('assets/fonts/WorkSans-Regular.ttf'));
        final bold = pw.Font.ttf(await rootBundle.load('assets/fonts/WorkSans-Bold.ttf'));
        return pw.ThemeData.withFont(base: regular, bold: bold);
      } catch (_) {
        return null;
      }
    }();

Future<Uint8List> buildReceiptPdf(Business b, SaleReceipt r, {PaperWidth width = PaperWidth.mm80}) async {
  final theme = await receiptTheme();
  final doc = pw.Document(title: r.docNumber, author: b.name, theme: theme);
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
      if (_logo(b) case final img?) pw.Center(child: pw.Padding(padding: const pw.EdgeInsets.only(bottom: 4), child: pw.Image(img, width: 56, height: 56, fit: pw.BoxFit.contain))),
      pw.Text(b.displayName, style: bold.copyWith(fontSize: base + 3), textAlign: pw.TextAlign.center),
      pw.Text(b.address, style: t, textAlign: pw.TextAlign.center),
      if (b.tin != null) pw.Text('${b.vatRegistered ? 'VAT Reg' : 'Non-VAT Reg'} TIN ${b.tin}', style: t, textAlign: pw.TextAlign.center),
      if (b.receiptHeader != null) pw.Text(b.receiptHeader!, style: t, textAlign: pw.TextAlign.center),
      pw.SizedBox(height: 4),
      pw.Text(r.reprintNumber > 0 ? '${receiptTitle(b)} (REPRINT #${r.reprintNumber})' : receiptTitle(b), style: bold, textAlign: pw.TextAlign.center),
      if (r.orderNumber != null) ...[
        pw.SizedBox(height: 4),
        pw.Text('ORDER #${r.orderNumber}', style: bold.copyWith(fontSize: base + 8), textAlign: pw.TextAlign.center),
        pw.SizedBox(height: 4),
      ],
      row('No.', r.docNumber),
      row('Date', receiptTime(r.createdAt)),
      row('Cashier', r.cashierName),
      if (orderTypeLabel(r.channel) != null) row('Order', orderTypeLabel(r.channel)!),
      divider,
      for (final l in r.lines) ...[
        pw.Text(l.name, style: t),
        row('  ${_qty(l.quantity)} x ${formatPHP(l.unitPrice)}', formatPHP(l.gross)),
        if (l.lineDiscount > 0) row('  Discount', '-${formatPHP(l.lineDiscount)}'),
      ],
      if (r.notes != null && r.notes!.trim().isNotEmpty) ...[divider, pw.Text(r.notes!, style: t)],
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

/// The business's logo from the Business Builder, when it is a PNG or JPEG.
pw.MemoryImage? _logo(Business b) {
  final data = b.brand['logo'];
  if (data == null || !RegExp(r'^data:image/(png|jpeg);base64,').hasMatch(data)) return null;
  try {
    return pw.MemoryImage(base64Decode(data.split(',').last));
  } on FormatException {
    return null;
  }
}

String _qty(double q) => q == q.roundToDouble() ? q.toStringAsFixed(0) : q.toStringAsFixed(3);

/// Opens the platform share sheet (Messenger, Viber, email, Files...).
Future<void> shareReceipt(Business b, SaleReceipt r, {PaperWidth width = PaperWidth.mm80}) async {
  await Printing.sharePdf(bytes: await buildReceiptPdf(b, r, width: width), filename: '${r.docNumber}.pdf');
}

/// Sends to any printer the OS knows: Android print services, AirPrint,
/// desktop USB and network printers. Bluetooth thermal printers on Android
/// go through hardware/receipt_printer.dart instead.
Future<void> printReceiptPdf(Business b, SaleReceipt r, {PaperWidth width = PaperWidth.mm80}) async {
  await Printing.layoutPdf(name: r.docNumber, format: width == PaperWidth.mm58 ? PdfPageFormat.roll57 : PdfPageFormat.roll80, onLayout: (_) => buildReceiptPdf(b, r, width: width));
}
