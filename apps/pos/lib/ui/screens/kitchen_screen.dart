// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../sync/sync_service.dart';
import '../theme.dart';
import '../widgets/brand.dart';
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
      // The screen customers watch: big numbers when an order is ready.
      final ready = tickets.where((t) => t['status'] == 'ready').toList();
      final preparing = tickets.where((t) => t['status'] != 'ready').toList();
      final phone = MediaQuery.sizeOf(context).width < 600;
      return Container(
        width: double.infinity,
        color: brandNavy,
        padding: EdgeInsets.fromLTRB(phone ? 16 : 32, 12, phone ? 16 : 32, phone ? 16 : 32),
        child: SafeArea(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                style: TextButton.styleFrom(foregroundColor: Colors.white),
                onPressed: () => setState(() => pickupView = false),
                icon: const Icon(Icons.arrow_back),
                label: const Text('Back to orders'),
              ),
            ),
            Text('Ready for pickup', style: TextStyle(color: Colors.white, fontSize: phone ? 28 : 40, fontWeight: FontWeight.w800)),
            const SizedBox(height: 16),
            Expanded(
              child: ready.isEmpty
                  ? const Center(child: Text('Nothing ready yet', style: TextStyle(color: Colors.white70, fontSize: 22)))
                  : SingleChildScrollView(
                      child: Wrap(spacing: 16, runSpacing: 16, children: [
                        for (final t in ready)
                          Container(
                            constraints: BoxConstraints(minWidth: phone ? 96 : 140),
                            padding: EdgeInsets.symmetric(horizontal: phone ? 20 : 32, vertical: phone ? 10 : 16),
                            decoration: BoxDecoration(color: brandOrange, borderRadius: BorderRadius.circular(20)),
                            child: Text('${t['ticket_number']}', textAlign: TextAlign.center, style: numStyle(phone ? 56 : 80, weight: FontWeight.w800, color: Colors.white)),
                          ),
                      ]),
                    ),
            ),
            if (preparing.isNotEmpty) ...[
              const Divider(color: Colors.white24, height: 24),
              const Text('Being prepared', style: TextStyle(color: Colors.white70, fontSize: 16, fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Wrap(spacing: 10, runSpacing: 10, children: [
                for (final t in preparing)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    decoration: BoxDecoration(border: Border.all(color: Colors.white38), borderRadius: BorderRadius.circular(12)),
                    child: Text('${t['ticket_number']}', style: numStyle(phone ? 22 : 28, weight: FontWeight.w700, color: Colors.white)),
                  ),
              ]),
            ],
          ]),
        ),
      );
    }
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: Row(children: [
          const Expanded(child: Text('Orders to make', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: brandNavy, letterSpacing: -0.4))),
          OutlinedButton.icon(onPressed: () => setState(() => pickupView = true), icon: const Icon(Icons.tv), label: const Text('Show to customers')),
        ]),
      ),
      Expanded(
        child: tickets.isEmpty
            ? const EmptyState(icon: Icons.soup_kitchen_outlined, title: 'No orders waiting', body: 'Orders sent from the sell screen appear here.')
            : GridView.builder(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 340, mainAxisExtent: 280, crossAxisSpacing: 12, mainAxisSpacing: 12),
                itemCount: tickets.length,
                itemBuilder: (_, i) {
                  final t = tickets[i];
                  final mins = DateTime.now().toUtc().difference(DateTime.parse(t['created_at'] as String)).inMinutes;
                  final items = (jsonDecode(t['items'] as String) as List).cast<Map<String, dynamic>>();
                  final ready = t['status'] == 'ready';
                  final late = mins >= 15 && !ready;
                  return Container(
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: late ? const Color(0xFFD92D20) : ready ? const Color(0xFF1E7B48) : brandLine, width: late || ready ? 2 : 1)),
                    padding: const EdgeInsets.all(14),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Text('#${t['ticket_number']}', style: numStyle(30, weight: FontWeight.w800)),
                        const Spacer(),
                        Pill('$mins min', color: late ? const Color(0xFFB42318) : brandNavy, background: late ? const Color(0xFFFDE4E1) : softNavy),
                      ]),
                      Text(t['table_label'] != null ? 'Table ${t['table_label']}' : '${t['channel']}'.replaceAll('_', ' '), style: const TextStyle(color: slate, fontWeight: FontWeight.w600)),
                      const DashedRule(padding: EdgeInsets.symmetric(vertical: 8)),
                      Expanded(
                        child: ListView(children: [
                          for (final it in items)
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 3),
                              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                SizedBox(width: 36, child: Text('${(it['quantity'] as num).toStringAsFixed((it['quantity'] as num) == (it['quantity'] as num).roundToDouble() ? 0 : 2)}×', style: numStyle(17, weight: FontWeight.w800, color: brandOrange))),
                                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Text('${it['name']}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
                                  if ((it['notes'] ?? '').toString().isNotEmpty) Text('${it['notes']}', style: const TextStyle(color: Color(0xFFB54708))),
                                ])),
                              ]),
                            ),
                        ]),
                      ),
                      SizedBox(
                        width: double.infinity,
                        height: 52,
                        child: FilledButton(
                          style: FilledButton.styleFrom(backgroundColor: ready ? const Color(0xFF1E7B48) : brandNavy),
                          onPressed: () => _move(t),
                          child: Text(_action[t['status']] ?? 'Done', style: const TextStyle(fontWeight: FontWeight.w700)),
                        ),
                      ),
                    ]),
                  );
                },
              ),
      ),
    ]);
  }
}
