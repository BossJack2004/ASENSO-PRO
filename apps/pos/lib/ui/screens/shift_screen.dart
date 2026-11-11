import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
import '../widgets/common.dart';

/// Cash drawer counts. Works with or without a physical cash drawer.
class ShiftScreen extends StatefulWidget {
  const ShiftScreen({super.key});
  @override
  State<ShiftScreen> createState() => _ShiftScreenState();
}

class _ShiftScreenState extends State<ShiftScreen> {
  Map<String, Object?>? shift;
  ShiftSummary? summary;
  final opening = TextEditingController(text: '0');

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final store = context.read<AppState>().store;
    final s = await store.openShift();
    final sum = s == null ? null : await store.shiftSummary(s['id'] as String);
    if (mounted) {
      setState(() {
        shift = s;
        summary = sum;
      });
    }
  }

  Future<void> _open() async {
    final app = context.read<AppState>();
    final v = parsePesos(opening.text);
    if (v == null) return toast(context, 'Enter the opening cash', error: true);
    await app.store.startShift(app.staff!, v);
    app.sync.run();
    _load();
  }

  Future<void> _move(String type) async {
    final app = context.read<AppState>();
    final amt = TextEditingController();
    final reason = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(type == 'cash_in' ? 'Cash in' : 'Cash out'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [PesoField(controller: amt, label: 'Amount', autofocus: true), const SizedBox(height: 12), TextField(controller: reason, decoration: const InputDecoration(labelText: 'Reason (e.g. change fund, ice delivery)'))]),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save'))],
      ),
    );
    final v = parsePesos(amt.text);
    if (ok != true || v == null || v <= 0 || reason.text.trim().isEmpty) return;
    await app.store.cashMovement(shift!['id'] as String, type, v, reason.text.trim(), app.staff!);
    app.sync.run();
    _load();
  }

  Future<void> _close() async {
    final app = context.read<AppState>();
    final counted = TextEditingController();
    final note = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Close shift'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('Count the cash in the drawer and enter the total.'),
          const SizedBox(height: 12),
          PesoField(controller: counted, label: 'Cash counted', autofocus: true),
          const SizedBox(height: 12),
          TextField(controller: note, decoration: const InputDecoration(labelText: 'Note (optional)')),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Close shift'))],
      ),
    );
    final v = parsePesos(counted.text);
    if (ok != true || v == null) return;
    final s = await app.store.closeShift(shift!['id'] as String, v, note.text.trim().isEmpty ? null : note.text.trim());
    app.sync.run();
    if (!mounted) return;
    final d = s.discrepancy!;
    await showDialog(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Shift closed'),
        content: Text('Expected ${formatPHP(s.expected)}\nCounted ${formatPHP(v)}\n${d == 0 ? 'Balanced' : d < 0 ? 'Short ${formatPHP(-d)}' : 'Over ${formatPHP(d)}'}${d != 0 ? '\n\nA manager should review this shift.' : ''}'),
        actions: [FilledButton(onPressed: () => Navigator.pop(c), child: const Text('OK'))],
      ),
    );
    _load();
  }

  @override
  Widget build(BuildContext context) {
    if (shift == null) {
      return Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 400),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Text('No open shift. Sales still work without one, but cash will not be counted against a drawer.'),
            const SizedBox(height: 16),
            PesoField(controller: opening, label: 'Opening cash in drawer'),
            const SizedBox(height: 16),
            FilledButton(onPressed: _open, child: const Text('Open shift')),
          ]),
        ),
      );
    }
    final s = summary!;
    Widget row(String l, int v) => ListTile(dense: true, title: Text(l), trailing: Text(formatPHP(v)));
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Shift opened ${shift!['opened_at']}', style: Theme.of(context).textTheme.titleMedium),
      row('Opening cash', s.opening),
      row('Cash sales', s.cashSales),
      row('Cash in', s.cashIn),
      row('Cash out', -s.cashOut),
      row('Cash refunds', -s.cashRefunds),
      const Divider(),
      ListTile(title: const Text('Expected in drawer', style: TextStyle(fontWeight: FontWeight.bold)), trailing: Text(formatPHP(s.expected), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold))),
      const SizedBox(height: 16),
      Wrap(spacing: 8, runSpacing: 8, children: [
        OutlinedButton(onPressed: () => _move('cash_in'), child: const Text('Cash in')),
        OutlinedButton(onPressed: () => _move('cash_out'), child: const Text('Cash out')),
        FilledButton(onPressed: _close, child: const Text('Close shift')),
      ]),
    ]);
  }
}
