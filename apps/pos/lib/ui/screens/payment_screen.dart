// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/i18n.dart';
import '../../app_state.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'receipt_screen.dart';

/// Record how the customer paid. Several methods can be combined (part GCash,
/// part cash). GCash and Maya are recorded with the reference number the
/// customer shows; the app does not confirm the transfer with the provider.
class PaymentScreen extends StatefulWidget {
  const PaymentScreen({super.key, required this.total});
  final int total;
  @override
  State<PaymentScreen> createState() => _PaymentScreenState();
}

class _PaymentScreenState extends State<PaymentScreen> {
  final List<PaymentInput> payments = [];
  String method = 'cash';
  final amount = TextEditingController();
  final reference = TextEditingController();
  final last4 = TextEditingController();
  final rx = TextEditingController();
  bool saving = false;

  int get tendered => payments.fold(0, (a, p) => a + p.amount);
  int get remaining => (widget.total - tendered).clamp(0, widget.total).toInt();

  @override
  void initState() {
    super.initState();
    // Job order pick-up: the deposit paid at drop-off counts first.
    final dep = context.read<AppState>().jobOrder?.deposit ?? 0;
    if (dep > 0) payments.add(PaymentInput('deposit', dep > widget.total ? widget.total : dep));
    amount.text = (remaining / 100).toStringAsFixed(2);
    // The usual way this kind of business is paid is picked first.
    method = paymentMethodsFor(industry: context.read<AppState>().business?.industry).first;
  }

  void _add() {
    final v = parsePesos(amount.text);
    if (v == null || v <= 0) return toast(context, 'Enter an amount', error: true);
    if (referenceRequired.contains(method) && reference.text.trim().isEmpty) return toast(context, 'Enter the ${paymentLabels[method]} reference number', error: true);
    if (method != 'cash' && v > remaining) return toast(context, '${paymentLabels[method]} cannot be more than the balance', error: true);
    final card = method == 'debit_card' || method == 'credit_card';
    if (card && last4.text.isNotEmpty && !RegExp(r'^\d{4}$').hasMatch(last4.text)) return toast(context, 'Last 4 digits only', error: true);
    setState(() {
      payments.add(PaymentInput(method, v, reference: reference.text.trim().isEmpty ? null : reference.text.trim(), cardLast4: card && last4.text.isNotEmpty ? last4.text : null));
      reference.clear();
      last4.clear();
      method = paymentMethodsFor(industry: context.read<AppState>().business?.industry).first;
      amount.text = remaining > 0 ? (remaining / 100).toStringAsFixed(2) : '';
    });
  }

  Future<void> _complete() async {
    setState(() => saving = true);
    try {
      final receipt = await context.read<AppState>().checkout(payments, rxReference: rx.text.trim().isEmpty ? null : rx.text.trim());
      if (!mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => ReceiptScreen(receipt: receipt, justSold: true)));
    } on ArgumentError catch (e) {
      setState(() => saving = false);
      toast(context, e.message.toString(), error: true);
    }
  }

  static const _icons = {
    'cash': Icons.payments_outlined,
    'gcash': Icons.account_balance_wallet_outlined,
    'maya': Icons.account_balance_wallet_outlined,
    'debit_card': Icons.credit_card,
    'credit_card': Icons.credit_card,
    'bank_transfer': Icons.account_balance_outlined,
    'qr_ph': Icons.qr_code_2,
    'credit': Icons.menu_book_outlined,
    'deposit': Icons.savings_outlined,
  };

  @override
  Widget build(BuildContext context) {
    final change = tendered - widget.total;
    final done = remaining == 0;
    final needsRx = context.read<AppState>().needsRx;
    return Scaffold(
      appBar: AppBar(title: Text(tr('Payment'))),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 620),
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 32), children: [
            // The number the cashier says out loud: what is still owed, or the change to hand back.
            Panel(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 22),
              child: Column(children: [
                Text(done ? (change > 0 ? 'Change' : 'Fully paid') : 'Amount due', style: const TextStyle(color: slate, fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                AnimatedSwitcher(
                  duration: const Duration(milliseconds: 200),
                  child: Text(formatPHP(done ? change : remaining), key: ValueKey(done ? change : remaining), style: numStyle(44, weight: FontWeight.w800, color: done && change > 0 ? brandOrange : brandNavy)),
                ),
                if (payments.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Total ${formatPHP(widget.total)}, paid ${formatPHP(tendered)}', style: const TextStyle(color: muted, fontFeatures: tabular))),
              ]),
            ),
            const SizedBox(height: 16),
            if (needsRx) ...[
              TextField(controller: rx, decoration: InputDecoration(labelText: tr('Prescription reference'), helperText: 'Doctor, PRC number and Rx date. Required for prescription medicine.')),
              const SizedBox(height: 16),
            ],
            if (!done) ...[
              Text(tr('How is the customer paying?'), style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
              const SizedBox(height: 10),
              LayoutBuilder(builder: (_, c) {
                final cols = c.maxWidth > 480 ? 4 : 3;
                final w = (c.maxWidth - (cols - 1) * 8) / cols;
                return Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final m in paymentMethodsFor(industry: context.read<AppState>().business?.industry, credit: context.read<AppState>().business?.has('credit') ?? false))
                    SizedBox(
                      width: w,
                      height: 74,
                      child: Material(
                        color: method == m ? brandNavy : Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: method == m ? brandNavy : brandLine)),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(14),
                          onTap: () => setState(() {
                            if (m == 'credit' && context.read<AppState>().customer == null) {
                              toast(context, 'Pick the customer first (Customer on the sell screen), so the utang goes to their palista.', error: true);
                              return;
                            }
                            method = m;
                            if (m != 'cash' && (parsePesos(amount.text) ?? 0) > remaining) amount.text = (remaining / 100).toStringAsFixed(2);
                          }),
                          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                            Icon(_icons[m] ?? Icons.payments_outlined, color: method == m ? Colors.white : brandNavy),
                            const SizedBox(height: 4),
                            Text(paymentLabels[m]!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: method == m ? Colors.white : brandNavy)),
                          ]),
                        ),
                      ),
                    ),
                ]);
              }),
              const SizedBox(height: 16),
              PesoField(controller: amount, label: method == 'cash' ? 'Cash received' : 'Amount'),
              if (method == 'cash') ...[
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  ActionChip(label: Text(tr('Exact')), onPressed: () => amount.text = (remaining / 100).toStringAsFixed(2)),
                  for (final bill in [2000, 5000, 10000, 20000, 50000, 100000])
                    if (bill >= remaining) ActionChip(label: Text(formatPHP(bill), style: const TextStyle(fontFeatures: tabular)), onPressed: () => amount.text = (bill / 100).toStringAsFixed(2)),
                ]),
              ],
              if (referenceRequired.contains(method)) ...[
                const SizedBox(height: 12),
                TextField(controller: reference, decoration: InputDecoration(labelText: '${paymentLabels[method]} reference number', helperText: 'Copy it from the customer\'s app or transfer slip')),
              ],
              if (method == 'debit_card' || method == 'credit_card') ...[
                const SizedBox(height: 12),
                TextField(controller: last4, maxLength: 4, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Last 4 digits (optional)', helperText: 'Never type the full card number')),
              ],
              const SizedBox(height: 12),
              SizedBox(height: 52, child: OutlinedButton.icon(onPressed: _add, icon: const Icon(Icons.add), label: Text('Add ${paymentLabels[method]} payment'))),
            ],
            if (payments.isNotEmpty) ...[
              const SizedBox(height: 20),
              Panel(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                child: Column(children: [
                  for (final p in payments)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(_icons[p.method] ?? Icons.payments_outlined, color: brandNavy),
                      title: Text(paymentLabels[p.method]!, style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: p.reference == null ? null : Text('Ref ${p.reference}'),
                      trailing: Row(mainAxisSize: MainAxisSize.min, children: [Text(formatPHP(p.amount), style: numStyle(16)), IconButton(tooltip: tr('Remove'), icon: const Icon(Icons.close, color: muted), onPressed: () => setState(() => payments.remove(p)))]),
                    ),
                ]),
              ),
            ],
            const SizedBox(height: 24),
            SizedBox(
              height: 60,
              child: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: brandNavy, disabledBackgroundColor: brandLine, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
                onPressed: !done || saving ? null : _complete,
                child: saving ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white)) : Text(done ? 'Complete sale' : 'Add payments to continue', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}
