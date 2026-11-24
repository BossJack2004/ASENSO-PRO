// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/app_state.dart';
import 'package:precodes_pos/core/industries.dart';
import 'package:precodes_pos/core/rules.dart';
import 'package:precodes_pos/data/csv.dart';
import 'package:precodes_pos/data/models.dart';
import 'package:precodes_pos/data/store.dart';
import 'package:precodes_pos/receipts/receipt_pdf.dart';
import 'package:precodes_pos/sync/api_client.dart';
import 'package:precodes_pos/sync/sync_service.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

Future<(LocalStore, AppState)> shop(String industry) async {
  final dir = await Directory.systemTemp.createTemp('kind');
  final store = await LocalStore.open(overridePath: dir.path);
  final app = AppState(store, SyncService(store, ApiClient(store)));
  await app.load();
  final i = industryById(industry)!;
  await app.completeSetup(Business(name: industry, address: 'QC', businessType: i.base, industry: i.id, modules: i.modules, vatRegistered: false), 'Owner', '111111');
  return (store, app);
}

/// The app starts a sync after each sale without waiting; let it finish before closing.
Future<void> settle(LocalStore store) async {
  await Future<void>.delayed(const Duration(milliseconds: 150));
  await store.close();
}

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfiNoIsolate;
  });

  test('wholesale prices apply by quantity, are saved, and survive a restart', () async {
    final (store, app) = await shop('rice_dealer');
    final rice = Product(id: newId(), name: 'Sinandomeng', unit: 'kg', sellingPrice: 5200, trackStock: false, priceTiers: const [(min: 25, price: 5000), (min: 50, price: 4800)]);
    await store.saveProduct(rice, isNew: true);
    final saved = (await store.products()).firstWhere((p) => p.id == rice.id);
    expect(saved.priceTiers.map((t) => t.min), [25, 50]);

    app.add(saved, quantity: 10);
    expect(app.cart.single.unitPrice, 5200);
    app.setQuantity(app.cart.single, 25);
    expect(app.cart.single.unitPrice, 5000);
    app.setQuantity(app.cart.single, 60);
    expect(app.cart.single.unitPrice, 4800);
    expect(app.totals.totals!.total, 60 * 4800);

    // The sale and its receipt keep the wholesale price.
    await store.startShift(app.staff!, 0);
    final r = await app.checkout(const [PaymentInput('cash', 300000)]);
    expect(r.lines.single.unitPrice, 4800);
    // A bigasan has no order type to pick and no order number.
    expect(r.channel, 'other');
    expect(r.orderNumber, isNull);
    expect(orderTypeLabel(r.channel), isNull);
    expect(receiptTitle(app.business!), 'RECEIPT');
    await settle(store);
  });

  test('a delivery adds the fee as a line and prints who and where on the receipt', () async {
    final (store, app) = await shop('water_refilling');
    final gallon = Product(id: newId(), name: 'Round gallon refill', unit: 'gallon', sellingPrice: 3000, trackStock: false);
    await store.saveProduct(gallon, isNew: true);
    app.add(gallon, quantity: 2);
    app.setChannel('delivery');
    await app.setDelivery(name: 'Aling Nena', phone: '09171234567', address: 'Blk 4 Lot 2, near the chapel', fee: 2000);
    expect(app.cart.length, 2);
    expect(app.totals.totals!.total, 8000);
    // Typing it again replaces the fee, it does not add a second one.
    await app.setDelivery(name: 'Aling Nena', phone: '09171234567', address: 'Blk 4 Lot 2, near the chapel', fee: 2500);
    expect(app.cart.where((c) => c.product.sku == deliveryFeeSku).length, 1);
    await store.startShift(app.staff!, 0);
    final r = await app.checkout(const [PaymentInput('cash', 8500)]);
    expect(r.notes, contains('Aling Nena'));
    expect(r.notes, contains('near the chapel'));
    expect(r.lines.map((l) => l.name), contains('Delivery fee'));
    // The receipt is stored with them, so a reprint shows them too.
    expect((await store.reprintReceipt(r.saleId)).notes, r.notes);

    // Switching back to walk-in takes the fee and address off.
    app.add(gallon);
    app.setChannel('delivery');
    await app.setDelivery(name: 'X', phone: '', address: 'Y', fee: 1000);
    app.setChannel('other');
    expect(app.cart.length, 1);
    expect(app.notes, isNull);
    await settle(store);
  });

  test('cafes and fast food give each counter order a number on the receipt', () async {
    final (store, app) = await shop('fast_food');
    final meal = Product(id: newId(), name: 'Chicken meal', sellingPrice: 9900, trackStock: false);
    await store.saveProduct(meal, isNew: true);
    await store.startShift(app.staff!, 0);
    app.add(meal);
    final first = await app.checkout(const [PaymentInput('cash', 10000)]);
    app.add(meal);
    final second = await app.checkout(const [PaymentInput('cash', 10000)]);
    expect(first.orderNumber, isNotNull);
    expect(second.orderNumber, first.orderNumber! + 1);
    expect((await store.reprintReceipt(second.saleId)).orderNumber, second.orderNumber);
    await settle(store);
  });

  test('freelancers get a billing statement and transfer-first payment buttons', () async {
    final (store, app) = await shop('freelance_tech');
    expect(receiptTitle(app.business!), 'BILLING STATEMENT');
    expect(paymentMethodsFor(industry: 'freelance_tech').first, 'bank_transfer');
    expect(paymentMethodsFor(industry: 'rice_dealer').first, 'cash');
    // Utang only where the business keeps a palista; nothing else is removed.
    expect(paymentMethodsFor(industry: 'grocery'), isNot(contains('credit')));
    expect(paymentMethodsFor(industry: 'grocery', credit: true), contains('credit'));
    expect(paymentMethodsFor(industry: 'hotel').length, paymentMethodsFor(industry: 'grocery').length);
    await settle(store);
  });

  test('a combo takes each item inside out of stock', () async {
    final (store, app) = await shop('fast_food');
    final chicken = Product(id: newId(), name: 'Fried chicken', sellingPrice: 7000);
    final rice = Product(id: newId(), name: 'Rice', sellingPrice: 2000);
    await store.saveProduct(chicken, isNew: true);
    await store.saveProduct(rice, isNew: true);
    await store.moveStock('stock_in', 'delivery', [(productId: chicken.id, quantity: 10), (productId: rice.id, quantity: 10)], app.staff!);
    final combo = Product(id: newId(), name: 'Chicken meal', sellingPrice: 8500, trackStock: false, recipe: [(ingredientId: chicken.id, quantity: 1), (ingredientId: rice.id, quantity: 1)]);
    await store.saveProduct(combo, isNew: true);
    await store.startShift(app.staff!, 0);
    app.add((await store.products()).firstWhere((p) => p.id == combo.id), quantity: 2);
    await app.checkout(const [PaymentInput('cash', 17000)]);
    final left = await store.onHand();
    expect(left[chicken.id], 8);
    expect(left[rice.id], 8);
    await settle(store);
  });

  test('the spreadsheet template imports as two products with prices and stock', () {
    final parsed = csvToRows(productCsvTemplate(unit: 'kg'));
    expect(parsed.unknown, isEmpty);
    expect(parsed.rows.length, 2);
    expect(parsed.rows.first['name'], 'Sample item (replace me)');
    expect(parsed.rows.first['selling_price'], 5000);
    expect(parsed.rows.first['unit'], 'kg');
    expect(parsed.rows.last['barcode'], '4800016644801');
  });

  test('the owner gives someone a new PIN on the device; the old one stops working', () async {
    final (store, app) = await shop('grocery');
    final joy = await store.addStaff('Joy', '222222', 'cashier');
    await expectLater(app.resetStaffPin(joy, '111111'), throwsA(isA<StateError>())); // the owner's PIN
    await app.resetStaffPin(joy, '333333');
    expect(await app.signIn('222222'), isFalse);
    expect(await app.signIn('333333'), isTrue);
    expect(app.staff!.fullName, 'Joy');
    await settle(store);
  });
}
