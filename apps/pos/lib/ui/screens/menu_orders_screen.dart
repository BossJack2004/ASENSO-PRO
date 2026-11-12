// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'cloud_screens.dart';

/// Orders from the digital menu. Charge them on the Sell screen; only paid
/// orders go to the kitchen. Scanning the customer's code on the Sell screen
/// does the same.

const _label = {'pending': 'Waiting for payment', 'paid': 'Paid', 'cancelled': 'Cancelled', 'expired': 'Expired'};

/// Opens a typed menu order number ("123" or "OR-000123") on the Sell screen.
Future<void> openMenuOrderNumber(BuildContext context, String n, {VoidCallback? goToSell}) async {
  final app = context.read<AppState>();
  try {
    final o = await app.sync.api.call('GET', '/api/v1/menu-orders/by-number/${Uri.encodeComponent(n.trim())}') as Map<String, dynamic>;
    if (!context.mounted) return;
    if (o['state'] != 'pending') return toast(context, '${o['number']}: ${_label[o['state']]}', error: true);
    app.startMenuOrder(o);
    goToSell?.call();
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
  } catch (_) {
    if (context.mounted) toast(context, 'No internet connection', error: true);
  }
}

class MenuOrdersScreen extends StatefulWidget {
  const MenuOrdersScreen({super.key, required this.goToSell});
  final VoidCallback goToSell;
  @override
  State<MenuOrdersScreen> createState() => _MenuOrdersScreenState();
}

class _MenuOrdersScreenState extends State<MenuOrdersScreen> {
  int version = 0;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    // New orders show up without pulling down.
    timer = Timer.periodic(const Duration(seconds: 10), (_) => setState(() => version++));
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final number = TextEditingController();
    return CloudView<List<Map<String, dynamic>>>(
      key: ValueKey(version),
      load: (api, branch) async => (await api.call('GET', '/api/v1/menu-orders?branchId=$branch') as List).cast<Map<String, dynamic>>(),
      builder: (context, rows, reload) => ListView(padding: const EdgeInsets.only(bottom: 32), children: [
        ScreenHeader('Menu orders', subtitle: '${rows.where((o) => o['state'] == 'pending').length} waiting for payment'),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: Row(children: [
            Expanded(child: TextField(controller: number, keyboardType: TextInputType.number, decoration: const InputDecoration(hintText: 'Order number, like 123'), onSubmitted: (v) => openMenuOrderNumber(context, v, goToSell: widget.goToSell))),
            const SizedBox(width: 8),
            FilledButton(onPressed: () => openMenuOrderNumber(context, number.text, goToSell: widget.goToSell), child: const Text('Charge')),
          ]),
        ),
        if (rows.isEmpty) const SizedBox(height: 260, child: EmptyState(icon: Icons.qr_code_2, title: 'No menu orders yet', body: 'Customers order from the QR menu and show their code here.')),
        for (final o in rows)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Panel(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Text('${o['number']}', style: numStyle(16, weight: FontWeight.w800)),
                  const SizedBox(width: 8),
                  Expanded(child: Text('${o['table_label'] ?? 'Counter'}${o['customer_name'] != null ? ' · ${o['customer_name']}' : ''}', style: const TextStyle(color: slate))),
                  Pill(_label[o['state']] ?? '${o['state']}', color: o['state'] == 'pending' ? brandOrange : slate, background: o['state'] == 'pending' ? softOrange : const Color(0xFFEDEFF3)),
                ]),
                for (final i in (o['items'] as List).cast<Map<String, dynamic>>()) Text('${i['quantity']} × ${i['name']}'),
                Row(children: [
                  Text(formatPHP((o['total'] as num).toInt()), style: numStyle(15, weight: FontWeight.w800)),
                  const Spacer(),
                  if (o['state'] == 'pending')
                    FilledButton(
                      onPressed: () {
                        context.read<AppState>().startMenuOrder(o);
                        widget.goToSell();
                      },
                      child: const Text('Charge'),
                    ),
                ]),
              ]),
            ),
          ),
      ]),
    );
  }
}
