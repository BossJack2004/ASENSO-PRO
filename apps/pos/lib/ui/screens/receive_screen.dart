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

/// Receive a delivery in one go. A USB or Bluetooth barcode scanner types the
/// code and presses Enter; each scan adds the item or adds one more. Typing
/// part of a name works too. Save writes one stock-in movement for everything.
class ReceiveScreen extends StatefulWidget {
  const ReceiveScreen({super.key});
  @override
  State<ReceiveScreen> createState() => _ReceiveScreenState();
}

class _ReceiveScreenState extends State<ReceiveScreen> {
  final scan = TextEditingController();
  final scanFocus = FocusNode();
  final reason = TextEditingController();
  final lines = <({Product product, TextEditingController qty})>[];
  List<Product> all = [];

  @override
  void initState() {
    super.initState();
    context.read<AppState>().store.products(includeIngredients: true).then((p) {
      if (mounted) setState(() => all = p.where((x) => x.trackStock || x.recipe.length == 1).toList());
    });
  }

  void _add(Product p) {
    final existing = lines.where((l) => l.product.id == p.id).firstOrNull;
    setState(() {
      if (existing != null) {
        existing.qty.text = '${(double.tryParse(existing.qty.text) ?? 0) + 1}'.replaceAll(RegExp(r'\.0$'), '');
      } else {
        lines.insert(0, (product: p, qty: TextEditingController(text: '1')));
      }
    });
    scan.clear();
    scanFocus.requestFocus();
  }

  Future<void> _submitScan(String v) async {
    final code = v.trim().toLowerCase();
    if (code.isEmpty) return;
    final exact = all.where((p) => p.barcode?.toLowerCase() == code || p.sku?.toLowerCase() == code).firstOrNull;
    if (exact != null) return _add(exact);
    final byName = all.where((p) => p.name.toLowerCase().contains(code)).toList();
    if (byName.length == 1) return _add(byName.first);
    if (byName.isEmpty) {
      toast(context, 'No product with that code. Add it under Products first.', error: true);
      scanFocus.requestFocus();
      return;
    }
    final pick = await showDialog<Product>(context: context, builder: (c) => SimpleDialog(title: const Text('Which one?'), children: [for (final p in byName.take(12)) SimpleDialogOption(onPressed: () => Navigator.pop(c, p), child: Text(p.name))]));
    if (pick != null) _add(pick);
  }

  Future<void> _save() async {
    final app = context.read<AppState>();
    final items = [
      for (final l in lines)
        if ((double.tryParse(l.qty.text) ?? 0) > 0) (productId: l.product.id, quantity: double.parse(l.qty.text)),
    ];
    if (items.isEmpty) return toast(context, 'Scan or add at least one item', error: true);
    if (reason.text.trim().isEmpty) return toast(context, 'Enter the supplier or delivery receipt number', error: true);
    await app.store.moveStock('stock_in', reason.text.trim(), items, app.staff!);
    app.sync.run();
    if (!mounted) return;
    toast(context, '${items.length} item(s) added to stock');
    Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Receive delivery')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: TextField(controller: scan, focusNode: scanFocus, autofocus: true, decoration: const InputDecoration(prefixIcon: Icon(Icons.qr_code_scanner), hintText: 'Scan barcode, or type SKU or name and press Enter'), onSubmitted: _submitScan),
        ),
        Expanded(
          child: lines.isEmpty
              ? const EmptyState(icon: Icons.qr_code_scanner, title: 'Scan the first box', body: 'Each scan adds 1. Scan the same item again to add more, or type the count.')
              : CardList(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                  itemCount: lines.length,
                  itemBuilder: (_, i) {
                    final l = lines[i];
                    return ListTile(
                      title: Text(l.product.name, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy)),
                      subtitle: Text('Count in ${l.product.unit}', style: const TextStyle(color: muted)),
                      trailing: SizedBox(
                        width: 180,
                        child: Row(children: [
                          Expanded(child: TextField(controller: l.qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), textAlign: TextAlign.right)),
                          IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => lines.removeAt(i))),
                        ]),
                      ),
                    );
                  },
                ),
        ),
        Container(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
          decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: brandLine))),
          child: Column(children: [
            TextField(controller: reason, decoration: const InputDecoration(labelText: 'Supplier / delivery receipt no.')),
            const SizedBox(height: 12),
            SizedBox(width: double.infinity, height: 56, child: FilledButton(onPressed: lines.isEmpty ? null : _save, child: Text('Add ${lines.length} item(s) to stock', style: const TextStyle(fontWeight: FontWeight.w700)))),
          ]),
        ),
      ]),
    );
  }
}
