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

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    final b = app.business!;
    return Scaffold(
      appBar: AppBar(title: Text(justSold ? 'Receipt' : receipt.docNumber), automaticallyImplyLeading: !justSold, backgroundColor: justSold ? brandNavy : null, foregroundColor: justSold ? Colors.white : null),
      body: Column(children: [
        if (justSold)
          Container(
            width: double.infinity,
            color: brandNavy,
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 22),
            child: Column(children: [
              TweenAnimationBuilder<double>(
                tween: Tween(begin: MediaQuery.of(context).disableAnimations ? 1 : 0, end: 1),
                duration: const Duration(milliseconds: 420),
                curve: Curves.easeOutBack,
                builder: (_, v, child) => Transform.scale(scale: v, child: child),
                child: Container(width: 52, height: 52, decoration: const BoxDecoration(color: brandOrange, shape: BoxShape.circle), child: const Icon(Icons.check_rounded, color: Colors.white, size: 32)),
              ),
              const SizedBox(height: 10),
              Text('Sale saved, ${receipt.docNumber}', style: const TextStyle(color: Color(0xCCFFFFFF), fontWeight: FontWeight.w600)),
              if (receipt.change > 0) ...[
                const SizedBox(height: 6),
                Text(tr('Change'), style: const TextStyle(color: Color(0xCCFFFFFF))),
                Text(formatPHP(receipt.change), style: numStyle(40, weight: FontWeight.w800, color: Colors.white)),
              ],
            ]),
          ),
        Expanded(
          child: PdfPreview(
            build: (_) => buildReceiptPdf(b, receipt),
            canChangeOrientation: false,
            canChangePageFormat: false,
            canDebug: false,
            allowPrinting: false,
            allowSharing: false,
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(12),
          child: Wrap(spacing: 10, runSpacing: 10, alignment: WrapAlignment.center, children: [
            OutlinedButton.icon(onPressed: () => shareReceipt(b, receipt), icon: const Icon(Icons.share), label: Text(tr('Share / save PDF'))),
            OutlinedButton.icon(
              onPressed: () async {
                try {
                  final note = await ReceiptPrinter(context.read<AppState>().store).printReceipt(b, receipt);
                  if (note != null && context.mounted) toast(context, note, error: true);
                } catch (e) {
                  if (context.mounted) toast(context, 'No printer available. The receipt is saved and can be shared instead.', error: true);
                }
              },
              icon: const Icon(Icons.print_outlined),
              label: Text(tr('Print')),
            ),
            if (justSold) FilledButton.icon(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.add_shopping_cart), label: Text(tr('New sale'))),
          ]),
        ),
      ]),
    );
  }
}
