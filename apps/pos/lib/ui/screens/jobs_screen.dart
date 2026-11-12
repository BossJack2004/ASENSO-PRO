// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../app_state.dart';
import '../../core/codes.dart';
import '../../core/money.dart';
import '../../data/models.dart';
import '../../receipts/slip_pdf.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/scan_sheet.dart';
import 'cloud_screens.dart';
import 'deposits_screen.dart' show showDepositSheet;
import 'events_screen.dart' show showBookingSheet;
import 'quotes_screen.dart' show showQuoteSheet;
import 'members_screen.dart' show showMemberSheet, checkInByCode;

/// Job orders for laundry, repair, printing and tailoring. The customer
/// leaves an item and gets a claim stub with a QR; the job is marked ready;
/// at pick-up the job goes to the Sell screen with its deposit counted.
/// Shared by every device of the business, so it reads the cloud.

const _labels = {'received': 'Received', 'in_progress': 'Being worked on', 'ready': 'Ready for pick-up', 'claimed': 'Claimed', 'cancelled': 'Cancelled'};
const _colors = {
  'received': (brandNavy, softNavy),
  'in_progress': (Color(0xFF8A5A00), Color(0xFFFFF1CC)),
  'ready': (brandOrange, softOrange),
  'claimed': (slate, Color(0xFFEDEFF3)),
  'cancelled': (Color(0xFFB42318), Color(0xFFFDE7E5)),
};

String _when(String? iso) {
  if (iso == null) return '';
  final t = DateTime.parse(iso).toUtc().add(const Duration(hours: 8));
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '${t.month}/${t.day} $h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'AM' : 'PM'}';
}

Slip jobSlip(Map<String, dynamic> j) {
  final biz = (j['business'] as Map?)?.cast<String, dynamic>() ?? {};
  final items = (j['items'] as List).cast<Map<String, dynamic>>();
  return Slip(
    businessName: '${biz['name'] ?? ''}',
    businessAddress: '${biz['address'] ?? ''}',
    businessContact: biz['contact_number'] as String?,
    title: 'Claim stub',
    number: j['number'] as String,
    code: j['code'] as String,
    trackUrl: j['trackUrl'] as String?,
    rows: [
      ('Customer', j['customer_name'] as String),
      if (j['contact_number'] != null) ('Mobile', j['contact_number'] as String),
      ('Received', _when(j['created_at'] as String?)),
      if (j['promised_at'] != null) ('Ready by', _when(j['promised_at'] as String?)),
      if (j['description'] != null) ('Item: ${j['description']}', null),
      for (final i in items) ('${i['name']} x ${i['quantity']}', formatPHP(((i['unitPrice'] as num) * (i['quantity'] as num)).round())),
      ('Total', formatPHP((j['total'] as num).toInt())),
      ('Deposit', formatPHP((j['deposit_paid'] as num).toInt())),
      ('Balance on pick-up', formatPHP((j['balance'] as num).toInt())),
    ],
    footer: 'Bring this stub to claim. Not an official receipt; the official receipt is issued on payment.',
  );
}

/// Opens whatever a scanned Asenso Code belongs to. Used by Scan buttons and
/// by the Sell search box when a scanner types a code there.
Future<void> openAsensoCode(BuildContext context, ParsedCode c, {VoidCallback? goToSell}) async {
  final app = context.read<AppState>();
  if (c.kind == 'membership') return checkInByCode(context, c, goToSell: goToSell);
  if (!await app.sync.connected) {
    if (context.mounted) toast(context, '${c.number}: connect to AsensoPro cloud to open this code.', error: true);
    return;
  }
  try {
    final r = await app.sync.api.call('GET', '/api/v1/codes/${c.code}') as Map<String, dynamic>;
    if (!context.mounted) return;
    if (r['kind'] == 'job_order') {
      await showJobSheet(context, r['id'] as String, goToSell: goToSell);
    } else if (r['kind'] == 'membership') {
      await showMemberSheet(context, r['id'] as String, goToSell: goToSell, autoCheckIn: true);
    } else if (r['kind'] == 'deposit') {
      await showDepositSheet(context, r['id'] as String);
    } else if (r['kind'] == 'menu_order') {
      if (r['status'] != 'pending') {
        toast(context, '${r['title']}', error: true);
      } else {
        app.startMenuOrder((r['record'] as Map).cast<String, dynamic>());
        goToSell?.call();
        if (goToSell == null) toast(context, '${r['number']} is on the Sell screen. Charge it to send it to the kitchen.');
      }
    } else if (r['kind'] == 'quotation') {
      await showQuoteSheet(context, r['id'] as String, goToSell: goToSell);
    } else if (r['kind'] == 'booking') {
      await showBookingSheet(context, r['id'] as String, goToSell: goToSell);
    } else {
      toast(context, '${r['title']}: this kind of code opens in the next update.');
    }
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
  } catch (_) {
    if (context.mounted) toast(context, 'No internet connection', error: true);
  }
}

Future<void> showJobSheet(BuildContext context, String id, {VoidCallback? goToSell, VoidCallback? changed}) {
  return showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => _JobSheet(id: id, goToSell: goToSell, changed: changed));
}

class JobsScreen extends StatefulWidget {
  const JobsScreen({super.key, required this.goToSell});
  final VoidCallback goToSell;
  @override
  State<JobsScreen> createState() => _JobsScreenState();
}

class _JobsScreenState extends State<JobsScreen> {
  String tab = 'open';
  String q = '';
  int version = 0;

  void _refresh() => setState(() => version++);

  @override
  Widget build(BuildContext context) {
    return CloudView<({List<Map<String, dynamic>> jobs, Map<String, dynamic> counts, String branchId})>(
      key: ValueKey('$tab-$q-$version'),
      load: (api, branch) async {
        final r = await api.call('GET', '/api/v1/job-orders?branchId=$branch&status=$tab${q.isEmpty ? '' : '&q=${Uri.encodeQueryComponent(q)}'}') as Map<String, dynamic>;
        return (jobs: (r['jobs'] as List).cast<Map<String, dynamic>>(), counts: (r['counts'] as Map).cast<String, dynamic>(), branchId: branch);
      },
      builder: (context, d, reload) {
        final open = (d.counts['received'] ?? 0) + (d.counts['in_progress'] ?? 0) + (d.counts['ready'] ?? 0);
        return Scaffold(
          floatingActionButton: FloatingActionButton.extended(
            backgroundColor: brandNavy,
            foregroundColor: Colors.white,
            onPressed: () async {
              final created = await showModalBottomSheet<Map<String, dynamic>>(context: context, isScrollControlled: true, builder: (_) => _NewJob(branchId: d.branchId));
              if (created != null) {
                _refresh();
                if (context.mounted) await showJobSheet(context, created['id'] as String, goToSell: widget.goToSell, changed: _refresh);
              }
            },
            icon: const Icon(Icons.add),
            label: const Text('New job'),
          ),
          body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
            ScreenHeader('Job orders', subtitle: '$open open, ${d.counts['ready'] ?? 0} ready for pick-up'),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Row(children: [
                Expanded(child: TextField(decoration: const InputDecoration(hintText: 'Number, name or phone', prefixIcon: Icon(Icons.search)), textInputAction: TextInputAction.search, onSubmitted: (v) => setState(() => q = v.trim()))),
                const SizedBox(width: 8),
                IconButton.filledTonal(
                  tooltip: 'Scan a claim stub',
                  icon: const Icon(Icons.qr_code_scanner),
                  onPressed: () async {
                    final c = await scanCode(context);
                    if (c != null && context.mounted) await openAsensoCode(context, c, goToSell: widget.goToSell);
                    _refresh();
                  },
                ),
              ]),
            ),
            SizedBox(
              height: 44,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
                for (final t in const [('open', 'Open'), ('ready', 'Ready'), ('claimed', 'Claimed'), ('cancelled', 'Cancelled')])
                  Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(t.$2), selected: tab == t.$1, onSelected: (_) => setState(() => tab = t.$1))),
              ]),
            ),
            const SizedBox(height: 8),
            if (d.jobs.isEmpty) const SizedBox(height: 320, child: EmptyState(icon: Icons.local_laundry_service_outlined, title: 'No job orders here', body: 'Tap New job when a customer leaves an item. They get a claim stub with a QR.')),
            for (final j in d.jobs)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                child: Panel(
                  padding: EdgeInsets.zero,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: () => showJobSheet(context, j['id'] as String, goToSell: widget.goToSell, changed: _refresh),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Text(j['number'] as String, style: numStyle(16, weight: FontWeight.w800)),
                          const Spacer(),
                          Pill(_labels[j['status']] ?? '${j['status']}', color: _colors[j['status']]!.$1, background: _colors[j['status']]!.$2),
                        ]),
                        const SizedBox(height: 4),
                        Text(j['customer_name'] as String, style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy, fontSize: 16)),
                        Text((j['description'] as String?) ?? (j['items'] as List).map((i) => i['name']).join(', '), style: const TextStyle(color: slate), maxLines: 2, overflow: TextOverflow.ellipsis),
                        const SizedBox(height: 6),
                        Row(children: [
                          if (j['promised_at'] != null) Text('Ready by ${_when(j['promised_at'] as String?)}', style: const TextStyle(color: muted)),
                          const Spacer(),
                          Text((j['balance'] as num) > 0 ? 'Balance ${formatPHP((j['balance'] as num).toInt())}' : 'Paid', style: numStyle(14)),
                        ]),
                      ]),
                    ),
                  ),
                ),
              ),
          ]),
        );
      },
    );
  }
}

class _JobSheet extends StatefulWidget {
  const _JobSheet({required this.id, this.goToSell, this.changed});
  final String id;
  final VoidCallback? goToSell, changed;
  @override
  State<_JobSheet> createState() => _JobSheetState();
}

class _JobSheetState extends State<_JobSheet> {
  Map<String, dynamic>? j;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<AppState>().sync.api.call('GET', '/api/v1/job-orders/${widget.id}') as Map<String, dynamic>;
      if (mounted) setState(() => j = r);
    } on ApiException catch (e) {
      if (mounted) {
        toast(context, e.message, error: true);
        Navigator.pop(context);
      }
    }
  }

  Future<void> _move(String to) async {
    setState(() => busy = true);
    await runCloud(context, () async {
      final r = await context.read<AppState>().sync.api.call('POST', '/api/v1/job-orders/${widget.id}/status', body: {'status': to}) as Map<String, dynamic>;
      widget.changed?.call();
      await _load();
      if (r['readyMessage'] != null) await Share.share(r['readyMessage'] as String);
    }, _labels[to] ?? 'Updated');
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final d = j;
    if (d == null) return const SizedBox(height: 280, child: Center(child: CircularProgressIndicator()));
    final status = d['status'] as String;
    final open = status == 'received' || status == 'in_progress' || status == 'ready';
    final items = (d['items'] as List).cast<Map<String, dynamic>>();
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text('${d['number']} · ${d['customer_name']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy))),
            Pill(_labels[status] ?? status, color: _colors[status]!.$1, background: _colors[status]!.$2),
          ]),
          if (d['contact_number'] != null) Text('${d['contact_number']}', style: const TextStyle(color: slate)),
          if (d['description'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${d['description']}')),
          const DashedRule(),
          for (final i in items)
            Row(children: [Expanded(child: Text('${i['name']} × ${i['quantity']}')), Text(formatPHP(((i['unitPrice'] as num) * (i['quantity'] as num)).round()), style: numStyle(14))]),
          const DashedRule(),
          Row(children: [const Expanded(child: Text('Total')), Text(formatPHP((d['total'] as num).toInt()), style: numStyle(14))]),
          Row(children: [const Expanded(child: Text('Deposit')), Text(formatPHP((d['deposit_paid'] as num).toInt()), style: numStyle(14))]),
          Row(children: [const Expanded(child: Text('Balance', style: TextStyle(fontWeight: FontWeight.w800))), Text(formatPHP((d['balance'] as num).toInt()), style: numStyle(16, weight: FontWeight.w800))]),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (status == 'received') OutlinedButton(onPressed: busy ? null : () => _move('in_progress'), child: const Text('Start work')),
            if (status == 'received' || status == 'in_progress') OutlinedButton(onPressed: busy ? null : () => _move('ready'), child: const Text('Mark ready')),
            if (status == 'ready') OutlinedButton.icon(onPressed: () => Share.share(d['readyMessage'] as String), icon: const Icon(Icons.sms_outlined), label: const Text('Send ready message')),
            OutlinedButton.icon(onPressed: () => printSlip(jobSlip(d)), icon: const Icon(Icons.print_outlined), label: const Text('Print stub')),
            OutlinedButton.icon(onPressed: () => shareSlip(jobSlip(d)), icon: const Icon(Icons.share_outlined), label: const Text('Share stub')),
            if (open)
              TextButton(
                onPressed: busy
                    ? null
                    : () async {
                        final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: const Text('Cancel this job order?'), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Cancel job'))]));
                        if (ok == true) await _move('cancelled');
                      },
                child: const Text('Cancel job'),
              ),
          ]),
          if (open && widget.goToSell != null) ...[
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: () {
                context.read<AppState>().startJob(d);
                Navigator.pop(context);
                widget.goToSell!();
              },
              icon: const Icon(Icons.point_of_sale),
              label: Text('Charge ${formatPHP((d['balance'] as num).toInt())} and release'),
            ),
          ],
          const SizedBox(height: 16),
          const Text('History', style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
          for (final e in (d['events'] as List).cast<Map<String, dynamic>>())
            Padding(padding: const EdgeInsets.only(top: 4), child: Text('${_labels[e['status']] ?? e['status']} · ${_when(e['created_at'] as String?)}${e['by_user'] != null ? ' · ${e['by_user']}' : ''}${e['note'] != null ? ' · ${e['note']}' : ''}', style: const TextStyle(color: slate))),
        ]),
      ),
    );
  }
}

class _Line {
  final Product product;
  final TextEditingController qty;
  _Line(this.product) : qty = TextEditingController(text: '1');
  double get quantity => double.tryParse(qty.text.replaceAll(',', '.')) ?? 0;
  int get amount => (product.sellingPrice * quantity).round();
}

class _NewJob extends StatefulWidget {
  const _NewJob({required this.branchId});
  final String branchId;
  @override
  State<_NewJob> createState() => _NewJobState();
}

class _NewJobState extends State<_NewJob> {
  final name = TextEditingController(), phone = TextEditingController(), what = TextEditingController(), deposit = TextEditingController();
  final lines = <_Line>[];
  List<Product> products = [];
  DateTime? readyBy;
  String method = 'cash';
  bool saving = false;

  @override
  void initState() {
    super.initState();
    context.read<AppState>().store.products().then((p) {
      if (mounted) setState(() => products = p..sort((a, b) => (b.isService ? 1 : 0) - (a.isService ? 1 : 0)));
    });
  }

  int get total => lines.fold(0, (s, l) => s + l.amount);

  Future<void> _save() async {
    if (name.text.trim().isEmpty) return toast(context, "Type the customer's name", error: true);
    if (lines.isEmpty || lines.any((l) => l.quantity <= 0)) return toast(context, 'Add at least one service with a quantity', error: true);
    final dep = parsePesos(deposit.text) ?? 0;
    setState(() => saving = true);
    try {
      final r = await context.read<AppState>().sync.api.call('POST', '/api/v1/job-orders', body: {
        'branchId': widget.branchId,
        'customerName': name.text.trim(),
        if (phone.text.trim().isNotEmpty) 'contactNumber': phone.text.trim(),
        if (what.text.trim().isNotEmpty) 'description': what.text.trim(),
        if (readyBy != null) 'promisedAt': readyBy!.toUtc().toIso8601String(),
        'items': [for (final l in lines) {'productId': l.product.id, 'name': l.product.name, 'quantity': l.quantity, 'unitPrice': l.product.sellingPrice}],
        if (dep > 0) 'deposit': dep,
        if (dep > 0) 'depositMethod': method,
      }) as Map<String, dynamic>;
      if (!mounted) return;
      toast(context, '${r['number']} saved');
      Navigator.pop(context, r);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } catch (_) {
      if (mounted) toast(context, 'No internet connection. Job orders need AsensoPro cloud.', error: true);
    }
    if (mounted) setState(() => saving = false);
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('New job order', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          const SizedBox(height: 12),
          TextField(controller: name, autofocus: true, decoration: const InputDecoration(labelText: 'Customer')),
          const SizedBox(height: 8),
          TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number', helperText: 'For the ready message')),
          const SizedBox(height: 8),
          TextField(controller: what, decoration: const InputDecoration(labelText: 'What did they leave?', hintText: '2 bags, white polo, cracked phone screen')),
          const SizedBox(height: 12),
          DropdownButtonFormField<Product>(
            value: null,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Add a service or item'),
            items: [for (final p in products) DropdownMenuItem(value: p, child: Text('${p.name} · ${formatPHP(p.sellingPrice)}/${p.unit}', overflow: TextOverflow.ellipsis))],
            onChanged: (p) {
              if (p != null) setState(() => lines.add(_Line(p)));
            },
          ),
          for (final l in lines)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Row(children: [
                Expanded(child: Text(l.product.name)),
                SizedBox(width: 80, child: TextField(controller: l.qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(suffixText: l.product.unit, isDense: true), onChanged: (_) => setState(() {}))),
                SizedBox(width: 90, child: Text(formatPHP(l.amount), textAlign: TextAlign.right, style: numStyle(14))),
                IconButton(tooltip: 'Remove', onPressed: () => setState(() => lines.remove(l)), icon: const Icon(Icons.close)),
              ]),
            ),
          Padding(padding: const EdgeInsets.only(top: 8), child: Text('Total ${formatPHP(total)}', textAlign: TextAlign.right, style: numStyle(16, weight: FontWeight.w800))),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            icon: const Icon(Icons.event_outlined),
            label: Text(readyBy == null ? 'Ready by (optional)' : 'Ready by ${readyBy!.month}/${readyBy!.day} ${readyBy!.hour}:${readyBy!.minute.toString().padLeft(2, '0')}'),
            onPressed: () async {
              final now = DateTime.now();
              final day = await showDatePicker(context: context, firstDate: now, lastDate: now.add(const Duration(days: 90)), initialDate: now.add(const Duration(days: 1)));
              if (day == null || !context.mounted) return;
              final t = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 17, minute: 0));
              setState(() => readyBy = DateTime(day.year, day.month, day.day, t?.hour ?? 17, t?.minute ?? 0));
            },
          ),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: TextField(controller: deposit, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Deposit now', prefixText: '₱'), onChanged: (_) => setState(() {}))),
            const SizedBox(width: 8),
            if ((parsePesos(deposit.text) ?? 0) > 0)
              Expanded(
                child: DropdownButtonFormField<String>(
                  value: method,
                  decoration: const InputDecoration(labelText: 'Paid by'),
                  items: const [DropdownMenuItem(value: 'cash', child: Text('Cash')), DropdownMenuItem(value: 'gcash', child: Text('GCash')), DropdownMenuItem(value: 'maya', child: Text('Maya')), DropdownMenuItem(value: 'bank_transfer', child: Text('Bank transfer'))],
                  onChanged: (v) => setState(() => method = v ?? 'cash'),
                ),
              ),
          ]),
          const SizedBox(height: 16),
          FilledButton(onPressed: saving ? null : _save, child: Text(saving ? 'Saving…' : 'Save job order')),
        ]),
      ),
    );
  }
}
