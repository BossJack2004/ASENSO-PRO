// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../app_state.dart';
import '../../core/codes.dart';
import '../../core/members.dart';
import '../../core/money.dart';
import '../../data/models.dart';
import '../../receipts/slip_pdf.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/scan_sheet.dart';
import 'cloud_screens.dart';

/// Members for gyms and studios. Check-in works offline from the saved pass
/// list; new members and renewals are paid on the Sell screen so every
/// payment gets an official receipt, and the pass starts once that sale syncs.

const _tone = {
  'active': (Color(0xFF067647), Color(0xFFDCFAE6)),
  'pending_payment': (Color(0xFF8A5A00), Color(0xFFFFF1CC)),
  'not_started': (brandNavy, softNavy),
  'expired': (Color(0xFFB42318), Color(0xFFFDE7E5)),
  'used_up': (Color(0xFFB42318), Color(0xFFFDE7E5)),
  'cancelled': (slate, Color(0xFFEDEFF3)),
};

Slip memberPass(Map<String, dynamic> m) {
  final biz = (m['business'] as Map?)?.cast<String, dynamic>() ?? {};
  return Slip(
    businessName: '${biz['name'] ?? ''}',
    businessAddress: '${biz['address'] ?? ''}',
    businessContact: biz['contact_number'] as String?,
    title: 'Member pass',
    number: m['number'] as String,
    code: m['code'] as String,
    rows: [
      ('Member', m['member_name'] as String),
      ('Plan', m['plan_name'] as String),
      ('Valid', m['starts_on'] == null ? 'After payment' : '${m['starts_on']} to ${m['ends_on']}'),
      if (m['visits_left'] != null) ('Visits left', '${m['visits_left']}'),
    ],
    footer: 'Show this QR at the front desk to check in. For the member named above only.',
  );
}

/// Saves the active pass list on this device for offline check-in.
Future<void> refreshMemberCache(AppState app) async {
  try {
    final list = await app.sync.api.call('GET', '/api/v1/memberships/offline-list') as List;
    await app.store.setSetting('members_cache', jsonEncode(list));
  } catch (_) {/* keep the last saved list */}
}

/// Checks a member in by pass code: online through the cloud, offline from the saved list.
Future<void> checkInByCode(BuildContext context, ParsedCode c, {VoidCallback? goToSell}) async {
  final app = context.read<AppState>();
  final branch = await app.store.getSetting('branch_id') ?? '';
  if (await app.sync.connected) {
    try {
      final r = await app.sync.api.call('GET', '/api/v1/codes/${c.code}') as Map<String, dynamic>;
      if (context.mounted) await showMemberSheet(context, r['id'] as String, goToSell: goToSell, autoCheckIn: true);
      return;
    } on ApiException catch (e) {
      if (context.mounted) toast(context, e.message, error: true);
      return;
    } catch (_) {/* offline: fall through to the saved list */}
  }
  final cached = await app.store.getSetting('members_cache');
  final list = cached == null ? const [] : (jsonDecode(cached) as List).cast<Map<String, dynamic>>();
  final m = list.where((x) => x['code'] == c.code).firstOrNull;
  if (!context.mounted) return;
  if (m == null) return toast(context, '${c.number} is not on the saved list. Connect to the internet to check.', error: true);
  final s = membershipState(m, manilaDay());
  if (!s.canCheckIn) return toast(context, '${m['member_name']}: ${s.label}', error: true);
  await app.store.queueMembershipCheckin(m['id'] as String, branch);
  if (context.mounted) toast(context, '${m['member_name']} checked in. ${s.label}. (Offline, will sync.)');
}

Future<void> showMemberSheet(BuildContext context, String id, {VoidCallback? goToSell, VoidCallback? changed, bool autoCheckIn = false}) {
  return showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => _MemberSheet(id: id, goToSell: goToSell, changed: changed, autoCheckIn: autoCheckIn));
}

/// Opens the Sell screen with the plan's pass for a new member or a renewal.
Future<void> _sellPass(BuildContext context, Map<String, dynamic> m, VoidCallback? goToSell) async {
  final app = context.read<AppState>();
  final local = (await app.store.products()).where((p) => p.id == m['product_id']).firstOrNull;
  final pass = local ?? Product(id: m['product_id'] as String, name: m['plan_name'] as String, sellingPrice: (m['plan_price'] as num).toInt(), trackStock: false, isService: true);
  app.startMembership(m['id'] as String, pass);
  goToSell?.call();
}

class MembersScreen extends StatefulWidget {
  const MembersScreen({super.key, required this.goToSell});
  final VoidCallback goToSell;
  @override
  State<MembersScreen> createState() => _MembersScreenState();
}

class _MembersScreenState extends State<MembersScreen> {
  String filter = 'active';
  String q = '';
  int version = 0;
  void _refresh() => setState(() => version++);

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    return CloudView<({List<Map<String, dynamic>> members, Map<String, dynamic> counts, List<Map<String, dynamic>> plans, String branchId})>(
      key: ValueKey('$filter-$q-$version'),
      load: (api, branch) async {
        final r = await api.call('GET', '/api/v1/memberships?filter=$filter${q.isEmpty ? '' : '&q=${Uri.encodeQueryComponent(q)}'}') as Map<String, dynamic>;
        final plans = (await api.call('GET', '/api/v1/membership-plans') as List).cast<Map<String, dynamic>>();
        refreshMemberCache(app);
        return (members: (r['members'] as List).cast<Map<String, dynamic>>(), counts: (r['counts'] as Map).cast<String, dynamic>(), plans: plans, branchId: branch);
      },
      builder: (context, d, reload) {
        return Scaffold(
          floatingActionButton: FloatingActionButton.extended(
            backgroundColor: brandNavy,
            foregroundColor: Colors.white,
            onPressed: d.plans.isEmpty ? () => toast(context, 'Add a plan on the dashboard first (Members, Add plan).', error: true) : () => _newMember(d.branchId, d.plans),
            icon: const Icon(Icons.person_add_alt),
            label: const Text('New member'),
          ),
          body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
            ScreenHeader('Members', subtitle: '${d.counts['active'] ?? 0} active, ${d.counts['checkinsToday'] ?? 0} check-ins today'),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: brandOrange, minimumSize: const Size.fromHeight(56)),
                onPressed: () async {
                  final c = await scanCode(context);
                  if (c != null && context.mounted) {
                    if (c.kind == 'membership') {
                      await checkInByCode(context, c, goToSell: widget.goToSell);
                    } else {
                      toast(context, 'Scan a member pass', error: true);
                    }
                  }
                  _refresh();
                },
                icon: const Icon(Icons.qr_code_scanner),
                label: const Text('Scan pass to check in'),
              ),
            ),
            Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: TextField(decoration: const InputDecoration(hintText: 'Number, name or phone', prefixIcon: Icon(Icons.search)), textInputAction: TextInputAction.search, onSubmitted: (v) => setState(() => q = v.trim()))),
            SizedBox(
              height: 44,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
                for (final f in [('active', 'Active'), ('expiring', 'Ending soon (${d.counts['expiring'] ?? 0})'), ('expired', 'Expired'), ('pending', 'Not paid')])
                  Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(f.$2), selected: filter == f.$1, onSelected: (_) => setState(() => filter = f.$1))),
              ]),
            ),
            const SizedBox(height: 8),
            if (d.members.isEmpty) const SizedBox(height: 300, child: EmptyState(icon: Icons.card_membership_outlined, title: 'No members here', body: 'Tap New member. The pass starts once paid on the Sell screen.')),
            for (final m in d.members)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                child: Panel(
                  padding: EdgeInsets.zero,
                  child: ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    onTap: () => showMemberSheet(context, m['id'] as String, goToSell: widget.goToSell, changed: _refresh),
                    title: Text('${m['member_name']}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
                    subtitle: Text('${m['number']} · ${m['plan_name']}${m['ends_on'] != null ? ' · ends ${m['ends_on']}' : ''}', style: const TextStyle(color: slate)),
                    trailing: Pill('${m['state_label']}', color: (_tone[m['state']] ?? _tone['active']!).$1, background: (_tone[m['state']] ?? _tone['active']!).$2),
                  ),
                ),
              ),
          ]),
        );
      },
    );
  }

  Future<void> _newMember(String branchId, List<Map<String, dynamic>> plans) async {
    final name = TextEditingController(), phone = TextEditingController();
    String planId = plans.first['id'] as String;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(builder: (c, set) => AlertDialog(
            title: const Text('New member'),
            content: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(controller: name, autofocus: true, decoration: const InputDecoration(labelText: 'Member name')),
              TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number', helperText: 'For renewal reminders')),
              DropdownButtonFormField<String>(value: planId, decoration: const InputDecoration(labelText: 'Plan'), items: [for (final p in plans.where((p) => p['active'] == 1)) DropdownMenuItem(value: p['id'] as String, child: Text('${p['name']} · ${formatPHP((p['price'] as num).toInt())}'))], onChanged: (v) => set(() => planId = v ?? planId)),
            ]),
            actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Continue to payment'))],
          )),
    );
    if (ok != true || name.text.trim().isEmpty || !mounted) return;
    await runCloud(context, () async {
      final m = await context.read<AppState>().sync.api.call('POST', '/api/v1/memberships', body: {'branchId': branchId, 'planId': planId, 'memberName': name.text.trim(), if (phone.text.trim().isNotEmpty) 'contactNumber': phone.text.trim()}) as Map<String, dynamic>;
      if (mounted) await _sellPass(context, m, widget.goToSell);
    }, 'Charge the pass to start it');
  }
}

class _MemberSheet extends StatefulWidget {
  const _MemberSheet({required this.id, this.goToSell, this.changed, this.autoCheckIn = false});
  final String id;
  final VoidCallback? goToSell, changed;
  final bool autoCheckIn;
  @override
  State<_MemberSheet> createState() => _MemberSheetState();
}

class _MemberSheetState extends State<_MemberSheet> {
  Map<String, dynamic>? m;
  String? result;

  @override
  void initState() {
    super.initState();
    _load().then((_) {
      if (widget.autoCheckIn && m?['can_check_in'] == true) _checkIn();
    });
  }

  ApiClient get api => context.read<AppState>().sync.api;

  Future<void> _load() async {
    try {
      final r = await api.call('GET', '/api/v1/memberships/${widget.id}') as Map<String, dynamic>;
      if (mounted) setState(() => m = r);
    } on ApiException catch (e) {
      if (mounted) {
        toast(context, e.message, error: true);
        Navigator.pop(context);
      }
    }
  }

  Future<void> _checkIn({bool again = false}) async {
    final branch = await context.read<AppState>().store.getSetting('branch_id');
    try {
      final r = await api.call('POST', '/api/v1/memberships/${widget.id}/checkin', body: {'branchId': branch, if (again) 'again': true}) as Map<String, dynamic>;
      if (mounted) setState(() => result = 'Checked in. ${r['state_label']}.');
      widget.changed?.call();
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.code == 'already_checked_in') {
        final again = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: Text(e.message), content: const Text('Check in again?'), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('No')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Check in again'))]));
        if (again == true) await _checkIn(again: true);
      } else {
        setState(() => result = e.message);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = m;
    if (d == null) return const SizedBox(height: 260, child: Center(child: CircularProgressIndicator()));
    final tone = _tone[d['state']] ?? _tone['active']!;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('${d['member_name']}', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: brandNavy)),
          Text('${d['number']} · ${d['plan_name']}', style: const TextStyle(color: slate)),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: tone.$2, borderRadius: BorderRadius.circular(16)),
            child: Column(children: [
              Text('${d['state_label']}', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: tone.$1)),
              if (d['starts_on'] != null) Text('${d['starts_on']} to ${d['ends_on']}${d['visits_left'] != null ? ' · ${d['visits_left']} visits left' : ''}', style: TextStyle(color: tone.$1)),
            ]),
          ),
          if (result != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(result!, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700))),
          const SizedBox(height: 12),
          if (d['can_check_in'] == true) FilledButton.icon(onPressed: _checkIn, icon: const Icon(Icons.login), label: const Text('Check in')),
          if (d['state'] == 'pending_payment')
            FilledButton(onPressed: () { Navigator.pop(context); _sellPass(context, d, widget.goToSell); }, child: Text('Charge ${formatPHP((d['plan_price'] as num).toInt())}')),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (d['status'] != 'cancelled')
              OutlinedButton(
                onPressed: () async {
                  await api.call('POST', '/api/v1/memberships/${widget.id}/renew', body: {});
                  if (!context.mounted) return;
                  Navigator.pop(context);
                  await _sellPass(context, {...d, 'product_id': d['product_id']}, widget.goToSell);
                },
                child: const Text('Renew'),
              ),
            OutlinedButton.icon(onPressed: () => printSlip(memberPass(d)), icon: const Icon(Icons.print_outlined), label: const Text('Print pass')),
            OutlinedButton.icon(onPressed: () => shareSlip(memberPass(d)), icon: const Icon(Icons.share_outlined), label: const Text('Share pass')),
            if (d['contact_number'] != null) OutlinedButton.icon(onPressed: () => Share.share(d['reminder'] as String), icon: const Icon(Icons.sms_outlined), label: const Text('Send reminder')),
          ]),
          const SizedBox(height: 14),
          const Text('Recent visits', style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
          for (final c in (d['checkins'] as List).take(8).cast<Map<String, dynamic>>()) Text('${c['created_at']}'.replaceFirst('T', ' ').substring(0, 16), style: const TextStyle(color: slate)),
        ]),
      ),
    );
  }
}
