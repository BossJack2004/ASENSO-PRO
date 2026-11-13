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
import 'inventory_screen.dart';
import 'kitchen_screen.dart';
import 'tables_screen.dart';
import 'pos_screen.dart';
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
    final wide = MediaQuery.sizeOf(context).width >= 840;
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
          _SyncChip(sync: sync),
          const SizedBox(width: 8),
          Tooltip(
            message: app.staff!.fullName,
            child: CircleAvatar(radius: 17, backgroundColor: brandOrange, child: Text(app.staff!.fullName.trim().split(RegExp(r'\s+')).take(2).map((w) => w[0].toUpperCase()).join(), style: const TextStyle(color: brandNavy, fontWeight: FontWeight.w800, fontSize: 13))),
          ),
          IconButton(tooltip: 'Lock and switch cashier', icon: const Icon(Icons.lock_outline), onPressed: app.signOut),
          const SizedBox(width: 4),
        ],
      ),
      body: wide
          ? Row(children: [
              NavigationRail(
                leading: Padding(padding: const EdgeInsets.only(top: 8, bottom: 12), child: BusinessLogo(brand: biz.brand, size: 44)),
                selectedIndex: index,
                labelType: NavigationRailLabelType.all,
                onDestinationSelected: (i) => setState(() => index = i),
                destinations: [for (final d in dests) NavigationRailDestination(icon: Icon(d.icon), label: Text(tabLabel(d)))],
              ),
              Expanded(child: body),
            ])
          : body,
      bottomNavigationBar: wide
          ? null
          : dests.length <= 5
              ? NavigationBar(
                  selectedIndex: index,
                  onDestinationSelected: (i) => setState(() => index = i),
                  destinations: [for (final d in dests) NavigationDestination(icon: Icon(d.icon), label: tabLabel(d))],
                )
              // Phones fit four tabs and More, the same as the web app on a phone.
              : NavigationBar(
                  selectedIndex: index < 4 ? index : 4,
                  onDestinationSelected: (i) async {
                    if (i < 4) return setState(() => index = i);
                    final pick = await showModalBottomSheet<int>(
                      context: context,
                      builder: (c) => SafeArea(
                        child: ListView(shrinkWrap: true, padding: const EdgeInsets.only(bottom: 12), children: [
                          for (var j = 4; j < dests.length; j++)
                            ListTile(leading: Icon(dests[j].icon), title: Text(tabLabel(dests[j])), selected: j == index, onTap: () => Navigator.pop(c, j)),
                        ]),
                      ),
                    );
                    if (pick != null) setState(() => index = pick);
                  },
                  destinations: [
                    for (final d in dests.take(4)) NavigationDestination(icon: Icon(d.icon), label: tabLabel(d)),
                    NavigationDestination(icon: const Icon(Icons.menu), label: index >= 4 ? tabLabel(dests[index]) : 'More'),
                  ],
                ),
    );
  }
}

class _SyncChip extends StatelessWidget {
  const _SyncChip({required this.sync});
  final SyncService sync;

  @override
  Widget build(BuildContext context) {
    final pending = (sync.counts['pending'] ?? 0) + (sync.counts['failed'] ?? 0) + (sync.counts['syncing'] ?? 0);
    final (label, icon) = switch (sync.state) {
      SyncState.standalone => ('This device only', Icons.tablet_android),
      SyncState.synced => ('Synced', Icons.cloud_done_outlined),
      SyncState.pending => ('Pending $pending', Icons.cloud_upload_outlined),
      SyncState.syncing => ('Syncing', Icons.sync),
      SyncState.failed => ('Retrying $pending', Icons.cloud_off_outlined),
      SyncState.attention => ('Needs attention', Icons.error_outline),
    };
    final dot = switch (sync.state) {
      SyncState.synced => const Color(0xFF1E7B48),
      SyncState.standalone => muted,
      SyncState.attention || SyncState.failed => const Color(0xFFD92D20),
      _ => brandOrange,
    };
    return Material(
      color: Colors.white,
      shape: const StadiumBorder(side: BorderSide(color: brandLine)),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: sync.state == SyncState.standalone ? null : sync.run,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Container(width: 8, height: 8, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
            const SizedBox(width: 8),
            Icon(icon, size: 16, color: brandNavy),
            const SizedBox(width: 6),
            Text(label, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy, fontSize: 13)),
          ]),
        ),
      ),
    );
  }
}
