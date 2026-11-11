import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
import '../../data/store.dart';
import '../widgets/common.dart';

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});
  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  String day = manilaDate();
  Map<String, Object?>? t;
  List<Map<String, Object?>> expenses = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final store = context.read<AppState>().store;
    final totals = await store.dailyTotals(day);
    final ex = await store.expensesOn(day);
    if (mounted) {
      setState(() {
        t = totals;
        expenses = ex;
      });
    }
  }

  Future<void> _reading(String kind) async {
    final app = context.read<AppState>();
    if (kind == 'Z' && !await confirm(context, 'Run Z-reading for $day?', 'This closes the day for this terminal. It can only be done once per day.', action: 'Run Z-reading')) return;
    try {
      final r = await app.store.reading(kind, day, app.staff!);
      if (!mounted) return;
      await showDialog(
        context: context,
        builder: (c) => AlertDialog(
          title: Text('$kind-reading · $day${r['z_counter'] != null ? ' · Z#${r['z_counter']}' : ''}'),
          content: SingleChildScrollView(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text('Documents ${r['first_doc'] ?? '-'} to ${r['last_doc'] ?? '-'}'),
              Text('Gross sales ${formatPHP(r['gross_sales'] as int)}'),
              Text('Discounts ${formatPHP(r['regular_discounts'] as int)}'),
              Text('SC/PWD discounts ${formatPHP(r['sc_pwd_discounts'] as int)}'),
              Text('VAT ${formatPHP(r['vat_amount'] as int)}'),
              Text('Refunds ${formatPHP((r['refunds'] as Map)['amount'] as int)}'),
              Text('Voids ${formatPHP((r['voids'] as Map)['amount'] as int)}'),
              Text('Net sales ${formatPHP(r['net_sales'] as int)}'),
              const SizedBox(height: 8),
              Text('Grand total before ${formatPHP(r['grand_total_before'] as int)}'),
              Text('Grand total after ${formatPHP(r['grand_total_after'] as int)}'),
            ]),
          ),
          actions: [FilledButton(onPressed: () => Navigator.pop(c), child: const Text('OK'))],
        ),
      );
    } on StateError catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _addExpense() async {
    final app = context.read<AppState>();
    final amt = TextEditingController();
    final cat = TextEditingController();
    final desc = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Expense'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: cat, decoration: const InputDecoration(labelText: 'Category (supplies, utilities, rent)')),
          const SizedBox(height: 12),
          PesoField(controller: amt, label: 'Amount'),
          const SizedBox(height: 12),
          TextField(controller: desc, decoration: const InputDecoration(labelText: 'Description (optional)')),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save'))],
      ),
    );
    final v = parsePesos(amt.text);
    if (ok != true || v == null || v <= 0 || cat.text.trim().isEmpty) return;
    await app.store.addExpense(cat.text.trim(), v, 'cash', desc.text.trim().isEmpty ? null : desc.text.trim(), app.staff!);
    app.sync.run();
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final r = t;
    if (r == null) return const Center(child: CircularProgressIndicator());
    Widget row(String l, int v, {bool bold = false}) => ListTile(dense: true, title: Text(l, style: bold ? const TextStyle(fontWeight: FontWeight.bold) : null), trailing: Text(formatPHP(v), style: bold ? const TextStyle(fontWeight: FontWeight.bold, fontSize: 18) : null));
    return ListView(padding: const EdgeInsets.all(16), children: [
      Row(children: [
        Expanded(child: Text('Daily report · $day', style: Theme.of(context).textTheme.titleLarge)),
        IconButton(
          icon: const Icon(Icons.calendar_month),
          onPressed: () async {
            final d = await showDatePicker(context: context, firstDate: DateTime(2024), lastDate: DateTime.now(), initialDate: DateTime.parse(day));
            if (d != null) {
              day = d.toIso8601String().substring(0, 10);
              _load();
            }
          },
        ),
      ]),
      Text('${r['transactions']} sale(s)'),
      if (app.can('reports.branch')) ...[
        row('Gross sales', r['gross_sales'] as int),
        row('Discounts', -(r['regular_discounts'] as int)),
        row('SC/PWD discounts', -(r['sc_pwd_discounts'] as int)),
        row('Refunds', -((r['refunds'] as Map)['amount'] as int)),
        row('Net sales', r['net_sales'] as int, bold: true),
        if (app.business!.vatRegistered) row('VAT included', r['vat_amount'] as int),
        row('Expenses', -(r['expenses'] as int)),
        const SectionTitle('By payment method'),
        for (final p in (r['payments'] as List).cast<Map<String, Object?>>()) row(paymentLabels[p['method']] ?? '${p['method']}', p['amount'] as int),
        const SectionTitle('Top products'),
        for (final p in (r['top_products'] as List).cast<Map<String, Object?>>()) ListTile(dense: true, title: Text(p['name'] as String), subtitle: Text('qty ${p['qty']}'), trailing: Text(formatPHP(p['net'] as int))),
        const SectionTitle('Expenses'),
        for (final e in expenses) ListTile(dense: true, title: Text(e['category'] as String), subtitle: e['description'] == null ? null : Text(e['description'] as String), trailing: Text(formatPHP(e['amount'] as int))),
      ],
      const SizedBox(height: 16),
      Wrap(spacing: 8, runSpacing: 8, children: [
        OutlinedButton(onPressed: () => _reading('X'), child: const Text('X-reading')),
        if (app.can('readings.z')) OutlinedButton(onPressed: () => _reading('Z'), child: const Text('Z-reading (end of day)')),
        if (app.can('expenses.manage')) OutlinedButton.icon(onPressed: _addExpense, icon: const Icon(Icons.add), label: const Text('Expense')),
      ]),
    ]);
  }
}
