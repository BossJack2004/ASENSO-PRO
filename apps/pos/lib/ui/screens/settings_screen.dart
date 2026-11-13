// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../app_state.dart';
import '../../data/store.dart';
import '../../sync/api_client.dart';
import '../../sync/sync_service.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/printer_settings.dart';
import '../widgets/scale_settings.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(length: 6,
      child: Column(children: [
        Container(color: Colors.white, child: const TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [Tab(text: 'Business'), Tab(text: 'Staff'), Tab(text: 'Cloud & sync'), Tab(text: 'Printer'), Tab(text: 'Scale'), Tab(text: 'Backup')])),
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
    final canEdit = app.can('business.manage');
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
      ListTile(contentPadding: EdgeInsets.zero, title: const Text('Terminal code'), subtitle: Text('${b.terminalCode}. Receipt numbers start with SI-${b.terminalCode}-. Fixed once sales exist.')),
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
        const Text('Only the business owner can change business and receipt details.', style: TextStyle(color: slate, fontSize: 13)),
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
              subtitle: Text('${s.role == 'custom' ? 'custom access' : s.role.replaceAll('_', ' ')}${s.serverId != null ? ' · cloud account' : ''}'),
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
            const Text('Staff added here sign in on this tablet only. Staff added in the cloud dashboard appear here after sync.', style: TextStyle(fontSize: 14)),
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
            TextField(controller: pin, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'PIN (4 to 6 digits)')),
            if (isOwner)
              SegmentedButton(segments: const [ButtonSegment(value: 'cashier', label: Text('Cashier')), ButtonSegment(value: 'branch_manager', label: Text('Manager'))], selected: {role}, onSelectionChanged: (s) => set(() => role = s.first)),
          ]),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add'))],
        ),
      ),
    );
    if (ok != true) return;
    if (name.text.trim().isEmpty || !RegExp(r'^\d{4,6}$').hasMatch(pin.text)) {
      if (context.mounted) toast(context, 'Enter a name and a 4 to 6 digit PIN', error: true);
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
  final url = TextEditingController(
    text: const String.fromEnvironment(
      'DEFAULT_API_URL',
      defaultValue: kDebugMode ? 'http://127.0.0.1:8787' : 'https://asensopro.pages.dev',
    ),
  );
  final email = TextEditingController();
  final password = TextEditingController();
  final owner = TextEditingController();
  final phone = TextEditingController();
  final licenseKey = TextEditingController();
  bool createNew = true;
  bool busy = false;

  Future<void> _connect() async {
    final app = context.read<AppState>();
    final sync = context.read<SyncService>();
    setState(() => busy = true);
    try {
      if (createNew) {
        await sync.createCloudAccount(apiUrl: url.text.trim(), business: app.business!, ownerName: owner.text.trim().isEmpty ? app.staff!.fullName : owner.text.trim(), email: email.text.trim(), password: password.text, contactNumber: phone.text.trim(), licenseKey: licenseKey.text.trim());
      } else {
        await sync.connectExisting(apiUrl: url.text.trim(), email: email.text.trim(), password: password.text, business: app.business!);
      }
      if (mounted) toast(context, 'Connected. Records from this tablet are uploading.');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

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
    return ListView(padding: const EdgeInsets.all(16), children: [
      const Text('Connect to AsensoPro cloud to back up automatically, see reports from anywhere, add terminals or branches, and receive delivery orders. Everything recorded on this tablet so far is uploaded, with the same receipt numbers.'),
      const SizedBox(height: 16),
      SegmentedButton(segments: const [ButtonSegment(value: true, label: Text('New cloud account')), ButtonSegment(value: false, label: Text('Join existing account'))], selected: {createNew}, onSelectionChanged: (s) => setState(() => createNew = s.first)),
      const SizedBox(height: 16),
      TextField(controller: url, decoration: const InputDecoration(labelText: 'Server')),
      const SizedBox(height: 12),
      TextField(controller: email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Owner email')),
      const SizedBox(height: 12),
      TextField(controller: password, obscureText: true, decoration: const InputDecoration(labelText: 'Password (8+ characters)')),
      if (createNew) ...[
        const SizedBox(height: 12),
        TextField(controller: owner, decoration: const InputDecoration(labelText: 'Owner full name')),
        const SizedBox(height: 12),
        TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Contact number')),
        const SizedBox(height: 12),
        TextField(controller: licenseKey, decoration: const InputDecoration(labelText: 'License key (leave blank for trial)')),
      ],
      const SizedBox(height: 16),
      FilledButton(onPressed: busy ? null : _connect, child: Text(busy ? 'Connecting…' : 'Connect')),
    ]);
  }

  Widget _status(SyncService sync) {
    final app = context.read<AppState>();
    return FutureBuilder(
      future: app.store.attentionOps(),
      builder: (_, snap) => ListView(padding: const EdgeInsets.all(16), children: [
        ListTile(title: const Text('Status'), subtitle: Text(sync.state.name), trailing: FilledButton(onPressed: sync.run, child: const Text('Sync now'))),
        ListTile(title: const Text('Waiting to upload'), trailing: Text('${(sync.counts['pending'] ?? 0) + (sync.counts['failed'] ?? 0)}')),
        if (sync.lastSyncAt != null) ListTile(title: const Text('Last sync'), subtitle: Text('${sync.lastSyncAt}')),
        if (sync.lastError != null) ListTile(title: const Text('Last error'), subtitle: Text(sync.lastError!)),
        if (sync.license != null) ListTile(title: const Text('License'), subtitle: Text([sync.license!.mode.name, ...sync.license!.reasons].join(' · '))),
        if ((snap.data ?? const []).isNotEmpty) ...[
          const SectionTitle('Needs attention'),
          const Text('The server refused these. They stay on this device until fixed and retried.', style: TextStyle(fontSize: 14)),
          for (final op in snap.data!)
            ListTile(
              title: Text('${op['entity']} ${op['entity_id']}'),
              subtitle: Text('${op['last_error']}'),
              trailing: TextButton(
                onPressed: () async {
                  await app.store.retryOp(op['idempotency_key'] as String);
                  await sync.run();
                  setState(() {});
                },
                child: const Text('Retry'),
              ),
            ),
        ],
        const SizedBox(height: 24),
        if (app.can('business.manage'))
          OutlinedButton(
            onPressed: () async {
              if (await confirm(context, 'Disconnect from cloud?', 'This tablet keeps working on its own. Anything not yet uploaded stays here and uploads if you reconnect.')) await sync.disconnect();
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
        const Text('Data on this tablet is lost if the tablet is lost, broken or reset, unless it is backed up or synced to the cloud. Save a backup to Google Drive, email or another phone at least once a day.'),
        const SizedBox(height: 12),
        ListTile(title: const Text('Last backup'), subtitle: Text(snap.data ?? 'Never')),
        FilledButton.icon(onPressed: () => _backup(context), icon: const Icon(Icons.backup_outlined), label: const Text('Back up and share')),
        const SizedBox(height: 12),
        OutlinedButton.icon(onPressed: () => _restore(context), icon: const Icon(Icons.restore), label: const Text('Restore from a backup file')),
      ]),
    );
  }
}
