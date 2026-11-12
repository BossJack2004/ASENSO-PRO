// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/app_state.dart';
import 'package:precodes_pos/core/industries.dart';
import 'package:precodes_pos/data/models.dart';
import 'package:precodes_pos/data/store.dart';
import 'package:precodes_pos/main.dart';
import 'package:precodes_pos/sync/api_client.dart';
import 'package:precodes_pos/sync/sync_service.dart';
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

  Future<(Directory, LocalStore, SyncService, AppState)> openTestEnv(WidgetTester tester) async {
    late Directory dir;
    late LocalStore store;
    late SyncService sync;
    late AppState app;
    await tester.runAsync(() async {
      dir = await Directory.systemTemp.createTemp('pos_ui_smoke');
      store = await LocalStore.open(overridePath: dir.path);
      sync = SyncService(store, ApiClient(store));
      app = AppState(store, sync);
      await app.load();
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

  testWidgets('SetupScreen lists all 8 groups including Markets & Freelancers on Android phone (412x915)', (tester) async {
    setViewport(tester, const Size(412, 915));
    final (_, _, sync, app) = await openTestEnv(tester);

    await tester.pumpWidget(buildApp(app, sync));
    await tester.pumpAndSettle();

    expect(find.text('Set up your business'), findsOneWidget);
    expect(find.text('Choose one'), findsOneWidget);

    await tester.ensureVisible(find.text('Choose one'));
    await tester.tap(find.text('Choose one'));
    await tester.pumpAndSettle();

    expect(find.text('What kind of business is it?'), findsOneWidget);
    expect(find.text('Markets'), findsOneWidget);

    final listFinder = find.byType(Scrollable).last;
    await tester.scrollUntilVisible(
      find.text('Web, software & IT freelancer'),
      250,
      scrollable: listFinder,
    );
    expect(find.text('Freelancers'), findsOneWidget);

    await tester.tap(find.text('Web, software & IT freelancer'));
    await tester.pumpAndSettle();

    expect(find.text('Web, software & IT freelancer'), findsOneWidget);
    expect(find.text('Open workspace'), findsOneWidget);
  });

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
}
