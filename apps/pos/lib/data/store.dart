// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';
import 'dart:io';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';
import 'package:uuid/uuid.dart';

import '../core/cart.dart';
import '../core/rules.dart';
import 'crypto_util.dart';
import 'models.dart';
import 'schema.dart';

const _uuid = Uuid();
String newId() => _uuid.v4();
String nowIso() => DateTime.now().toUtc().toIso8601String();

/// Business date in Asia/Manila (UTC+8, no daylight saving).
String manilaDate([DateTime? t]) => (t ?? DateTime.now()).toUtc().add(const Duration(hours: 8)).toIso8601String().substring(0, 10);

class ReceiptLine {
  final String name;
  final double quantity;
  final int unitPrice, gross, lineDiscount;
  const ReceiptLine(this.name, this.quantity, this.unitPrice, this.gross, this.lineDiscount);
  Map<String, Object> toJson() => {'name': name, 'quantity': quantity, 'unitPrice': unitPrice, 'gross': gross, 'lineDiscount': lineDiscount};
  factory ReceiptLine.fromJson(Map<String, dynamic> j) => ReceiptLine(j['name'] as String, (j['quantity'] as num).toDouble(), j['unitPrice'] as int, j['gross'] as int, j['lineDiscount'] as int);
}

/// Everything printed on a receipt, frozen at the moment of sale.
class SaleReceipt {
  final String saleId, docNumber, cashierName, channel;
  final DateTime createdAt;
  final List<ReceiptLine> lines;
  final Map<String, int> totals; // grossSales, lineDiscounts, orderDiscount, scPwdDiscount, scPwdVatRemoved, vatableSales, vatAmount, vatExemptSales, total
  final List<({String method, int amount, int tendered, String? reference})> payments;
  final int change;
  final List<({String type, String idNumber, String name})> scPwd;
  final int reprintNumber;

  /// Delivery details or other notes typed at the counter.
  final String? notes;

  /// The number the customer listens for (cafes, fast food, kiosks).
  final int? orderNumber;
  const SaleReceipt({required this.saleId, required this.docNumber, required this.cashierName, required this.channel, required this.createdAt, required this.lines, required this.totals, required this.payments, required this.change, required this.scPwd, this.reprintNumber = 0, this.notes, this.orderNumber});

  int get total => totals['total']!;

  SaleReceipt reprint(int n) => SaleReceipt(saleId: saleId, docNumber: docNumber, cashierName: cashierName, channel: channel, createdAt: createdAt, lines: lines, totals: totals, payments: payments, change: change, scPwd: scPwd, reprintNumber: n, notes: notes, orderNumber: orderNumber);

  SaleReceipt withOrderNumber(int n) => SaleReceipt(saleId: saleId, docNumber: docNumber, cashierName: cashierName, channel: channel, createdAt: createdAt, lines: lines, totals: totals, payments: payments, change: change, scPwd: scPwd, reprintNumber: reprintNumber, notes: notes, orderNumber: n);

  Map<String, Object?> toJson() => {
        'saleId': saleId, 'docNumber': docNumber, 'cashierName': cashierName, 'channel': channel, 'createdAt': createdAt.toIso8601String(),
        'lines': [for (final l in lines) l.toJson()], 'totals': totals,
        'payments': [for (final p in payments) {'method': p.method, 'amount': p.amount, 'tendered': p.tendered, 'reference': p.reference}],
        'change': change, 'scPwd': [for (final c in scPwd) {'type': c.type, 'idNumber': c.idNumber, 'name': c.name}],
        if (notes != null) 'notes': notes,
        if (orderNumber != null) 'orderNumber': orderNumber,
      };

  factory SaleReceipt.fromJson(Map<String, dynamic> j) => SaleReceipt(
        saleId: j['saleId'] as String, docNumber: j['docNumber'] as String, cashierName: j['cashierName'] as String, channel: j['channel'] as String,
        createdAt: DateTime.parse(j['createdAt'] as String),
        lines: [for (final l in (j['lines'] as List).cast<Map<String, dynamic>>()) ReceiptLine.fromJson(l)],
        totals: (j['totals'] as Map).cast<String, int>(),
        payments: [for (final p in (j['payments'] as List).cast<Map<String, dynamic>>()) (method: p['method'] as String, amount: p['amount'] as int, tendered: p['tendered'] as int, reference: p['reference'] as String?)],
        change: j['change'] as int,
        scPwd: [for (final c in (j['scPwd'] as List).cast<Map<String, dynamic>>()) (type: c['type'] as String, idNumber: c['idNumber'] as String, name: c['name'] as String)],
        notes: j['notes'] as String?,
        orderNumber: j['orderNumber'] as int?,
      );
}

/// Where the database lives. On Windows, macOS and Linux this is the user's
/// app-data folder (on Windows: %APPDATA% under the CompanyName and ProductName in Runner.rc),
/// so data survives updates, reinstalls and being started from any shortcut.
/// Phones and tablets keep the platform's databases folder.
Future<String> dataDirectory() async {
  if (!(Platform.isWindows || Platform.isMacOS || Platform.isLinux)) return getDatabasesPath();
  final dir = (await getApplicationSupportDirectory()).path;
  await Directory(dir).create(recursive: true);
  if (!await File(p.join(dir, 'precodes_pos.db')).exists()) {
    await migrateLegacyDesktopDb(dir, [Directory.current.path, File(Platform.resolvedExecutable).parent.path, ...await _likelyOldInstallFolders()]);
  }
  return dir;
}

/// Where people usually extracted the 0.1.0 ZIP: one or two folders deep in
/// Desktop, Downloads and Documents, and C:\AsensoPro.
Future<List<String>> _likelyOldInstallFolders() async {
  final home = Platform.environment['USERPROFILE'] ?? Platform.environment['HOME'];
  final roots = [if (home != null) ...['Desktop', 'Downloads', 'Documents'].map((d) => p.join(home, d)), if (Platform.isWindows) r'C:\AsensoPro'];
  final out = <String>[];
  for (final r in roots) {
    final dir = Directory(r);
    if (!await dir.exists()) continue;
    out.add(r);
    try {
      await for (final e in dir.list(followLinks: false)) {
        if (e is! Directory) continue;
        out.add(e.path);
        try {
          await for (final e2 in e.list(followLinks: false)) {
            if (e2 is Directory) out.add(e2.path);
          }
        } catch (_) {}
      }
    } catch (_) {}
  }
  return out;
}

/// Versions before 0.2.0 kept the database in `.dart_tool\sqflite_common_ffi\databases`
/// under whatever folder the app was started from. Copy the newest one found into
/// [target] once, if [target] has no database yet. The old file is left in place.
Future<void> migrateLegacyDesktopDb(String target, List<String> startFolders) async {
  final dest = File(p.join(target, 'precodes_pos.db'));
  if (await dest.exists()) return;
  File? best;
  for (final base in startFolders.toSet()) {
    final f = File(p.join(base, '.dart_tool', 'sqflite_common_ffi', 'databases', 'precodes_pos.db'));
    if (await f.exists() && (best == null || (await f.lastModified()).isAfter(await best.lastModified()))) best = f;
  }
  if (best == null) return;
  await best.copy(dest.path);
  for (final ext in ['-wal', '-shm']) {
    final side = File('${best.path}$ext');
    if (await side.exists()) await side.copy('${dest.path}$ext');
  }
}

/// All local persistence. Every write that must reach the cloud inserts its
/// pending op in the same SQLite transaction, so a crash leaves both or neither.
class LocalStore {
  LocalStore._(this.db, this.path);
  final Database db;
  final String path;

  static Future<LocalStore> open({String? overridePath}) async {
    final dir = overridePath ?? await dataDirectory();
    final path = p.join(dir, 'precodes_pos.db');
    final db = await openDatabase(
      path,
      version: schemaVersion,
      onConfigure: (db) => db.execute('PRAGMA foreign_keys = ON'),
      onCreate: (db, _) async {
        final batch = db.batch();
        for (final s in [...schemaV1, ...schemaV2, ...schemaV3, ...schemaV4, ...schemaV5]) {
          batch.execute(s);
        }
        await batch.commit(noResult: true);
      },
      onUpgrade: (db, from, to) async {
        if (from < 2) {
          for (final s in schemaV2) {
            await db.execute(s);
          }
        }
        if (from < 3) {
          for (final s in schemaV3) {
            await db.execute(s);
          }
        }
        if (from < 4) {
          for (final s in schemaV4) {
            await db.execute(s);
          }
        }
        if (from < 5) {
          for (final s in schemaV5) {
            await db.execute(s);
          }
        }
      },
    );
    return LocalStore._(db, path);
  }

  Future<void> close() => db.close();

  // Settings ----------------------------------------------------------------

  Future<String?> getSetting(String key) async {
    final r = await db.query('settings', where: 'key = ?', whereArgs: [key]);
    return r.isEmpty ? null : r.first['value'] as String;
  }

  Future<void> setSetting(String key, String? value, [DatabaseExecutor? ex]) async {
    final e = ex ?? db;
    if (value == null) {
      await e.delete('settings', where: 'key = ?', whereArgs: [key]);
    } else {
      await e.insert('settings', {'key': key, 'value': value}, conflictAlgorithm: ConflictAlgorithm.replace);
    }
  }

  Future<Business?> business() async {
    final s = await getSetting('business');
    return s == null ? null : Business.fromJson(jsonDecode(s) as Map<String, dynamic>);
  }

  Future<void> saveBusiness(Business b) => setSetting('business', jsonEncode(b.toJson()));

  // Pending ops -------------------------------------------------------------

  /// Closes a hotel stay on the server after its folio sale syncs.
  Future<void> queueStayCheckout(String stayId, String saleId) => _enqueue(db, 'stay_checkout', stayId, {'saleId': saleId}, key: 'stay_checkout:$stayId');

  /// Closes a quotation (sold) or an event booking (balance paid) after its sale, offline-safe.
  Future<void> queueRecordClosed(String type, String id, String saleId) => _enqueue(db, 'record_closed', id, {'type': type, 'saleId': saleId}, key: 'closed:$type:$id');

  /// Starts or extends a membership after its sale, offline-safe.
  Future<void> queueMembershipActivate(String id, String saleId) => _enqueue(db, 'membership_activate', id, {'saleId': saleId}, key: 'membership_activate:$id:$saleId');

  /// A member checked in while offline; the pass was checked against the saved list.
  Future<void> queueMembershipCheckin(String id, String branchId) => _enqueue(db, 'membership_checkin', id, {'branchId': branchId}, key: 'checkin:$id:${DateTime.now().toUtc().toIso8601String().substring(0, 10)}');

  /// Marks a job order claimed after its pick-up sale, offline-safe.
  Future<void> queueJobClaim(String jobId, String saleId) => _enqueue(db, 'job_order_claim', jobId, {'saleId': saleId}, key: 'job_claim:$jobId');

  /// Marks a salon or clinic appointment done, cancelled or no-show, offline-safe.
  Future<void> queueAppointmentStatus(String id, String status) => _enqueue(db, 'appointment_status', id, {'status': status}, key: 'appointment:$id:$status');

  /// Time in or time out for a staff member. Saved on the tablet first, so it
  /// works during a brownout, then sent to the cloud in order.
  Future<void> queueAttendancePunch({required String userId, required String action, required String branchId, required String deviceId}) async {
    final id = newId();
    final at = DateTime.now().toUtc().toIso8601String();
    await _enqueue(db, 'attendance_punch', id, {'userId': userId, 'action': action, 'at': at, 'branchId': branchId, 'deviceId': deviceId}, key: 'punch:$id');
    await setSetting('clock_open:$userId', action == 'in' ? at : '');
  }

  /// When this staff member last timed in on this tablet without timing out.
  Future<String?> openPunch(String userId) async {
    final v = await getSetting('clock_open:$userId');
    return v == null || v.isEmpty ? null : v;
  }

  Future<void> _enqueue(DatabaseExecutor ex, String entity, String entityId, Map<String, Object?> payload, {String? key, int? baseVersion}) => ex.insert('pending_ops', {
        'idempotency_key': key ?? '$entity:$entityId',
        'entity': entity,
        'entity_id': entityId,
        'base_version': baseVersion,
        'payload': jsonEncode(payload),
        'created_at': nowIso(),
        'status': 'pending',
      });

  Future<List<Map<String, Object?>>> dueOps(int limit) => db.rawQuery(
        "SELECT * FROM pending_ops WHERE status IN ('pending','failed') AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at, rowid LIMIT ?",
        [nowIso(), limit],
      );

  Future<Map<String, int>> opCounts() async {
    final rows = await db.rawQuery('SELECT status, COUNT(*) AS n FROM pending_ops GROUP BY status');
    return {for (final r in rows) r['status'] as String: r['n'] as int};
  }

  Future<List<Map<String, Object?>>> attentionOps() => db.query('pending_ops', where: "status = 'requires_attention'", orderBy: 'created_at');

  Future<void> markOps(List<String> keys, String status) async {
    if (keys.isEmpty) return;
    await db.rawUpdate('UPDATE pending_ops SET status = ? WHERE idempotency_key IN (${List.filled(keys.length, '?').join(',')})', [status, ...keys]);
  }

  /// Called once at startup: anything left 'syncing' by a crash goes back to pending.
  Future<void> recoverInterruptedSync() => db.rawUpdate("UPDATE pending_ops SET status = 'pending' WHERE status = 'syncing'");

  Future<void> deleteOp(String key) => db.delete('pending_ops', where: 'idempotency_key = ?', whereArgs: [key]);

  Future<void> failOp(String key, String error, bool retryable) async {
    final r = await db.query('pending_ops', columns: ['attempts'], where: 'idempotency_key = ?', whereArgs: [key]);
    if (r.isEmpty) return;
    final attempts = (r.first['attempts'] as int) + 1;
    final attention = !retryable || attempts >= maxAutomaticAttempts;
    await db.update(
      'pending_ops',
      {
        'attempts': attempts,
        'status': attention ? 'requires_attention' : 'failed',
        'last_error': error,
        'next_attempt_at': attention ? null : DateTime.now().toUtc().add(nextRetryDelay(attempts)).toIso8601String(),
      },
      where: 'idempotency_key = ?',
      whereArgs: [key],
    );
  }

  /// A manager sends a requires-attention op back to the queue after fixing the cause.
  Future<void> retryOp(String key) => db.update('pending_ops', {'status': 'pending', 'attempts': 0, 'next_attempt_at': null}, where: 'idempotency_key = ?', whereArgs: [key]);

  // Staff -------------------------------------------------------------------

  Future<List<Staff>> staff() async => (await db.query('staff', where: 'active = 1', orderBy: 'full_name')).map(Staff.fromRow).toList();

  Future<Staff> addStaff(String name, String pin, String role) async {
    final id = newId();
    final hash = await hashPin(pin);
    await db.insert('staff', {'id': id, 'full_name': name, 'pin_hash': hash, 'role': role, 'created_at': nowIso()});
    return Staff(id: id, fullName: name, pinHash: hash, role: role);
  }

  Future<void> setStaffPin(String id, String pin) async => db.update('staff', {'pin_hash': await hashPin(pin)}, where: 'id = ?', whereArgs: [id]);

  Future<void> deactivateStaff(String id) => db.update('staff', {'active': 0}, where: 'id = ?', whereArgs: [id]);

  /// Replace cloud-managed staff with the list from /sync/pull, keeping local-only staff.
  Future<void> mergeCloudStaff(List<Map<String, dynamic>> rows) async {
    await db.transaction((t) async {
      for (final r in rows) {
        final perms = (r['permissions'] as String? ?? '').split(',').where((x) => x.isNotEmpty).toList();
        // Cloud staff carry their exact access from the owner's access board; 'custom' means use that list as is.
        final role = perms.contains('business.manage') ? 'owner' : r['exact'] == true ? 'custom' : perms.contains('shifts.approve') ? 'branch_manager' : 'cashier';
        final existing = await t.query('staff', where: 'server_id = ?', whereArgs: [r['id']]);
        final values = {'full_name': r['full_name'], 'pin_hash': r['pin_hash'], 'role': role, 'permissions': jsonEncode(perms), 'active': 1};
        if (existing.isEmpty) {
          await t.insert('staff', {'id': r['id'], 'server_id': r['id'], ...values, 'created_at': nowIso()});
        } else {
          await t.update('staff', values, where: 'server_id = ?', whereArgs: [r['id']]);
        }
      }
    });
  }

  Future<void> linkStaffToServer(String localId, String serverId) => db.update('staff', {'server_id': serverId}, where: 'id = ?', whereArgs: [localId]);

  Future<String?> serverIdForStaff(String localId) async {
    final r = await db.query('staff', columns: ['server_id'], where: 'id = ?', whereArgs: [localId]);
    return r.isEmpty ? null : r.first['server_id'] as String?;
  }

  // Catalog -----------------------------------------------------------------

  Future<List<Category>> categories() async => (await db.query('product_categories', where: 'archived_at IS NULL', orderBy: 'sort_order, name')).map((r) => Category(r['id'] as String, r['name'] as String)).toList();

  Future<Category> addCategory(String name) async {
    final id = newId();
    await db.transaction((t) async {
      await t.insert('product_categories', {'id': id, 'name': name, 'updated_at': nowIso()});
      await _enqueue(t, 'category', id, {'name': name});
    });
    return Category(id, name);
  }

  Future<List<Product>> products({String? search, String? categoryId, bool includeIngredients = false}) async {
    final where = <String>['archived_at IS NULL'];
    final args = <Object?>[];
    if (!includeIngredients) where.add('is_ingredient = 0');
    if (categoryId != null) {
      where.add('category_id = ?');
      args.add(categoryId);
    }
    if (search != null && search.trim().isNotEmpty) {
      where.add('(name LIKE ? OR sku = ? OR barcode = ?)');
      args.addAll(['%${search.trim()}%', search.trim(), search.trim()]);
    }
    final rows = await db.query('products', where: where.join(' AND '), whereArgs: args, orderBy: 'name');
    final recipes = await db.query('product_recipes');
    final variants = await db.query('product_variants', orderBy: 'sort_order');
    final mods = await db.query('product_modifiers', orderBy: 'sort_order');
    final images = await db.query('product_images', where: "deleted = 0 AND local_path != ''", orderBy: 'sort_order');
    return [
      for (final r in rows)
        Product.fromRow(
          r,
          [for (final x in recipes.where((x) => x['product_id'] == r['id'])) (ingredientId: x['ingredient_id'] as String, quantity: (x['quantity'] as num).toDouble())],
          [for (final v in variants.where((v) => v['product_id'] == r['id'])) ProductVariant(v['id'] as String, v['name'] as String, v['price_delta'] as int)],
          [for (final m in mods.where((m) => m['product_id'] == r['id'])) ProductModifier.fromRow(m)],
          images.where((i) => i['product_id'] == r['id']).map((i) => i['local_path'] as String).firstOrNull,
        ),
    ];
  }

  Future<Product?> productByBarcode(String code) async {
    final r = await db.query('products', where: 'archived_at IS NULL AND (barcode = ? OR sku = ?)', whereArgs: [code, code], limit: 1);
    return r.isEmpty ? null : Product.fromRow(r.first);
  }

  /// Create or edit. Edits carry the version they started from so the cloud can detect conflicts.
  Future<void> saveProduct(Product prod, {required bool isNew}) async {
    await db.transaction((t) async {
      final cols = prod.toColumns();
      if (isNew) {
        await t.insert('products', {'id': prod.id, ...cols, 'version': 1, 'created_at': nowIso(), 'updated_at': nowIso()});
      } else {
        await t.update('products', {...cols, 'version': prod.version + 1, 'updated_at': nowIso()}, where: 'id = ?', whereArgs: [prod.id]);
      }
      await t.delete('product_recipes', where: 'product_id = ?', whereArgs: [prod.id]);
      for (final r in prod.recipe) {
        await t.insert('product_recipes', {'product_id': prod.id, 'ingredient_id': r.ingredientId, 'quantity': r.quantity});
      }
      final payload = {...cols, 'track_stock': prod.trackStock, 'vat_exempt': prod.vatExempt, 'is_ingredient': prod.isIngredient, 'rx_required': prod.rxRequired, 'is_service': prod.isService, 'recipe': [for (final r in prod.recipe) {'ingredient_id': r.ingredientId, 'quantity': r.quantity}]};
      payload.removeWhere((k, v) => v == null);
      // Clearing wholesale prices must reach the cloud too.
      if (!isNew && prod.priceTiers.isEmpty) payload['price_tiers'] = <Object>[];
      await _enqueue(t, 'product', prod.id, payload, key: 'product:${prod.id}:v${isNew ? 1 : prod.version + 1}', baseVersion: isNew ? null : prod.version);
    });
  }

  Future<void> archiveProduct(String id) => db.update('products', {'archived_at': nowIso()}, where: 'id = ?', whereArgs: [id]);

  /// On hand = last cloud figure (0 in standalone mode) + movements still waiting to sync.
  /// In standalone mode no movement is ever confirmed, so this is the full local ledger.
  Future<Map<String, double>> onHand() async {
    final rows = await db.rawQuery('''
      SELECT p.id,
             COALESCE(c.on_hand, 0) + COALESCE((SELECT SUM(l.quantity) FROM inventory_ledger l
                 WHERE l.product_id = p.id AND (c.product_id IS NULL OR l.pending_key IN (SELECT idempotency_key FROM pending_ops))), 0) AS qty
        FROM products p LEFT JOIN cloud_stock c ON c.product_id = p.id''');
    return {for (final r in rows) r['id'] as String: ((r['qty'] as num) * 1000).round() / 1000};
  }

  /// Products whose stock has been counted at least once: a delivery, a
  /// correction, a sale, or a figure from the cloud. Others show no stock
  /// label, so new items do not look sold out.
  Future<Set<String>> stockCounted() async {
    final rows = await db.rawQuery('SELECT product_id FROM cloud_stock UNION SELECT DISTINCT product_id FROM inventory_ledger');
    return {for (final r in rows) r['product_id'] as String};
  }

  Future<String?> cloudStockTime() async {
    final r = await db.rawQuery('SELECT MAX(synced_at) AS t FROM cloud_stock');
    return r.first['t'] as String?;
  }

  /// Manual stock movement. Types and signs match packages/core/src/inventory.ts.
  Future<void> moveStock(String type, String reason, List<({String productId, double quantity})> raw, Staff by) async {
    const sign = {'stock_in': 1, 'stock_out': -1, 'damaged': -1, 'expired': -1};
    // A pack (sack, tray, case) is moved as base units: 3 sacks of 50 kg is 150 kg of rice.
    final items = <({String productId, double quantity})>[];
    for (final it in raw) {
      final p = await db.query('products', columns: ['track_stock'], where: 'id = ?', whereArgs: [it.productId]);
      final r = await db.query('product_recipes', where: 'product_id = ?', whereArgs: [it.productId]);
      final isPack = p.isNotEmpty && p.first['track_stock'] == 0 && r.length == 1;
      items.add(isPack ? (productId: r.first['ingredient_id'] as String, quantity: ((it.quantity * (r.first['quantity'] as num)) * 1000).round() / 1000) : it);
    }
    final id = newId();
    final key = 'inventory_movement:$id';
    await db.transaction((t) async {
      for (final it in items) {
        final q = type == 'adjustment' ? it.quantity : it.quantity.abs() * sign[type]!;
        await t.insert('inventory_ledger', {'id': newId(), 'product_id': it.productId, 'quantity': q, 'movement_type': type, 'reason': reason, 'reference_type': 'stock_adjustment', 'reference_id': id, 'user_id': by.id, 'created_at': nowIso(), 'pending_key': key});
      }
      await _enqueue(t, 'inventory_movement', id, {
        'type': type,
        'reason': reason,
        'items': [for (final it in items) {'productId': it.productId, 'quantity': type == 'adjustment' ? it.quantity : it.quantity.abs() * sign[type]!}],
      }, key: key);
    });
  }

  /// Replaces a product's sizes and add-ons, queued for the cloud as one operation.
  Future<void> saveOptions(String productId, List<ProductVariant> variants, List<ProductModifier> modifiers) async {
    await db.transaction((t) async {
      await t.delete('product_variants', where: 'product_id = ?', whereArgs: [productId]);
      await t.delete('product_modifiers', where: 'product_id = ?', whereArgs: [productId]);
      for (var i = 0; i < variants.length; i++) {
        final v = variants[i];
        await t.insert('product_variants', {'id': v.id, 'product_id': productId, 'name': v.name, 'price_delta': v.priceDelta, 'sort_order': i});
      }
      for (var i = 0; i < modifiers.length; i++) {
        await t.insert('product_modifiers', {...modifiers[i].toJson(), 'product_id': productId, 'sort_order': i});
      }
      await _enqueue(t, 'product_options', productId, {'variants': [for (final v in variants) v.toJson()], 'modifiers': [for (final m in modifiers) m.toJson()]}, key: 'product_options:$productId:${DateTime.now().microsecondsSinceEpoch}');
    });
  }

  /// Keeps a resized copy of the photo in the app folder. It uploads at the next sync.
  Future<void> addImage(String productId, File source, String imagesDir) async {
    final id = newId();
    await Directory(imagesDir).create(recursive: true);
    final dest = await source.copy(p.join(imagesDir, '$id.jpg'));
    final n = (await db.rawQuery('SELECT COUNT(*) AS n FROM product_images WHERE product_id = ? AND deleted = 0', [productId])).first['n'] as int;
    await db.insert('product_images', {'id': id, 'product_id': productId, 'local_path': dest.path, 'sort_order': n, 'created_at': nowIso()});
  }

  Future<List<Map<String, Object?>>> imagesFor(String productId) => db.query('product_images', where: 'product_id = ? AND deleted = 0', whereArgs: [productId], orderBy: 'sort_order');

  Future<void> removeImage(String id) async {
    final row = (await db.query('product_images', where: 'id = ?', whereArgs: [id])).firstOrNull;
    if (row == null) return;
    if (row['uploaded'] == 1) {
      await db.update('product_images', {'deleted': 1}, where: 'id = ?', whereArgs: [id]);
    } else {
      await db.delete('product_images', where: 'id = ?', whereArgs: [id]);
    }
    final f = File(row['local_path'] as String);
    if (row['local_path'] != '' && await f.exists()) await f.delete();
  }

  /// Photos to upload: taken here, not uploaded, and whose product is already on the server.
  Future<List<Map<String, Object?>>> imagesToUpload() => db.rawQuery("SELECT * FROM product_images WHERE uploaded = 0 AND deleted = 0 AND product_id NOT IN (SELECT entity_id FROM pending_ops WHERE entity = 'product') LIMIT 10");
  Future<List<Map<String, Object?>>> imagesToDelete() => db.query('product_images', where: 'deleted = 1');
  Future<List<Map<String, Object?>>> imagesToDownload() => db.query('product_images', where: "local_path = '' AND deleted = 0", limit: 20);
  Future<void> markImageUploaded(String id) => db.update('product_images', {'uploaded': 1}, where: 'id = ?', whereArgs: [id]);
  Future<void> setImagePath(String id, String path) => db.update('product_images', {'local_path': path}, where: 'id = ?', whereArgs: [id]);
  Future<void> purgeImage(String id) => db.delete('product_images', where: 'id = ?', whereArgs: [id]);

  /// Bulk product import (CSV). Matches by SKU, then barcode; others are created.
  /// Opening stock becomes one stock-in movement. Returns counts and per-row errors.
  Future<({int created, int updated, List<String> errors})> importProducts(List<Map<String, Object?>> rows, Staff by) async {
    var created = 0, updated = 0;
    final errors = <String>[];
    final existing = await products(includeIngredients: true);
    final cats = {for (final c in await categories()) c.name.toLowerCase(): c.id};
    final stock = <({String productId, double quantity})>[];
    for (var i = 0; i < rows.length; i++) {
      final r = rows[i];
      final name = (r['name'] as String?)?.trim() ?? '';
      final price = r['selling_price'] as int?;
      if (name.isEmpty || price == null) {
        errors.add('Row ${i + 2}: name and price are required');
        continue;
      }
      String? categoryId;
      final catName = (r['category'] as String?)?.trim();
      if (catName != null && catName.isNotEmpty) {
        categoryId = cats[catName.toLowerCase()] ??= (await addCategory(catName)).id;
      }
      final sku = (r['sku'] as String?)?.trim();
      final barcode = (r['barcode'] as String?)?.trim();
      final match = existing.where((x) => (sku != null && sku.isNotEmpty && x.sku?.toLowerCase() == sku.toLowerCase()) || (barcode != null && barcode.isNotEmpty && x.barcode == barcode)).firstOrNull;
      final prod = Product(
        id: match?.id ?? newId(),
        categoryId: categoryId ?? match?.categoryId,
        name: name,
        sku: sku == null || sku.isEmpty ? match?.sku : sku,
        barcode: barcode == null || barcode.isEmpty ? match?.barcode : barcode,
        unit: (r['unit'] as String?) ?? match?.unit ?? 'pc',
        costPrice: r['cost_price'] as int? ?? match?.costPrice ?? 0,
        sellingPrice: price,
        minStock: (r['min_stock'] as num?)?.toDouble() ?? match?.minStock ?? 0,
        version: match?.version ?? 1,
        recipe: match?.recipe ?? const [],
      );
      await saveProduct(prod, isNew: match == null);
      match == null ? created++ : updated++;
      final opening = (r['opening_stock'] as num?)?.toDouble();
      if (opening != null && opening > 0) stock.add((productId: prod.id, quantity: opening));
    }
    if (stock.isNotEmpty) await moveStock('stock_in', 'import', stock, by);
    return (created: created, updated: updated, errors: errors);
  }

  // Customers ---------------------------------------------------------------

  Future<List<Customer>> customers([String? q]) async {
    final rows = q == null || q.isEmpty ? await db.query('customers', orderBy: 'name', limit: 200) : await db.query('customers', where: 'name LIKE ? OR contact_number LIKE ?', whereArgs: ['%$q%', '%$q%'], orderBy: 'name');
    return rows.map(Customer.fromRow).toList();
  }

  Future<Customer> addCustomer(String name, {String? contact, String? scPwdType, String? scPwdId}) async {
    final id = newId();
    await db.transaction((t) async {
      await t.insert('customers', {'id': id, 'name': name, 'contact_number': contact, 'sc_pwd_type': scPwdType, 'sc_pwd_id': scPwdId, 'created_at': nowIso(), 'updated_at': nowIso()});
      await _enqueue(t, 'customer', id, {'name': name, 'contact_number': contact, 'sc_pwd_type': scPwdType, 'sc_pwd_id': scPwdId}..removeWhere((k, v) => v == null));
    });
    return Customer(id: id, name: name, contactNumber: contact, scPwdType: scPwdType, scPwdId: scPwdId);
  }

  // Shifts ------------------------------------------------------------------

  Future<Map<String, Object?>?> openShift() async {
    final r = await db.query('cashier_shifts', where: "status = 'open'", orderBy: 'opened_at DESC', limit: 1);
    return r.isEmpty ? null : r.first;
  }

  Future<String> startShift(Staff cashier, int openingCash) async {
    if (await openShift() != null) throw StateError('close the current shift first');
    final id = newId();
    final at = nowIso();
    await db.transaction((t) async {
      await t.insert('cashier_shifts', {'id': id, 'cashier_id': cashier.id, 'status': 'open', 'opening_cash': openingCash, 'opened_at': at});
      await t.insert('cash_movements', {'id': newId(), 'shift_id': id, 'type': 'opening', 'amount': openingCash, 'user_id': cashier.id, 'created_at': at});
      await _enqueue(t, 'shift', id, {'action': 'open', 'openingCash': openingCash, 'openedAt': at, '_localCashierId': cashier.id}, key: 'shift-open:$id');
    });
    return id;
  }

  Future<void> cashMovement(String shiftId, String type, int amount, String reason, Staff by) async {
    final id = newId();
    final at = nowIso();
    await db.transaction((t) async {
      await t.insert('cash_movements', {'id': id, 'shift_id': shiftId, 'type': type, 'amount': amount, 'reason': reason, 'user_id': by.id, 'created_at': at});
      await _enqueue(t, 'cash_movement', id, {'shiftId': shiftId, 'type': type, 'amount': amount, 'reason': reason, 'createdAt': at});
    });
  }

  Future<ShiftSummary> shiftSummary(String shiftId, [int? actual]) async {
    final rows = await db.query('cash_movements', where: 'shift_id = ?', whereArgs: [shiftId]);
    return summarizeShift([for (final r in rows) (type: r['type'] as String, amount: r['amount'] as int)], actual);
  }

  Future<ShiftSummary> closeShift(String shiftId, int actualCash, String? note) async {
    final s = await shiftSummary(shiftId, actualCash);
    final at = nowIso();
    await db.transaction((t) async {
      await t.update('cashier_shifts', {'status': 'closed', 'expected_cash': s.expected, 'actual_cash': actualCash, 'discrepancy': s.discrepancy, 'closing_note': note, 'closed_at': at}, where: "id = ? AND status = 'open'", whereArgs: [shiftId]);
      await _enqueue(t, 'shift', shiftId, {'action': 'close', 'actualCash': actualCash, 'note': note, 'closedAt': at}, key: 'shift-close:$shiftId');
    });
    return s;
  }

  // Sales -------------------------------------------------------------------

  Future<String> _nextDoc(DatabaseExecutor t, String type, String terminal) async {
    await t.rawInsert('INSERT INTO receipt_sequences (doc_type, last_value) VALUES (?, 1) ON CONFLICT (doc_type) DO UPDATE SET last_value = last_value + 1', [type]);
    final r = await t.query('receipt_sequences', where: 'doc_type = ?', whereArgs: [type]);
    return formatDocNumber(type, terminal, r.first['last_value'] as int);
  }

  Future<void> _journal(DatabaseExecutor t, String docType, String docNumber, Object content) async {
    final prev = await t.rawQuery('SELECT hash FROM electronic_journal_entries ORDER BY created_at DESC, rowid DESC LIMIT 1');
    final prevHash = prev.isEmpty ? 'GENESIS' : prev.first['hash'] as String;
    final body = jsonEncode(content);
    await t.insert('electronic_journal_entries', {'id': newId(), 'doc_type': docType, 'doc_number': docNumber, 'content': body, 'prev_hash': prevHash, 'hash': sha256Hex(prevHash + body), 'created_at': nowIso()});
  }

  /// Completes a sale entirely on the device. Never touches the network or a printer.
  Future<SaleReceipt> completeSale({
    required Business business,
    required Staff cashier,
    required List<CartItem> items,
    required List<PaymentInput> payments,
    List<ScPwdClaim> scPwd = const [],
    Discount? orderDiscount,
    String? customerId,
    String channel = 'takeout',
    String? notes,
    String? rxReference,
    Map<String, String>? depositFrom,
    String? fromQuote,
  }) async {
    if (items.any((i) => i.product.rxRequired) && (rxReference?.trim().isEmpty ?? true)) {
      throw ArgumentError('enter the prescription reference (doctor, PRC no., Rx date)');
    }
    final totals = computeCart([for (final i in items) i.toLine()], orderDiscount: orderDiscount, scPwd: scPwd, cfg: business.tax);
    final pay = applyPayments(totals.total, payments);
    final shift = await openShift();
    final saleId = newId();
    final createdAt = DateTime.now().toUtc();
    final at = createdAt.toIso8601String();
    late SaleReceipt receipt;
    final itemIds = [for (final _ in items) newId()];
    final key = 'sale:$saleId';

    await db.transaction((t) async {
      final docNumber = await _nextDoc(t, 'SI', business.terminalCode);
      receipt = SaleReceipt(
        saleId: saleId,
        docNumber: docNumber,
        cashierName: cashier.fullName,
        channel: channel,
        createdAt: createdAt,
        lines: [for (var i = 0; i < items.length; i++) ReceiptLine(items[i].displayName, items[i].quantity, items[i].unitPrice + items[i].modifierTotal, totals.lines[i].gross, totals.lines[i].lineDiscount)],
        totals: {
          'grossSales': totals.grossSales, 'lineDiscounts': totals.lineDiscounts, 'orderDiscount': totals.orderDiscount, 'scPwdDiscount': totals.scPwdDiscount,
          'scPwdVatRemoved': totals.scPwdVatRemoved, 'vatableSales': totals.vatableSales, 'vatAmount': totals.vatAmount, 'vatExemptSales': totals.vatExemptSales, 'total': totals.total,
        },
        payments: [for (final a in pay.applied) (method: a.method, amount: a.amount, tendered: a.tendered, reference: a.reference)],
        change: pay.change,
        scPwd: [for (final c in scPwd) (type: c.type, idNumber: c.idNumber, name: c.name)],
        notes: notes,
      );
      await t.insert('sales', {
        'id': saleId, 'cashier_id': cashier.id, 'shift_id': shift?['id'], 'customer_id': customerId, 'doc_number': docNumber, 'channel': channel, 'status': 'completed',
        'gross_sales': totals.grossSales, 'line_discounts': totals.lineDiscounts, 'sc_pwd_discount': totals.scPwdDiscount, 'sc_pwd_vat_removed': totals.scPwdVatRemoved,
        'order_discount': totals.orderDiscount, 'vatable_sales': totals.vatableSales, 'vat_amount': totals.vatAmount, 'vat_exempt_sales': totals.vatExemptSales,
        'total': totals.total, 'paid': pay.paid, 'change_due': pay.change, 'notes': notes, 'local_created_at': at,
        'receipt': jsonEncode(receipt.toJson()),
        'rx_reference': rxReference,
      });
      for (var i = 0; i < items.length; i++) {
        final r = totals.lines[i];
        await t.insert('sale_items', {'id': itemIds[i], 'sale_id': saleId, 'product_id': items[i].product.id, 'name': items[i].displayName, 'quantity': items[i].quantity, 'unit_price': items[i].unitPrice, 'unit_cost': items[i].product.costPrice, 'modifiers': jsonEncode([for (final m in items[i].modifiers) m.toJson()]), 'gross': r.gross, 'discount': r.gross - r.net, 'net': r.net});
      }
      for (final ap in pay.applied) {
        await t.insert('sale_payments', {'id': newId(), 'sale_id': saleId, 'method': ap.method, 'amount': ap.amount, 'tendered': ap.tendered, 'reference': ap.reference, 'card_last4': ap.cardLast4});
      }
      if (totals.lineDiscounts > 0) await t.insert('sale_discounts', {'id': newId(), 'sale_id': saleId, 'kind': 'line', 'amount': totals.lineDiscounts});
      if (totals.orderDiscount > 0) await t.insert('sale_discounts', {'id': newId(), 'sale_id': saleId, 'kind': 'order', 'amount': totals.orderDiscount, 'reason': orderDiscount?.reason});
      for (final c in scPwd) {
        await t.insert('sale_discounts', {'id': newId(), 'sale_id': saleId, 'kind': c.type == 'SC' ? 'sc' : 'pwd', 'amount': totals.scPwdDiscount, 'id_number': c.idNumber, 'holder_name': c.name});
      }
      final cashKept = pay.applied.where((a) => a.method == 'cash').fold<int>(0, (a, x) => a + x.amount);
      if (shift != null && cashKept > 0) {
        await t.insert('cash_movements', {'id': newId(), 'shift_id': shift['id'], 'type': 'cash_sale', 'amount': cashKept, 'reference_id': saleId, 'user_id': cashier.id, 'created_at': at});
      }
      // Stock: recipe products deduct ingredients; untracked products do not move.
      for (final it in items) {
        final parts = [
          ...(it.product.recipe.isNotEmpty ? [for (final r in it.product.recipe) (id: r.ingredientId, q: r.quantity * it.quantity)] : [(id: it.product.id, q: it.quantity)]),
          // Add-ons linked to an ingredient (extra pearls) use it too.
          for (final m in it.modifiers)
            if (m.ingredientId != null && m.ingredientQty != null) (id: m.ingredientId!, q: m.ingredientQty! * it.quantity),
        ];
        for (final part in parts) {
          final tracked = await t.query('products', columns: ['track_stock'], where: 'id = ?', whereArgs: [part.id]);
          if (tracked.isEmpty || tracked.first['track_stock'] != 1) continue;
          await t.insert('inventory_ledger', {'id': newId(), 'product_id': part.id, 'quantity': -part.q, 'movement_type': 'sale', 'reference_type': 'sale', 'reference_id': saleId, 'user_id': cashier.id, 'created_at': at, 'pending_key': key});
        }
      }
      await _journal(t, 'SI', docNumber, {'saleId': saleId, 'docNumber': docNumber, 'total': totals.total, 'vat': totals.vatAmount, 'scPwd': totals.scPwdDiscount, 'at': at});
      await _enqueue(t, 'sale', saleId, {
        'id': saleId,
        'shiftId': shift?['id'],
        'customerId': customerId,
        'docNumber': docNumber,
        'channel': channel,
        'localCreatedAt': at,
        'lines': [
          for (var i = 0; i < items.length; i++)
            {
              'lineId': items[i].lineId,
              'itemId': itemIds[i],
              'productId': items[i].product.id,
              if (items[i].variant != null) 'variantId': items[i].variant!.id,
              'unitPrice': items[i].unitPrice,
              'quantity': items[i].quantity,
              if (items[i].modifiers.isNotEmpty) 'modifiers': [for (final m in items[i].modifiers) {'modifierId': m.id, 'name': m.name, 'priceDelta': m.priceDelta}],
              if (items[i].discount != null) 'discount': items[i].discount!.toJson(),
            },
        ],
        if (orderDiscount != null) 'orderDiscount': orderDiscount.toJson(),
        if (scPwd.isNotEmpty) 'scPwd': [for (final c in scPwd) c.toJson()],
        'clientTotal': totals.total,
        'payments': [for (final p in payments) p.toJson()],
        if (notes != null) 'notes': notes,
        if (rxReference != null) 'rxReference': rxReference,
        if (depositFrom != null) 'depositFrom': depositFrom,
        if (fromQuote != null) 'fromQuote': fromQuote,
        '_localCashierId': cashier.id,
      }, key: key);
    });

    return receipt;
  }

  /// Receipt as originally issued. Each call is a reprint and is counted.
  Future<SaleReceipt> reprintReceipt(String saleId) async {
    final row = (await db.query('sales', columns: ['receipt'], where: 'id = ?', whereArgs: [saleId])).first;
    final n = int.parse(await getSetting('reprints:$saleId') ?? '0') + 1;
    await setSetting('reprints:$saleId', '$n');
    return SaleReceipt.fromJson(jsonDecode(row['receipt'] as String) as Map<String, dynamic>).reprint(n);
  }

  Future<List<Map<String, Object?>>> salesOn(String manilaDay) => db.rawQuery("SELECT * FROM sales WHERE date(local_created_at, '+8 hours') = ? ORDER BY local_created_at DESC", [manilaDay]);

  Future<Map<String, Object?>> saleDetail(String saleId) async {
    final sale = (await db.query('sales', where: 'id = ?', whereArgs: [saleId])).first;
    return {
      ...sale,
      'items': await db.query('sale_items', where: 'sale_id = ?', whereArgs: [saleId]),
      'payments': await db.query('sale_payments', where: 'sale_id = ?', whereArgs: [saleId]),
      'discounts': await db.query('sale_discounts', where: 'sale_id = ?', whereArgs: [saleId]),
      'refunds': await db.query('sale_refunds', where: 'sale_id = ?', whereArgs: [saleId]),
    };
  }

  /// Refund some or all items. [approver] must be allowed to approve refunds.
  Future<int> refund({required String saleId, required List<({String saleItemId, double quantity})> lines, required String method, required String reason, required Staff approver, required Staff by, required Business business, bool returnToStock = true}) async {
    if (!approver.can('refunds.approve')) throw StateError('${approver.fullName} cannot approve refunds');
    final id = newId();
    final key = 'refund:$id';
    var amount = 0;
    // Read outside the transaction: sqflite blocks calls on `db` while a transaction is open.
    final shift = await openShift();
    await db.transaction((t) async {
      final sale = (await t.query('sales', where: 'id = ?', whereArgs: [saleId])).first;
      if (sale['status'] == 'voided' || sale['status'] == 'refunded') throw StateError('sale is already ${sale['status']}');
      final items = await t.query('sale_items', where: 'sale_id = ?', whereArgs: [saleId]);
      final recorded = <Map<String, Object?>>[];
      for (final l in lines) {
        final it = items.firstWhere((x) => x['id'] == l.saleItemId);
        final qty = (it['quantity'] as num).toDouble();
        final done = (it['refunded_qty'] as num).toDouble();
        if (done + l.quantity > qty + 1e-9) throw StateError('cannot refund more than was sold');
        final net = it['net'] as int;
        // Same formula as the API, so both sides compute the same refund.
        final remainingNet = net - (net * done / qty).round();
        final lineAmount = ((l.quantity - (qty - done)).abs() < 1e-9) ? remainingNet : (net * l.quantity / qty).round();
        amount += lineAmount;
        recorded.add({'saleItemId': l.saleItemId, 'quantity': l.quantity, 'amount': lineAmount});
        await t.update('sale_items', {'refunded_qty': done + l.quantity}, where: 'id = ?', whereArgs: [l.saleItemId]);
        if (returnToStock) {
          await t.insert('inventory_ledger', {'id': newId(), 'product_id': it['product_id'], 'quantity': l.quantity, 'movement_type': 'refund_return', 'reference_type': 'refund', 'reference_id': id, 'user_id': by.id, 'created_at': nowIso(), 'pending_key': key});
        }
      }
      final after = await t.query('sale_items', where: 'sale_id = ?', whereArgs: [saleId]);
      final fully = after.every((x) => (x['refunded_qty'] as num) >= (x['quantity'] as num) - 1e-9);
      await t.update('sales', {'status': fully ? 'refunded' : 'partially_refunded'}, where: 'id = ?', whereArgs: [saleId]);
      final doc = await _nextDoc(t, 'RF', business.terminalCode);
      await t.insert('sale_refunds', {'id': id, 'sale_id': saleId, 'doc_number': doc, 'items': jsonEncode(recorded), 'amount': amount, 'method': method, 'reason': reason, 'approved_by': approver.id, 'created_at': nowIso()});
      if (method == 'cash' && shift != null) {
        await t.insert('cash_movements', {'id': newId(), 'shift_id': shift['id'], 'type': 'cash_refund', 'amount': amount, 'reference_id': id, 'user_id': by.id, 'created_at': nowIso()});
      }
      await _journal(t, 'RF', doc, {'refundId': id, 'saleId': saleId, 'amount': amount, 'reason': reason});
      await _enqueue(t, 'refund', id, {'saleId': saleId, 'reason': reason, 'method': method, 'returnToStock': returnToStock, 'docNumber': doc, 'shiftId': shift?['id'], 'items': [for (final l in lines) {'saleItemId': l.saleItemId, 'quantity': l.quantity}]}, key: key);
    });
    return amount;
  }

  Future<void> voidSale({required String saleId, required String reason, required Staff approver, required Staff by}) async {
    if (!approver.can('voids.approve')) throw StateError('${approver.fullName} cannot approve voids');
    final key = 'void:$saleId';
    final shift = await openShift();
    await db.transaction((t) async {
      final sale = (await t.query('sales', where: 'id = ?', whereArgs: [saleId])).first;
      if (sale['status'] != 'completed') throw StateError('only a sale with no refunds can be voided');
      await t.insert('sale_voids', {'sale_id': saleId, 'reason': reason, 'approved_by': approver.id, 'created_at': nowIso()});
      await t.update('sales', {'status': 'voided'}, where: 'id = ?', whereArgs: [saleId]);
      final moved = await t.query('inventory_ledger', where: "reference_type = 'sale' AND reference_id = ?", whereArgs: [saleId]);
      for (final m in moved) {
        await t.insert('inventory_ledger', {'id': newId(), 'product_id': m['product_id'], 'quantity': -(m['quantity'] as num), 'movement_type': 'adjustment', 'reason': 'void ${sale['doc_number']}', 'reference_type': 'void', 'reference_id': saleId, 'user_id': by.id, 'created_at': nowIso(), 'pending_key': key});
      }
      final cash = await t.rawQuery("SELECT COALESCE(SUM(amount),0) AS a FROM cash_movements WHERE type = 'cash_sale' AND reference_id = ?", [saleId]);
      if (shift != null && (cash.first['a'] as int) > 0) {
        await t.insert('cash_movements', {'id': newId(), 'shift_id': shift['id'], 'type': 'cash_refund', 'amount': cash.first['a'], 'reason': 'void', 'reference_id': saleId, 'user_id': by.id, 'created_at': nowIso()});
      }
      await _journal(t, 'VD', sale['doc_number'] as String, {'saleId': saleId, 'reason': reason});
      await _enqueue(t, 'void', saleId, {'saleId': saleId, 'reason': reason}, key: key);
    });
  }

  // Held orders -------------------------------------------------------------

  Future<void> holdOrder(String label, List<CartItem> items, Staff by) => db.insert('held_orders', {'id': newId(), 'label': label, 'cart': jsonEncode([for (final i in items) i.toJson()]), 'cashier_id': by.id, 'status': 'held', 'created_at': nowIso(), 'updated_at': nowIso()});

  Future<List<Map<String, Object?>>> heldOrders() => db.query('held_orders', where: "status = 'held'", orderBy: 'created_at');

  Future<List<CartItem>> resumeOrder(String id) async {
    final row = (await db.query('held_orders', where: 'id = ?', whereArgs: [id])).first;
    final all = {for (final p in await products(includeIngredients: true)) p.id: p};
    final items = <CartItem>[];
    for (final j in (jsonDecode(row['cart'] as String) as List).cast<Map<String, dynamic>>()) {
      final prod = all[j['productId']];
      if (prod == null) continue; // archived since it was held
      final modIds = ((j['modifierIds'] as List?) ?? const []).cast<String>().toSet();
      items.add(CartItem(
        lineId: j['lineId'] as String,
        product: prod,
        variant: prod.variants.where((v) => v.id == j['variantId']).firstOrNull,
        modifiers: prod.modifiers.where((m) => modIds.contains(m.id)).toList(),
        quantity: (j['quantity'] as num).toDouble(),
        discount: discountFromJson(j['discount'] as Map<String, dynamic>?),
        sent: (j['sent'] as num?)?.toDouble() ?? 0,
      ));
    }
    await db.update('held_orders', {'status': 'resumed', 'updated_at': nowIso()}, where: 'id = ?', whereArgs: [id]);
    return items;
  }

  Future<void> cancelHeld(String id) => db.update('held_orders', {'status': 'cancelled', 'updated_at': nowIso()}, where: 'id = ?', whereArgs: [id]);

  // Restaurant: tables and kitchen -------------------------------------------

  Future<List<Map<String, Object?>>> diningTables() => db.query('dining_tables', where: 'archived_at IS NULL', orderBy: 'sort_order, label');

  Future<void> saveTable(String label, int seats, {String? id}) async {
    final tid = id ?? newId();
    await db.transaction((t) async {
      await t.insert('dining_tables', {'id': tid, 'label': label, 'seats': seats}, conflictAlgorithm: ConflictAlgorithm.replace);
      await _enqueue(t, 'table', tid, {'label': label, 'seats': seats}, key: 'table:$tid:${DateTime.now().microsecondsSinceEpoch}');
    });
  }

  /// Each table with its open order, if any.
  Future<List<({Map<String, Object?> table, Map<String, Object?>? order})>> tableBoard() async {
    final tables = await diningTables();
    final orders = await db.query('held_orders', where: "status = 'held' AND table_id IS NOT NULL");
    return [for (final t in tables) (table: t, order: orders.where((o) => o['table_id'] == t['id']).firstOrNull)];
  }

  /// Saves the cart as the table's open order. Returns the held order id.
  Future<String> saveTableOrder({required String tableId, required String label, required List<CartItem> items, required Staff by, int? guests, String? heldId}) async {
    final id = heldId ?? newId();
    await db.insert(
      'held_orders',
      {'id': id, 'label': label, 'cart': jsonEncode([for (final i in items) i.toJson()]), 'cashier_id': by.id, 'status': 'held', 'table_id': tableId, 'guests': guests, 'created_at': nowIso(), 'updated_at': nowIso()},
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
    return id;
  }

  Future<void> moveTableOrder(String heldId, String toTableId) async {
    final busy = await db.query('held_orders', where: "table_id = ? AND status = 'held'", whereArgs: [toTableId]);
    if (busy.isNotEmpty) throw StateError('that table already has an order');
    await db.update('held_orders', {'table_id': toTableId, 'updated_at': nowIso()}, where: 'id = ?', whereArgs: [heldId]);
  }

  /// Creates a kitchen ticket with the next number for today (restarts daily;
  /// also the pickup number for fast food). Two offline tablets in one branch
  /// can produce the same number; the ticket ids stay distinct.
  /// Saves the order number on a stored receipt, so reprints show it too.
  Future<void> setReceiptOrderNumber(SaleReceipt r, int n) async {
    await db.update('sales', {'receipt': jsonEncode(r.withOrderNumber(n).toJson())}, where: 'id = ?', whereArgs: [r.saleId]);
  }

  Future<int> sendToKitchen({required List<({String name, double quantity, List<String> modifiers})> items, String? tableLabel, String? label, required String channel, required String sourceId}) async {
    final id = newId();
    final day = manilaDate();
    late int number;
    final at = nowIso();
    await db.transaction((t) async {
      await t.rawInsert('INSERT INTO daily_counters (business_date, kind, last_value) VALUES (?, ?, 1) ON CONFLICT (business_date, kind) DO UPDATE SET last_value = last_value + 1', [day, 'kitchen']);
      number = (await t.query('daily_counters', where: 'business_date = ? AND kind = ?', whereArgs: [day, 'kitchen'])).first['last_value'] as int;
      final itemsJson = [for (final i in items) {'name': i.name, 'quantity': i.quantity, 'modifiers': [for (final m in i.modifiers) {'name': m}]}];
      await t.insert('kitchen_tickets', {'id': id, 'ticket_number': number, 'status': 'queued', 'table_label': tableLabel, 'label': label, 'channel': channel, 'items': jsonEncode(itemsJson), 'business_date': day, 'created_at': at, 'updated_at': at});
      await _enqueue(t, 'kitchen_ticket', id, {'sourceType': 'held_order', 'sourceId': sourceId, 'ticketNumber': number, 'tableLabel': tableLabel, 'label': label, 'channel': channel, 'createdAt': at, 'items': itemsJson});
    });
    return number;
  }

  Future<List<Map<String, Object?>>> kitchenQueue() => db.query('kitchen_tickets', where: "status IN ('queued','preparing','ready') AND business_date >= ?", whereArgs: [manilaDate(DateTime.now().subtract(const Duration(days: 1)))], orderBy: 'created_at');

  Future<void> setTicketStatus(String id, String status) async {
    await db.transaction((t) async {
      await t.update('kitchen_tickets', {'status': status, 'updated_at': nowIso()}, where: 'id = ?', whereArgs: [id]);
      await _enqueue(t, 'kitchen_ticket_status', id, {'status': status}, key: 'kitchen_ticket_status:$id:$status');
    });
  }

  // Expenses ----------------------------------------------------------------

  Future<void> addExpense(String category, int amount, String method, String? description, Staff by) async {
    final id = newId();
    final date = manilaDate();
    await db.transaction((t) async {
      await t.insert('expenses', {'id': id, 'category': category, 'description': description, 'amount': amount, 'expense_date': date, 'payment_method': method, 'recorded_by': by.id, 'created_at': nowIso()});
      await _enqueue(t, 'expense', id, {'category': category, 'description': description, 'amount': amount, 'expenseDate': date, 'paymentMethod': method}..removeWhere((k, v) => v == null));
    });
  }

  Future<List<Map<String, Object?>>> expensesOn(String day) => db.query('expenses', where: 'expense_date = ?', whereArgs: [day], orderBy: 'created_at DESC');

  // Reports and readings ----------------------------------------------------

  Future<Map<String, Object?>> dailyTotals(String day) async {
    const counted = "status != 'voided'";
    final s = (await db.rawQuery('''
      SELECT COUNT(*) AS transactions, MIN(doc_number) AS first_doc, MAX(doc_number) AS last_doc,
             COALESCE(SUM(gross_sales),0) AS gross_sales, COALESCE(SUM(line_discounts + order_discount),0) AS regular_discounts,
             COALESCE(SUM(sc_pwd_discount),0) AS sc_pwd_discounts, COALESCE(SUM(sc_pwd_vat_removed),0) AS sc_pwd_vat_exemption,
             COALESCE(SUM(vatable_sales),0) AS vatable_sales, COALESCE(SUM(vat_amount),0) AS vat_amount,
             COALESCE(SUM(vat_exempt_sales),0) AS vat_exempt_sales, COALESCE(SUM(total),0) AS total_sales
        FROM sales WHERE date(local_created_at, '+8 hours') = ? AND $counted''', [day])).first;
    final voids = (await db.rawQuery("SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS amount FROM sales WHERE date(local_created_at, '+8 hours') = ? AND status = 'voided'", [day])).first;
    final refunds = (await db.rawQuery("SELECT COUNT(*) AS n, COALESCE(SUM(amount),0) AS amount FROM sale_refunds WHERE date(created_at, '+8 hours') = ?", [day])).first;
    final payments = await db.rawQuery("SELECT p.method, COUNT(*) AS count, SUM(p.amount) AS amount FROM sale_payments p JOIN sales s ON s.id = p.sale_id WHERE date(s.local_created_at, '+8 hours') = ? AND s.$counted GROUP BY p.method", [day]);
    final top = await db.rawQuery("SELECT i.name, SUM(i.quantity - i.refunded_qty) AS qty, SUM(i.net) AS net FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE date(s.local_created_at, '+8 hours') = ? AND s.$counted GROUP BY i.product_id ORDER BY net DESC LIMIT 10", [day]);
    final expenses = (await db.rawQuery('SELECT COALESCE(SUM(amount),0) AS a FROM expenses WHERE expense_date = ?', [day])).first['a'] as int;
    return {...s, 'voids': voids, 'refunds': refunds, 'payments': payments, 'top_products': top, 'expenses': expenses, 'net_sales': (s['total_sales'] as int) - (refunds['amount'] as int)};
  }

  Future<Map<String, Object?>> reading(String kind, String day, Staff by) async {
    final totals = await dailyTotals(day);
    final lastZ = await db.query('daily_readings', where: "kind = 'Z'", orderBy: 'created_at DESC', limit: 1);
    final before = lastZ.isEmpty ? 0 : lastZ.first['grand_total_after'] as int;
    final after = before + (totals['net_sales'] as int);
    final zCounter = kind == 'Z' ? (lastZ.isEmpty ? 0 : lastZ.first['z_counter'] as int) + 1 : null;
    if (kind == 'Z') {
      if (await openShift() != null) throw StateError('close the shift before the Z-reading');
      try {
        await db.insert('daily_readings', {'id': newId(), 'kind': 'Z', 'z_counter': zCounter, 'business_date': day, 'totals': jsonEncode(totals), 'grand_total_before': before, 'grand_total_after': after, 'generated_by': by.id, 'created_at': nowIso()});
      } on DatabaseException catch (e) {
        if (e.isUniqueConstraintError()) throw StateError('a Z-reading already exists for $day');
        rethrow;
      }
    }
    return {...totals, 'kind': kind, 'business_date': day, 'z_counter': zCounter, 'grand_total_before': before, 'grand_total_after': after};
  }

  // Cloud pull --------------------------------------------------------------

  Future<void> applyPull(Map<String, dynamic> data) async {
    await db.transaction((t) async {
      for (final c in (data['categories'] as List? ?? const []).cast<Map<String, dynamic>>()) {
        await t.insert('product_categories', {'id': c['id'], 'name': c['name'], 'sort_order': c['sort_order'] ?? 0, 'archived_at': c['archived_at'], 'version': c['version'] ?? 1, 'updated_at': c['updated_at']}, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      // Pending local edits win on the device until the server answers; skip those products.
      final pendingProducts = (await t.rawQuery("SELECT entity_id FROM pending_ops WHERE entity = 'product'")).map((r) => r['entity_id']).toSet();
      for (final pr in (data['products'] as List? ?? const []).cast<Map<String, dynamic>>()) {
        if (pendingProducts.contains(pr['id'])) continue;
        await t.insert('products', {
          for (final k in ['id', 'category_id', 'name', 'sku', 'barcode', 'unit', 'cost_price', 'selling_price', 'track_stock', 'min_stock', 'vat_exempt', 'is_ingredient', 'rx_required', 'is_service', 'price_tiers', 'archived_at', 'version', 'created_at', 'updated_at']) k: pr[k] ?? (k == 'rx_required' || k == 'is_service' ? 0 : null),
        }, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      for (final id in (data['deletedProductIds'] as List? ?? const [])) {
        await t.update('products', {'archived_at': nowIso()}, where: 'id = ?', whereArgs: [id]);
      }
      if (data['recipes'] != null) {
        final rscope = data['optionProductIds'] as List?;
        if (rscope == null) {
          await t.delete('product_recipes');
        } else {
          for (final id in rscope) {
            await t.delete('product_recipes', where: 'product_id = ?', whereArgs: [id]);
          }
        }
        for (final r in (data['recipes'] as List).cast<Map<String, dynamic>>()) {
          await t.insert('product_recipes', {'product_id': r['product_id'], 'ingredient_id': r['ingredient_id'], 'quantity': r['quantity']});
        }
      }
      // Options: a full pull replaces all; a delta replaces them for the listed products.
      // Products with unsent local option edits keep the local version.
      final pendingOptions = (await t.rawQuery("SELECT entity_id FROM pending_ops WHERE entity = 'product_options'")).map((r) => r['entity_id']).toSet();
      final scope = data['optionProductIds'] as List?;
      if (data['variants'] != null) {
        if (scope == null) {
          await t.delete('product_variants', where: pendingOptions.isEmpty ? null : 'product_id NOT IN (${List.filled(pendingOptions.length, '?').join(',')})', whereArgs: pendingOptions.isEmpty ? null : pendingOptions.toList());
          await t.delete('product_modifiers', where: pendingOptions.isEmpty ? null : 'product_id NOT IN (${List.filled(pendingOptions.length, '?').join(',')})', whereArgs: pendingOptions.isEmpty ? null : pendingOptions.toList());
        } else {
          for (final id in scope.where((id) => !pendingOptions.contains(id))) {
            await t.delete('product_variants', where: 'product_id = ?', whereArgs: [id]);
            await t.delete('product_modifiers', where: 'product_id = ?', whereArgs: [id]);
          }
        }
        for (final v in (data['variants'] as List).cast<Map<String, dynamic>>()) {
          if (pendingOptions.contains(v['product_id'])) continue;
          await t.insert('product_variants', {'id': v['id'], 'product_id': v['product_id'], 'name': v['name'], 'price_delta': v['price_delta'], 'sort_order': v['sort_order'] ?? 0}, conflictAlgorithm: ConflictAlgorithm.replace);
        }
        for (final m in (data['modifiers'] as List? ?? const []).cast<Map<String, dynamic>>()) {
          if (pendingOptions.contains(m['product_id'])) continue;
          await t.insert('product_modifiers', {for (final k in ['id', 'product_id', 'group_name', 'name', 'price_delta', 'ingredient_id', 'ingredient_qty', 'min_select', 'max_select', 'sort_order']) k: m[k]}, conflictAlgorithm: ConflictAlgorithm.replace);
        }
      }
      // Photos: record ones this device has not seen; the sync service downloads the files.
      for (final im in (data['images'] as List? ?? const []).cast<Map<String, dynamic>>()) {
        await t.insert('product_images', {'id': im['id'], 'product_id': im['product_id'], 'local_path': '', 'sort_order': im['sort_order'] ?? 0, 'uploaded': 1, 'created_at': nowIso()}, conflictAlgorithm: ConflictAlgorithm.ignore);
      }
      for (final c in (data['customers'] as List? ?? const []).cast<Map<String, dynamic>>()) {
        await t.insert('customers', {'id': c['id'], 'name': c['name'], 'contact_number': c['contact_number'], 'email': c['email'], 'notes': c['notes'], 'sc_pwd_type': c['sc_pwd_type'], 'sc_pwd_id': c['sc_pwd_id'], 'created_at': c['created_at'], 'updated_at': c['updated_at']}, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      if (data['inventory'] != null) {
        final at = nowIso();
        for (final i in (data['inventory'] as List).cast<Map<String, dynamic>>()) {
          await t.insert('cloud_stock', {'product_id': i['product_id'], 'on_hand': i['on_hand'], 'synced_at': at}, conflictAlgorithm: ConflictAlgorithm.replace);
        }
      }
      final pendingTables = (await t.rawQuery("SELECT entity_id FROM pending_ops WHERE entity = 'table'")).map((r) => r['entity_id']).toSet();
      for (final tb in (data['tables'] as List? ?? const []).cast<Map<String, dynamic>>()) {
        if (pendingTables.contains(tb['id'])) continue;
        await t.insert('dining_tables', {'id': tb['id'], 'label': tb['label'], 'seats': tb['seats'], 'sort_order': tb['sort_order'] ?? 0, 'archived_at': tb['archived_at']}, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      await setSetting('pull_cursor', '${data['cursor']}', t);
    });
    if (data['staff'] != null) await mergeCloudStaff((data['staff'] as List).cast<Map<String, dynamic>>());
  }

  // Backup and restore -------------------------------------------------------

  /// Copies the database to [targetDir] after a checkpoint, scrubs live cloud
  /// session tokens when [scrubTokens] is true, and returns the file and its SHA-256.
  Future<({File file, String sha256})> backupTo(String targetDir, {bool scrubTokens = true}) async {
    await db.rawQuery('PRAGMA wal_checkpoint(TRUNCATE)');
    final name = 'precodes-backup-${DateTime.now().toIso8601String().replaceAll(':', '-').substring(0, 19)}.sqlite';
    final out = await File(path).copy(p.join(targetDir, name));
    if (scrubTokens) {
      final copyDb = await openDatabase(out.path);
      try {
        await copyDb.delete('settings', where: "key IN ('access_token','refresh_token')");
        await copyDb.execute('VACUUM');
      } finally {
        await copyDb.close();
      }
    }
    final digest = sha256HexBytes(await out.readAsBytes());
    await File('${out.path}.sha256').writeAsString(digest);
    await setSetting('last_backup_at', nowIso());
    return (file: out, sha256: digest);
  }

  /// Checks that a file is a AsensoPro database before it replaces the current one.
  static Future<void> validateBackup(String file) async {
    final probe = await openReadOnlyDatabase(file);
    try {
      final t = await probe.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('sales','pending_ops','settings')");
      if (t.length != 3) throw const FormatException('this file is not a AsensoPro backup');
      final ok = await probe.rawQuery('PRAGMA integrity_check');
      if (ok.first.values.first != 'ok') throw const FormatException('backup file is damaged');
    } finally {
      await probe.close();
    }
  }
}
