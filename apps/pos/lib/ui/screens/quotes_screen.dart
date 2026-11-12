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
import '../../receipts/quote_pdf.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/lines_editor.dart';
import 'cloud_screens.dart';

/// Quotations: make one on the counter, send the link (the customer can
/// accept online), print it on A4, then sell it at its prices or turn it
/// into a job order or an event booking.

const _tone = {
  'draft': (brandNavy, softNavy),
  'sent': (Color(0xFF8A5A00), Color(0xFFFFF1CC)),
  'accepted': (Color(0xFF067647), Color(0xFFDCFAE6)),
  'declined': (Color(0xFFB42318), Color(0xFFFDE7E5)),
  'expired': (Color(0xFFB42318), Color(0xFFFDE7E5)),
  'converted': (slate, Color(0xFFEDEFF3)),
  'cancelled': (slate, Color(0xFFEDEFF3)),
};

Future<void> showQuoteSheet(BuildContext context, String id, {VoidCallback? goToSell, VoidCallback? changed}) {
  return showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => _QuoteSheet(id: id, goToSell: goToSell, changed: changed));
}

class QuotesScreen extends StatefulWidget {
  const QuotesScreen({super.key, required this.goToSell});
  final VoidCallback goToSell;
  @override
  State<QuotesScreen> createState() => _QuotesScreenState();
}

class _QuotesScreenState extends State<QuotesScreen> {
  String status = 'open';
  String q = '';
  int version = 0;
  void _refresh() => setState(() => version++);

  @override
  Widget build(BuildContext context) {
    return CloudView<({List<Map<String, dynamic>> rows, Map<String, dynamic> totals, String branchId})>(
      key: ValueKey('$status-$q-$version'),
      load: (api, branch) async {
        final r = await api.call('GET', '/api/v1/quotations?status=$status${q.isEmpty ? '' : '&q=${Uri.encodeQueryComponent(q)}'}') as Map<String, dynamic>;
        return (rows: (r['quotations'] as List).cast<Map<String, dynamic>>(), totals: (r['totals'] as Map).cast<String, dynamic>(), branchId: branch);
      },
      builder: (context, d, reload) => Scaffold(
        floatingActionButton: FloatingActionButton.extended(
          backgroundColor: brandNavy,
          foregroundColor: Colors.white,
          onPressed: () async {
            final id = await showModalBottomSheet<String>(context: context, isScrollControlled: true, builder: (_) => _NewQuote(branchId: d.branchId));
            _refresh();
            if (id != null && context.mounted) await showQuoteSheet(context, id, goToSell: widget.goToSell, changed: _refresh);
          },
          icon: const Icon(Icons.request_quote_outlined),
          label: const Text('New quotation'),
        ),
        body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
          ScreenHeader('Quotations', subtitle: '${formatPHP((d.totals['pending'] as num).toInt())} waiting · ${formatPHP((d.totals['accepted'] as num).toInt())} accepted'),
          Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: TextField(decoration: const InputDecoration(hintText: 'Number, name or phone', prefixIcon: Icon(Icons.search)), textInputAction: TextInputAction.search, onSubmitted: (v) => setState(() => q = v.trim()))),
          SizedBox(
            height: 44,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
              for (final f in const [('open', 'Open'), ('accepted', 'Accepted'), ('converted', 'Done'), ('all', 'All')])
                Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(f.$2), selected: status == f.$1, onSelected: (_) => setState(() => status = f.$1))),
            ]),
          ),
          if (d.rows.isEmpty) const SizedBox(height: 300, child: EmptyState(icon: Icons.request_quote_outlined, title: 'No quotations here', body: 'Tap New quotation, then send the link. The customer can accept it online.')),
          for (final x in d.rows)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: Panel(
                padding: EdgeInsets.zero,
                child: ListTile(
                  onTap: () => showQuoteSheet(context, x['id'] as String, goToSell: widget.goToSell, changed: _refresh),
                  title: Text('${x['customer_name']}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
                  subtitle: Text('${x['number']}${x['valid_until'] != null ? ' · valid until ${x['valid_until']}' : ''}', style: const TextStyle(color: slate)),
                  trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text(formatPHP((x['total'] as num).toInt()), style: numStyle(15)),
                    Pill('${x['status_label']}', color: (_tone[x['shown_status']] ?? _tone['draft']!).$1, background: (_tone[x['shown_status']] ?? _tone['draft']!).$2),
                  ]),
                ),
              ),
            ),
        ]),
      ),
    );
  }
}

class _NewQuote extends StatefulWidget {
  const _NewQuote({required this.branchId});
  final String branchId;
  @override
  State<_NewQuote> createState() => _NewQuoteState();
}

class _NewQuoteState extends State<_NewQuote> {
  final name = TextEditingController(), phone = TextEditingController(), discount = TextEditingController(), terms = TextEditingController(text: '50% down payment, balance on delivery.');
  final lines = <EditLine>[];
  DateTime valid = DateTime.now().add(const Duration(days: 15));
  bool saving = false;

  @override
  Widget build(BuildContext context) {
    final sub = lines.fold(0, (s, l) => s + l.amount);
    final total = (sub - (parsePesos(discount.text) ?? 0)).clamp(0, 1 << 40);
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('New quotation', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          TextField(controller: name, autofocus: true, decoration: const InputDecoration(labelText: 'Customer')),
          TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number')),
          const SizedBox(height: 8),
          LinesEditor(lines: lines, onChanged: () => setState(() {})),
          TextField(controller: discount, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Discount', prefixText: '₱'), onChanged: (_) => setState(() {})),
          TextField(controller: terms, decoration: const InputDecoration(labelText: 'Terms')),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            icon: const Icon(Icons.event_outlined),
            label: Text('Valid until ${valid.toIso8601String().substring(0, 10)}'),
            onPressed: () async {
              final d = await showDatePicker(context: context, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 365)), initialDate: valid);
              if (d != null) setState(() => valid = d);
            },
          ),
          Padding(padding: const EdgeInsets.only(top: 8), child: Text('Total ${formatPHP(total.toInt())}', textAlign: TextAlign.right, style: numStyle(18, weight: FontWeight.w800))),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: saving
                ? null
                : () async {
                    if (name.text.trim().isEmpty || lines.isEmpty) return toast(context, 'Add the customer and at least one item', error: true);
                    setState(() => saving = true);
                    try {
                      final r = await context.read<AppState>().sync.api.call('POST', '/api/v1/quotations', body: {
                        'branchId': widget.branchId,
                        'customerName': name.text.trim(),
                        if (phone.text.trim().isNotEmpty) 'contactNumber': phone.text.trim(),
                        'items': [for (final l in lines) l.toJson()],
                        if ((parsePesos(discount.text) ?? 0) > 0) 'discount': parsePesos(discount.text),
                        'validUntil': valid.toIso8601String().substring(0, 10),
                        if (terms.text.trim().isNotEmpty) 'terms': terms.text.trim(),
                      }) as Map<String, dynamic>;
                      if (context.mounted) Navigator.pop(context, r['id'] as String);
                    } on ApiException catch (e) {
                      if (context.mounted) toast(context, e.message, error: true);
                    } catch (_) {
                      if (context.mounted) toast(context, 'No internet connection', error: true);
                    }
                    if (mounted) setState(() => saving = false);
                  },
            child: Text(saving ? 'Saving…' : 'Save quotation'),
          ),
        ]),
      ),
    );
  }
}

class _QuoteSheet extends StatefulWidget {
  const _QuoteSheet({required this.id, this.goToSell, this.changed});
  final String id;
  final VoidCallback? goToSell, changed;
  @override
  State<_QuoteSheet> createState() => _QuoteSheetState();
}

class _QuoteSheetState extends State<_QuoteSheet> {
  Map<String, dynamic>? x;
  ApiClient get api => context.read<AppState>().sync.api;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await api.call('GET', '/api/v1/quotations/${widget.id}') as Map<String, dynamic>;
      if (mounted) setState(() => x = r);
    } on ApiException catch (e) {
      if (mounted) {
        toast(context, e.message, error: true);
        Navigator.pop(context);
      }
    }
  }

  Future<void> _status(String s) => runCloud(context, () async {
        await api.call('POST', '/api/v1/quotations/${widget.id}/status', body: {'status': s});
        widget.changed?.call();
        await _load();
      }, 'Updated');

  @override
  Widget build(BuildContext context) {
    final d = x;
    if (d == null) return const SizedBox(height: 260, child: Center(child: CircularProgressIndicator()));
    final shown = d['shown_status'] as String;
    final open = ['draft', 'sent', 'accepted'].contains(d['status']) && shown != 'expired';
    final tone = _tone[shown] ?? _tone['draft']!;
    final modules = context.read<AppState>().business;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [Expanded(child: Text('${d['number']} · ${d['customer_name']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy))), Pill('${d['status_label']}', color: tone.$1, background: tone.$2)]),
          if (d['accepted_at'] != null) Text('Accepted${d['accepted_name'] != null ? ' by ${d['accepted_name']}' : ''}', style: const TextStyle(color: slate)),
          const DashedRule(),
          for (final i in (d['items'] as List).cast<Map<String, dynamic>>()) Row(children: [Expanded(child: Text('${i['name']} × ${i['quantity']}')), Text(formatPHP(((i['unitPrice'] as num) * (i['quantity'] as num)).round()), style: numStyle(14))]),
          if ((d['discount'] as num) > 0) Row(children: [const Expanded(child: Text('Discount')), Text('-${formatPHP((d['discount'] as num).toInt())}', style: numStyle(14))]),
          Row(children: [const Expanded(child: Text('Total', style: TextStyle(fontWeight: FontWeight.w800))), Text(formatPHP((d['total'] as num).toInt()), style: numStyle(16, weight: FontWeight.w800))]),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (open)
              OutlinedButton.icon(
                onPressed: () async {
                  if (d['status'] == 'draft') await api.call('POST', '/api/v1/quotations/${widget.id}/status', body: {'status': 'sent'});
                  await Share.share(d['message'] as String);
                  widget.changed?.call();
                  await _load();
                },
                icon: const Icon(Icons.send_outlined),
                label: const Text('Send link'),
              ),
            OutlinedButton.icon(onPressed: () => printQuote(d), icon: const Icon(Icons.print_outlined), label: const Text('Print A4')),
            OutlinedButton.icon(onPressed: () => shareQuote(d), icon: const Icon(Icons.picture_as_pdf_outlined), label: const Text('Share PDF')),
            if (open && d['status'] != 'accepted') OutlinedButton(onPressed: () => _status('accepted'), child: const Text('Mark accepted')),
            if (open) TextButton(onPressed: () => _status('declined'), child: const Text('Declined')),
            if (open && (modules?.has('job_orders') ?? false))
              OutlinedButton(
                onPressed: () => runCloud(context, () async {
                  await api.call('POST', '/api/v1/quotations/${widget.id}/to-job-order', body: {});
                  widget.changed?.call();
                  await _load();
                }, 'Job order created. Find it in Job orders.'),
                child: const Text('Make job order'),
              ),
          ]),
          if (open) ...[
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: () {
                context.read<AppState>().startQuote(d);
                Navigator.pop(context);
                widget.goToSell?.call();
              },
              icon: const Icon(Icons.point_of_sale),
              label: Text('Sell now · ${formatPHP((d['total'] as num).toInt())}'),
            ),
          ],
        ]),
      ),
    );
  }
}
