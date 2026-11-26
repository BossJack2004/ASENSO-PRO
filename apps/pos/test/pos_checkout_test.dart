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
import 'package:precodes_pos/sync/api_client.dart';
import 'package:precodes_pos/sync/sync_service.dart';
import 'package:precodes_pos/ui/screens/pos_screen.dart';
import 'package:precodes_pos/ui/theme.dart';
import 'package:provider/provider.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

/// Selling must take as few taps as possible, with no pop-ups: tap the item,
/// Charge, then Exact (or a bill), and the change shows in the cart.
void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfiNoIsolate;
  });

  Future<(LocalStore, SyncService, AppState)> open(WidgetTester tester, String industry) async {
    late Directory dir;
    late LocalStore store;
    late SyncService sync;
    late AppState app;
    await tester.runAsync(() async {
      dir = await Directory.systemTemp.createTemp('pos_checkout');
      store = await LocalStore.open(overridePath: dir.path);
      sync = SyncService(store, ApiClient(store));
      app = AppState(store, sync);
      await app.load();
      await store.setSetting('tour_off', '1');
      final ind = industryById(industry)!;
      await app.completeSetup(Business(name: 'Tindahan ni Aling Nena', address: 'Quezon City', businessType: ind.base, industry: ind.id, modules: ind.modules, vatRegistered: false), 'Nena', '1234');
      await store.saveProduct(const Product(id: 'p1', name: 'Coke 1.5L', sku: 'C15', unit: 'pc', sellingPrice: 8500, trackStock: false), isNew: true);
    });
    addTearDown(() => tester.runAsync(() async {
          await store.close();
          await dir.delete(recursive: true);
        }));
    return (store, sync, app);
  }

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 4; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
      await tester.pump(const Duration(milliseconds: 200));
    }
  }

  /// Stops the background sync timer a sale starts.
  Future<void> done(WidgetTester tester, SyncService sync) async {
    await tester.pumpWidget(const SizedBox());
    sync.dispose();
  }

  Widget wrap(AppState app, SyncService sync, Widget child) => MultiProvider(
        providers: [ChangeNotifierProvider.value(value: app), ChangeNotifierProvider.value(value: sync)],
        child: MaterialApp(theme: buildTheme(), home: Scaffold(body: child)),
      );

  void size(WidgetTester tester, Size s) {
    tester.view.physicalSize = s;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
  }

  testWidgets('Cash sale on a desktop: item, Charge, a ₱100 bill, done, with no dialog or new screen', (tester) async {
    size(tester, const Size(1280, 760));
    final (store, sync, app) = await open(tester, 'grocery');
    await tester.pumpWidget(wrap(app, sync, const PosScreen()));
    await settle(tester);

    await tester.tap(find.text('Coke 1.5L'));
    await settle(tester);
    await tester.tap(find.text('Charge ₱85.00'));
    await settle(tester);
    expect(find.text('Amount due'), findsOneWidget);
    expect(find.byType(Dialog), findsNothing);

    await tester.tap(find.text('₱100.00'));
    await settle(tester);
    expect(find.byType(Dialog), findsNothing);
    expect(find.textContaining('Sale saved'), findsOneWidget);
    expect(find.text('₱15.00'), findsOneWidget); // the change
    expect(app.cart, isEmpty);
    // Still on the selling screen: the next customer can be served at once.
    expect(find.text('Coke 1.5L'), findsOneWidget);
    final sales = await tester.runAsync(() => store.db.query('sales'));
    expect(sales, hasLength(1));
    expect(tester.takeException(), isNull);
    await done(tester, sync);
  });

  testWidgets('GCash needs the reference typed in the cart; Enter on an empty cash box pays the exact amount', (tester) async {
    size(tester, const Size(1280, 760));
    final (store, sync, app) = await open(tester, 'grocery');
    await tester.pumpWidget(wrap(app, sync, const PosScreen()));
    await settle(tester);

    // Split: ₱50 by GCash, the rest in cash.
    await tester.tap(find.text('Coke 1.5L'));
    await settle(tester);
    await tester.tap(find.text('Charge ₱85.00'));
    await settle(tester);
    await tester.tap(find.text('GCash'));
    await settle(tester);
    await tester.enterText(find.widgetWithText(TextField, 'GCash reference number'), '1234567');
    await tester.enterText(find.widgetWithText(TextField, 'Amount (type less to split)'), '50');
    await settle(tester);
    await tester.tap(find.text('Paid by GCash ₱50.00'));
    await settle(tester);
    expect(find.text('Still to pay'), findsOneWidget);
    expect(find.text('₱35.00'), findsWidgets);

    await tester.testTextInput.receiveAction(TextInputAction.done);
    await settle(tester);
    expect(find.textContaining('Sale saved'), findsOneWidget);
    final pays = await tester.runAsync(() => store.db.query('sale_payments'));
    expect(pays!.map((p) => p['method']).toSet(), {'gcash', 'cash'});
    await done(tester, sync);
  });

  testWidgets('Discount, hold and clear happen inside the cart; Clear can be undone', (tester) async {
    size(tester, const Size(1280, 760));
    final (_, sync, app) = await open(tester, 'grocery');
    await tester.pumpWidget(wrap(app, sync, const PosScreen()));
    await settle(tester);

    await tester.tap(find.text('Coke 1.5L'));
    await settle(tester);
    await tester.tap(find.text('Discount'));
    await settle(tester);
    expect(find.byType(Dialog), findsNothing);
    await tester.tap(find.text('10%'));
    await settle(tester);
    expect(find.text('Charge ₱76.50'), findsOneWidget);

    await tester.tap(find.byTooltip('Clear order'));
    await settle(tester);
    expect(app.cart, isEmpty);
    await tester.tap(find.text('Undo'));
    await settle(tester);
    expect(app.cart, hasLength(1));
    expect(app.orderDiscount, isNotNull);

    await tester.tap(find.text('Hold'));
    await settle(tester);
    expect(app.cart, isEmpty);
    await tester.tap(find.text('Held'));
    await settle(tester);
    await tester.tap(find.text('Order 1'));
    await settle(tester);
    expect(app.cart, hasLength(1));
    expect(tester.takeException(), isNull);
    await done(tester, sync);
  });

  testWidgets('Phone: the cart is a full page with the payment in it, and New sale goes back', (tester) async {
    size(tester, const Size(390, 844));
    final (_, sync, app) = await open(tester, 'grocery');
    await tester.pumpWidget(wrap(app, sync, const PosScreen()));
    await settle(tester);

    await tester.tap(find.text('Coke 1.5L'));
    await settle(tester);
    await tester.tap(find.text('View cart'));
    await settle(tester);
    expect(find.byType(BottomSheet), findsNothing);
    await tester.tap(find.text('Charge ₱85.00'));
    await settle(tester);
    await tester.tap(find.text('Exact'));
    await settle(tester);
    expect(find.textContaining('Sale saved'), findsOneWidget);
    await tester.tap(find.text('New sale'));
    await settle(tester);
    expect(find.text('Coke 1.5L'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await done(tester, sync);
  });
}
