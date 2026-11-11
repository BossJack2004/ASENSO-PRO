import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../data/models.dart';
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
    return Column(children: [
      ListTile(
        title: const Text('Stock on hand'),
        subtitle: Text(cloudTime == null ? 'From this device\'s records' : 'Cloud figure as of $cloudTime, plus this device\'s unsynced changes. Other terminals may have sold since.'),
        trailing: FilterChip(label: const Text('Low stock'), selected: lowOnly, onSelected: (v) => setState(() => lowOnly = v)),
      ),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: SizedBox(
          width: double.infinity,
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
        child: ListView.separated(
          itemCount: shown.length,
          separatorBuilder: (_, __) => const Divider(height: 1),
          itemBuilder: (_, i) {
            final p = shown[i];
            final q = stock[p.id] ?? 0;
            final low = q <= p.minStock;
            return ListTile(
              title: Text(p.name),
              subtitle: low ? Text(q < 0 ? 'Negative: count this item' : 'Low stock', style: TextStyle(color: Theme.of(context).colorScheme.error)) : null,
              trailing: Text('${q == q.roundToDouble() ? q.toStringAsFixed(0) : q.toStringAsFixed(3)} ${p.unit}', style: const TextStyle(fontSize: 18)),
              onTap: () => _move(p),
            );
          },
        ),
      ),
    ]);
  }
}
