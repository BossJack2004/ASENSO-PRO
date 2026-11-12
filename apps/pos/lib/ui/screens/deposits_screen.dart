// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../receipts/slip_pdf.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/scan_sheet.dart';
import 'cloud_screens.dart';
import 'jobs_screen.dart' show openAsensoCode;

/// Gallon and tank deposits for water refilling and LPG: issue a deposit slip
/// with a QR, see who holds how many, and refund when containers come back.

Slip depositSlip(Map<String, dynamic> d) {
  final biz = (d['business'] as Map?)?.cast<String, dynamic>() ?? {};
  return Slip(
    businessName: '${biz['name'] ?? ''}',
    businessAddress: '${biz['address'] ?? ''}',
    businessContact: biz['contact_number'] as String?,
    title: 'Deposit slip',
    number: d['number'] as String,
    code: d['code'] as String,
    rows: [
      ('Customer', d['customer_name'] as String),
      if (d['contact_number'] != null) ('Mobile', d['contact_number'] as String),
      ('${d['type_name']} x ${d['quantity']}', formatPHP((d['paid'] as num).toInt())),
      ('Deposit each', formatPHP((d['per_container'] as num).toInt())),
      ('Paid by', '${d['method']}'.replaceAll('_', ' ')),
    ],
    footer: 'Refundable when the containers are returned in good condition. Keep this slip. Not an official receipt.',
  );
}

Future<void> showDepositSheet(BuildContext context, String id, {VoidCallback? changed}) {
  return showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => _DepositSheet(id: id, changed: changed));
}

class DepositsScreen extends StatefulWidget {
  const DepositsScreen({super.key});
  @override
  State<DepositsScreen> createState() => _DepositsScreenState();
}

class _DepositsScreenState extends State<DepositsScreen> {
  String q = '';
  int version = 0;
  void _refresh() => setState(() => version++);

  @override
  Widget build(BuildContext context) {
    return CloudView<({Map<String, dynamic> data, List<Map<String, dynamic>> types, String branchId})>(
      key: ValueKey('$q-$version'),
      load: (api, branch) async {
        final r = await api.call('GET', '/api/v1/container-deposits${q.isEmpty ? '' : '?q=${Uri.encodeQueryComponent(q)}'}') as Map<String, dynamic>;
        final t = (await api.call('GET', '/api/v1/container-types') as List).cast<Map<String, dynamic>>();
        return (data: r, types: t, branchId: branch);
      },
      builder: (context, d, reload) {
        final totals = (d.data['totals'] as Map).cast<String, dynamic>();
        final slips = (d.data['deposits'] as List).cast<Map<String, dynamic>>();
        return Scaffold(
          floatingActionButton: FloatingActionButton.extended(
            backgroundColor: brandNavy,
            foregroundColor: Colors.white,
            onPressed: d.types.isEmpty ? () => toast(context, 'Add your gallon or tank types on the dashboard first.', error: true) : () => _issue(d.branchId, d.types),
            icon: const Icon(Icons.add),
            label: const Text('Deposit slip'),
          ),
          body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
            ScreenHeader('Deposits', subtitle: '${totals['containers']} out · ${formatPHP((totals['held'] as num).toInt())} held'),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Row(children: [
                Expanded(child: TextField(decoration: const InputDecoration(hintText: 'Slip number, name or phone', prefixIcon: Icon(Icons.search)), textInputAction: TextInputAction.search, onSubmitted: (v) => setState(() => q = v.trim()))),
                const SizedBox(width: 8),
                IconButton.filledTonal(
                  tooltip: 'Scan a deposit slip',
                  icon: const Icon(Icons.qr_code_scanner),
                  onPressed: () async {
                    final c = await scanCode(context);
                    if (c != null && context.mounted) await openAsensoCode(context, c);
                    _refresh();
                  },
                ),
              ]),
            ),
            if (slips.isEmpty) const SizedBox(height: 300, child: EmptyState(icon: Icons.water_drop_outlined, title: 'No containers out', body: 'Tap Deposit slip when a customer takes a gallon or tank with a deposit.')),
            for (final s in slips)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                child: Panel(
                  padding: EdgeInsets.zero,
                  child: ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    onTap: () => showDepositSheet(context, s['id'] as String, changed: _refresh),
                    title: Text('${s['customer_name']}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
                    subtitle: Text('${s['number']} · ${s['type_name']} · ${(s['quantity'] as num) - (s['returned'] as num)} of ${s['quantity']} out', style: const TextStyle(color: slate)),
                    trailing: Text(formatPHP((((s['quantity'] as num) - (s['returned'] as num)) * (s['per_container'] as num)).toInt()), style: numStyle(15)),
                  ),
                ),
              ),
          ]),
        );
      },
    );
  }

  Future<void> _issue(String branchId, List<Map<String, dynamic>> types) async {
    final name = TextEditingController(), phone = TextEditingController(), qty = TextEditingController(text: '1');
    String typeId = types.first['id'] as String, method = 'cash';
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(builder: (c, set) {
        final each = (types.firstWhere((t) => t['id'] == typeId)['deposit_amount'] as num).toInt();
        return AlertDialog(
          title: const Text('Deposit slip'),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(controller: name, autofocus: true, decoration: const InputDecoration(labelText: 'Customer')),
              TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number')),
              DropdownButtonFormField<String>(value: typeId, decoration: const InputDecoration(labelText: 'Container'), items: [for (final t in types) DropdownMenuItem(value: t['id'] as String, child: Text('${t['name']} · ${formatPHP((t['deposit_amount'] as num).toInt())}'))], onChanged: (v) => set(() => typeId = v ?? typeId)),
              TextField(controller: qty, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'How many'), onChanged: (_) => set(() {})),
              DropdownButtonFormField<String>(value: method, decoration: const InputDecoration(labelText: 'Paid by'), items: const [DropdownMenuItem(value: 'cash', child: Text('Cash')), DropdownMenuItem(value: 'gcash', child: Text('GCash')), DropdownMenuItem(value: 'maya', child: Text('Maya'))], onChanged: (v) => set(() => method = v ?? 'cash')),
              const SizedBox(height: 8),
              Text('Deposit ${formatPHP(each * (int.tryParse(qty.text) ?? 0))}', style: numStyle(16, weight: FontWeight.w800)),
            ]),
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save and print'))],
        );
      }),
    );
    if (ok != true || name.text.trim().isEmpty || !mounted) return;
    await runCloud(context, () async {
      final d = await context.read<AppState>().sync.api.call('POST', '/api/v1/container-deposits', body: {'branchId': branchId, 'typeId': typeId, 'quantity': int.tryParse(qty.text) ?? 1, 'customerName': name.text.trim(), if (phone.text.trim().isNotEmpty) 'contactNumber': phone.text.trim(), 'method': method}) as Map<String, dynamic>;
      _refresh();
      await printSlip(depositSlip(d));
    }, 'Deposit slip saved');
  }
}

class _DepositSheet extends StatefulWidget {
  const _DepositSheet({required this.id, this.changed});
  final String id;
  final VoidCallback? changed;
  @override
  State<_DepositSheet> createState() => _DepositSheetState();
}

class _DepositSheetState extends State<_DepositSheet> {
  Map<String, dynamic>? d;
  final qty = TextEditingController(text: '1'), less = TextEditingController(), note = TextEditingController();
  String method = 'cash';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<AppState>().sync.api.call('GET', '/api/v1/container-deposits/${widget.id}') as Map<String, dynamic>;
      if (mounted) setState(() => d = r);
    } on ApiException catch (e) {
      if (mounted) {
        toast(context, e.message, error: true);
        Navigator.pop(context);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final x = d;
    if (x == null) return const SizedBox(height: 240, child: Center(child: CircularProgressIndicator()));
    final out = (x['quantity'] as num).toInt() - (x['returned'] as num).toInt();
    final each = (x['per_container'] as num).toInt();
    final refund = (each * (int.tryParse(qty.text) ?? 0) - (parsePesos(less.text) ?? 0)).clamp(0, 1 << 31);
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('${x['number']} · ${x['customer_name']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          Text('${x['type_name']} · $out of ${x['quantity']} out · paid ${formatPHP((x['paid'] as num).toInt())}', style: const TextStyle(color: slate)),
          const SizedBox(height: 12),
          if (out > 0) ...[
            const Text('Containers returned', style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
            Row(children: [
              Expanded(child: TextField(controller: qty, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'How many'), onChanged: (_) => setState(() {}))),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: less, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Less for damage', prefixText: '₱'), onChanged: (_) => setState(() {}))),
            ]),
            TextField(controller: note, decoration: const InputDecoration(labelText: 'Note')),
            DropdownButtonFormField<String>(value: method, decoration: const InputDecoration(labelText: 'Refund by'), items: const [DropdownMenuItem(value: 'cash', child: Text('Cash')), DropdownMenuItem(value: 'gcash', child: Text('GCash')), DropdownMenuItem(value: 'maya', child: Text('Maya'))], onChanged: (v) => setState(() => method = v ?? 'cash')),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: () => runCloud(context, () async {
                final r = await context.read<AppState>().sync.api.call('POST', '/api/v1/container-deposits/${widget.id}/return', body: {'quantity': int.tryParse(qty.text) ?? 1, if ((parsePesos(less.text) ?? 0) > 0) 'deduction': parsePesos(less.text), 'method': method, if (note.text.trim().isNotEmpty) 'note': note.text.trim()}) as Map<String, dynamic>;
                widget.changed?.call();
                await _load();
                if (context.mounted) toast(context, 'Refund ${formatPHP((r['refund'] as num).toInt())}');
              }, 'Return recorded'),
              child: Text('Refund ${formatPHP(refund.toInt())}'),
            ),
          ],
          const SizedBox(height: 8),
          OutlinedButton.icon(onPressed: () => printSlip(depositSlip(x)), icon: const Icon(Icons.print_outlined), label: const Text('Print slip')),
          for (final r in (x['returns'] as List).cast<Map<String, dynamic>>()) Text('${r['quantity']} returned · refund ${formatPHP((r['refund'] as num).toInt())}${r['note'] != null ? ' · ${r['note']}' : ''}', style: const TextStyle(color: slate)),
        ]),
      ),
    );
  }
}
