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
import '../../data/store.dart';
import '../../receipts/receipt_pdf.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'receipt_screen.dart';

class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key});
  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  String day = manilaDate();
  List<Map<String, Object?>> sales = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = context.read<AppState>();
    var rows = await app.store.salesOn(day);
    // Cashiers see their own sales only (sales.view.own).
    if (!app.can('reports.branch')) rows = rows.where((r) => r['cashier_id'] == app.staff!.id).toList();
    if (mounted) setState(() => sales = rows);
  }

  Future<void> _pickDay() async {
    final d = await showDatePicker(context: context, firstDate: DateTime(2024), lastDate: DateTime.now(), initialDate: DateTime.parse(day));
    if (d != null) {
      day = d.toIso8601String().substring(0, 10);
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = sales.where((s) => s['status'] != 'voided').fold<int>(0, (n, s) => n + (s['total'] as int));
    return Column(children: [
      ScreenHeader('Sales', subtitle: '${sales.length} sale(s), ${formatPHP(total)}', actions: [
        OutlinedButton.icon(onPressed: _pickDay, icon: const Icon(Icons.calendar_month, size: 18), label: Text(day, style: const TextStyle(fontFeatures: tabular))),
      ]),
      Expanded(
        child: sales.isEmpty
            ? const EmptyState(icon: Icons.receipt_long_outlined, title: 'No sales on this day', body: 'Pick another date, or ring up a sale on the Sell tab.')
            : CardList(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                itemCount: sales.length,
                itemBuilder: (_, i) {
                  final s = sales[i];
                  final status = s['status'] as String;
                  final (pillText, pillFg, pillBg) = switch (status) {
                    'voided' => ('Voided', const Color(0xFFB42318), const Color(0xFFFDE4E1)),
                    'refunded' => ('Refunded', const Color(0xFFB54708), softOrange),
                    'partially_refunded' => ('Part refunded', const Color(0xFFB54708), softOrange),
                    _ => ('Paid', const Color(0xFF1E7B48), const Color(0xFFE3F1E8)),
                  };
                  return ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
                    title: Text(s['doc_number'] as String, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy, fontFeatures: tabular)),
                    subtitle: Padding(padding: const EdgeInsets.only(top: 4), child: Row(children: [Text(receiptTime(DateTime.parse(s['local_created_at'] as String)), style: const TextStyle(color: muted)), const SizedBox(width: 8), Pill(pillText, color: pillFg, background: pillBg)])),
                    trailing: Text(formatPHP(s['total'] as int), style: numStyle(16).copyWith(decoration: status == 'voided' ? TextDecoration.lineThrough : null)),
                    onTap: () async {
                      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => SaleDetailScreen(saleId: s['id'] as String)));
                      _load();
                    },
                  );
                },
              ),
      ),
    ]);
  }
}

class SaleDetailScreen extends StatefulWidget {
  const SaleDetailScreen({super.key, required this.saleId});
  final String saleId;
  @override
  State<SaleDetailScreen> createState() => _SaleDetailScreenState();
}

class _SaleDetailScreenState extends State<SaleDetailScreen> {
  Map<String, Object?>? sale;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final s = await context.read<AppState>().store.saleDetail(widget.saleId);
    if (mounted) setState(() => sale = s);
  }

  Future<void> _refund() async {
    final app = context.read<AppState>();
    final items = (sale!['items'] as List).cast<Map<String, Object?>>();
    final qty = {for (final i in items) i['id'] as String: 0.0};
    final reason = TextEditingController();
    var method = 'cash';
    var toStock = true;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: Text(tr('Refund')),
          content: SizedBox(
            width: 420,
            child: ListView(shrinkWrap: true, children: [
              for (final i in items)
                () {
                  final left = (i['quantity'] as num) - (i['refunded_qty'] as num);
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(i['name'] as String),
                    subtitle: Text('Can refund ${left.toStringAsFixed(left == left.roundToDouble() ? 0 : 3)}'),
                    trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                      IconButton(icon: const Icon(Icons.remove), onPressed: qty[i['id']]! > 0 ? () => set(() => qty[i['id'] as String] = qty[i['id']]! - 1) : null),
                      Text(qty[i['id']]!.toStringAsFixed(0)),
                      IconButton(icon: const Icon(Icons.add), onPressed: qty[i['id']]! + 1 <= left ? () => set(() => qty[i['id'] as String] = qty[i['id']]! + 1) : null),
                    ]),
                  );
                }(),
              TextField(controller: reason, decoration: InputDecoration(labelText: tr('Reason'))),
              const SizedBox(height: 8),
              DropdownButtonFormField(value: method, decoration: InputDecoration(labelText: tr('Pay back by')), items: [for (final m in paymentMethods) DropdownMenuItem(value: m, child: Text(paymentLabels[m]!))], onChanged: (v) => set(() => method = v!)),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: Text(tr('Return items to stock')), value: toStock, onChanged: (v) => set(() => toStock = v)),
            ]),
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Cancel'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Continue')))],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    final lines = [for (final e in qty.entries) if (e.value > 0) (saleItemId: e.key, quantity: e.value)];
    if (lines.isEmpty || reason.text.trim().isEmpty) return toast(context, 'Pick items and enter a reason', error: true);
    final approver = await requireApproval(context, 'refunds.approve', 'refund');
    if (approver == null || !mounted) return;
    try {
      final amount = await app.store.refund(saleId: widget.saleId, lines: lines, method: method, reason: reason.text.trim(), approver: approver, by: app.staff!, business: app.business!, returnToStock: toStock);
      if (mounted) toast(context, 'Refunded ${formatPHP(amount)}');
      app.sync.run();
      _load();
    } on StateError catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _void() async {
    final app = context.read<AppState>();
    final reason = TextEditingController();
    final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: Text(tr('Void sale')), content: TextField(controller: reason, decoration: InputDecoration(labelText: tr('Reason'))), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Cancel'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Void')))]));
    if (ok != true || reason.text.trim().isEmpty || !mounted) return;
    final approver = await requireApproval(context, 'voids.approve', 'void');
    if (approver == null || !mounted) return;
    try {
      await app.store.voidSale(saleId: widget.saleId, reason: reason.text.trim(), approver: approver, by: app.staff!);
      app.sync.run();
      _load();
    } on StateError catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = sale;
    final app = context.read<AppState>();
    return Scaffold(
      appBar: AppBar(title: Text(s?['doc_number'] as String? ?? '')),
      body: s == null
          ? ListView(padding: const EdgeInsets.all(16), children: const [Skeleton(height: 96, radius: 18), SizedBox(height: 12), Skeleton(height: 220, radius: 18)])
          : ListView(padding: const EdgeInsets.all(16), children: [
              Panel(
                child: Row(children: [
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(tr('Total'), style: const TextStyle(color: muted)),
                    Text(formatPHP(s['total'] as int), style: numStyle(30, weight: FontWeight.w800)),
                  ])),
                  Pill((s['status'] as String).replaceAll('_', ' '), color: s['status'] == 'completed' ? const Color(0xFF1E7B48) : const Color(0xFFB54708), background: s['status'] == 'completed' ? const Color(0xFFE3F1E8) : softOrange),
                ]),
              ),
              const SizedBox(height: 12),
              Panel(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(tr('Items'), style: const TextStyle(fontWeight: FontWeight.w800, color: brandNavy)),
                  for (final i in (s['items'] as List).cast<Map<String, Object?>>())
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(children: [
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(i['name'] as String, style: const TextStyle(fontWeight: FontWeight.w600)),
                          Text('${i['quantity']} × ${formatPHP(i['unit_price'] as int)}${(i['refunded_qty'] as num) > 0 ? ', refunded ${i['refunded_qty']}' : ''}', style: const TextStyle(color: muted, fontFeatures: tabular)),
                        ])),
                        Text(formatPHP(i['net'] as int), style: numStyle(15)),
                      ]),
                    ),
                  const DashedRule(),
                  Text(tr('Payments'), style: const TextStyle(fontWeight: FontWeight.w800, color: brandNavy)),
                  for (final p in (s['payments'] as List).cast<Map<String, Object?>>())
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(children: [Expanded(child: Text('${paymentLabels[p['method']]}${p['reference'] != null ? ', ref ${p['reference']}' : ''}')), Text(formatPHP(p['amount'] as int), style: numStyle(15))]),
                    ),
                  if ((s['refunds'] as List).isNotEmpty) ...[
                    const DashedRule(),
                    Text(tr('Refunds'), style: const TextStyle(fontWeight: FontWeight.w800, color: brandNavy)),
                    for (final r in (s['refunds'] as List).cast<Map<String, Object?>>()) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text('${r['doc_number']}, ${formatPHP(r['amount'] as int)}, ${r['reason']}')),
                  ],
                ]),
              ),
              const SizedBox(height: 24),
              Wrap(spacing: 8, runSpacing: 8, children: [
                OutlinedButton.icon(
                  icon: const Icon(Icons.receipt),
                  label: Text(tr('Reprint / share')),
                  onPressed: () async {
                    final r = await app.store.reprintReceipt(widget.saleId);
                    if (context.mounted) Navigator.of(context).push(MaterialPageRoute(builder: (_) => ReceiptScreen(receipt: r)));
                  },
                ),
                if (s['status'] != 'voided' && s['status'] != 'refunded') OutlinedButton.icon(icon: const Icon(Icons.undo), label: Text(tr('Refund')), onPressed: _refund),
                if (s['status'] == 'completed') OutlinedButton.icon(icon: const Icon(Icons.block), label: Text(tr('Void')), onPressed: _void),
              ]),
            ]),
    );
  }
}
