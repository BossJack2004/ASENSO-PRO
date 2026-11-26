// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/i18n.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
import '../../data/store.dart';
import '../theme.dart';
import 'brand.dart';
import 'common.dart';

const payIcons = {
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

/// Taking the payment, right inside the cart. No extra screens or pop-ups:
/// for cash, one tap on Exact or a bill finishes the sale. Several methods can
/// be combined (part GCash, part cash) by entering a smaller amount first.
/// GCash and Maya are recorded with the reference number the customer shows;
/// the app does not confirm the transfer with the provider.
///
/// Keyboard: type the cash amount, Enter pays it (empty = exact), Esc goes back.
class PayPanel extends StatefulWidget {
  const PayPanel({super.key, required this.onBack, required this.onPaid});
  final VoidCallback onBack;
  final ValueChanged<SaleReceipt> onPaid;
  @override
  State<PayPanel> createState() => _PayPanelState();
}

class _PayPanelState extends State<PayPanel> {
  final List<PaymentInput> payments = [];
  late String method;
  final amount = TextEditingController();
  final reference = TextEditingController();
  final last4 = TextEditingController();
  final rx = TextEditingController();
  final amountFocus = FocusNode();
  bool saving = false;

  AppState get app => context.read<AppState>();
  int get total => app.payingTotals.totals?.total ?? 0;
  int get tendered => payments.fold(0, (a, p) => a + p.amount);
  int get remaining => (total - tendered).clamp(0, total).toInt();

  @override
  void initState() {
    super.initState();
    // Job order pick-up: the deposit paid at drop-off counts first.
    final dep = app.jobOrder?.deposit ?? 0;
    if (dep > 0) payments.add(PaymentInput('deposit', dep > total ? total : dep));
    // The usual way this kind of business is paid is picked first.
    method = paymentMethodsFor(industry: app.business?.industry).first;
    if (method != 'cash') amount.text = _pesos(remaining);
  }

  @override
  void dispose() {
    for (final c in [amount, reference, last4, rx]) {
      c.dispose();
    }
    amountFocus.dispose();
    super.dispose();
  }

  static String _pesos(int c) => (c / 100).toStringAsFixed(2);

  void _pick(String m) {
    if (m == method) return;
    setState(() {
      method = m;
      reference.clear();
      last4.clear();
      // Cash starts empty (Enter pays the exact amount); others start at the balance.
      amount.text = m == 'cash' ? '' : _pesos(remaining);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => amountFocus.requestFocus());
  }

  /// Records one payment. When nothing is left to pay, the sale is saved at once.
  Future<void> _pay(String m, int v) async {
    if (saving) return;
    if (v <= 0) return toast(context, tr('Enter an amount'), error: true);
    if (referenceRequired.contains(m) && reference.text.trim().isEmpty) return toast(context, 'Type the ${paymentLabels[m]} reference number first', error: true);
    if (m != 'cash' && v > remaining) return toast(context, '${paymentLabels[m]} cannot be more than ${formatPHP(remaining)}', error: true);
    if (m == 'credit' && app.customer == null) return toast(context, 'Pick the customer first, so the utang goes to their palista.', error: true);
    final card = m == 'debit_card' || m == 'credit_card';
    if (card && last4.text.isNotEmpty && !RegExp(r'^\d{4}$').hasMatch(last4.text)) return toast(context, 'Last 4 digits only', error: true);
    setState(() {
      payments.add(PaymentInput(m, v, reference: reference.text.trim().isEmpty ? null : reference.text.trim(), cardLast4: card && last4.text.isNotEmpty ? last4.text : null));
      reference.clear();
      last4.clear();
      method = 'cash';
      amount.clear();
    });
    if (remaining == 0) {
      await _complete();
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) => amountFocus.requestFocus());
    }
  }

  /// Enter in the amount box: an empty box means the exact amount.
  void _submitTyped([String? _]) {
    final typed = amount.text.trim().isEmpty ? remaining : parsePesos(amount.text);
    if (typed == null) return toast(context, tr('Enter an amount'), error: true);
    _pay(method, typed);
  }

  Future<void> _complete() async {
    setState(() => saving = true);
    try {
      final receipt = await app.checkout(payments, rxReference: rx.text.trim().isEmpty ? null : rx.text.trim());
      if (!mounted) return;
      widget.onPaid(receipt);
    } on ArgumentError catch (e) {
      if (!mounted) return;
      setState(() => saving = false);
      toast(context, e.message.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final t = app.payingTotals.totals;
    if (t == null) return const SizedBox.shrink();
    final due = remaining;
    final done = due == 0;
    final change = tendered - t.total;
    final methods = paymentMethodsFor(industry: app.business?.industry, credit: app.business?.has('credit') ?? false);
    final typed = parsePesos(amount.text);
    final cash = method == 'cash';
    // Bills that cover the balance, smallest first: one tap pays and shows the change.
    final bills = [2000, 5000, 10000, 20000, 50000, 100000].where((b) => b > due).take(3).toList();

    return CallbackShortcuts(
      bindings: {const SingleActivator(LogicalKeyboardKey.escape): widget.onBack},
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 8, 16, 0),
          child: Row(children: [
            IconButton(tooltip: tr('Back to order'), onPressed: saving ? null : widget.onBack, icon: const Icon(Icons.arrow_back, color: brandNavy)),
            Expanded(child: Text(tr('Payment'), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: brandNavy))),
            const Text('Esc = back', style: TextStyle(fontSize: 12, color: muted)),
          ]),
        ),
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 16), children: [
            // The number the cashier says out loud.
            Container(
              padding: const EdgeInsets.symmetric(vertical: 14),
              decoration: BoxDecoration(color: done ? softOrange : softNavy, borderRadius: BorderRadius.circular(16)),
              child: Column(children: [
                Text(done ? (change > 0 ? tr('Change') : tr('Fully paid')) : (payments.isEmpty ? tr('Amount due') : tr('Still to pay')), style: const TextStyle(color: slate, fontWeight: FontWeight.w600)),
                Text(formatPHP(done ? change : due), style: numStyle(36, weight: FontWeight.w800, color: done && change > 0 ? brandOrange : brandNavy)),
                if (payments.isNotEmpty) Text('Total ${formatPHP(t.total)} · paid ${formatPHP(tendered)}', style: const TextStyle(color: muted, fontFeatures: tabular)),
              ]),
            ),
            for (final p in payments)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Row(children: [
                  Icon(payIcons[p.method] ?? Icons.payments_outlined, size: 20, color: brandNavy),
                  const SizedBox(width: 8),
                  Expanded(child: Text(p.reference == null ? paymentLabels[p.method]! : '${paymentLabels[p.method]} · ${p.reference}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
                  Text(formatPHP(p.amount), style: numStyle(15)),
                  IconButton(visualDensity: VisualDensity.compact, tooltip: tr('Remove'), icon: const Icon(Icons.close, size: 18, color: muted), onPressed: saving ? null : () => setState(() => payments.remove(p))),
                ]),
              ),
            if (app.needsRx) ...[
              const SizedBox(height: 12),
              TextField(controller: rx, decoration: InputDecoration(labelText: tr('Prescription reference'), helperText: 'Doctor, PRC number and Rx date. Required for prescription medicine.')),
            ],
            if (!done) ...[
              const SizedBox(height: 14),
              LayoutBuilder(builder: (_, c) {
                final w = (c.maxWidth - 12) / 3;
                return Wrap(spacing: 6, runSpacing: 6, children: [
                  for (final m in methods)
                    SizedBox(
                      width: w,
                      height: 46,
                      child: Material(
                        color: method == m ? brandNavy : Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: method == m ? brandNavy : brandLine)),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(12),
                          onTap: () => _pick(m),
                          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                            Icon(payIcons[m] ?? Icons.payments_outlined, size: 18, color: method == m ? Colors.white : brandNavy),
                            const SizedBox(width: 6),
                            Flexible(child: Text(paymentLabels[m]!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: method == m ? Colors.white : brandNavy))),
                          ]),
                        ),
                      ),
                    ),
                ]);
              }),
              const SizedBox(height: 14),
              if (cash) ...[
                // One tap finishes the sale.
                LayoutBuilder(builder: (_, c) {
                  final w = (c.maxWidth - 8) / 2;
                  return Wrap(spacing: 8, runSpacing: 8, children: [
                    _BigPay(width: w, label: tr('Exact'), amount: due, primary: true, onTap: saving ? null : () => _pay('cash', due)),
                    for (final b in bills) _BigPay(width: w, label: '', amount: b, onTap: saving ? null : () => _pay('cash', b)),
                  ]);
                }),
                const SizedBox(height: 12),
              ],
              if (referenceRequired.contains(method)) ...[
                TextField(controller: reference, autofocus: true, onSubmitted: (_) => _submitTyped(), decoration: InputDecoration(labelText: '${paymentLabels[method]} reference number', helperText: 'Copy it from the customer\'s app or transfer slip')),
                const SizedBox(height: 10),
              ],
              if (method == 'debit_card' || method == 'credit_card') ...[
                TextField(controller: last4, maxLength: 4, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Last 4 digits (optional)', helperText: 'Never type the full card number', counterText: '')),
                const SizedBox(height: 10),
              ],
              if (method == 'credit' && app.customer == null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text('Pick the customer first (Customer on the sell screen), so the utang goes to their palista.', style: TextStyle(color: Theme.of(context).colorScheme.error))),
              PesoField(
                key: const ValueKey('amount'),
                controller: amount,
                focusNode: amountFocus,
                autofocus: cash,
                big: true,
                label: cash ? 'Cash received' : 'Amount (type less to split)',
                hint: cash ? 'Enter = ${formatPHP(due)}' : null,
                onChanged: (_) => setState(() {}),
                onSubmitted: _submitTyped,
              ),
              if (cash && typed != null && typed > due) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Change ${formatPHP(typed - due)}', style: numStyle(16, color: brandOrange, weight: FontWeight.w700))),
              if (cash && typed != null && typed > 0 && typed < due) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Part payment. ${formatPHP(due - typed)} more after this, by any method.', style: const TextStyle(color: slate))),
            ],
          ]),
        ),
        Container(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
          decoration: const BoxDecoration(color: Color(0xFFF7F9FC), border: Border(top: BorderSide(color: brandLine))),
          child: SafeArea(
            top: false,
            child: SizedBox(
              width: double.infinity,
              height: 60,
              child: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: done ? brandOrange : brandNavy, disabledBackgroundColor: brandLine, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
                onPressed: saving || (!done && !cash && method == 'credit' && app.customer == null) ? null : (done ? _complete : _submitTyped),
                child: saving
                    ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                    : Text(
                        done
                            ? tr('Complete sale')
                            : cash
                                ? 'Paid ${formatPHP(typed ?? due)}'
                                : 'Paid by ${paymentLabels[method]} ${formatPHP(typed ?? due)}',
                        style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}

class _BigPay extends StatelessWidget {
  const _BigPay({required this.width, required this.label, required this.amount, this.onTap, this.primary = false});
  final double width;
  final String label;
  final int amount;
  final VoidCallback? onTap;
  final bool primary;
  @override
  Widget build(BuildContext context) => SizedBox(
        width: width,
        height: 64,
        child: Material(
          color: primary ? brandNavy : Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: primary ? brandNavy : brandLine)),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: onTap,
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              if (label.isNotEmpty) Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: primary ? const Color(0xCCFFFFFF) : slate)),
              Text(formatPHP(amount), style: numStyle(primary ? 18 : 20, weight: FontWeight.w800, color: primary ? Colors.white : brandNavy)),
            ]),
          ),
        ),
      );
}
