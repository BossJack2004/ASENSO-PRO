import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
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
    amount.text = (widget.total / 100).toStringAsFixed(2);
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
      method = 'cash';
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

  @override
  Widget build(BuildContext context) {
    final change = tendered - widget.total;
    return Scaffold(
      appBar: AppBar(title: Text('Charge ${formatPHP(widget.total)}')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: ListView(padding: const EdgeInsets.all(24), children: [
            if (context.read<AppState>().needsRx) ...[
              TextField(controller: rx, decoration: const InputDecoration(labelText: 'Prescription reference', helperText: 'Doctor, PRC number and Rx date. Required for prescription medicine.')),
              const SizedBox(height: 16),
            ],
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final m in paymentMethods.where((m) => m != 'other'))
                ChoiceChip(label: Text(paymentLabels[m]!), selected: method == m, onSelected: (_) => setState(() => method = m)),
            ]),
            const SizedBox(height: 16),
            PesoField(controller: amount, label: method == 'cash' ? 'Cash received' : 'Amount'),
            if (method == 'cash') ...[
              const SizedBox(height: 8),
              Wrap(spacing: 8, children: [
                for (final bill in [2000, 5000, 10000, 20000, 50000, 100000])
                  if (bill >= remaining) ActionChip(label: Text(formatPHP(bill)), onPressed: () => amount.text = (bill / 100).toStringAsFixed(2)),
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
            OutlinedButton(onPressed: remaining == 0 ? null : _add, child: const Text('Add payment')),
            const SectionTitle('Payments'),
            if (payments.isEmpty) const Text('None yet'),
            for (final p in payments)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(paymentLabels[p.method]!),
                subtitle: p.reference == null ? null : Text('Ref ${p.reference}'),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [Text(formatPHP(p.amount)), IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => payments.remove(p)))]),
              ),
            const Divider(),
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [const Text('Balance'), Text(formatPHP(remaining), style: const TextStyle(fontSize: 20))]),
            if (change > 0) Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [const Text('Change'), Text(formatPHP(change), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.bold))]),
            const SizedBox(height: 24),
            FilledButton(onPressed: remaining > 0 || saving ? null : _complete, child: Text(saving ? 'Saving…' : 'Complete sale')),
          ]),
        ),
      ),
    );
  }
}
