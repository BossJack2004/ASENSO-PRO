// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' show Response;
import 'package:http/testing.dart';
import 'package:precodes_pos/app_state.dart';
import 'package:precodes_pos/core/cart.dart';
import 'package:precodes_pos/core/rules.dart';
import 'package:precodes_pos/data/crypto_util.dart';
import 'package:precodes_pos/data/models.dart';
import 'package:precodes_pos/data/schema.dart';
import 'package:precodes_pos/data/store.dart';
import 'package:precodes_pos/sync/api_client.dart';
import 'package:precodes_pos/sync/sync_service.dart';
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

  test('sizes and add-ons: price, receipt name, ingredient use, and payload match what the API expects', () async {
    final large = ProductVariant(newId(), 'Large', 2000);
    final sugar = ProductModifier(id: newId(), group: 'Sugar', name: '50%', minSelect: 1, maxSelect: 1);
    final extra = ProductModifier(id: newId(), group: 'Add-ons', name: 'Extra pearls', priceDelta: 1500, ingredientId: pearls.id, ingredientQty: 30, maxSelect: 3);
    await store.saveOptions(milktea.id, [ProductVariant(newId(), 'Regular', 0), large], [sugar, extra]);
    final mt = (await store.products()).firstWhere((p) => p.id == milktea.id);
    expect(mt.hasOptions, isTrue);
    expect(modifierGroups(mt.modifiers).map((g) => g.name), ['Sugar', 'Add-ons']);

    final item = CartItem(lineId: '1', product: mt, variant: large, modifiers: [sugar, extra], quantity: 2);
    expect(item.displayName, 'Milk Tea (Large, 50%, Extra pearls)');
    final r = await store.completeSale(business: biz, cashier: cashier, items: [item], payments: const [PaymentInput('cash', 30000)]);
    expect(r.total, (9500 + 2000 + 1500) * 2);
    expect((await store.onHand())[pearls.id], 1000 - 2 * 50 - 2 * 30);

    final op = (await store.dueOps(100)).firstWhere((o) => o['entity'] == 'sale');
    final line = ((jsonDecode(op['payload'] as String) as Map)['lines'] as List).first as Map;
    expect(line['unitPrice'], 11500, reason: 'base + size; add-ons travel as modifiers');
    expect(line['variantId'], large.id);
    expect((line['modifiers'] as List).map((m) => m['priceDelta']), [0, 1500]);
    expect((await store.dueOps(100)).any((o) => o['entity'] == 'product_options'), isTrue);
  });

  test('CSV import creates and updates by SKU, adds opening stock as one delivery', () async {
    await store.saveProduct(Product(id: newId(), name: 'Old name', sku: 'LM-PC', sellingPrice: 1500), isNew: true);
    final r = await store.importProducts([
      {'name': 'Lucky Me Pancit Canton', 'sku': 'LM-PC', 'selling_price': 1800, 'opening_stock': 48.0, 'category': 'Noodles'},
      {'name': 'Kopiko Brown', 'sku': 'KOP-B', 'selling_price': 1000, 'opening_stock': 24.0},
      {'name': '', 'selling_price': 100},
    ], owner);
    expect(r.created, 1);
    expect(r.updated, 1);
    expect(r.errors.single, contains('Row 4'));
    final all = await store.products();
    final lm = all.firstWhere((p) => p.sku == 'LM-PC');
    expect(lm.name, 'Lucky Me Pancit Canton');
    expect((await store.onHand())[lm.id], 48);
    expect((await store.categories()).map((c) => c.name), contains('Noodles'));
  });

  test('backup file validates as a Precodes database and scrubs live cloud tokens', () async {
    await store.setSetting('access_token', 'secret-jwt-access-token');
    await store.setSetting('refresh_token', 'secret-refresh-token');
    final b = await store.backupTo(dir.path);
    await LocalStore.validateBackup(b.file.path);
    expect(b.sha256.length, 64);
    final raw = await b.file.readAsBytes();
    final asLatin = latin1.decode(raw);
    expect(asLatin.contains('secret-jwt-access-token'), isFalse);
    expect(asLatin.contains('secret-refresh-token'), isFalse);
    // Live store keeps its tokens untouched.
    expect(await store.getSetting('access_token'), 'secret-jwt-access-token');
  });

  test('offline PIN brute-force locks signIn for 15 minutes across AppState restarts', () async {
    final api = ApiClient(store);
    final sync = SyncService(store, api);
    final app = AppState(store, sync);
    await app.load();

    for (var i = 0; i < 5; i++) {
      expect(await app.signIn('9999'), isFalse);
    }
    expect(app.isPinLocked, isTrue);
    // Even the real owner PIN is rejected while locked.
    expect(await app.signIn('1234'), isFalse);

    // Simulating closing and reopening the desktop/tablet app preserves the SQLite lock.
    final restarted = AppState(store, SyncService(store, api));
    await restarted.load();
    expect(restarted.isPinLocked, isTrue);
    expect(await restarted.signIn('1234'), isFalse);
    sync.dispose();
  });

  test('ApiClient rejects cleartext http:// URLs outside localhost and prevents cashier business edits', () async {
    final api = ApiClient(store);
    await store.setSetting('api_url', 'http://evil-mitm.example.com');
    await expectLater(api.baseUrl, throwsA(isA<ApiException>().having((e) => e.code, 'code', 'insecure_url')));

    await store.setSetting('api_url', 'https://asensopro.pages.dev');
    expect(await api.baseUrl, 'https://asensopro.pages.dev');

    await store.setSetting('api_url', 'http://127.0.0.1:8787');
    expect(await api.baseUrl, 'http://127.0.0.1:8787');

    // Cashier cannot overwrite Business settings via AppState.updateBusiness.
    final sync = SyncService(store, api);
    final app = AppState(store, sync);
    await app.load();
    expect(await app.signIn('1111'), isTrue); // cashier
    await app.updateBusiness(biz.copyWith(name: 'Tampered Store Name'));
    expect((await store.business())!.name, 'Test Store');
    sync.dispose();
  });

  test('scanning the QR sets a new device up from the cloud: business, products, and staff with their roles', () async {
    final fresh = await Directory.systemTemp.createTemp('pos-pair');
    final s2 = await LocalStore.open(overridePath: fresh.path);
    final now = DateTime.now().toUtc().toIso8601String();
    final ownerPin = await hashPin('4321');
    final cashierPin = await hashPin('1111');
    var claims = 0;
    final calls = <String>[];
    Response reply(Object body, [int status = 200]) => Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});
    final cloud = MockClient((req) async {
      calls.add('${req.method} ${req.url.path}');
      if (req.url.path == '/api/v1/device-pairings') {
        final sent = jsonDecode(req.body) as Map<String, dynamic>;
        expect(sent.containsKey('terminalCode'), isFalse); // a new device takes the code the cloud gives it
        return reply({'pairingId': 'p1', 'code': 'ABCDEFGH', 'secret': 'only-this-device', 'connectUrl': 'https://app.example.ph/connect?code=ABCDEFGH', 'expiresAt': DateTime.now().toUtc().add(const Duration(minutes: 10)).toIso8601String(), 'pollSeconds': 4}, 201);
      }
      if (req.url.path == '/api/v1/device-pairings/p1/claim') {
        expect((jsonDecode(req.body) as Map)['secret'], 'only-this-device');
        if (++claims == 1) return reply({'status': 'pending'});
        return reply({
          'status': 'approved',
          'deviceId': 'dev-1',
          'branchId': 'branch-1',
          'terminalCode': 'T03',
          'licenseToken': 'token',
          'accessToken': 'access',
          'refreshToken': 'sid.refresh',
          'serverTime': now,
          'business': {'name': 'Pair Cafe', 'address': 'Makati', 'tin': null, 'business_type': 'cafe', 'industry': 'cafe', 'vat_registered': 0, 'vat_rate_bps': 1200, 'sc_pwd_discount_bps': 2000, 'sc_pwd_vat_exempt': 1, 'receipt_header': 'Salamat po!', 'enabled_modules': '["modifiers","order_queue"]', 'tablet_layout': null, 'brand': null},
        });
      }
      if (req.url.path == '/api/v1/sync/pull') {
        expect(req.headers['authorization'], 'Bearer access');
        expect(req.url.queryParameters['since'], '0');
        return reply({
          'cursor': 7,
          'full': true,
          'products': [
            {'id': 'prod-1', 'name': 'Latte', 'unit': 'cup', 'cost_price': 0, 'selling_price': 12000, 'track_stock': 0, 'vat_exempt': 0, 'is_ingredient': 0, 'version': 1, 'created_at': now, 'updated_at': now},
          ],
          'deletedProductIds': [],
          'categories': [],
          'customers': [],
          'staff': [
            {'id': 'u-owner', 'full_name': 'Ana Cruz', 'pin_hash': ownerPin, 'permissions': 'business.manage,pos.sell,settings.manage', 'exact': true},
            {'id': 'u-cashier', 'full_name': 'Joy', 'pin_hash': cashierPin, 'permissions': 'pos.sell,shifts.operate', 'exact': true},
          ],
        });
      }
      if (req.url.path == '/api/v1/devices/dev-1/heartbeat') return reply({'licenseToken': 'token', 'serverTime': now});
      return reply({'error': {'code': 'not_found', 'message': 'unexpected ${req.url.path}'}}, 404);
    });
    final sync = SyncService(s2, ApiClient(s2, client: cloud));
    final app = AppState(s2, sync);
    await app.load();
    expect(app.business, isNull);

    final pairing = await sync.startPairing();
    expect(pairing.prettyCode, 'ABCD-EFGH');
    expect(pairing.expired, isFalse);
    expect(await sync.checkPairing(pairing), isNull); // nobody scanned it yet
    final approved = await sync.checkPairing(pairing);
    expect(approved, isNotNull);
    await sync.completePairing(approved!);
    await app.load(); // the app reloads itself when the sync service says the business changed

    // The business comes from the website; nothing was typed on the device.
    expect(app.business!.name, 'Pair Cafe');
    expect(app.business!.terminalCode, 'T03');
    expect(app.business!.vatRegistered, isFalse);
    expect(app.business!.modules, ['modifiers', 'order_queue']);
    expect(await sync.connected, isTrue);
    expect((await s2.products()).map((p) => p.name), ['Latte']);
    expect(await s2.getSetting('pull_cursor'), '7');
    expect(calls, isNot(contains('POST /api/v1/auth/login')));

    // Each person signs in with their own PIN and gets what their role allows.
    expect(await app.signIn('1111'), isTrue);
    expect(app.staff!.fullName, 'Joy');
    expect(app.can('pos.sell'), isTrue);
    expect(app.can('settings.manage'), isFalse);
    app.signOut();
    expect(await app.signIn('4321'), isTrue);
    expect(app.staff!.fullName, 'Ana Cruz');
    expect(app.can('settings.manage'), isTrue);
    sync.dispose();
    await s2.close();
  });

  test('a device set up by an earlier version keeps its staff and can now save cloud staff with custom access', () async {
    final dir = await Directory.systemTemp.createTemp('pos-v3');
    final old = await openDatabase('${dir.path}/precodes_pos.db', version: 3, onCreate: (db, _) async {
      for (final s in [...schemaV1, ...schemaV2, ...schemaV3]) {
        await db.execute(s);
      }
      await db.insert('staff', {'id': 'local-owner', 'full_name': 'Ana', 'pin_hash': await hashPin('1234'), 'role': 'owner', 'created_at': DateTime.now().toIso8601String()});
    });
    await old.close();

    final s2 = await LocalStore.open(overridePath: dir.path);
    expect((await s2.staff()).single.fullName, 'Ana');
    await s2.mergeCloudStaff([
      {'id': 'u-cashier', 'full_name': 'Joy', 'pin_hash': await hashPin('1111'), 'permissions': 'pos.sell', 'exact': true},
    ]);
    final joy = (await s2.staff()).firstWhere((x) => x.fullName == 'Joy');
    expect(joy.role, 'custom');
    expect(joy.can('pos.sell'), isTrue);
    expect(joy.can('settings.manage'), isFalse);
    await s2.close();
  });

  test('an owner signs in once on the device; 2FA and branch choice are asked only when needed', () async {
    final fresh = await Directory.systemTemp.createTemp('pos-connect');
    final s2 = await LocalStore.open(overridePath: fresh.path);
    final now = DateTime.now().toUtc().toIso8601String();
    final bodies = <Map<String, dynamic>>[];
    Response reply(Object body, [int status = 200]) => Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});
    final cloud = MockClient((req) async {
      if (req.url.path == '/api/v1/devices/connect') {
        final b = jsonDecode(req.body) as Map<String, dynamic>;
        bodies.add(b);
        if (b['password'] != 'owner-pass-1') return reply({'error': {'code': 'unauthorized', 'message': 'email or password is incorrect'}}, 401);
        if (b['totpCode'] == null) return reply({'status': 'totp_required'});
        if (b['branchId'] == null) return reply({'status': 'choose_branch', 'branches': [{'id': 'b1', 'name': 'Main'}, {'id': 'b2', 'name': 'QC'}]});
        return reply({'status': 'approved', 'deviceId': 'dev-9', 'branchId': b['branchId'], 'terminalCode': 'T02', 'licenseToken': 'tok', 'accessToken': 'access', 'refreshToken': 'sid.r', 'hasPin': true, 'serverTime': now, 'business': {'name': 'Mia Bakeshop', 'address': '', 'business_type': 'cafe', 'industry': 'bakery', 'vat_registered': 0}});
      }
      if (req.url.path == '/api/v1/sync/pull') return reply({'cursor': 1, 'full': true, 'products': [], 'deletedProductIds': [], 'categories': [], 'customers': [], 'staff': []});
      if (req.url.path.endsWith('/heartbeat')) return reply({'licenseToken': 'tok', 'serverTime': now});
      return reply({'error': {'code': 'not_found', 'message': req.url.path}}, 404);
    });
    final sync = SyncService(s2, ApiClient(s2, client: cloud));
    final app = AppState(s2, sync);
    await app.load();

    await expectLater(sync.connectWithAccount(email: 'mia@bakeshop.ph', password: 'wrong'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 401)));
    expect((await sync.connectWithAccount(email: 'mia@bakeshop.ph', password: 'owner-pass-1'))['status'], 'totp_required');
    final ask = await sync.connectWithAccount(email: 'mia@bakeshop.ph', password: 'owner-pass-1', totp: '123456');
    expect(ask['status'], 'choose_branch');
    expect((ask['branches'] as List).length, 2);
    final ok = await sync.connectWithAccount(email: 'mia@bakeshop.ph', password: 'owner-pass-1', totp: '123456', branchId: 'b2');
    expect(ok['status'], 'approved');
    await sync.completePairing(ok);
    await app.load();
    expect(app.business!.name, 'Mia Bakeshop');
    expect(app.business!.terminalCode, 'T02');
    expect(await s2.getSetting('branch_id'), 'b2');
    expect(await sync.connected, isTrue);
    // The device tells the server what it is, never a server address or license key typed by hand.
    expect(bodies.last['platform'], isNotNull);
    expect(bodies.last['hardwareFingerprint'], isNotNull);
    sync.dispose();
    await s2.close();
  });

  test('a code that expired tells the device to get a new one', () async {
    final fresh = await Directory.systemTemp.createTemp('pos-pair-expired');
    final s2 = await LocalStore.open(overridePath: fresh.path);
    final cloud = MockClient((req) async => Response(jsonEncode({'error': {'code': 'pairing_expired', 'message': 'this code has expired; get a new code on the device'}}), 410, headers: {'content-type': 'application/json'}));
    final sync = SyncService(s2, ApiClient(s2, client: cloud));
    await s2.setSetting('api_url', 'https://app.example.ph');
    final old = DevicePairing(id: 'p1', code: 'ABCDEFGH', secret: 's', connectUrl: 'https://app.example.ph/connect?code=ABCDEFGH', expiresAt: DateTime.now().toUtc().subtract(const Duration(seconds: 1)));
    expect(old.expired, isTrue);
    await expectLater(sync.checkPairing(old), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'pairing_expired')));
    expect(await sync.connected, isFalse);
    sync.dispose();
    await s2.close();
  });

  test('first-run setup adds a cashier and starter items once, without duplicates', () async {
    final fresh = await Directory.systemTemp.createTemp('pos-setup');
    final s2 = await LocalStore.open(overridePath: fresh.path);
    final sync = SyncService(s2, ApiClient(s2));
    final app = AppState(s2, sync);
    await app.load();
    const salon = Business(name: 'Ana Salon', address: 'QC', businessType: 'salon', industry: 'salon', vatRegistered: false);
    await app.completeSetup(salon, 'Ana', '1234', cashierName: 'Joy', cashierPin: '5678', starterItems: true);
    final staff = await s2.staff();
    expect(staff.map((x) => x.role), containsAll(['owner', 'cashier']));
    final items = await s2.products();
    expect(items.any((p) => p.name == 'Haircut (men)' && !p.trackStock && p.isService), isTrue);
    expect(await app.addStarterItems(), 0);
    expect((await s2.products()).length, items.length);
    sync.dispose();
    await s2.close();
    await fresh.delete(recursive: true);
  });

  test('desktop data moves once from the old start-folder location to app data', () async {
    final root = await Directory.systemTemp.createTemp('pos-mig');
    final oldDir = Directory('${root.path}/start/.dart_tool/sqflite_common_ffi/databases')..createSync(recursive: true);
    File('${oldDir.path}/precodes_pos.db').writeAsStringSync('old-data');
    final target = Directory('${root.path}/appdata')..createSync();
    await migrateLegacyDesktopDb(target.path, ['${root.path}/start', '${root.path}/nowhere']);
    expect(File('${target.path}/precodes_pos.db').readAsStringSync(), 'old-data');
    // Never overwrites data already in the new place.
    File('${oldDir.path}/precodes_pos.db').writeAsStringSync('newer-old');
    await migrateLegacyDesktopDb(target.path, ['${root.path}/start']);
    expect(File('${target.path}/precodes_pos.db').readAsStringSync(), 'old-data');
    await root.delete(recursive: true);
  });
}
