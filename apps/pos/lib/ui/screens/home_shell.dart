// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/i18n.dart';
import '../../sync/update_check.dart';
import '../../version.dart';
import '../../app_state.dart';
import '../../core/industries.dart';
import '../../core/rules.dart';
import '../../sync/sync_service.dart';
import 'cloud_screens.dart';
import 'jobs_screen.dart';
import 'members_screen.dart';
import 'quotes_screen.dart';
import 'palista_screen.dart';
import 'menu_orders_screen.dart';
import 'events_screen.dart';
import 'deposits_screen.dart';
import 'my_work_screen.dart';
import 'history_screen.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/connect_panel.dart';
import '../widgets/help.dart';
import 'inventory_screen.dart';
import 'kitchen_screen.dart';
import 'tables_screen.dart';
import 'pos_screen.dart';
import 'prices_screen.dart';
import 'products_screen.dart';
import 'reports_screen.dart';
import 'settings_screen.dart';
import 'shift_screen.dart';

class _Dest {
  final String id;
  final String label;
  final IconData icon;
  final String? permission;
  final Widget Function(VoidCallback goToSell) build;
  /// Shown only when the business has one of these modules.
  final List<String>? modules;
  const _Dest(this.id, this.label, this.icon, this.permission, this.build, [this.modules]);
}

final _all = <_Dest>[
  _Dest('tables', 'Tables', Icons.table_restaurant, 'tables.serve', (_) => const TablesScreen(), ['tables']),
  _Dest('sell', 'Sell', Icons.point_of_sale, 'pos.sell', (_) => const PosScreen()),
  _Dest('menu_orders', 'Menu orders', Icons.qr_code_2, 'pos.sell', (sell) => MenuOrdersScreen(goToSell: sell), ['digital_menu']),
  _Dest('orders', 'Orders', Icons.soup_kitchen_outlined, 'kitchen.view', (_) => const KitchenScreen(), ['kitchen_tickets', 'order_queue', 'tables']),
  _Dest('bookings', 'Bookings', Icons.event_note_outlined, 'appointments.manage', (sell) => AppointmentsScreen(goToSell: sell), ['appointments']),
  _Dest('jobs', 'Job orders', Icons.local_laundry_service_outlined, 'pos.sell', (sell) => JobsScreen(goToSell: sell), ['job_orders']),
  _Dest('palista', 'Palista', Icons.menu_book_outlined, 'customers.manage', (_) => const PalistaScreen(), ['credit']),
  _Dest('quotes', 'Quotes', Icons.request_quote_outlined, 'pos.sell', (sell) => QuotesScreen(goToSell: sell), ['quotations']),
  _Dest('events', 'Events', Icons.celebration_outlined, 'pos.sell', (sell) => EventsScreen(goToSell: sell), ['event_bookings']),
  _Dest('members', 'Members', Icons.card_membership_outlined, 'pos.sell', (sell) => MembersScreen(goToSell: sell), ['memberships']),
  _Dest('deposits', 'Deposits', Icons.water_drop_outlined, 'pos.sell', (_) => const DepositsScreen(), ['container_deposits']),
  _Dest('rooms', 'Rooms', Icons.bed_outlined, 'stays.manage', (sell) => RoomsScreen(goToSell: sell), ['rooms']),
  _Dest('sales', 'Sales', Icons.receipt_long, null, (_) => const HistoryScreen()),
  _Dest('shift', 'Shift', Icons.payments_outlined, 'shifts.operate', (_) => const ShiftScreen()),
  _Dest('prices', "Today's prices", Icons.sell_outlined, 'products.manage', (_) => const PricesScreen(), ['daily_prices']),
  _Dest('products', 'Products', Icons.inventory_2_outlined, 'products.manage', (_) => const ProductsScreen()),
  _Dest('stock', 'Stock', Icons.warehouse_outlined, 'inventory.adjust', (_) => const InventoryScreen()),
  _Dest('expiry', 'Expiry', Icons.event_busy_outlined, 'inventory.view', (_) => const BatchesScreen(), ['batches', 'expiry']),
  _Dest('reports', 'Reports', Icons.bar_chart, 'readings.x', (_) => const ReportsScreen()),
  // Every staff member's own time, schedule, leave and pay.
  _Dest('my_work', 'My work', Icons.badge_outlined, null, (_) => const MyWorkScreen()),
  _Dest('settings', 'Settings', Icons.settings_outlined, 'settings.manage', (_) => const SettingsScreen()),
];

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int index = 0;
  UpdateInfo? update;

  @override
  void initState() {
    super.initState();
    // Only owners and managers decide when to install; cashiers are not interrupted.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      // A short guide the first time each person signs in on this device.
      await showTourOnce(context);
      if (!mounted) return;
      final app = context.read<AppState>();
      if (!app.can('settings.manage')) return;
      final u = await checkForUpdate(app.store);
      if (u != null && !await isDismissed(app.store, u.version) && mounted) setState(() => update = u);
    });
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final sync = context.watch<SyncService>();
    final biz = app.business!;
    final freelance = isFreelanceIndustry(biz.industry);
    final layout = biz.tabletLayout;
    bool inLayout(_Dest d) => layout.contains(d.id) || layout.contains(d.label.toLowerCase());

    var dests = _all.where((d) {
      if (d.permission != null && !app.can(d.permission!)) return false;
      if (d.modules != null && !d.modules!.any(biz.has)) return false;
      if (freelance && !inLayout(d) && (d.id == 'shift' || d.id == 'stock' || d.id == 'expiry' || d.id == 'my_work')) return false;
      return true;
    }).toList();

    // Tab order and hidden tabs come from the Business Builder. Sell and Settings always stay.
    if (layout.isNotEmpty) {
      dests = dests.where((d) => inLayout(d) || d.id == 'sell' || (!freelance && d.id == 'my_work') || d.id == 'settings').toList()
        ..sort((a, b) {
          int pos(_Dest d) {
            final idx = layout.indexOf(d.id);
            if (idx >= 0) return idx;
            final legacy = layout.indexOf(d.label.toLowerCase());
            return legacy >= 0 ? legacy : 999;
          }
          return pos(a).compareTo(pos(b));
        });
    }
    if (index >= dests.length) index = 0;
    String tabLabel(_Dest d) => tr(industryTabLabel(biz.industry, biz.businessType, d.id, d.label));
    final size = MediaQuery.sizeOf(context);
    final wide = size.width >= 840;

    // Which tabs sit in the menu and which go under More. Nothing is removed:
    // every tab this person's role, access and business allow stays one tap away.
    // On phones (with no tab order set in the Business Builder) selling comes first.
    var order = [...dests];
    if (!wide && layout.isEmpty) {
      int rank(_Dest d) => switch (d.id) { 'sell' || 'tables' => 0, 'sales' => 1, 'shift' => 2, _ => 3 };
      order = [for (var r = 0; r <= 3; r++) ...order.where((d) => rank(d) == r)];
    }
    // As many as the screen holds: 4 on phones; on wide screens, by the window's height.
    final fits = wide ? ((size.height - kToolbarHeight - 76) / 64).floor().clamp(4, 20) : 5;
    const later = {'stock', 'expiry', 'reports', 'my_work', 'settings'};
    var primary = order;
    var more = <_Dest>[];
    if (order.length > fits) {
      final first = order.where((d) => !later.contains(d.id)).take(fits - 1).toSet();
      primary = order.where(first.contains).toList();
      more = [...order.where((d) => !first.contains(d) && d.id != 'settings'), ...order.where((d) => d.id == 'settings' && !first.contains(d))];
    }
    final current = dests[index];
    final selectedSlot = primary.contains(current) ? primary.indexOf(current) : primary.length;
    final moreLabel = more.contains(current) ? tabLabel(current) : (app.language == 'fil' ? 'Iba pa' : 'More');
    Future<void> pickSlot(int i) async {
      if (i < primary.length) return setState(() => index = dests.indexOf(primary[i]));
      final pick = await _openMore(context, more, tabLabel, current, wide);
      if (pick != null && mounted) setState(() => index = dests.indexOf(pick));
    }
    final lic = sync.license;

    final body = Column(children: [
      if (update != null)
        MaterialBanner(
          leading: const Icon(Icons.system_update_alt, color: brandNavy),
          content: Text('AsensoPro ${update!.version} is available (you have $appVersion). Your data stays on this device when you update.'),
          actions: [
            TextButton(
              onPressed: () async {
                final u = update!;
                await dismissUpdate(app.store, u.version);
                setState(() => update = null);
              },
              child: const Text('Later'),
            ),
            FilledButton(onPressed: () => launchUrl(Uri.parse(update!.downloadUrl), mode: LaunchMode.externalApplication), child: const Text('Download')),
          ],
        ),
      if (lic != null && lic.mode != LicenseMode.full)
        MaterialBanner(
          backgroundColor: lic.mode == LicenseMode.restricted ? Theme.of(context).colorScheme.errorContainer : null,
          content: Text(lic.mode == LicenseMode.restricted ? 'Selling is paused: ${lic.reasons.join('; ')}. Your records are safe and still sync.' : lic.reasons.join('; ')),
          actions: [TextButton(onPressed: sync.run, child: const Text('Connect now'))],
        ),
      Expanded(child: AnimatedSwitcher(duration: MediaQuery.of(context).disableAnimations ? Duration.zero : const Duration(milliseconds: 220), switchInCurve: Curves.easeOutCubic, transitionBuilder: (child, a) => FadeTransition(opacity: a, child: SlideTransition(position: Tween(begin: const Offset(0, 0.015), end: Offset.zero).animate(a), child: child)), child: KeyedSubtree(key: ValueKey(dests[index].id), child: dests[index].build(() => setState(() => index = dests.indexWhere((d) => d.id == 'sell')))))),
    ]);

    return Scaffold(
      appBar: AppBar(
        leading: wide ? null : Padding(padding: const EdgeInsets.all(10), child: BusinessLogo(brand: biz.brand, size: 36)),
        title: Text(biz.displayName),
        actions: [
          _SyncChip(sync: sync, compact: MediaQuery.sizeOf(context).width < 600),
          IconButton(tooltip: app.language == 'fil' ? 'Tulong' : 'Help', icon: const Icon(Icons.help_outline_rounded), onPressed: () => showHelp(context)),
          const SizedBox(width: 4),
          Tooltip(
            message: app.staff!.fullName,
            child: CircleAvatar(radius: 17, backgroundColor: brandOrange, child: Text(app.staff!.fullName.trim().split(RegExp(r'\s+')).take(2).map((w) => w[0].toUpperCase()).join(), style: const TextStyle(color: brandNavy, fontWeight: FontWeight.w800, fontSize: 13))),
          ),
          // Log out of this person only; the device stays connected for the next PIN.
          if (wide)
            TextButton.icon(onPressed: app.signOut, icon: const Icon(Icons.logout_rounded), label: const Text('Log out'))
          else
            IconButton(tooltip: 'Log out', icon: const Icon(Icons.logout_rounded), onPressed: app.signOut),
          const SizedBox(width: 4),
        ],
      ),
      body: wide
          ? Row(children: [
              // Scrolls when the window is short, so no tab is ever cut off.
              LayoutBuilder(
                builder: (context, c) => SingleChildScrollView(
                  child: ConstrainedBox(
                    constraints: BoxConstraints(minHeight: c.maxHeight),
                    child: IntrinsicHeight(
                      child: NavigationRail(
                        leading: Padding(padding: const EdgeInsets.only(top: 8, bottom: 12), child: BusinessLogo(brand: biz.brand, size: 44)),
                        selectedIndex: selectedSlot,
                        labelType: NavigationRailLabelType.all,
                        onDestinationSelected: pickSlot,
                        destinations: [
                          for (final d in primary) NavigationRailDestination(icon: Icon(d.icon), label: Text(tabLabel(d))),
                          if (more.isNotEmpty) NavigationRailDestination(icon: const Icon(Icons.apps_rounded), label: Text(moreLabel)),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              Expanded(child: body),
            ])
          : body,
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: selectedSlot,
              onDestinationSelected: pickSlot,
              destinations: [
                for (final d in primary) NavigationDestination(icon: Icon(d.icon), label: tabLabel(d)),
                if (more.isNotEmpty) NavigationDestination(icon: const Icon(Icons.apps_rounded), label: moreLabel),
              ],
            ),
    );
  }

  /// Every tab that did not fit, as a sheet on phones and a dialog on wide screens.
  Future<_Dest?> _openMore(BuildContext context, List<_Dest> more, String Function(_Dest) label, _Dest current, bool wide) {
    Widget tile(BuildContext c, _Dest d) => ListTile(
          leading: Icon(d.icon),
          title: Text(label(d), style: TextStyle(fontWeight: d == current ? FontWeight.w700 : FontWeight.w500)),
          selected: d == current,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          onTap: () => Navigator.pop(c, d),
        );
    if (!wide) {
      return showModalBottomSheet<_Dest>(
        context: context,
        builder: (c) => SafeArea(child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(12, 0, 12, 12), children: [for (final d in more) tile(c, d)])),
      );
    }
    return showDialog<_Dest>(
      context: context,
      builder: (c) => Dialog(
        alignment: Alignment.centerLeft,
        insetPadding: const EdgeInsets.only(left: 92, top: 24, bottom: 24, right: 24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 320),
          child: ListView(shrinkWrap: true, padding: const EdgeInsets.all(12), children: [for (final d in more) tile(c, d)]),
        ),
      ),
    );
  }
}

class _SyncChip extends StatelessWidget {
  const _SyncChip({required this.sync, this.compact = false});
  final SyncService sync;

  /// Phones: just the colored dot and icon, so the business name has room. The words show on long-press.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final pending = (sync.counts['pending'] ?? 0) + (sync.counts['failed'] ?? 0) + (sync.counts['syncing'] ?? 0);
    final (label, icon) = !sync.online && sync.state != SyncState.standalone
        ? (pending == 0 ? 'Offline' : 'Offline · $pending saved here', Icons.wifi_off_rounded)
        : switch (sync.state) {
      SyncState.standalone => ('Not connected', Icons.cloud_off_outlined),
      SyncState.synced => ('Synced', Icons.cloud_done_outlined),
      SyncState.pending => ('Pending $pending', Icons.cloud_upload_outlined),
      SyncState.syncing => ('Syncing', Icons.sync),
      SyncState.failed => ('Retrying $pending', Icons.cloud_off_outlined),
      SyncState.attention => ('Needs attention', Icons.error_outline),
    };
    final dot = !sync.online && sync.state != SyncState.standalone ? const Color(0xFFB54708) : switch (sync.state) {
      SyncState.synced => const Color(0xFF1E7B48),
      SyncState.standalone => muted,
      SyncState.attention || SyncState.failed => const Color(0xFFD92D20),
      _ => brandOrange,
    };
    return Tooltip(
      message: label,
      child: Material(
      color: Colors.white,
      shape: const StadiumBorder(side: BorderSide(color: brandLine)),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: sync.state != SyncState.standalone
            ? sync.run
            : () {
                final app = context.read<AppState>();
                if (!app.can('business.manage')) {
                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Sales are saved on this device. Ask the owner to connect it so they back up and show on the website.')));
                  return;
                }
                showDialog<void>(
                  context: context,
                  builder: (c) => Dialog(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(24, 24, 24, 16),
                      child: SingleChildScrollView(
                        child: Column(mainAxisSize: MainAxisSize.min, children: [
                          const Text('Connect this device', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: brandNavy)),
                          const SizedBox(height: 6),
                          const Text('On the website, open Connect a device and scan this code. Sales made here so far upload with the same receipt numbers.', textAlign: TextAlign.center, style: TextStyle(color: slate)),
                          const SizedBox(height: 18),
                          ConnectPanel(onConnected: () => Navigator.of(c).pop()),
                        ]),
                      ),
                    ),
                  ),
                );
              },
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: compact ? 9 : 12, vertical: 7),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Container(width: 8, height: 8, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
            const SizedBox(width: 6),
            Icon(icon, size: 16, color: brandNavy),
            if (!compact) ...[
              const SizedBox(width: 6),
              Text(label, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy, fontSize: 13)),
            ],
          ]),
        ),
      ),
      ),
    );
  }
}
