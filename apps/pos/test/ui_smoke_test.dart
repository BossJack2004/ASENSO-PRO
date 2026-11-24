// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:precodes_pos/app_state.dart';
import 'package:precodes_pos/core/industries.dart';
import 'package:precodes_pos/data/models.dart';
import 'package:precodes_pos/data/store.dart';
import 'package:precodes_pos/main.dart';
import 'package:precodes_pos/sync/api_client.dart';
import 'package:precodes_pos/sync/sync_service.dart';
import 'package:precodes_pos/ui/widgets/connect_panel.dart';
import 'package:provider/provider.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfiNoIsolate;
  });

  void setViewport(WidgetTester tester, Size size) {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });
  }

  Future<(Directory, LocalStore, SyncService, AppState)> openTestEnv(WidgetTester tester, {http.Client? client}) async {
    late Directory dir;
    late LocalStore store;
    late SyncService sync;
    late AppState app;
    await tester.runAsync(() async {
      dir = await Directory.systemTemp.createTemp('pos_ui_smoke');
      store = await LocalStore.open(overridePath: dir.path);
      sync = SyncService(store, ApiClient(store, client: client));
      app = AppState(store, sync);
      await app.load();
      await store.setSetting('tour_off', '1');
    });
    addTearDown(() async {
      await tester.runAsync(() async {
        await store.close();
        await dir.delete(recursive: true);
      });
    });
    return (dir, store, sync, app);
  }

  Widget buildApp(AppState app, SyncService sync) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: app),
        ChangeNotifierProvider.value(value: sync),
      ],
      child: const PrecodesPosApp(),
    );
  }

  /// A cloud that hands out one code and never approves it.
  http.Client waitingCloud() => MockClient((req) async {
        if (req.url.path == '/api/v1/device-pairings') {
          return http.Response(jsonEncode({'pairingId': 'p1', 'code': 'ABCDEFGH', 'secret': 's', 'connectUrl': 'https://app.example.ph/connect?code=ABCDEFGH', 'expiresAt': DateTime.now().toUtc().add(const Duration(minutes: 10)).toIso8601String(), 'pollSeconds': 4}), 201, headers: {'content-type': 'application/json'});
        }
        return http.Response(jsonEncode({'status': 'pending'}), 200, headers: {'content-type': 'application/json'});
      });

  for (final (name, size) in [('Android phone (412x915)', const Size(412, 915)), ('Windows desktop (1280x800)', const Size(1280, 800))]) {
    testWidgets('A new install shows the QR to connect, with nothing to fill in, on $name', (tester) async {
      setViewport(tester, size);
      final (_, _, sync, app) = await openTestEnv(tester, client: waitingCloud());

      await tester.pumpWidget(buildApp(app, sync));
      for (var i = 0; i < 6; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 40)));
        await tester.pump();
      }

      expect(find.text('Connect this device'), findsOneWidget);
      // Two ways in, nothing else: scan the QR, or an owner signs in once.
      expect(find.text('Scan QR'), findsOneWidget);
      expect(find.text('Sign in'), findsOneWidget);
      // Tests run on Windows, which starts on the sign-in form; phones start on the QR.
      expect(find.text('Sign in and connect'), findsOneWidget);
      expect(find.byType(TextFormField), findsNothing);
      await tester.tap(find.text('Scan QR'));
      for (var i = 0; i < 6; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 40)));
        await tester.pump();
      }
      expect(find.byType(QrCode), findsOneWidget);
      expect(find.text('ABCD-EFGH'), findsOneWidget);
      expect(find.textContaining('app.example.ph'), findsOneWidget);
      // No business form, server address or license key anywhere.
      expect(find.byType(TextField), findsNothing);
      expect(find.text('Create one free on the website'), findsOneWidget);
    });
  }

  testWidgets('Freelancer workspace renders clean tabs without store clutter on Windows Desktop (1280x800) & Android Phone (412x915)', (tester) async {
    setViewport(tester, const Size(1280, 800));
    final (_, _, sync, app) = await openTestEnv(tester);

    final ind = industryById('freelance_tech')!;
    final biz = Business(
      name: 'Pineda Dev Studio',
      address: 'Makati City',
      businessType: ind.base,
      industry: ind.id,
      modules: ind.modules,
      vatRegistered: false,
    );
    await tester.runAsync(() => app.completeSetup(biz, 'Jack Pineda', '1234'));

    await tester.pumpWidget(buildApp(app, sync));
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
    await tester.pumpAndSettle();

    expect(find.byType(NavigationRail), findsOneWidget);
    expect(find.text('Invoice'), findsWidgets);
    expect(find.text('Proposals'), findsOneWidget);
    expect(find.text('Projects'), findsOneWidget);
    expect(find.text('Retainers'), findsOneWidget);
    expect(find.text('Unpaid'), findsOneWidget);
    expect(find.text('Services'), findsOneWidget);

    // Store-only tabs are hidden for solo freelancers
    expect(find.text('Shift'), findsNothing);
    expect(find.text('Stock'), findsNothing);
    expect(find.text('Expiry'), findsNothing);
    expect(find.text('My work'), findsNothing);

    await tester.tap(find.text('Services'));
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Settings'));
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
    await tester.pumpAndSettle();

    // 2. Android Phone portrait layout (NavigationBar + More sheet)
    tester.view.physicalSize = const Size(412, 915);
    await tester.pumpAndSettle();

    expect(find.byType(NavigationBar), findsOneWidget);
    expect(find.text('Invoice'), findsWidgets);
  });

  testWidgets('Category-specific navigation labels render cleanly across Wet Market, Restaurant, Clinic, and Hotel', (tester) async {
    setViewport(tester, const Size(1366, 900));
    final (_, _, sync, app) = await openTestEnv(tester);

    Future<void> verifyCategory(String id, List<String> expectedLabels) async {
      final ind = industryById(id)!;
      await tester.runAsync(() => app.completeSetup(
            Business(
              name: 'Sample $id',
              address: 'Quezon City',
              businessType: ind.base,
              industry: ind.id,
              modules: ind.modules,
              vatRegistered: true,
            ),
            'Owner',
            '1234',
          ));
      await tester.pumpWidget(buildApp(app, sync));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      for (final label in expectedLabels) {
        expect(find.text(label), findsWidgets, reason: 'Expected "$label" for category "$id"');
      }
    }

    await verifyCategory('wet_market_meat', ['Palista', 'Items']);
    await verifyCategory('auto_parts', ['Service bay', 'Accounts', 'Estimates', 'Parts']);
    await verifyCategory('restaurant', ['Tables', 'Kitchen', 'Menu']);
    await verifyCategory('clinic', ['Patients', 'Treatment', 'Balances', 'Procedures']);
    await verifyCategory('pharmacy', ['Medicines', 'Lots & expiry']);
    await verifyCategory('hotel', ['Rooms', 'Bookings', 'Charges']);
  });

  for (final (name, size) in [('laptop 1280x700', const Size(1280, 700)), ('phone 390x844', const Size(390, 844)), ('tablet portrait 800x1280', const Size(800, 1280))]) {
    testWidgets('Restaurant and hotel: no cut-off menu on $name, and every tab each role may use is reachable', (tester) async {
      setViewport(tester, size);
      for (final id in ['restaurant', 'hotel']) {
        final (_, store, sync, app) = await openTestEnv(tester);
        final ind = industryById(id)!;
        await tester.runAsync(() async {
          await app.completeSetup(Business(name: 'Nav $id', address: 'QC', businessType: ind.base, industry: ind.id, modules: ind.modules, vatRegistered: false), 'Owner Person', '111111');
          await store.addStaff('Cashier Person', '333333', 'cashier');
        });
        for (final pin in ['111111', '333333']) {
          app.signOut();
          await tester.runAsync(() => app.signIn(pin));
          await tester.pumpWidget(buildApp(app, sync));
          await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 40)));
          await tester.pump(const Duration(milliseconds: 300));
          expect(tester.takeException(), isNull, reason: '$id $pin $name');

          // Count what is in the menu plus what opens under More.
          final rail = find.byType(NavigationRail);
          final items = <String>[];
          var hasMore = false;
          if (rail.evaluate().isNotEmpty) {
            for (final d in tester.widget<NavigationRail>(rail).destinations) {
              final t = (d.label as Text).data!;
              (d.icon as Icon).icon == Icons.apps_rounded ? hasMore = true : items.add(t);
            }
          } else {
            for (final d in tester.widget<NavigationBar>(find.byType(NavigationBar)).destinations) {
              final n = d as NavigationDestination;
              (n.icon as Icon).icon == Icons.apps_rounded ? hasMore = true : items.add(n.label);
            }
          }
          if (hasMore) {
            await tester.tap(find.byIcon(Icons.apps_rounded).last);
            await tester.pumpAndSettle();
            items.addAll(tester.widgetList<ListTile>(find.byType(ListTile)).map((t) => (t.title as Text).data!));
            await tester.tapAt(const Offset(5, 5));
            await tester.pumpAndSettle();
          }
          // The owner keeps Settings; the cashier keeps selling, sales and shift.
          expect(items, contains(pin == '111111' ? 'Settings' : 'Shift'), reason: '$id $pin $name $items');
          expect(items, contains('Sales'), reason: '$id $pin $name');
          expect(items.toSet().length, items.length, reason: 'no tab listed twice: $items');
          if (pin == '111111' && name.startsWith('laptop')) expect(hasMore, isTrue, reason: '$id owner should overflow into More at 700 px');
          await tester.pumpWidget(const SizedBox());
        }
      }
    });
  }
}
