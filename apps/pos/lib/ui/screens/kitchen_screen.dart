import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../sync/sync_service.dart';
import '../widgets/common.dart';

const _next = {'queued': 'preparing', 'preparing': 'ready', 'ready': 'served'};
const _action = {'queued': 'Start', 'preparing': 'Ready', 'ready': 'Picked up'};

/// Order queue for the counter or kitchen on this device. Ticket numbers are
/// also pickup numbers. Tickets from other terminals appear on the web
/// kitchen screen; this list shows this tablet's tickets.
class KitchenScreen extends StatefulWidget {
  const KitchenScreen({super.key});
  @override
  State<KitchenScreen> createState() => _KitchenScreenState();
}

class _KitchenScreenState extends State<KitchenScreen> {
  List<Map<String, Object?>>? tickets;
  Timer? timer;
  bool pickupView = false;

  @override
  void initState() {
    super.initState();
    _load();
    // Reads the local database only; new tickets arrive through sync, which
    // runs at its busy rate while this screen is open.
    context.read<AppState>().sync.liveScreens = true;
    timer = Timer.periodic(const Duration(seconds: 5), (_) => _load());
  }

  @override
  void dispose() {
    timer?.cancel();
    _sync?.liveScreens = false;
    super.dispose();
  }

  SyncService? _sync;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync = context.read<AppState>().sync;
  }

  Future<void> _load() async {
    final t = await context.read<AppState>().store.kitchenQueue();
    if (mounted) setState(() => tickets = t);
  }

  Future<void> _move(Map<String, Object?> t) async {
    final app = context.read<AppState>();
    await app.store.setTicketStatus(t['id'] as String, _next[t['status']]!);
    app.sync.run();
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final tickets = this.tickets;
    if (tickets == null) {
      return ListView(padding: const EdgeInsets.all(16), children: [for (var i = 0; i < 4; i++) const Padding(padding: EdgeInsets.only(bottom: 12), child: Skeleton(height: 96, radius: 18))]);
    }
    if (pickupView) {
      final ready = tickets.where((t) => t['status'] == 'ready');
      return GestureDetector(
        onTap: () => setState(() => pickupView = false),
        child: Container(
          color: Colors.black,
          padding: const EdgeInsets.all(32),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Ready for pickup', style: TextStyle(color: Colors.white, fontSize: 36, fontWeight: FontWeight.bold)),
            const SizedBox(height: 24),
            Wrap(spacing: 24, runSpacing: 24, children: [
              for (final t in ready) Container(padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16), decoration: BoxDecoration(color: Colors.green.shade700, borderRadius: BorderRadius.circular(16)), child: Text('${t['ticket_number']}', style: const TextStyle(color: Colors.white, fontSize: 72, fontWeight: FontWeight.bold))),
            ]),
            const Spacer(),
            Text('Preparing: ${tickets.where((t) => t['status'] != 'ready').map((t) => t['ticket_number']).join('  ')}', style: const TextStyle(color: Colors.white70, fontSize: 24)),
          ]),
        ),
      );
    }
    return Column(children: [
      ListTile(title: const Text('Order queue'), trailing: OutlinedButton.icon(onPressed: () => setState(() => pickupView = true), icon: const Icon(Icons.tv), label: const Text('Pickup screen'))),
      Expanded(
        child: tickets.isEmpty
            ? const Center(child: Text('No orders waiting'))
            : GridView.builder(
                padding: const EdgeInsets.all(12),
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 320, mainAxisExtent: 260, crossAxisSpacing: 12, mainAxisSpacing: 12),
                itemCount: tickets.length,
                itemBuilder: (_, i) {
                  final t = tickets[i];
                  final mins = DateTime.now().toUtc().difference(DateTime.parse(t['created_at'] as String)).inMinutes;
                  final items = (jsonDecode(t['items'] as String) as List).cast<Map<String, dynamic>>();
                  return Card(
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: mins >= 15 && t['status'] != 'ready' ? Colors.red : Colors.transparent, width: 2)),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Text('#${t['ticket_number']}', style: Theme.of(context).textTheme.headlineSmall),
                          const Spacer(),
                          Text('${t['table_label'] != null ? 'Table ${t['table_label']}' : '${t['channel']}'.replaceAll('_', ' ')} · $mins min'),
                        ]),
                        Text('${t['status']}'),
                        const Divider(),
                        Expanded(
                          child: ListView(children: [
                            for (final it in items)
                              Text('${(it['quantity'] as num).toStringAsFixed((it['quantity'] as num) == (it['quantity'] as num).roundToDouble() ? 0 : 2)}× ${it['name']}', style: const TextStyle(fontSize: 17)),
                          ]),
                        ),
                        SizedBox(width: double.infinity, child: FilledButton(onPressed: () => _move(t), child: Text(_action[t['status']] ?? 'Done'))),
                      ]),
                    ),
                  );
                },
              ),
      ),
    ]);
  }
}
