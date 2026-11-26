// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../data/models.dart';
import '../../sync/api_client.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// Screens for salons, clinics, pharmacies and hotels. Bookings, batches and
/// rooms are shared between devices, so these screens read and write the
/// cloud directly. Selling still works offline; when these screens hand a
/// service or folio to the sell screen, the follow-up (appointment done, guest
/// checked out) is queued and syncs after the sale.

String _today([int add = 0]) => DateTime.now().toUtc().add(const Duration(hours: 8)).add(Duration(days: add)).toIso8601String().substring(0, 10);

String _time(String iso) {
  final t = DateTime.parse(iso).toUtc().add(const Duration(hours: 8));
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '$h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'AM' : 'PM'}';
}

/// Loads cloud data and shows a skeleton, an offline message, or the content.
class CloudView<T> extends StatefulWidget {
  const CloudView({super.key, required this.load, required this.builder});
  final Future<T> Function(ApiClient api, String branchId) load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;
  @override
  State<CloudView<T>> createState() => CloudViewState<T>();
}

class CloudViewState<T> extends State<CloudView<T>> {
  T? data;
  String? error;
  bool offline = false;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  Future<void> _reload() async {
    final app = context.read<AppState>();
    final branch = await app.store.getSetting('branch_id');
    if (branch == null || !await app.sync.connected) {
      if (mounted) setState(() => offline = true);
      return;
    }
    try {
      final d = await widget.load(app.sync.api, branch);
      if (mounted) {
        setState(() {
          data = d;
          error = null;
          offline = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } catch (_) {
      if (mounted) setState(() => error = 'No internet connection. This screen needs AsensoPro cloud.');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (offline) {
      return const EmptyState(icon: Icons.cloud_off_outlined, title: 'Connect this device first', body: 'Bookings, batches and rooms are shared by every device, so this screen needs the device to be connected. Connect it in Settings, Online. Selling keeps working without internet.');
    }
    if (error != null && data == null) {
      return EmptyState(icon: Icons.wifi_off, title: 'Could not load', body: error, action: OutlinedButton.icon(onPressed: _reload, icon: const Icon(Icons.refresh), label: const Text('Try again')));
    }
    final d = data;
    if (d == null) {
      return ListView(padding: const EdgeInsets.all(16), children: [
        const Skeleton(height: 28, width: 200),
        const SizedBox(height: 16),
        for (var i = 0; i < 4; i++) const Padding(padding: EdgeInsets.only(bottom: 12), child: Skeleton(height: 84, radius: 18)),
      ]);
    }
    return RefreshIndicator(onRefresh: _reload, child: widget.builder(context, d, _reload));
  }
}

Future<void> runCloud(BuildContext context, Future<void> Function() f, String done) async {
  try {
    await f();
    if (context.mounted) toast(context, done);
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
  } catch (_) {
    if (context.mounted) toast(context, 'No internet connection', error: true);
  }
}

// Appointments ------------------------------------------------------------------

class AppointmentsScreen extends StatefulWidget {
  const AppointmentsScreen({super.key, required this.goToSell});
  final VoidCallback goToSell;
  @override
  State<AppointmentsScreen> createState() => _AppointmentsScreenState();
}

class _AppointmentsScreenState extends State<AppointmentsScreen> {
  String day = _today();
  int version = 0;

  static const _status = {
    'booked': ('Booked', brandNavy, softNavy),
    'confirmed': ('Confirmed', brandNavy, softNavy),
    'arrived': ('Arrived', Color(0xFFB54708), softOrange),
    'in_service': ('In service', Color(0xFFB54708), softOrange),
    'done': ('Done', Color(0xFF1E7B48), Color(0xFFE3F1E8)),
    'cancelled': ('Cancelled', muted, Color(0xFFEFF1F5)),
    'no_show': ('No-show', Color(0xFFB42318), Color(0xFFFDE4E1)),
  };

  Future<void> _book(String branchId, List<Map<String, dynamic>> staff) async {
    final app = context.read<AppState>();
    final services = (await app.store.products()).where((p) => p.isService).toList();
    if (!mounted) return;
    if (services.isEmpty) return toast(context, 'Add a service first: Products, then turn on Service.', error: true);
    Product service = services.first;
    String? staffId = staff.isEmpty ? null : staff.first['id'] as String;
    final name = TextEditingController();
    final phone = TextEditingController();
    var when = TimeOfDay.now();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(c).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('New booking, $day', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
            const SizedBox(height: 14),
            DropdownButtonFormField<Product>(value: service, decoration: const InputDecoration(labelText: 'Service'), items: [for (final s in services) DropdownMenuItem(value: s, child: Text('${s.name}, ${formatPHP(s.sellingPrice)}'))], onChanged: (v) => set(() => service = v!)),
            const SizedBox(height: 12),
            if (staff.isNotEmpty) DropdownButtonFormField<String>(value: staffId, decoration: const InputDecoration(labelText: 'Staff'), items: [for (final s in staff) DropdownMenuItem(value: s['id'] as String, child: Text(s['full_name'] as String))], onChanged: (v) => set(() => staffId = v)),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              icon: const Icon(Icons.schedule),
              label: Text('Time: ${when.format(c)}'),
              onPressed: () async {
                final t = await showTimePicker(context: c, initialTime: when);
                if (t != null) set(() => when = t);
              },
            ),
            const SizedBox(height: 12),
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Customer name')),
            const SizedBox(height: 12),
            TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number (optional)')),
            const SizedBox(height: 16),
            SizedBox(height: 54, child: FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Book'))),
          ]),
        ),
      ),
    );
    if (ok != true || name.text.trim().isEmpty || !mounted) return;
    final d = DateTime.parse(day);
    // Manila is UTC+8 with no daylight saving.
    final startUtc = DateTime.utc(d.year, d.month, d.day, when.hour, when.minute).subtract(const Duration(hours: 8));
    await runCloud(context, () async {
      await app.sync.api.call('POST', '/api/v1/appointments', body: {'branchId': branchId, 'serviceId': service.id, if (staffId != null) 'staffId': staffId, 'startAt': startUtc.toIso8601String(), 'customerName': name.text.trim(), if (phone.text.trim().isNotEmpty) 'customerPhone': phone.text.trim()});
      setState(() => version++);
    }, 'Booked');
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    return CloudView<({List<Map<String, dynamic>> appts, List<Map<String, dynamic>> staff, String branchId})>(
      key: ValueKey('$day-$version'),
      load: (api, branch) async {
        final a = (await api.call('GET', '/api/v1/appointments?branchId=$branch&date=$day') as List).cast<Map<String, dynamic>>();
        final s = (await api.call('GET', '/api/v1/staff/directory?branchId=$branch') as List).cast<Map<String, dynamic>>();
        return (appts: a, staff: s, branchId: branch);
      },
      builder: (context, d, reload) {
        Future<void> setStatus(Map<String, dynamic> a, String status) async {
          await runCloud(context, () async {
            await app.sync.api.call('PATCH', '/api/v1/appointments/${a['id']}', body: {'status': status});
            await reload();
          }, 'Updated');
        }

        Future<void> charge(Map<String, dynamic> a) async {
          final local = (await app.store.products()).where((p) => p.id == a['service_id']).firstOrNull;
          final service = local ?? Product(id: a['service_id'] as String, name: a['service_name'] as String, sellingPrice: (a['service_price'] as num).toInt(), trackStock: false, isService: true);
          app.startAppointment(a['id'] as String, service);
          widget.goToSell();
        }

        final active = d.appts.where((a) => a['status'] != 'cancelled').length;
        return Scaffold(
          floatingActionButton: FloatingActionButton.extended(backgroundColor: brandNavy, foregroundColor: Colors.white, onPressed: () => _book(d.branchId, d.staff), icon: const Icon(Icons.add), label: const Text('Book')),
          body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
            ScreenHeader('Appointments', subtitle: '$active booking(s) on $day'),
            SizedBox(
              height: 44,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
                for (var i = -1; i < 7; i++)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(label: Text(i == 0 ? 'Today' : i == 1 ? 'Tomorrow' : i == -1 ? 'Yesterday' : _today(i).substring(5)), selected: day == _today(i), onSelected: (_) => setState(() => day = _today(i))),
                  ),
              ]),
            ),
            const SizedBox(height: 8),
            if (d.appts.isEmpty) const SizedBox(height: 320, child: EmptyState(icon: Icons.event_available, title: 'No bookings this day', body: 'Tap Book to add one. The system will not let two bookings overlap for the same staff member.')),
            for (final a in d.appts)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                child: Panel(
                  padding: const EdgeInsets.all(14),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    SizedBox(width: 78, child: Text(_time(a['start_at'] as String), style: numStyle(16, weight: FontWeight.w800))),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${a['customer_name']}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy, fontSize: 16)),
                        Text('${a['service_name']}${a['staff_name'] != null ? ' with ${a['staff_name']}' : ''}', style: const TextStyle(color: slate)),
                        const SizedBox(height: 6),
                        Builder(builder: (_) {
                          final st = _status[a['status']] ?? ('${a['status']}', brandNavy, softNavy);
                          return Pill(st.$1, color: st.$2, background: st.$3);
                        }),
                      ]),
                    ),
                    if (a['status'] != 'done' && a['status'] != 'cancelled' && a['status'] != 'no_show')
                      Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                        FilledButton(onPressed: () => charge(a), child: const Text('Charge')),
                        PopupMenuButton<String>(
                          tooltip: 'More',
                          onSelected: (s) => setStatus(a, s),
                          itemBuilder: (_) => const [
                            PopupMenuItem(value: 'arrived', child: Text('Customer arrived')),
                            PopupMenuItem(value: 'in_service', child: Text('In service')),
                            PopupMenuItem(value: 'no_show', child: Text('No-show')),
                            PopupMenuItem(value: 'cancelled', child: Text('Cancel booking')),
                          ],
                        ),
                      ]),
                  ]),
                ),
              ),
          ]),
        );
      },
    );
  }
}

// Batches and expiry --------------------------------------------------------------

class BatchesScreen extends StatefulWidget {
  const BatchesScreen({super.key});
  @override
  State<BatchesScreen> createState() => _BatchesScreenState();
}

class _BatchesScreenState extends State<BatchesScreen> {
  int? within = 60;
  int version = 0;

  Future<void> _receive(String branchId) async {
    final app = context.read<AppState>();
    final products = (await app.store.products()).where((p) => p.trackStock && !p.isService).toList();
    if (!mounted || products.isEmpty) return;
    Product product = products.first;
    final batchNo = TextEditingController();
    final qty = TextEditingController();
    DateTime? expiry;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(c).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Receive a batch', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
            const SizedBox(height: 14),
            DropdownButtonFormField<Product>(value: product, isExpanded: true, decoration: const InputDecoration(labelText: 'Product'), items: [for (final p in products) DropdownMenuItem(value: p, child: Text(p.name, overflow: TextOverflow.ellipsis))], onChanged: (v) => set(() => product = v!)),
            const SizedBox(height: 12),
            TextField(controller: batchNo, decoration: const InputDecoration(labelText: 'Batch or lot number')),
            const SizedBox(height: 12),
            TextField(controller: qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'Quantity (${product.unit})')),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              icon: const Icon(Icons.event),
              label: Text(expiry == null ? 'Expiry date' : 'Expires ${expiry!.toIso8601String().substring(0, 10)}'),
              onPressed: () async {
                final d = await showDatePicker(context: c, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 3650)), initialDate: DateTime.now().add(const Duration(days: 365)));
                if (d != null) set(() => expiry = d);
              },
            ),
            const SizedBox(height: 16),
            SizedBox(height: 54, child: FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add to stock'))),
          ]),
        ),
      ),
    );
    final q = double.tryParse(qty.text);
    if (ok != true || !mounted) return;
    if (batchNo.text.trim().isEmpty || q == null || q <= 0 || expiry == null) return toast(context, 'Enter the batch number, quantity and expiry date', error: true);
    await runCloud(context, () async {
      await app.sync.api.call('POST', '/api/v1/inventory/batches', body: {'branchId': branchId, 'productId': product.id, 'batchNo': batchNo.text.trim(), 'expiryDate': expiry!.toIso8601String().substring(0, 10), 'quantity': q});
      setState(() => version++);
    }, 'Batch added to stock');
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    return CloudView<({List<Map<String, dynamic>> rows, String branchId})>(
      key: ValueKey('$within-$version'),
      load: (api, branch) async => (rows: (await api.call('GET', '/api/v1/inventory/batches?branchId=$branch&withStock=1${within == null ? '' : '&expiringWithinDays=$within'}') as List).cast<Map<String, dynamic>>(), branchId: branch),
      builder: (context, d, reload) {
        return Scaffold(
          floatingActionButton: app.can('inventory.adjust') ? FloatingActionButton.extended(backgroundColor: brandNavy, foregroundColor: Colors.white, onPressed: () => _receive(d.branchId), icon: const Icon(Icons.add), label: const Text('Batch')) : null,
          body: ListView(padding: const EdgeInsets.only(bottom: 96), children: [
            const ScreenHeader('Batches and expiry', subtitle: 'Sales take from the batch that expires first. Expired batches are never sold.'),
            SizedBox(
              height: 44,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
                for (final (label, v) in [('Expiring in 30 days', 30), ('In 60 days', 60), ('In 90 days', 90), ('All with stock', null)])
                  Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(label), selected: within == v, onSelected: (_) => setState(() => within = v))),
              ]),
            ),
            const SizedBox(height: 8),
            if (d.rows.isEmpty) const SizedBox(height: 320, child: EmptyState(icon: Icons.verified_outlined, title: 'Nothing expiring', body: 'No batch with stock expires in this period.')),
            for (final b in d.rows)
              Builder(builder: (_) {
                final exp = DateTime.parse(b['expiry_date'] as String);
                final days = exp.difference(DateTime.now()).inDays;
                final (fg, bg) = days < 0 ? (const Color(0xFFB42318), const Color(0xFFFDE4E1)) : days <= 30 ? (const Color(0xFFB54708), softOrange) : (brandNavy, softNavy);
                return Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                  child: Panel(
                    padding: const EdgeInsets.all(14),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${b['product_name']}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy, fontSize: 16)),
                          Text('Batch ${b['batch_no']}', style: const TextStyle(color: slate)),
                          const SizedBox(height: 6),
                          Pill(days < 0 ? 'Expired ${-days} day(s) ago' : 'Expires ${b['expiry_date']} (${days}d)', color: fg, background: bg),
                        ]),
                      ),
                      Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                        Text((b['remaining'] as num).toStringAsFixed((b['remaining'] as num) == (b['remaining'] as num).roundToDouble() ? 0 : 2), style: numStyle(22, weight: FontWeight.w800)),
                        Text('${b['unit'] ?? ''} left', style: const TextStyle(color: muted, fontSize: 12)),
                        if (app.can('inventory.adjust') && days <= 30)
                          TextButton(
                            onPressed: () async {
                              if (!await confirm(context, 'Dispose this batch?', 'All ${b['remaining']} left in batch ${b['batch_no']} will be written off as expired.', action: 'Dispose')) return;
                              if (!context.mounted) return;
                              await runCloud(context, () async {
                                await app.sync.api.call('POST', '/api/v1/inventory/batches/${b['id']}/dispose', body: {'type': 'expired'});
                                await reload();
                              }, 'Batch disposed');
                            },
                            child: const Text('Dispose'),
                          ),
                      ]),
                    ]),
                  ),
                );
              }),
          ]),
        );
      },
    );
  }
}

// Rooms ---------------------------------------------------------------------------

class RoomsScreen extends StatefulWidget {
  const RoomsScreen({super.key, required this.goToSell});
  final VoidCallback goToSell;
  @override
  State<RoomsScreen> createState() => _RoomsScreenState();
}

class _RoomsScreenState extends State<RoomsScreen> {
  int version = 0;

  Future<void> _checkIn(Map<String, dynamic> room) async {
    final app = context.read<AppState>();
    final name = TextEditingController();
    final phone = TextEditingController();
    var nights = 1;
    var guests = 1;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(c).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Check in, room ${room['number']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
            Text('${room['room_type']}, ${formatPHP((room['rate'] as num).toInt())} a night', style: const TextStyle(color: slate)),
            const SizedBox(height: 14),
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Guest name')),
            const SizedBox(height: 12),
            TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number (optional)')),
            const SizedBox(height: 12),
            Row(children: [
              const Expanded(child: Text('Nights')),
              QtyStepper(value: '$nights', onMinus: nights > 1 ? () => set(() => nights--) : null, onPlus: () => set(() => nights++)),
            ]),
            const SizedBox(height: 10),
            Row(children: [
              const Expanded(child: Text('Guests')),
              QtyStepper(value: '$guests', onMinus: guests > 1 ? () => set(() => guests--) : null, onPlus: () => set(() => guests++)),
            ]),
            const SizedBox(height: 16),
            SizedBox(height: 54, child: FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Check in'))),
          ]),
        ),
      ),
    );
    if (ok != true || name.text.trim().isEmpty || !mounted) return;
    // Check-out is at noon Manila time (04:00 UTC) on the last day.
    final out = DateTime.now().toUtc().add(const Duration(hours: 8));
    final outDay = DateTime.utc(out.year, out.month, out.day + nights, 4);
    await runCloud(context, () async {
      await app.sync.api.call('POST', '/api/v1/stays', body: {'roomId': room['id'], 'guestName': name.text.trim(), if (phone.text.trim().isNotEmpty) 'guestPhone': phone.text.trim(), 'guests': guests, 'expectedCheckOut': outDay.toIso8601String()});
      setState(() => version++);
    }, 'Checked in');
  }

  Future<void> _addCharge(Map<String, dynamic> room) async {
    final app = context.read<AppState>();
    final items = (await app.store.products()).where((p) => !p.isIngredient && !(p.sku ?? '').startsWith('ROOM-')).toList();
    if (!mounted || items.isEmpty) return;
    final pick = await showModalBottomSheet<Product>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (c) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        builder: (_, scroll) => ListView(controller: scroll, padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), children: [
          Text('Add to room ${room['number']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          const SizedBox(height: 8),
          for (final p in items) ListTile(title: Text(p.name), trailing: Text(formatPHP(p.sellingPrice), style: numStyle(15)), onTap: () => Navigator.pop(c, p)),
        ]),
      ),
    );
    if (pick == null || !mounted) return;
    await runCloud(context, () async {
      await app.sync.api.call('POST', '/api/v1/stays/${room['stay_id']}/charges', body: {'productId': pick.id, 'quantity': 1});
      setState(() => version++);
    }, '${pick.name} added to the folio');
  }

  Future<void> _checkout(Map<String, dynamic> room) async {
    final app = context.read<AppState>();
    await runCloud(context, () async {
      final folio = await app.sync.api.call('GET', '/api/v1/stays/${room['stay_id']}/folio') as Map<String, dynamic>;
      app.startFolio(room['stay_id'] as String, (folio['lines'] as List).cast<Map<String, dynamic>>());
      widget.goToSell();
    }, 'Folio is in the cart. Charge it to check the guest out.');
  }

  Future<void> _setStatus(Map<String, dynamic> room, String status) async {
    final app = context.read<AppState>();
    await runCloud(context, () async {
      await app.sync.api.call('PATCH', '/api/v1/rooms/${room['id']}', body: {'status': status});
      setState(() => version++);
    }, 'Room updated');
  }

  @override
  Widget build(BuildContext context) {
    return CloudView<List<Map<String, dynamic>>>(
      key: ValueKey(version),
      load: (api, branch) async => (await api.call('GET', '/api/v1/rooms/board?branchId=$branch') as List).cast<Map<String, dynamic>>(),
      builder: (context, rooms, reload) {
        final inHouse = rooms.where((r) => r['stay_id'] != null).length;
        return ListView(padding: const EdgeInsets.only(bottom: 24), children: [
          ScreenHeader('Rooms', subtitle: '$inHouse of ${rooms.length} occupied'),
          if (rooms.isEmpty) const SizedBox(height: 320, child: EmptyState(icon: Icons.bed_outlined, title: 'No rooms yet', body: 'Add rooms and rates in the web dashboard under Rooms.')),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: LayoutBuilder(builder: (_, c) {
              final cols = (c.maxWidth / 260).floor().clamp(1, 5);
              final w = (c.maxWidth - (cols - 1) * 12) / cols;
              return Wrap(spacing: 12, runSpacing: 12, children: [
                for (final r in rooms)
                  SizedBox(
                    width: w,
                    child: Builder(builder: (_) {
                      final occupied = r['stay_id'] != null;
                      final cleaning = r['status'] == 'cleaning' || r['status'] == 'maintenance';
                      final (label, fg, bg) = occupied ? ('Occupied', const Color(0xFFB54708), softOrange) : cleaning ? (r['status'] == 'cleaning' ? 'Cleaning' : 'Maintenance', muted, const Color(0xFFEFF1F5)) : ('Available', const Color(0xFF1E7B48), const Color(0xFFE3F1E8));
                      return Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(color: occupied ? const Color(0xFFFFF7F2) : Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: occupied ? brandOrange : brandLine, width: occupied ? 1.5 : 1)),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            Text('${r['number']}', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: brandNavy)),
                            const Spacer(),
                            Pill(label, color: fg, background: bg),
                          ]),
                          Text('${r['room_type']}, ${formatPHP((r['rate'] as num).toInt())}/night', style: const TextStyle(color: slate)),
                          if (occupied) ...[
                            const DashedRule(padding: EdgeInsets.symmetric(vertical: 8)),
                            Text('${r['guest_name']}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
                            Text('Out ${(r['expected_check_out'] as String).substring(0, 10)}, ${r['guests']} guest(s)', style: const TextStyle(color: muted, fontSize: 13)),
                          ],
                          const SizedBox(height: 10),
                          Wrap(spacing: 8, runSpacing: 8, children: [
                            if (occupied) ...[
                              FilledButton(onPressed: () => _checkout(r), child: const Text('Check out')),
                              OutlinedButton(onPressed: () => _addCharge(r), child: const Text('Add charge')),
                            ] else if (cleaning)
                              OutlinedButton(onPressed: () => _setStatus(r, 'available'), child: const Text('Mark ready'))
                            else ...[
                              FilledButton(onPressed: () => _checkIn(r), child: const Text('Check in')),
                              OutlinedButton(onPressed: () => _setStatus(r, 'cleaning'), child: const Text('Cleaning')),
                            ],
                          ]),
                        ]),
                      );
                    }),
                  ),
              ]);
            }),
          ),
        ]);
      },
    );
  }
}
