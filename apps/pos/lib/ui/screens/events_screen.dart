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
import '../../receipts/slip_pdf.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/lines_editor.dart';
import 'cloud_screens.dart';

/// Event bookings for catering, function halls and cottages: upcoming dates,
/// deposits, a confirmation slip, and the balance paid on the Sell screen
/// with the deposit counted.

const _label = {'reserved': 'Reserved', 'confirmed': 'Confirmed', 'completed': 'Done', 'cancelled': 'Cancelled'};

Slip bookingSlip(Map<String, dynamic> b) {
  final biz = (b['business'] as Map?)?.cast<String, dynamic>() ?? {};
  return Slip(
    businessName: '${biz['name'] ?? ''}',
    businessAddress: '${biz['address'] ?? ''}',
    businessContact: biz['contact_number'] as String?,
    title: 'Booking',
    number: b['number'] as String,
    code: b['code'] as String,
    trackUrl: b['link'] as String?,
    rows: [
      ('Event', b['title'] as String),
      ('Date', '${b['event_date']}${b['event_time'] != null ? ' ${b['event_time']}' : ''}'),
      if (b['venue'] != null) ('Venue', b['venue'] as String),
      if (b['pax'] != null) ('Guests', '${b['pax']}'),
      ('Customer', b['customer_name'] as String),
      ('Total', formatPHP((b['total'] as num).toInt())),
      ('Deposit received', formatPHP((b['deposit_paid'] as num).toInt())),
      ('Balance', formatPHP((b['balance'] as num).toInt())),
    ],
    footer: 'Deposit receipt for your booking. The official receipt is issued when the balance is paid.',
  );
}

Future<void> showBookingSheet(BuildContext context, String id, {VoidCallback? goToSell, VoidCallback? changed}) {
  return showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => _BookingSheet(id: id, goToSell: goToSell, changed: changed));
}

class EventsScreen extends StatefulWidget {
  const EventsScreen({super.key, required this.goToSell});
  final VoidCallback goToSell;
  @override
  State<EventsScreen> createState() => _EventsScreenState();
}

class _EventsScreenState extends State<EventsScreen> {
  int version = 0;
  void _refresh() => setState(() => version++);

  @override
  Widget build(BuildContext context) {
    return CloudView<({List<Map<String, dynamic>> rows, Map<String, dynamic> totals, String branchId})>(
      key: ValueKey(version),
      load: (api, branch) async {
        final r = await api.call('GET', '/api/v1/event-bookings') as Map<String, dynamic>;
        return (rows: (r['bookings'] as List).cast<Map<String, dynamic>>(), totals: (r['totals'] as Map).cast<String, dynamic>(), branchId: branch);
      },
      builder: (context, d, reload) {
        String? lastDate;
        return Scaffold(
          floatingActionButton: FloatingActionButton.extended(
            backgroundColor: brandNavy,
            foregroundColor: Colors.white,
            onPressed: () async {
              final id = await showModalBottomSheet<String>(context: context, isScrollControlled: true, builder: (_) => _NewBooking(branchId: d.branchId));
              _refresh();
              if (id != null && context.mounted) await showBookingSheet(context, id, goToSell: widget.goToSell, changed: _refresh);
            },
            icon: const Icon(Icons.event_available),
            label: const Text('New booking'),
          ),
          body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
            ScreenHeader('Events', subtitle: '${d.totals['upcoming']} upcoming · ${formatPHP((d.totals['balances'] as num).toInt())} to collect'),
            if (d.rows.isEmpty) const SizedBox(height: 300, child: EmptyState(icon: Icons.celebration_outlined, title: 'No upcoming events', body: 'Tap New booking, or turn an accepted quotation into a booking.')),
            for (final b in d.rows) ...[
              if (b['event_date'] != lastDate) Padding(padding: const EdgeInsets.fromLTRB(20, 14, 20, 4), child: Text('${lastDate = b['event_date'] as String}', style: const TextStyle(fontWeight: FontWeight.w800, color: brandNavy))),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: Panel(
                  padding: EdgeInsets.zero,
                  child: ListTile(
                    onTap: () => showBookingSheet(context, b['id'] as String, goToSell: widget.goToSell, changed: _refresh),
                    title: Text('${b['title']}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
                    subtitle: Text('${b['event_time'] ?? ''} ${b['customer_name']}${b['venue'] != null ? ' · ${b['venue']}' : ''}', style: const TextStyle(color: slate)),
                    trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Text(formatPHP((b['balance'] as num).toInt()), style: numStyle(15)),
                      Text(_label[b['status']] ?? '${b['status']}', style: TextStyle(color: b['status'] == 'confirmed' ? const Color(0xFF067647) : brandOrange, fontWeight: FontWeight.w700)),
                    ]),
                  ),
                ),
              ),
            ],
          ]),
        );
      },
    );
  }
}

class _NewBooking extends StatefulWidget {
  const _NewBooking({required this.branchId});
  final String branchId;
  @override
  State<_NewBooking> createState() => _NewBookingState();
}

class _NewBookingState extends State<_NewBooking> {
  final title = TextEditingController(), name = TextEditingController(), phone = TextEditingController(), time = TextEditingController(), venue = TextEditingController(), pax = TextEditingController(), deposit = TextEditingController();
  final lines = <EditLine>[];
  DateTime? date;
  String method = 'cash';
  bool saving = false;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('New booking', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          TextField(controller: title, autofocus: true, decoration: const InputDecoration(labelText: 'Event', hintText: 'Birthday, 80 pax')),
          OutlinedButton.icon(
            icon: const Icon(Icons.event_outlined),
            label: Text(date == null ? 'Pick the date' : date!.toIso8601String().substring(0, 10)),
            onPressed: () async {
              final d = await showDatePicker(context: context, firstDate: DateTime.now().subtract(const Duration(days: 1)), lastDate: DateTime.now().add(const Duration(days: 730)), initialDate: DateTime.now().add(const Duration(days: 7)));
              if (d != null) setState(() => date = d);
            },
          ),
          TextField(controller: time, decoration: const InputDecoration(labelText: 'Time', hintText: '6:00 PM')),
          TextField(controller: name, decoration: const InputDecoration(labelText: 'Customer')),
          TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number')),
          TextField(controller: venue, decoration: const InputDecoration(labelText: 'Venue')),
          TextField(controller: pax, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Guests')),
          const SizedBox(height: 8),
          LinesEditor(lines: lines, onChanged: () => setState(() {})),
          Row(children: [
            Expanded(child: TextField(controller: deposit, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Deposit now', prefixText: '₱'))),
            const SizedBox(width: 8),
            Expanded(child: DropdownButtonFormField<String>(value: method, decoration: const InputDecoration(labelText: 'Paid by'), items: const [DropdownMenuItem(value: 'cash', child: Text('Cash')), DropdownMenuItem(value: 'gcash', child: Text('GCash')), DropdownMenuItem(value: 'maya', child: Text('Maya')), DropdownMenuItem(value: 'bank_transfer', child: Text('Bank transfer'))], onChanged: (v) => setState(() => method = v ?? 'cash'))),
          ]),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: saving
                ? null
                : () async {
                    if (title.text.trim().isEmpty || name.text.trim().isEmpty || date == null) return toast(context, 'Add the event, date and customer', error: true);
                    setState(() => saving = true);
                    final dep = parsePesos(deposit.text) ?? 0;
                    try {
                      final r = await context.read<AppState>().sync.api.call('POST', '/api/v1/event-bookings', body: {
                        'branchId': widget.branchId,
                        'title': title.text.trim(),
                        'eventDate': date!.toIso8601String().substring(0, 10),
                        if (time.text.trim().isNotEmpty) 'eventTime': time.text.trim(),
                        'customerName': name.text.trim(),
                        if (phone.text.trim().isNotEmpty) 'contactNumber': phone.text.trim(),
                        if (venue.text.trim().isNotEmpty) 'venue': venue.text.trim(),
                        if (int.tryParse(pax.text) != null) 'pax': int.parse(pax.text),
                        'items': [for (final l in lines) l.toJson()],
                        if (dep > 0) 'deposit': dep,
                        if (dep > 0) 'depositMethod': method,
                      }) as Map<String, dynamic>;
                      if (context.mounted) Navigator.pop(context, r['id'] as String);
                    } on ApiException catch (e) {
                      if (context.mounted) toast(context, e.message, error: true);
                    } catch (_) {
                      if (context.mounted) toast(context, 'No internet connection', error: true);
                    }
                    if (mounted) setState(() => saving = false);
                  },
            child: Text(saving ? 'Saving…' : 'Save booking'),
          ),
        ]),
      ),
    );
  }
}

class _BookingSheet extends StatefulWidget {
  const _BookingSheet({required this.id, this.goToSell, this.changed});
  final String id;
  final VoidCallback? goToSell, changed;
  @override
  State<_BookingSheet> createState() => _BookingSheetState();
}

class _BookingSheetState extends State<_BookingSheet> {
  Map<String, dynamic>? b;
  final more = TextEditingController();
  ApiClient get api => context.read<AppState>().sync.api;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await api.call('GET', '/api/v1/event-bookings/${widget.id}') as Map<String, dynamic>;
      if (mounted) setState(() => b = r);
    } on ApiException catch (e) {
      if (mounted) {
        toast(context, e.message, error: true);
        Navigator.pop(context);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = b;
    if (d == null) return const SizedBox(height: 260, child: Center(child: CircularProgressIndicator()));
    final open = d['status'] == 'reserved' || d['status'] == 'confirmed';
    final clash = (d['sameDay'] as List).cast<Map<String, dynamic>>();
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('${d['title']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          Text('${d['number']} · ${d['event_date']} ${d['event_time'] ?? ''} · ${_label[d['status']]}', style: const TextStyle(color: slate)),
          Text('${d['customer_name']}${d['contact_number'] != null ? ' · ${d['contact_number']}' : ''}', style: const TextStyle(color: slate)),
          if (clash.isNotEmpty) Container(margin: const EdgeInsets.only(top: 8), padding: const EdgeInsets.all(10), decoration: BoxDecoration(color: softOrange, borderRadius: BorderRadius.circular(12)), child: Text('Same day: ${clash.map((c) => c['title']).join(', ')}')),
          const DashedRule(),
          for (final i in (d['items'] as List).cast<Map<String, dynamic>>()) Row(children: [Expanded(child: Text('${i['name']} × ${i['quantity']}')), Text(formatPHP(((i['unitPrice'] as num) * (i['quantity'] as num)).round()), style: numStyle(14))]),
          Row(children: [const Expanded(child: Text('Total')), Text(formatPHP((d['total'] as num).toInt()), style: numStyle(14))]),
          Row(children: [const Expanded(child: Text('Deposit')), Text(formatPHP((d['deposit_paid'] as num).toInt()), style: numStyle(14))]),
          Row(children: [const Expanded(child: Text('Balance', style: TextStyle(fontWeight: FontWeight.w800))), Text(formatPHP((d['balance'] as num).toInt()), style: numStyle(16, weight: FontWeight.w800))]),
          if (open) ...[
            Row(children: [
              Expanded(child: TextField(controller: more, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Add deposit (cash)', prefixText: '₱'))),
              const SizedBox(width: 8),
              OutlinedButton(
                onPressed: () => runCloud(context, () async {
                  final amt = parsePesos(more.text) ?? 0;
                  if (amt <= 0) return;
                  await api.call('PATCH', '/api/v1/event-bookings/${widget.id}', body: {'addDeposit': amt, 'depositMethod': 'cash'});
                  more.clear();
                  widget.changed?.call();
                  await _load();
                }, 'Deposit added'),
                child: const Text('Add'),
              ),
            ]),
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [
              if (d['status'] == 'reserved') OutlinedButton(onPressed: () => runCloud(context, () async { await api.call('POST', '/api/v1/event-bookings/${widget.id}/status', body: {'status': 'confirmed'}); widget.changed?.call(); await _load(); }, 'Confirmed'), child: const Text('Mark confirmed')),
              TextButton(onPressed: () => runCloud(context, () async { await api.call('POST', '/api/v1/event-bookings/${widget.id}/status', body: {'status': 'cancelled'}); widget.changed?.call(); await _load(); }, 'Cancelled'), child: const Text('Cancel booking')),
            ]),
          ],
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            OutlinedButton.icon(onPressed: () => printSlip(bookingSlip(d)), icon: const Icon(Icons.print_outlined), label: const Text('Print confirmation')),
            OutlinedButton.icon(onPressed: () => Share.share(d['message'] as String), icon: const Icon(Icons.send_outlined), label: const Text('Send confirmation')),
          ]),
          if (open && widget.goToSell != null) ...[
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: () {
                context.read<AppState>().startJob(d, type: 'booking');
                Navigator.pop(context);
                widget.goToSell!();
              },
              icon: const Icon(Icons.point_of_sale),
              label: Text('Charge balance ${formatPHP((d['balance'] as num).toInt())}'),
            ),
          ],
        ]),
      ),
    );
  }
}
