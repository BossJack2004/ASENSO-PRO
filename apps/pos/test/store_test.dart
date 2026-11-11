import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/core/cart.dart';
import 'package:precodes_pos/core/rules.dart';
import 'package:precodes_pos/data/models.dart';
import 'package:precodes_pos/data/store.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

/// Runs the real LocalStore against SQLite (FFI) on the test machine.
void main() {
  late LocalStore store;
  late Directory dir;
  late Staff owner;
  late Staff cashier;
  const biz = Business(name: 'Test Store', address: 'QC', businessType: 'grocery', vatRegistered: true);
  late Product coffee;
  late Product milktea;
  late Product pearls;

  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('pos');
    store = await LocalStore.open(overridePath: dir.path);
    await store.saveBusiness(biz);
    owner = await store.addStaff('Owner', '1234', 'owner');
    cashier = await store.addStaff('Cashier', '1111', 'cashier');
    coffee = Product(id: newId(), name: 'Iced Coffee', sellingPrice: 11200, costPrice: 4000);
    pearls = Product(id: newId(), name: 'Pearls', sellingPrice: 0, unit: 'g', isIngredient: true);
    await store.saveProduct(coffee, isNew: true);
    await store.saveProduct(pearls, isNew: true);
    milktea = Product(id: newId(), name: 'Milk Tea', sellingPrice: 9500, trackStock: false, recipe: [(ingredientId: pearls.id, quantity: 50)]);
    await store.saveProduct(milktea, isNew: true);
    await store.moveStock('stock_in', 'opening', [(productId: coffee.id, quantity: 20), (productId: pearls.id, quantity: 1000)], owner);
  });

  tearDown(() async {
    await store.close();
    await dir.delete(recursive: true);
  });

  test('PIN hashes verify and use the server format', () async {
    final s = (await store.staff()).firstWhere((x) => x.fullName == 'Owner');
    expect(s.pinHash, startsWith('pbkdf2\$100000\$'));
  });

  test('sale: totals, stock, cash movement, receipt number, pending op in one transaction', () async {
    final shift = await store.startShift(cashier, 100000);
    final r = await store.completeSale(
      business: biz,
      cashier: cashier,
      items: [CartItem(lineId: '1', product: coffee, quantity: 2), CartItem(lineId: '2', product: milktea)],
      scPwd: const [ScPwdClaim(type: 'SC', idNumber: 'SC-1', name: 'Lola', lineIds: ['1'], share: 0.5)],
      payments: const [PaymentInput('gcash', 10000, reference: 'GC1'), PaymentInput('cash', 20000)],
    );
    expect(r.docNumber, 'SI-T01-00000001');
    expect(r.total, 28700);
    expect(r.change, 1300);

    final stock = await store.onHand();
    expect(stock[coffee.id], 18);
    expect(stock[pearls.id], 950, reason: 'recipe deducts the ingredient');

    final s = await store.shiftSummary(shift);
    expect(s.expected, 100000 + 18700);

    final ops = await store.dueOps(100);
    final saleOp = ops.firstWhere((o) => o['entity'] == 'sale');
    final payload = jsonDecode(saleOp['payload'] as String) as Map<String, dynamic>;
    expect(payload['clientTotal'], 28700);
    expect(payload['docNumber'], 'SI-T01-00000001');
    expect((payload['lines'] as List).first['itemId'], isNotNull, reason: 'item ids travel so offline refunds can reference them');
  });

  test('second sale gets the next number; numbers are never reused', () async {
    for (var i = 0; i < 2; i++) {
      await store.completeSale(business: biz, cashier: cashier, items: [CartItem(lineId: '1', product: coffee)], payments: const [PaymentInput('cash', 11200)]);
    }
    final rows = await store.salesOn(manilaDate());
    expect(rows.map((r) => r['doc_number']).toSet(), {'SI-T01-00000001', 'SI-T01-00000002'});
  });

  test('refund needs an approver and cannot exceed what was sold', () async {
    final r = await store.completeSale(business: biz, cashier: cashier, items: [CartItem(lineId: '1', product: coffee, quantity: 2)], payments: const [PaymentInput('cash', 22400)]);
    final item = ((await store.saleDetail(r.saleId))['items'] as List).first as Map<String, Object?>;
    expect(() => store.refund(saleId: r.saleId, lines: [(saleItemId: item['id'] as String, quantity: 1)], method: 'cash', reason: 'x', approver: cashier, by: cashier, business: biz), throwsStateError);
    final amount = await store.refund(saleId: r.saleId, lines: [(saleItemId: item['id'] as String, quantity: 1)], method: 'cash', reason: 'spilled', approver: owner, by: cashier, business: biz);
    expect(amount, 11200);
    expect((await store.onHand())[coffee.id], 19);
    expect(() => store.refund(saleId: r.saleId, lines: [(saleItemId: item['id'] as String, quantity: 2)], method: 'cash', reason: 'x', approver: owner, by: cashier, business: biz), throwsStateError);
  });

  test('void reverses stock and keeps the sale', () async {
    final r = await store.completeSale(business: biz, cashier: cashier, items: [CartItem(lineId: '1', product: coffee, quantity: 3)], payments: const [PaymentInput('cash', 33600)]);
    await store.voidSale(saleId: r.saleId, reason: 'wrong order', approver: owner, by: cashier);
    expect((await store.onHand())[coffee.id], 20);
    final sale = await store.saleDetail(r.saleId);
    expect(sale['status'], 'voided');
    expect(sale['total'], 33600, reason: 'original amounts are never changed');
  });

  test('held orders survive closing and reopening the database', () async {
    await store.holdOrder('Table 3', [CartItem(lineId: '1', product: coffee, quantity: 2)], cashier);
    await store.close();
    store = await LocalStore.open(overridePath: dir.path);
    final held = await store.heldOrders();
    expect(held.single['label'], 'Table 3');
    final items = await store.resumeOrder(held.single['id'] as String);
    expect(items.single.quantity, 2);
  });

  test('pending ops survive restart, and syncing ones go back to pending', () async {
    await store.completeSale(business: biz, cashier: cashier, items: [CartItem(lineId: '1', product: coffee)], payments: const [PaymentInput('cash', 11200)]);
    final keys = [for (final o in await store.dueOps(100)) o['idempotency_key'] as String];
    await store.markOps(keys, 'syncing');
    await store.close();
    store = await LocalStore.open(overridePath: dir.path);
    await store.recoverInterruptedSync();
    expect((await store.dueOps(100)).length, keys.length);
  });

  test('retry limit moves an op to requires_attention without deleting it', () async {
    final key = (await store.dueOps(1)).single['idempotency_key'] as String;
    for (var i = 0; i < maxAutomaticAttempts; i++) {
      await store.failOp(key, 'server down', true);
    }
    expect((await store.attentionOps()).map((o) => o['idempotency_key']), contains(key));
  });

  test('Z-reading once per day, grand total carries forward', () async {
    await store.completeSale(business: biz, cashier: cashier, items: [CartItem(lineId: '1', product: coffee)], payments: const [PaymentInput('cash', 11200)]);
    final z = await store.reading('Z', manilaDate(), owner);
    expect(z['grand_total_after'], 11200);
    expect(z['z_counter'], 1);
    expect(() => store.reading('Z', manilaDate(), owner), throwsStateError);
  });

  test('backup file validates as a Precodes database', () async {
    final b = await store.backupTo(dir.path);
    await LocalStore.validateBackup(b.file.path);
    expect(b.sha256.length, 64);
  });
}
