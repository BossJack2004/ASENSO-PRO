// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// Every staff member's own page on a shared tablet or desktop app: time in
/// and out, schedule, time record (DTR), leave, cash advances and payslips.
///
/// Time in and out is saved on the device and syncs later, so it works
/// offline. Everything else comes from the cloud through /kiosk/me, which asks
/// for the staff member's PIN again so one person cannot open another's pay.
class MyWorkScreen extends StatefulWidget {
  const MyWorkScreen({super.key});
  @override
  State<MyWorkScreen> createState() => _MyWorkScreenState();
}

String _peso(num centavos) {
  final v = (centavos / 100).toStringAsFixed(2);
  final parts = v.split('.');
  final whole = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
  return '₱$whole.${parts[1]}';
}

String _hrs(num min) => '${(min / 60).floor()}h ${(min % 60).round().toString().padLeft(2, '0')}m';

String _clock(String iso) {
  final t = DateTime.parse(iso).toUtc().add(const Duration(hours: 8));
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '$h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'AM' : 'PM'}';
}

String _day(String ymd) {
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  final d = DateTime.parse(ymd);
  return '${wd[d.weekday - 1]} ${mo[d.month - 1]} ${d.day}';
}

String _ymd(DateTime d) => d.toIso8601String().substring(0, 10);

class _MyWorkScreenState extends State<MyWorkScreen> {
  String? pin;
  Map<String, dynamic>? work;
  String? error;
  String? openSince;
  bool punching = false;

  AppState get app => context.read<AppState>();
  String? get userId => app.staff?.serverId;

  @override
  void initState() {
    super.initState();
    _loadPunch();
  }

  Future<void> _loadPunch() async {
    final id = userId;
    if (id == null) return;
    final v = await app.store.openPunch(id);
    if (mounted) setState(() => openSince = v);
  }

  Future<dynamic> _me(String method, String path, [Map<String, dynamic>? body]) =>
      app.sync.api.call('POST', '/api/v1/kiosk/me', body: {'method': method, 'path': path, 'userId': userId, 'pin': pin, if (body != null) 'body': body});

  Future<bool> _unlock(String p) async {
    pin = p;
    try {
      final w = await _me('GET', '/api/v1/me/work') as Map<String, dynamic>;
      if (!mounted) return true;
      final open = (w['today'] as Map)['open'];
      setState(() {
        work = w;
        error = null;
        // The cloud knows about punches from other devices too.
        if (open != null) openSince = open['time_in'] as String;
      });
      return true;
    } on ApiException catch (e) {
      pin = null;
      if (e.status == 401) return false;
      setState(() => error = e.message);
      return true;
    } catch (_) {
      pin = null;
      setState(() => error = 'No internet. You can still time in and out; it syncs when the connection is back.');
      return true;
    }
  }

  Future<void> _reload() async {
    if (pin != null) await _unlock(pin!);
  }

  Future<void> _punch() async {
    final id = userId;
    final branch = await app.store.getSetting('branch_id');
    final device = await app.store.getSetting('device_id');
    if (id == null || branch == null || device == null) {
      if (mounted) toast(context, 'Connect this tablet to AsensoPro cloud first, in Settings.', error: true);
      return;
    }
    setState(() => punching = true);
    final action = openSince == null ? 'in' : 'out';
    await app.store.queueAttendancePunch(userId: id, action: action, branchId: branch, deviceId: device);
    app.sync.run();
    await _loadPunch();
    if (!mounted) return;
    setState(() => punching = false);
    toast(context, action == 'in' ? 'Timed in at ${_clock(DateTime.now().toUtc().toIso8601String())}' : 'Timed out. Ingat!');
    Future.delayed(const Duration(seconds: 3), _reload);
  }

  @override
  Widget build(BuildContext context) {
    final staff = context.watch<AppState>().staff;
    if (staff?.serverId == null) {
      return const EmptyState(icon: Icons.badge_outlined, title: 'Not linked to the cloud yet', body: 'Your account was made on this tablet only. Ask the owner to add you under Staff on app.asensopro.online, then sync.');
    }
    return ListView(padding: const EdgeInsets.fromLTRB(0, 0, 0, 96), children: [
      ScreenHeader('My work', subtitle: 'Hi ${staff!.fullName.split(' ').first}. Your time, schedule, leave and pay.', actions: [
        if (work != null) IconButton(tooltip: 'Refresh', onPressed: _reload, icon: const Icon(Icons.refresh)),
        if (work != null) TextButton.icon(onPressed: () => setState(() { work = null; pin = null; }), icon: const Icon(Icons.lock_outline), label: const Text('Lock')),
      ]),
      Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: _ClockCard(openSince: openSince, busy: punching, onPunch: _punch)),
      const SizedBox(height: 16),
      if (work == null)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Panel(
            child: Column(children: [
              const Text('Enter your PIN to see your schedule, leave and payslips', textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy, fontSize: 16)),
              if (error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error!, textAlign: TextAlign.center, style: const TextStyle(color: slate))),
              const SizedBox(height: 12),
              SizedBox(width: 320, child: PinPad(onSubmit: _unlock)),
            ]),
          ),
        )
      else
        ..._details(work!),
    ]);
  }

  List<Widget> _details(Map<String, dynamic> w) {
    final profile = (w['profile'] as Map?) ?? {};
    final upcoming = (w['upcoming'] as List).cast<Map>();
    final days = (w['days'] as List).cast<Map>().reversed.toList();
    final totals = w['totals'] as Map;
    final balances = (w['balances'] as List).cast<Map>();
    final requests = (w['requests'] as List).cast<Map>();
    final advances = (w['advances'] as List).cast<Map>();
    final slips = (w['payslips'] as List).cast<Map>();
    Widget section(String title, Widget child, {Widget? action}) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Expanded(child: Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17, color: brandNavy))), if (action != null) action]),
            const SizedBox(height: 10),
            child,
          ])),
        );
    return [
      if (profile.isNotEmpty)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Wrap(spacing: 8, runSpacing: 8, children: [
            if (profile['position'] != null) Pill(profile['position'] as String),
            if (profile['branch_name'] != null) Pill(profile['branch_name'] as String),
            if (profile['employee_no'] != null) Pill('No. ${profile['employee_no']}'),
          ]),
        ),
      section(
        'Next 7 days',
        upcoming.isEmpty
            ? const Text('No shifts scheduled yet.', style: TextStyle(color: slate))
            : Column(children: [
                for (final s in upcoming)
                  _Row(_day(s['work_date'] as String), '${s['start_time']} to ${s['end_time']}', sub: [s['branch_name'], s['assignment']].whereType<String>().join(', ')),
              ]),
      ),
      section(
        'Time record, last 15 days',
        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 8, runSpacing: 8, children: [
            _Stat('Worked', _hrs(totals['workedMin'] as num)),
            _Stat('Late', _hrs(totals['lateMin'] as num)),
            _Stat('Undertime', _hrs(totals['undertimeMin'] as num)),
            _Stat('Approved OT', _hrs(totals['approvedOtMin'] as num)),
            _Stat('Absent', '${totals['absent']}'),
          ]),
          const SizedBox(height: 10),
          for (final d in days.where((d) => d['status'] != 'upcoming'))
            _Row(
              _day(d['date'] as String),
              d['attendance'] == null ? _statusLabel(d) : '${_clock((d['attendance'] as Map)['timeIn'] as String)} to ${(d['attendance'] as Map)['timeOut'] == null ? 'now' : _clock((d['attendance'] as Map)['timeOut'] as String)}',
              sub: [
                if (((d['dtr'] as Map)['lateMin'] as num) > 0) 'Late ${(d['dtr'] as Map)['lateMin']}m',
                if (d['holiday'] != null) (d['holiday'] as Map)['name'] as String,
                if (d['leave'] != null) (d['leave'] as Map)['type'] as String,
              ].join(', '),
            ),
        ]),
      ),
      section(
        'Leave',
        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final b in balances) _Stat(b['name'] as String, b['left'] == null ? '${b['taken']} used' : '${b['left']} left'),
          ]),
          const SizedBox(height: 10),
          if (requests.isEmpty) const Text('No leave requests yet.', style: TextStyle(color: slate)),
          for (final r in requests)
            _Row(
              '${r['type']}, ${r['days']} day(s)',
              r['start_date'] == r['end_date'] ? _day(r['start_date'] as String) : '${_day(r['start_date'] as String)} to ${_day(r['end_date'] as String)}',
              sub: [r['reason'], r['decision_note']].whereType<String>().join('. '),
              trailing: r['status'] == 'pending'
                  ? TextButton(onPressed: () => _cancelLeave(r['id'] as String), child: const Text('Cancel'))
                  : Pill(_leaveStatus(r['status'] as String)),
            ),
        ]),
        action: FilledButton.icon(onPressed: () => _requestLeave(balances), icon: const Icon(Icons.add), label: const Text('Request leave')),
      ),
      section(
        'Payslips',
        slips.isEmpty
            ? const Text('Your payslips show here once the owner releases payroll.', style: TextStyle(color: slate))
            : Column(children: [
                for (final p in slips)
                  _Row('${_day(p['period_start'] as String)} to ${_day(p['period_end'] as String)}', 'Paid ${_day(p['pay_date'] as String)}',
                      trailing: TextButton(onPressed: () => _openSlip(p['id'] as String), child: Text(_peso(p['net'] as num), style: numStyle(15, weight: FontWeight.w800)))),
              ]),
      ),
      section(
        'Cash advance',
        advances.isEmpty
            ? const Text('No cash advances.', style: TextStyle(color: slate))
            : Column(children: [
                for (final a in advances) _Row(_peso(a['amount'] as num), a['reason'] as String? ?? '', sub: 'Balance ${_peso(a['balance'] as num)}', trailing: Pill(_leaveStatus(a['status'] as String))),
              ]),
        action: OutlinedButton(onPressed: _askAdvance, child: const Text('Ask for one')),
      ),
    ];
  }

  String _statusLabel(Map d) => switch (d['status']) {
        'absent' => 'Absent',
        'leave' => 'On leave',
        'holiday' => 'Holiday',
        'rest' => 'Rest day',
        'open' => 'Clocked in',
        _ => '',
      };

  String _leaveStatus(String s) => switch (s) {
        'pending' => 'Waiting',
        'approved' => 'Approved',
        'rejected' => 'Not approved',
        'cancelled' => 'Cancelled',
        'active' => 'Paying back',
        'paid' => 'Paid',
        _ => s,
      };

  Future<void> _requestLeave(List<Map> balances) async {
    if (balances.isEmpty) return toast(context, 'The owner has not set up leave types yet.', error: true);
    var typeId = balances.first['id'] as String;
    var start = DateTime.now().add(const Duration(days: 1));
    var end = start;
    var half = false;
    final reason = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (c) => StatefulBuilder(builder: (c, set) {
        Future<void> pick(bool isStart) async {
          final d = await showDatePicker(context: c, initialDate: isStart ? start : end, firstDate: DateTime.now().subtract(const Duration(days: 30)), lastDate: DateTime.now().add(const Duration(days: 365)));
          if (d == null) return;
          set(() {
            if (isStart) {
              start = d;
              if (end.isBefore(d)) end = d;
            } else {
              end = d.isBefore(start) ? start : d;
            }
          });
        }

        return Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(c).viewInsets.bottom + 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Request leave', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
            const SizedBox(height: 14),
            DropdownButtonFormField<String>(
              value: typeId,
              decoration: const InputDecoration(labelText: 'Type'),
              items: [for (final b in balances) DropdownMenuItem(value: b['id'] as String, child: Text('${b['name']}${b['left'] == null ? '' : ' (${b['left']} left)'}'))],
              onChanged: (v) => set(() => typeId = v!),
            ),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: OutlinedButton(onPressed: () => pick(true), child: Text('From ${_day(_ymd(start))}'))),
              const SizedBox(width: 8),
              Expanded(child: OutlinedButton(onPressed: half ? null : () => pick(false), child: Text('To ${_day(_ymd(half ? start : end))}'))),
            ]),
            SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Half day'), value: half, onChanged: (v) => set(() => half = v)),
            TextField(controller: reason, decoration: const InputDecoration(labelText: 'Reason (optional)'), maxLength: 500),
            const SizedBox(height: 8),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Send request')),
          ]),
        );
      }),
    );
    if (ok != true) return;
    try {
      await _me('POST', '/api/v1/me/leave', {'leaveTypeId': typeId, 'startDate': _ymd(start), 'endDate': _ymd(half ? start : end), 'halfDay': half, if (reason.text.trim().isNotEmpty) 'reason': reason.text.trim()});
      if (mounted) toast(context, 'Leave request sent. You will see the answer here.');
      await _reload();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _cancelLeave(String id) async {
    try {
      await _me('POST', '/api/v1/me/leave/$id/cancel');
      await _reload();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _askAdvance() async {
    final amount = TextEditingController();
    final reason = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Ask for a cash advance'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: amount, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Amount', prefixText: '₱')),
          TextField(controller: reason, decoration: const InputDecoration(labelText: 'Reason')),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Send'))],
      ),
    );
    final pesos = double.tryParse(amount.text.replaceAll(',', ''));
    if (ok != true || pesos == null || pesos <= 0) return;
    try {
      await _me('POST', '/api/v1/me/cash-advance', {'amount': (pesos * 100).round(), if (reason.text.trim().isNotEmpty) 'reason': reason.text.trim()});
      if (mounted) toast(context, 'Sent to the owner for approval.');
      await _reload();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _openSlip(String id) async {
    Map<String, dynamic> slip;
    try {
      slip = await _me('GET', '/api/v1/me/payslips/$id') as Map<String, dynamic>;
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
      return;
    }
    if (!mounted) return;
    final d = slip['detail'] as Map;
    List<Widget> lines(String key) => [for (final l in (d[key] as List? ?? const []).cast<Map>()) _Row(l['label'] as String, '', trailing: Text(_peso(l['amount'] as num), style: numStyle(14)))];
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (c) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.8,
        builder: (c, scroll) => ListView(controller: scroll, padding: const EdgeInsets.all(20), children: [
          Text(slip['business_name'] as String? ?? 'Payslip', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          Text('${slip['full_name']}, ${_day(slip['period_start'] as String)} to ${_day(slip['period_end'] as String)}', style: const TextStyle(color: slate)),
          const SizedBox(height: 14),
          const Text('Earnings', style: TextStyle(fontWeight: FontWeight.w700)),
          ...lines('earnings'),
          const DashedRule(),
          const Text('Deductions', style: TextStyle(fontWeight: FontWeight.w700)),
          ...lines('deductions'),
          const DashedRule(),
          _Row('Take-home pay', '', trailing: Text(_peso(slip['net'] as num), style: numStyle(22, weight: FontWeight.w800))),
        ]),
      ),
    );
  }
}

class _ClockCard extends StatelessWidget {
  const _ClockCard({required this.openSince, required this.busy, required this.onPunch});
  final String? openSince;
  final bool busy;
  final VoidCallback onPunch;
  @override
  Widget build(BuildContext context) {
    final inNow = openSince != null;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(color: brandNavy, borderRadius: BorderRadius.circular(20)),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(inNow ? 'On duty' : 'Off duty', style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
            const SizedBox(height: 2),
            Text(inNow ? 'Timed in at ${_clock(openSince!)}' : 'Tap Time in when your shift starts. Works offline.', style: const TextStyle(color: Color(0xFFB8C2D1))),
          ]),
        ),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: inNow ? Colors.white : brandOrange, foregroundColor: brandNavy, padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 16)),
          onPressed: busy ? null : onPunch,
          child: Text(inNow ? 'Time out' : 'Time in', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
        ),
      ]),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.title, this.value, {this.sub = '', this.trailing});
  final String title;
  final String value;
  final String sub;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy)),
              if (value.isNotEmpty) Text(value, style: const TextStyle(color: slate)),
              if (sub.isNotEmpty) Text(sub, style: const TextStyle(color: muted, fontSize: 12)),
            ]),
          ),
          if (trailing != null) trailing!,
        ]),
      );
}

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value);
  final String label;
  final String value;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(color: brandPage, borderRadius: BorderRadius.circular(12)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: const TextStyle(color: muted, fontSize: 12)),
          Text(value, style: numStyle(16, weight: FontWeight.w800)),
        ]),
      );
}
