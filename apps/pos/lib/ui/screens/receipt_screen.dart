import 'package:flutter/material.dart';
import 'package:printing/printing.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../data/store.dart';
import '../../receipts/receipt_pdf.dart';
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
      appBar: AppBar(title: Text(receipt.docNumber), automaticallyImplyLeading: !justSold),
      body: Column(children: [
        if (justSold)
          Container(
            width: double.infinity,
            color: Theme.of(context).colorScheme.primaryContainer,
            padding: const EdgeInsets.all(16),
            child: Column(children: [
              const Text('Sale saved'),
              if (receipt.change > 0) Text('Change ${formatPHP(receipt.change)}', style: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold)),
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
          child: Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.center, children: [
            OutlinedButton.icon(onPressed: () => shareReceipt(b, receipt), icon: const Icon(Icons.share), label: const Text('Share / save PDF')),
            OutlinedButton.icon(
              onPressed: () async {
                try {
                  await printReceipt(b, receipt);
                } catch (e) {
                  if (context.mounted) toast(context, 'No printer available. The receipt is saved and can be shared instead.', error: true);
                }
              },
              icon: const Icon(Icons.print_outlined),
              label: const Text('Print'),
            ),
            if (justSold) FilledButton(onPressed: () => Navigator.pop(context), child: const Text('New sale')),
          ]),
        ),
      ]),
    );
  }
}
