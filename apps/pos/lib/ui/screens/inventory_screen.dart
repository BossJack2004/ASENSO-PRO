// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../data/models.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'receive_screen.dart';

const movementLabels = {
  'stock_in': 'Stock in (delivery)',
  'stock_out': 'Stock out',
  'damaged': 'Damaged',
  'expired': 'Expired',
  'adjustment': 'Correction (+ or −)',
};

class InventoryScreen extends StatefulWidget {
  const InventoryScreen({super.key});
  @override
  State<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends State<InventoryScreen> {
  List<Product> items = [];
  Map<String, double> stock = {};
  String? cloudTime;
  bool lowOnly = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final store = context.read<AppState>().store;
    final p = (await store.products(includeIngredients: true)).where((p) => p.trackStock).toList();
    final s = await store.onHand();
    final t = await store.cloudStockTime();
    if (mounted) {
      setState(() {
        items = p;
        stock = s;
        cloudTime = t;
      });
    }
  }

  Future<void> _move(Product p) async {
    final app = context.read<AppState>();
    var type = 'stock_in';
    final qty = TextEditingController();
    final reason = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: Text(p.name),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            DropdownButtonFormField(value: type, items: [for (final e in movementLabels.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => set(() => type = v!)),
            const SizedBox(height: 12),
            TextField(controller: qty, autofocus: true, keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true), decoration: InputDecoration(labelText: 'Quantity (${p.unit})', helperText: type == 'adjustment' ? 'Use a minus sign to reduce' : null)),
            const SizedBox(height: 12),
            TextField(controller: reason, decoration: const InputDecoration(labelText: 'Reason / supplier')),
          ]),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save'))],
        ),
      ),
    );
    final q = double.tryParse(qty.text);
    if (ok != true || q == null || q == 0 || reason.text.trim().isEmpty) {
      if (ok == true && mounted) toast(context, 'Enter a quantity and a reason', error: true);
      return;
    }
    await app.store.moveStock(type, reason.text.trim(), [(productId: p.id, quantity: q)], app.staff!);
    app.sync.run();
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final shown = lowOnly ? items.where((p) => (stock[p.id] ?? 0) <= p.minStock).toList() : items;
    final lowCount = items.where((p) => (stock[p.id] ?? 0) <= p.minStock).length;
    return Column(children: [
      ScreenHeader('Stock on hand', subtitle: cloudTime == null ? 'From this device\'s records.' : 'Cloud figure as of $cloudTime, plus this device\'s unsynced changes.', actions: [
        FilterChip(label: Text('Low stock ($lowCount)'), selected: lowOnly, selectedColor: softOrange, onSelected: (v) => setState(() => lowOnly = v)),
      ]),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        child: SizedBox(
          width: double.infinity,
          height: 56,
          child: FilledButton.icon(
            icon: const Icon(Icons.local_shipping_outlined),
            label: const Text('Receive delivery (scan items)'),
            onPressed: () async {
              final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const ReceiveScreen()));
              if (changed == true) _load();
            },
          ),
        ),
      ),
      Expanded(
        child: shown.isEmpty
            ? EmptyState(icon: lowOnly ? Icons.check_circle_outline : Icons.inventory_outlined, title: lowOnly ? 'Nothing is low' : 'No stock items yet', body: lowOnly ? 'Every item is above its reorder level.' : 'Products with stock tracking on appear here.')
            : CardList(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                itemCount: shown.length,
                itemBuilder: (_, i) {
                  final p = shown[i];
                  final q = stock[p.id] ?? 0;
                  final low = q <= p.minStock;
                  final qty = q == q.roundToDouble() ? q.toStringAsFixed(0) : q.toStringAsFixed(3);
                  return ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
                    title: Text(p.name, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy)),
                    subtitle: low ? Padding(padding: const EdgeInsets.only(top: 4), child: Align(alignment: Alignment.centerLeft, child: q < 0 ? const Pill('Negative: count this item', color: Color(0xFFB42318), background: Color(0xFFFDE4E1)) : Pill('Low, reorder at ${p.minStock.toStringAsFixed(0)}', color: const Color(0xFFB54708), background: softOrange))) : null,
                    trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                      Text(qty, style: numStyle(20, weight: FontWeight.w800, color: low ? const Color(0xFFB54708) : brandNavy)),
                      const SizedBox(width: 4),
                      Text(p.unit, style: const TextStyle(color: muted)),
                      const SizedBox(width: 4),
                      const Icon(Icons.chevron_right, color: muted),
                    ]),
                    onTap: () => _move(p),
                  );
                },
              ),
      ),
    ]);
  }
}
