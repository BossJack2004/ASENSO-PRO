// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../app_state.dart';
import '../../core/rules.dart' show LicenseMode;
import '../../data/store.dart';
import '../../sync/sync_service.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/connect_panel.dart';
import '../widgets/printer_settings.dart';
import '../widgets/scale_settings.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(length: 6,
      child: Column(children: [
        Container(color: Colors.white, child: const TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [Tab(text: 'Business'), Tab(text: 'Staff'), Tab(text: 'Online'), Tab(text: 'Printer'), Tab(text: 'Scale'), Tab(text: 'Backup')])),
        const Expanded(child: TabBarView(children: [_BusinessTab(), _StaffTab(), _CloudTab(), PrinterSettings(), ScaleSettings(), _BackupTab()])),
      ]),
    );
  }
}

class _BusinessTab extends StatefulWidget {
  const _BusinessTab();
  @override
  State<_BusinessTab> createState() => _BusinessTabState();
}

class _BusinessTabState extends State<_BusinessTab> {
  late final b = context.read<AppState>().business!;
  late final name = TextEditingController(text: b.name);
  late final address = TextEditingController(text: b.address);
  late final tin = TextEditingController(text: b.tin);
  late final header = TextEditingController(text: b.receiptHeader);
  late final footer = TextEditingController(text: b.receiptFooter);

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    // Once connected, the website is where business details are changed; they sync down to every device.
    final connected = context.watch<SyncService>().state != SyncState.standalone;
    final canEdit = app.can('business.manage') && !connected;
    final w = MediaQuery.sizeOf(context).width;
    return ListView(padding: EdgeInsets.symmetric(horizontal: w > 760 ? (w - 720) / 2 : 16, vertical: 16), children: [
      Panel(
        child: Row(children: [
          Image.asset('assets/brand/mark-512.png', width: 44, height: 44),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(b.name, style: const TextStyle(fontWeight: FontWeight.w800, color: brandNavy, fontSize: 17)),
            Text(b.kindLabel, style: const TextStyle(color: slate)),
          ])),
          Pill(b.vatRegistered ? 'VAT' : 'Non-VAT'),
        ]),
      ),
      const SizedBox(height: 16),
      TextField(controller: name, readOnly: !canEdit, decoration: const InputDecoration(labelText: 'Business name')),
      const SizedBox(height: 12),
      TextField(controller: address, readOnly: !canEdit, decoration: const InputDecoration(labelText: 'Address')),
      const SizedBox(height: 12),
      TextField(controller: tin, readOnly: !canEdit, decoration: const InputDecoration(labelText: 'TIN')),
      const SizedBox(height: 12),
      TextField(controller: header, readOnly: !canEdit, decoration: const InputDecoration(labelText: 'Receipt header message')),
      const SizedBox(height: 12),
      TextField(controller: footer, readOnly: !canEdit, decoration: const InputDecoration(labelText: 'Receipt footer message')),
      const SizedBox(height: 12),
      ListTile(contentPadding: EdgeInsets.zero, title: const Text('This device'), subtitle: Text('Device ${b.terminalCode}. Receipt numbers from this device start with SI-${b.terminalCode}-.')),
      ListTile(contentPadding: EdgeInsets.zero, title: const Text('VAT'), subtitle: Text(b.vatRegistered ? 'VAT-registered, 12% included in prices' : 'Non-VAT')),
      const SizedBox(height: 16),
      if (canEdit)
        SizedBox(height: 54, child: FilledButton(
          onPressed: () async {
            await context.read<AppState>().updateBusiness(b.copyWith(name: name.text.trim(), address: address.text.trim(), tin: tin.text.trim(), receiptHeader: header.text.trim(), receiptFooter: footer.text.trim()));
            if (context.mounted) toast(context, 'Saved');
          },
          child: const Text('Save', style: TextStyle(fontWeight: FontWeight.w700)),
        ))
      else
        Text(connected ? 'Change business and receipt details on the AsensoPro website, under Settings. They update here by themselves.' : 'Only the business owner can change business and receipt details.', style: const TextStyle(color: slate, fontSize: 13)),
    ]);
  }
}

class _StaffTab extends StatefulWidget {
  const _StaffTab();
  @override
  State<_StaffTab> createState() => _StaffTabState();
}

class _StaffTabState extends State<_StaffTab> {
  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final isOwner = app.can('business.manage');
    final canManageStaff = isOwner || app.can('shifts.approve');
    return FutureBuilder(
      future: app.store.staff(),
      builder: (_, snap) {
        final list = snap.data ?? const [];
        return ListView(padding: const EdgeInsets.all(16), children: [
          for (final s in list)
            ListTile(
              title: Text(s.fullName),
              subtitle: Text(roleLabel(s.role)),
              trailing: !canManageStaff || s.role == 'owner' || s.id == app.staff!.id || (!isOwner && s.role == 'branch_manager')
                  ? null
                  : IconButton(
                      icon: const Icon(Icons.person_remove_outlined),
                      onPressed: () async {
                        if (await confirm(context, 'Remove ${s.fullName}?', 'They will no longer be able to sign in on this device. Their past sales stay.')) {
                          await app.store.deactivateStaff(s.id);
                          setState(() {});
                        }
                      },
                    ),
            ),
          const SizedBox(height: 12),
          if (canManageStaff) ...[
            OutlinedButton.icon(onPressed: () => _add(context, isOwner), icon: const Icon(Icons.person_add_alt), label: const Text('Add staff')),
            const SizedBox(height: 8),
            const Text('People you add here can sign in on this device only. People added on the website show up here by themselves.', style: TextStyle(fontSize: 14, color: slate)),
          ] else
            const Text('Only the owner or manager can add or remove staff on this device.', style: TextStyle(color: slate, fontSize: 13)),
        ]);
      },
    );
  }

  Future<void> _add(BuildContext context, bool isOwner) async {
    final app = context.read<AppState>();
    final name = TextEditingController();
    final pin = TextEditingController();
    var role = 'cashier';
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: const Text('Add staff'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
            const SizedBox(height: 12),
            TextField(controller: pin, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'PIN (6 digits)')),
            if (isOwner)
              SegmentedButton(segments: const [ButtonSegment(value: 'cashier', label: Text('Cashier')), ButtonSegment(value: 'branch_manager', label: Text('Manager'))], selected: {role}, onSelectionChanged: (s) => set(() => role = s.first)),
          ]),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add'))],
        ),
      ),
    );
    if (ok != true) return;
    if (name.text.trim().isEmpty || !RegExp(r'^\d{6}$').hasMatch(pin.text)) {
      if (context.mounted) toast(context, 'Enter a name and a 6-digit PIN', error: true);
      return;
    }
    if (await app.findByPin(pin.text) != null) {
      if (context.mounted) toast(context, 'Someone already uses that PIN', error: true);
      return;
    }
    await app.store.addStaff(name.text.trim(), pin.text, role);
    setState(() {});
  }
}

class _CloudTab extends StatefulWidget {
  const _CloudTab();
  @override
  State<_CloudTab> createState() => _CloudTabState();
}

class _CloudTabState extends State<_CloudTab> {
  /// What the sync state means to the person at the counter.
  static const _labels = {
    SyncState.synced: ('Everything is saved online', Icons.cloud_done_outlined, Color(0xFF1E7B48), Color(0xFFE3F1E8)),
    SyncState.syncing: ('Saving online…', Icons.cloud_sync_outlined, brandNavy, softNavy),
    SyncState.pending: ('Waiting to save online', Icons.cloud_upload_outlined, Color(0xFFB54708), softOrange),
    SyncState.failed: ('Could not save online yet. It tries again by itself.', Icons.cloud_off_outlined, Color(0xFFB42318), Color(0xFFFDE4E1)),
    SyncState.attention: ('Some sales need a look', Icons.error_outline, Color(0xFFB42318), Color(0xFFFDE4E1)),
  };

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final sync = context.watch<SyncService>();
    if (sync.state != SyncState.standalone) return _status(sync);
    if (!app.can('business.manage')) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Text('Only the business owner can connect this device to AsensoPro cloud.', style: TextStyle(color: slate)),
      );
    }
    // A device that is not connected: the same QR as a new install. No server address, email or license key to type.
    return ListView(padding: const EdgeInsets.all(16), children: [
      Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 460),
          child: Column(children: [
            const Text('Connect this device', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: brandNavy)),
            const SizedBox(height: 6),
            const Text(
              'Sign in on the AsensoPro website, tap Connect a device, and scan this code. Everything recorded here so far uploads with the same receipt numbers.',
              textAlign: TextAlign.center,
              style: TextStyle(color: slate),
            ),
            const SizedBox(height: 20),
            Panel(padding: const EdgeInsets.fromLTRB(20, 24, 20, 16), child: Center(child: ConnectPanel(onConnected: () => toast(context, 'Connected. Records from this device are uploading.')))),
          ]),
        ),
      ),
    ]);
  }

  Widget _status(SyncService sync) {
    final app = context.read<AppState>();
    final (label, icon, fg, bg) = _labels[sync.state] ?? ('Not connected', Icons.cloud_off_outlined, muted, const Color(0xFFEFF1F5));
    final waiting = (sync.counts['pending'] ?? 0) + (sync.counts['failed'] ?? 0);
    return FutureBuilder(
      future: app.store.attentionOps(),
      builder: (_, snap) => ListView(padding: const EdgeInsets.all(16), children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(18)),
          child: Row(children: [
            Icon(icon, color: fg, size: 30),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: TextStyle(color: fg, fontWeight: FontWeight.w700, fontSize: 17)),
                Text(waiting == 0 ? 'Sales from this phone or tablet are on the website too.' : '$waiting not saved online yet. They are safe on this device.', style: TextStyle(color: fg, fontSize: 13)),
              ]),
            ),
            FilledButton(onPressed: sync.run, child: const Text('Save now')),
          ]),
        ),
        const SizedBox(height: 8),
        if (sync.lastSyncAt != null) ListTile(title: const Text('Last saved online'), subtitle: Text(friendlyTime(sync.lastSyncAt!))),
        if (sync.lastError != null && sync.state != SyncState.synced) ListTile(title: const Text('What went wrong'), subtitle: Text(sync.lastError!)),
        if (sync.license != null) ListTile(title: const Text('Subscription'), subtitle: Text([switch (sync.license!.mode) { LicenseMode.full => 'Active', LicenseMode.grace => 'Active. Renew soon to keep selling.', LicenseMode.restricted => 'Paused. Renew on the website to sell again.' }, ...sync.license!.reasons].join(' · '))),
        if ((snap.data ?? const []).isNotEmpty) ...[
          const SectionTitle('Needs a look'),
          const Text('These could not be saved online. They are safe on this device. Fix the reason, then tap Try again.', style: TextStyle(fontSize: 14)),
          for (final op in snap.data!)
            ListTile(
              title: Text(entityLabel('${op['entity']}')),
              subtitle: Text('${op['last_error']}'),
              trailing: TextButton(
                onPressed: () async {
                  await app.store.retryOp(op['idempotency_key'] as String);
                  await sync.run();
                  setState(() {});
                },
                child: const Text('Try again'),
              ),
            ),
        ],
        const SizedBox(height: 24),
        if (app.can('business.manage'))
          OutlinedButton(
            onPressed: () async {
              if (await confirm(context, 'Disconnect this device?', 'It keeps selling on its own, but sales stop showing on the website. Anything not saved online yet stays here and is saved when you connect again by QR code.')) await sync.disconnect();
            },
            child: const Text('Disconnect this device'),
          ),
      ]),
    );
  }
}

class _BackupTab extends StatelessWidget {
  const _BackupTab();

  Future<void> _backup(BuildContext context) async {
    final store = context.read<AppState>().store;
    final dir = await getApplicationDocumentsDirectory();
    final r = await store.backupTo(dir.path);
    await Share.shareXFiles([XFile(r.file.path)], text: 'AsensoPro backup. SHA-256 ${r.sha256}');
  }

  Future<void> _restore(BuildContext context) async {
    if (await requireApproval(context, 'business.manage', 'restore backup') == null) return;
    if (!context.mounted) return;
    final app = context.read<AppState>();
    final picked = await FilePicker.platform.pickFiles();
    final path = picked?.files.single.path;
    if (path == null || !context.mounted) return;
    try {
      await LocalStore.validateBackup(path);
    } on FormatException catch (e) {
      if (context.mounted) toast(context, e.message, error: true);
      return;
    }
    if (!context.mounted) return;
    if (!await confirm(context, 'Replace all data on this device?', 'Everything on this tablet is replaced by the backup. Unsynced sales made after the backup will be lost. A copy of the current data is saved first.', action: 'Restore')) return;
    final dir = await getApplicationDocumentsDirectory();
    await app.store.backupTo(dir.path, scrubTokens: false); // safety copy of what is being replaced
    final target = app.store.path;
    await app.store.close();
    await File(path).copy(target);
    for (final ext in ['-wal', '-shm']) {
      final f = File('$target$ext');
      if (await f.exists()) await f.delete();
    }
    if (!context.mounted) return;
    await showDialog(context: context, barrierDismissible: false, builder: (_) => const AlertDialog(title: Text('Restore complete'), content: Text('Close AsensoPro and open it again to load the restored data.')));
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    return FutureBuilder(
      future: app.store.getSetting('last_backup_at'),
      builder: (_, snap) => ListView(padding: const EdgeInsets.all(16), children: [
        Text(context.watch<SyncService>().state == SyncState.standalone ? 'Keep a copy of the sales and products. If the phone is lost or reset, you can bring everything back. Save a copy to Google Drive or email once a day.' : 'Your sales are already saved online. A copy here is extra: you can keep it in Google Drive or email.', style: const TextStyle(color: slate)),
        const SizedBox(height: 12),
        ListTile(title: const Text('Last copy saved'), subtitle: Text(snap.data == null ? 'Never' : friendlyTime(DateTime.tryParse(snap.data!) ?? DateTime.now()))),
        FilledButton.icon(onPressed: () => _backup(context), icon: const Icon(Icons.backup_outlined), label: const Text('Back up and share')),
        const SizedBox(height: 12),
        OutlinedButton.icon(onPressed: () => _restore(context), icon: const Icon(Icons.restore), label: const Text('Restore from a backup file')),
      ]),
    );
  }
}

/// A job name people use, not the code in the database.
String roleLabel(String role) => switch (role) {
      'owner' => 'Owner',
      'branch_manager' || 'manager' => 'Manager',
      'cashier' => 'Cashier',
      'kitchen' => 'Kitchen',
      'stock_keeper' || 'inventory_clerk' => 'Stock keeper',
      'custom' => 'Access set by the owner',
      _ => role.isEmpty ? '' : '${role[0].toUpperCase()}${role.substring(1).replaceAll('_', ' ')}',
    };

/// What a waiting record is, in plain words.
String entityLabel(String e) => switch (e) {
      'sale' => 'A sale',
      'refund' => 'A refund',
      'void' => 'A voided sale',
      'shift' || 'shift_open' || 'shift_close' => 'A shift',
      'cash_movement' => 'Cash in or out',
      'product' => 'A product',
      'customer' => 'A customer',
      'stock' || 'stock_movement' || 'inventory' => 'A stock change',
      _ => e.replaceAll('_', ' '),
    };

/// "Today, 10:55 PM" or "Nov 26, 10:55 PM" on this device's clock.
String friendlyTime(DateTime t) {
  final l = t.toLocal();
  final now = DateTime.now();
  final sameDay = l.year == now.year && l.month == now.month && l.day == now.day;
  return sameDay ? 'Today, ${DateFormat('h:mm a').format(l)}' : DateFormat('MMM d, h:mm a').format(l);
}
