// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:printing/printing.dart';
import 'package:provider/provider.dart';

import '../../core/i18n.dart';
import '../../app_state.dart';
import '../../core/money.dart';
import '../../data/models.dart';
import '../../data/store.dart';
import '../../hardware/receipt_printer.dart';
import '../../receipts/receipt_pdf.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// Digital receipt. Shown after every sale whether or not a printer exists.
/// The sale is already saved; nothing on this screen can lose it.
class ReceiptScreen extends StatelessWidget {
  const ReceiptScreen({super.key, required this.receipt, this.justSold = false});
  final SaleReceipt receipt;
  final bool justSold;

  Future<void> _print(BuildContext context, Business b) async {
    try {
      final note = await ReceiptPrinter(context.read<AppState>().store).printReceipt(b, receipt);
      if (note != null && context.mounted) toast(context, note, error: true);
    } catch (e) {
      if (context.mounted) toast(context, 'No printer available. The receipt is saved and can be shared instead.', error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    final b = app.business!;
    final phone = MediaQuery.sizeOf(context).width < 600;
    return Scaffold(
      backgroundColor: const Color(0xFFF1F3F7),
      appBar: AppBar(title: Text(justSold ? tr('Receipt') : receipt.docNumber), automaticallyImplyLeading: !justSold),
      body: Column(children: [
        if (justSold)
          Container(
            width: double.infinity,
            margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: brandLine)),
            child: Row(children: [
              Container(width: 40, height: 40, decoration: const BoxDecoration(color: brandOrange, shape: BoxShape.circle), child: const Icon(Icons.check_rounded, color: Colors.white, size: 26)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(tr('Sale saved'), style: const TextStyle(fontWeight: FontWeight.w800, color: brandNavy, fontSize: 16)),
                  Text(receipt.docNumber, style: const TextStyle(color: muted, fontFeatures: tabular)),
                ]),
              ),
              if (receipt.change > 0)
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(tr('Change'), style: const TextStyle(color: slate, fontSize: 13)),
                  Text(formatPHP(receipt.change), style: numStyle(24, weight: FontWeight.w800, color: brandOrange)),
                ]),
            ]),
          ),
        Expanded(
          child: PdfPreview(
            build: (_) => buildReceiptPdf(b, receipt),
            maxPageWidth: phone ? 360 : 420,
            padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 16),
            previewPageMargin: EdgeInsets.zero,
            scrollViewDecoration: const BoxDecoration(color: Color(0xFFF1F3F7)),
            pdfPreviewPageDecoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(6), border: Border.all(color: brandLine)),
            useActions: false,
            canChangeOrientation: false,
            canChangePageFormat: false,
            canDebug: false,
            allowPrinting: false,
            allowSharing: false,
          ),
        ),
        Container(
          decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: brandLine))),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: SafeArea(
            top: false,
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Row(children: [
                Expanded(child: SizedBox(height: 52, child: OutlinedButton.icon(onPressed: () => shareReceipt(b, receipt), icon: const Icon(Icons.share_outlined), label: Text(tr('Share'))))),
                const SizedBox(width: 10),
                Expanded(child: SizedBox(height: 52, child: OutlinedButton.icon(onPressed: () => _print(context, b), icon: const Icon(Icons.print_outlined), label: Text(tr('Print'))))),
              ]),
              if (justSold) ...[
                const SizedBox(height: 10),
                SizedBox(width: double.infinity, height: 56, child: FilledButton.icon(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.add_shopping_cart), label: Text(tr('New sale'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)))),
              ],
            ]),
          ),
        ),
      ]),
    );
  }
}
