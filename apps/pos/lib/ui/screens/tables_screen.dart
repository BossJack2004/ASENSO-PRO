import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../widgets/common.dart';
import 'pos_screen.dart';

/// Floor view. Tap a table to start or continue its order. Works offline.
class TablesScreen extends StatefulWidget {
  const TablesScreen({super.key});
  @override
  State<TablesScreen> createState() => _TablesScreenState();
}

class _TablesScreenState extends State<TablesScreen> {
  List<({Map<String, Object?> table, Map<String, Object?>? order})> board = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final b = await context.read<AppState>().store.tableBoard();
    if (mounted) setState(() => board = b);
  }

  Future<void> _add() async {
    final app = context.read<AppState>();
    final label = TextEditingController();
    var seats = 4;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: const Text('Add table'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: label, autofocus: true, decoration: const InputDecoration(labelText: 'Label (T1, Kubo 2)')),
            Row(children: [const Expanded(child: Text('Seats')), IconButton(onPressed: seats > 1 ? () => set(() => seats--) : null, icon: const Icon(Icons.remove)), Text('$seats'), IconButton(onPressed: () => set(() => seats++), icon: const Icon(Icons.add))]),
          ]),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add'))],
        ),
      ),
    );
    if (ok != true || label.text.trim().isEmpty) return;
    await app.store.saveTable(label.text.trim(), seats);
    app.sync.run();
    _load();
  }

  Future<void> _open(({Map<String, Object?> table, Map<String, Object?>? order}) e) async {
    final app = context.read<AppState>();
    await app.openTable(e.table, e.order);
    if (e.order == null) {
      final guests = await showDialog<int>(context: context, builder: (c) => SimpleDialog(title: Text('Guests at ${e.table['label']}'), children: [for (var n = 1; n <= ((e.table['seats'] as int?) ?? 4) + 2; n++) SimpleDialogOption(onPressed: () => Navigator.pop(c, n), child: Text('$n'))]));
      app.guests = guests;
    }
    if (!mounted) return;
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text('Table ${e.table['label']}')), body: const PosScreen())));
    // Leaving the table screen keeps the order on the table.
    if (app.table != null && app.cart.isNotEmpty) await app.saveTable();
    app.clearCart();
    _load();
  }

  Future<void> _move(({Map<String, Object?> table, Map<String, Object?>? order}) e) async {
    final app = context.read<AppState>();
    final free = board.where((b) => b.order == null).toList();
    final to = await showDialog<String>(context: context, builder: (c) => SimpleDialog(title: Text('Move ${e.table['label']} to'), children: [for (final f in free) SimpleDialogOption(onPressed: () => Navigator.pop(c, f.table['id'] as String), child: Text('${f.table['label']}'))]));
    if (to == null) return;
    try {
      await app.store.moveTableOrder(e.order!['id'] as String, to);
    } on StateError catch (err) {
      if (mounted) toast(context, err.message, error: true);
    }
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    return Scaffold(
      floatingActionButton: app.can('settings.manage') || app.staff?.role == 'owner' ? FloatingActionButton.extended(onPressed: _add, icon: const Icon(Icons.add), label: const Text('Table')) : null,
      body: board.isEmpty
          ? const Center(child: Text('No tables yet'))
          : GridView.builder(
              padding: const EdgeInsets.all(16),
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 200, mainAxisExtent: 120, crossAxisSpacing: 12, mainAxisSpacing: 12),
              itemCount: board.length,
              itemBuilder: (_, i) {
                final e = board[i];
                final busy = e.order != null;
                return Card(
                  color: busy ? Theme.of(context).colorScheme.tertiaryContainer : null,
                  child: InkWell(
                    onTap: () => _open(e),
                    onLongPress: busy ? () => _move(e) : null,
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${e.table['label']}', style: Theme.of(context).textTheme.titleLarge),
                        Text('${e.table['seats']} seats'),
                        const Spacer(),
                        Text(busy ? '${e.order!['guests'] ?? '?'} guest(s) · open order' : 'Free'),
                        if (busy) const Text('Long-press to move', style: TextStyle(fontSize: 12)),
                      ]),
                    ),
                  ),
                );
              },
            ),
    );
  }
}
