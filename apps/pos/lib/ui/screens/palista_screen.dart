// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'cloud_screens.dart';

/// Palista on the app: who owes what, payments, limits and reminders. Utang
/// sales themselves work offline on the Sell screen; this list reads the
/// cloud so every device sees the same balances.
class PalistaScreen extends StatefulWidget {
  const PalistaScreen({super.key});
  @override
  State<PalistaScreen> createState() => _PalistaScreenState();
}

class _PalistaScreenState extends State<PalistaScreen> {
  String filter = 'owes';
  String q = '';
  int version = 0;
  void _refresh() => setState(() => version++);

  @override
  Widget build(BuildContext context) {
    return CloudView<Map<String, dynamic>>(
      key: ValueKey(version),
      load: (api, branch) async => await api.call('GET', '/api/v1/palista') as Map<String, dynamic>,
      builder: (context, d, reload) {
        final all = (d['customers'] as List).cast<Map<String, dynamic>>();
        final rows = all.where((c) {
          if (q.isNotEmpty && !'${c['name']} ${c['contact_number'] ?? ''}'.toLowerCase().contains(q.toLowerCase())) return false;
          if (filter == 'owes') return (c['credit_balance'] as num) > 0;
          if (filter == 'overdue') return c['overdue'] == true;
          return true;
        }).toList();
        return ListView(padding: const EdgeInsets.only(bottom: 32), children: [
          ScreenHeader('Palista', subtitle: '${formatPHP((d['total'] as num).toInt())} owed · ${d['overdue']} overdue'),
          Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: TextField(decoration: const InputDecoration(hintText: 'Name or phone', prefixIcon: Icon(Icons.search)), onChanged: (v) => setState(() => q = v.trim()))),
          SizedBox(
            height: 44,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
              for (final f in const [('owes', 'May utang'), ('overdue', 'Overdue'), ('all', 'All')])
                Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(f.$2), selected: filter == f.$1, onSelected: (_) => setState(() => filter = f.$1))),
            ]),
          ),
          if (rows.isEmpty) const SizedBox(height: 280, child: EmptyState(icon: Icons.menu_book_outlined, title: 'Walang utang dito', body: 'Utang sales come from the Sell screen: pick the suki, then pay with Palista.')),
          for (final c in rows)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: Panel(
                padding: EdgeInsets.zero,
                child: ListTile(
                  onTap: () async {
                    await showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => _SukiSheet(id: c['id'] as String));
                    _refresh();
                  },
                  title: Text('${c['name']}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
                  subtitle: Text([if (c['days_unpaid'] != null && (c['days_unpaid'] as num) > 0) '${c['days_unpaid']} days', if (c['overdue'] == true) 'overdue', if (c['over_limit'] == true) 'over limit'].join(' · '), style: TextStyle(color: c['overdue'] == true || c['over_limit'] == true ? const Color(0xFFB42318) : slate)),
                  trailing: Text(formatPHP((c['credit_balance'] as num).toInt()), style: numStyle(16, weight: FontWeight.w800)),
                ),
              ),
            ),
        ]);
      },
    );
  }
}

class _SukiSheet extends StatefulWidget {
  const _SukiSheet({required this.id});
  final String id;
  @override
  State<_SukiSheet> createState() => _SukiSheetState();
}

class _SukiSheetState extends State<_SukiSheet> {
  Map<String, dynamic>? c;
  final amount = TextEditingController(), limit = TextEditingController(), due = TextEditingController();
  String method = 'cash';
  ApiClient get api => context.read<AppState>().sync.api;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await api.call('GET', '/api/v1/palista/${widget.id}') as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        c = r;
        limit.text = r['credit_limit'] == null ? '' : ((r['credit_limit'] as num) / 100).toStringAsFixed(0);
        due.text = r['credit_due_days']?.toString() ?? '';
      });
    } on ApiException catch (e) {
      if (mounted) {
        toast(context, e.message, error: true);
        Navigator.pop(context);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = c;
    if (d == null) return const SizedBox(height: 240, child: Center(child: CircularProgressIndicator()));
    final entries = (d['entries'] as List).cast<Map<String, dynamic>>();
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('${d['name']}', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: brandNavy)),
          Text('Utang ${formatPHP((d['credit_balance'] as num).toInt())}', style: numStyle(20, weight: FontWeight.w800, color: brandOrange)),
          const SizedBox(height: 12),
          const Text('Record payment', style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
          Row(children: [
            Expanded(child: TextField(controller: amount, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Amount', prefixText: '₱'))),
            const SizedBox(width: 8),
            Expanded(child: DropdownButtonFormField<String>(value: method, decoration: const InputDecoration(labelText: 'Paid by'), items: const [DropdownMenuItem(value: 'cash', child: Text('Cash')), DropdownMenuItem(value: 'gcash', child: Text('GCash')), DropdownMenuItem(value: 'maya', child: Text('Maya')), DropdownMenuItem(value: 'bank_transfer', child: Text('Bank transfer'))], onChanged: (v) => setState(() => method = v ?? 'cash'))),
          ]),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: () => runCloud(context, () async {
              final amt = parsePesos(amount.text) ?? 0;
              if (amt <= 0) throw const ApiException(400, 'amount', 'Type the amount paid');
              final branch = await context.read<AppState>().store.getSetting('branch_id');
              await api.call('POST', '/api/v1/palista/${widget.id}/payments', body: {'amount': amt, 'method': method, 'branchId': branch});
              amount.clear();
              await _load();
            }, 'Payment recorded'),
            child: const Text('Save payment'),
          ),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextField(controller: limit, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Credit limit', prefixText: '₱'))),
            const SizedBox(width: 8),
            Expanded(child: TextField(controller: due, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Pay within (days)'))),
          ]),
          Row(children: [
            OutlinedButton(
              onPressed: () => runCloud(context, () async {
                await api.call('PUT', '/api/v1/palista/${widget.id}/terms', body: {'limit': parsePesos(limit.text), 'dueDays': int.tryParse(due.text)});
                await _load();
              }, 'Saved'),
              child: const Text('Save limit'),
            ),
            const SizedBox(width: 8),
            OutlinedButton.icon(
              onPressed: () => runCloud(context, () async {
                final r = await api.call('POST', '/api/v1/palista/${widget.id}/remind', body: {}) as Map<String, dynamic>;
                await Share.share(r['message'] as String);
              }, 'Reminder ready'),
              icon: const Icon(Icons.sms_outlined),
              label: const Text('Send reminder'),
            ),
          ]),
          const SizedBox(height: 12),
          const Text('History', style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
          for (final e in entries.take(40))
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Row(children: [
                Expanded(child: Text('${'${e['created_at']}'.substring(0, 10)} · ${e['kind'] == 'charge' ? 'Utang' : e['kind'] == 'payment' ? 'Bayad' : 'Adjust'}${e['note'] != null ? ' · ${e['note']}' : ''}', style: const TextStyle(color: slate))),
                Text('${e['kind'] == 'payment' ? '-' : '+'}${formatPHP((e['amount'] as num).toInt().abs())}', style: numStyle(14)),
              ]),
            ),
        ]),
      ),
    );
  }
}
