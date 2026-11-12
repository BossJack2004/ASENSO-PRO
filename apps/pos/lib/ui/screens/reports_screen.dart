// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
import '../../data/store.dart';
import '../theme.dart';
import '../widgets/brand.dart';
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
    if (r == null) {
      return ListView(padding: const EdgeInsets.all(16), children: [
        const Skeleton(height: 28, width: 220),
        const SizedBox(height: 16),
        Row(children: [for (var i = 0; i < 2; i++) const Expanded(child: Padding(padding: EdgeInsets.only(right: 12), child: Skeleton(height: 96, radius: 18)))]),
        const SizedBox(height: 16),
        const Skeleton(height: 220, radius: 18),
      ]);
    }
    Widget row(String l, int v, {bool bold = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Row(children: [
            Expanded(child: Text(l, style: TextStyle(color: bold ? brandNavy : slate, fontWeight: bold ? FontWeight.w800 : FontWeight.w500))),
            Text(formatPHP(v), style: numStyle(bold ? 18 : 15, weight: bold ? FontWeight.w800 : FontWeight.w500)),
          ]),
        );
    Widget tile(String label, String value, {Color color = brandNavy}) => Expanded(
          child: Panel(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: const TextStyle(color: muted, fontSize: 13)),
              const SizedBox(height: 4),
              FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: numStyle(26, weight: FontWeight.w800, color: color))),
            ]),
          ),
        );
    Widget section(String title, List<Widget> children) => Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: const TextStyle(fontWeight: FontWeight.w800, color: brandNavy, fontSize: 16)), const SizedBox(height: 6), ...children])),
        );
    return ListView(padding: const EdgeInsets.all(16), children: [
      Row(children: [
        Expanded(child: Text('Daily report', style: Theme.of(context).textTheme.headlineSmall)),
        OutlinedButton.icon(
          icon: const Icon(Icons.calendar_month, size: 18),
          label: Text(day, style: const TextStyle(fontFeatures: tabular)),
          onPressed: () async {
            final d = await showDatePicker(context: context, firstDate: DateTime(2024), lastDate: DateTime.now(), initialDate: DateTime.parse(day));
            if (d != null) {
              day = d.toIso8601String().substring(0, 10);
              _load();
            }
          },
        ),
      ]),
      const SizedBox(height: 14),
      Row(children: [
        if (app.can('reports.branch')) tile('Net sales', formatPHP(r['net_sales'] as int)),
        if (app.can('reports.branch')) const SizedBox(width: 12),
        tile('Sales', '${r['transactions']}', color: brandOrange),
      ]),
      if (app.can('reports.branch')) ...[
        section('Summary', [
          row('Gross sales', r['gross_sales'] as int),
          row('Discounts', -(r['regular_discounts'] as int)),
          row('SC/PWD discounts', -(r['sc_pwd_discounts'] as int)),
          row('Refunds', -((r['refunds'] as Map)['amount'] as int)),
          const DashedRule(padding: EdgeInsets.symmetric(vertical: 4)),
          row('Net sales', r['net_sales'] as int, bold: true),
          if (app.business!.vatRegistered) row('VAT included', r['vat_amount'] as int),
          row('Expenses', -(r['expenses'] as int)),
        ]),
        section('By payment method', [for (final p in (r['payments'] as List).cast<Map<String, Object?>>()) row(paymentLabels[p['method']] ?? '${p['method']}', p['amount'] as int)]),
        section('Top products', [
          for (final p in (r['top_products'] as List).cast<Map<String, Object?>>())
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 5),
              child: Row(children: [
                Expanded(child: Text(p['name'] as String, style: const TextStyle(fontWeight: FontWeight.w600))),
                Text('${p['qty']}×  ', style: const TextStyle(color: muted, fontFeatures: tabular)),
                Text(formatPHP(p['net'] as int), style: numStyle(15)),
              ]),
            ),
        ]),
        if (expenses.isNotEmpty) section('Expenses', [for (final e in expenses) row('${e['category']}${e['description'] == null ? '' : ', ${e['description']}'}', e['amount'] as int)]),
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
