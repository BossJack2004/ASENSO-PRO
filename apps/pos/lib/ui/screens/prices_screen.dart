// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../data/models.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// Today's prices for markets, rice dealers and carinderias: every item on one
/// list, type the new price, save once. Works offline; the cloud and the other
/// devices get the new prices at the next sync.
class PricesScreen extends StatefulWidget {
  const PricesScreen({super.key});
  @override
  State<PricesScreen> createState() => _PricesScreenState();
}

class _PricesScreenState extends State<PricesScreen> {
  List<Product> items = [];
  final edits = <String, TextEditingController>{};
  String search = '';
  bool saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in edits.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    final all = await context.read<AppState>().store.products();
    if (!mounted) return;
    setState(() {
      items = all.where((p) => p.sku != deliveryFeeSku).toList();
      for (final p in items) {
        edits.putIfAbsent(p.id, () => TextEditingController(text: (p.sellingPrice / 100).toStringAsFixed(2)));
      }
    });
  }

  List<Product> get _changed => [
        for (final p in items)
          if (parsePesos(edits[p.id]!.text) case final v? when v != p.sellingPrice) p.copyWithPrice(v),
      ];

  Future<void> _save() async {
    final app = context.read<AppState>();
    final changed = _changed;
    if (changed.isEmpty) return;
    setState(() => saving = true);
    for (final p in changed) {
      await app.store.saveProduct(p, isNew: false);
    }
    app.sync.run();
    if (!mounted) return;
    setState(() => saving = false);
    toast(context, '${changed.length} price${changed.length == 1 ? '' : 's'} updated');
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final q = search.toLowerCase();
    final shown = items.where((p) => q.isEmpty || p.name.toLowerCase().contains(q)).toList();
    final changed = _changed.length;
    final wide = MediaQuery.sizeOf(context).width >= 760;
    return Scaffold(
      floatingActionButton: changed == 0
          ? null
          : FloatingActionButton.extended(
              onPressed: saving ? null : _save,
              backgroundColor: brandNavy,
              foregroundColor: Colors.white,
              icon: const Icon(Icons.check_rounded),
              label: Text(saving ? 'Saving…' : 'Save $changed price${changed == 1 ? '' : 's'}'),
            ),
      body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
        const ScreenHeader("Today's prices", subtitle: 'Type the new price per unit, then save. Every device gets it at the next sync.'),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: TextField(decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Find an item'), onChanged: (v) => setState(() => search = v)),
        ),
        const SizedBox(height: 8),
        if (items.isEmpty) const SizedBox(height: 280, child: EmptyState(icon: Icons.sell_outlined, title: 'No items yet', body: 'Add items in Products first.')),
        for (final p in shown)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
            child: Panel(
              padding: const EdgeInsets.fromLTRB(14, 10, 10, 10),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(p.name, style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
                    Text('Was ${formatPHP(p.sellingPrice)} per ${p.unit}', style: const TextStyle(color: muted, fontSize: 13)),
                  ]),
                ),
                SizedBox(
                  width: wide ? 180 : 130,
                  child: TextField(
                    controller: edits[p.id],
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    textAlign: TextAlign.right,
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, fontFeatures: tabular),
                    decoration: InputDecoration(prefixText: '₱ ', suffixText: '/${p.unit}', isDense: true),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
              ]),
            ),
          ),
      ]),
    );
  }
}
