// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import '../core/rules.dart';
import '../data/crypto_util.dart';
import '../data/models.dart';
import '../data/store.dart';
import 'api_client.dart';

Future<String> imagesDirectory() async => '${(await getApplicationDocumentsDirectory()).path}/product_images';

/// The app's build-time copy of the API's LICENSE_PUBLIC_JWK.
/// Override with: flutter build apk --dart-define=LICENSE_PUBLIC_JWK='{"kty":"OKP",...}'
const licensePublicJwk = String.fromEnvironment(
  'LICENSE_PUBLIC_JWK',
  defaultValue: '{"key_ops":["verify"],"ext":true,"crv":"Ed25519","x":"xw9WnKB5ilHwIyBa2K7GU33NwdreQuawSUVWkAw_wBI","kty":"OKP"}',
);

enum SyncState { standalone, synced, pending, syncing, failed, attention }

/// Sends pending work and pulls cloud changes. Follows docs/offline-sync.md:
/// a local op is deleted only after the server answers applied, duplicate or
/// conflict for it; anything else keeps it on the device.
class SyncService extends ChangeNotifier {
  SyncService(this.store, this.api);
  final LocalStore store;
  final ApiClient api;

  SyncState state = SyncState.standalone;
  String? lastError;
  DateTime? lastSyncAt;
  Map<String, int> counts = const {};
  LicenseEvaluation? license;
  Timer? _timer;
  bool _running = false;

  Future<bool> get connected async => (await store.getSetting('device_id')) != null;

  Future<void> start() async {
    await store.recoverInterruptedSync();
    await refreshStatus();
    _timer?.cancel();
    unawaited(run());
  }

  // Cloudflare's free plan allows 100,000 API requests a day across every
  // customer, so each tablet syncs only as often as it needs to:
  // every 45 s while the counter is busy or a kitchen screen depends on it,
  // every 4 minutes when quiet. A sale or kitchen change syncs right away
  // (AppState calls run()). The license heartbeat runs every 30 minutes.
  static const busyInterval = Duration(seconds: 45);
  static const quietInterval = Duration(minutes: 4);
  static const heartbeatEvery = Duration(minutes: 30);
  DateTime _lastActivity = DateTime.fromMillisecondsSinceEpoch(0);
  DateTime _lastHeartbeat = DateTime.fromMillisecondsSinceEpoch(0);
  bool liveScreens = false;

  /// Set by AppState so a new layout or brand from the cloud redraws the app.
  VoidCallback? onBusinessChanged;

  /// Call when the cashier does something that other devices should see soon.
  void touch() => _lastActivity = DateTime.now();

  void _scheduleNext() {
    _timer?.cancel();
    final busy = liveScreens || DateTime.now().difference(_lastActivity) < const Duration(minutes: 10);
    _timer = Timer(busy ? busyInterval : quietInterval, () => unawaited(run()));
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> refreshStatus() async {
    counts = await store.opCounts();
    if (!await connected) {
      state = SyncState.standalone;
    } else if ((counts['requires_attention'] ?? 0) > 0) {
      state = SyncState.attention;
    } else if ((counts['failed'] ?? 0) > 0) {
      state = SyncState.failed;
    } else if ((counts['pending'] ?? 0) > 0) {
      state = SyncState.pending;
    } else if (!_running) {
      state = SyncState.synced;
    }
    license = await evaluateStoredLicense();
    notifyListeners();
  }

  /// Offline license check from the last signed token. Standalone devices that
  /// were never connected run on a 14-day local trial counted from setup.
  Future<LicenseEvaluation> evaluateStoredLicense() async {
    final token = await store.getSetting('license_token');
    final lastContact = DateTime.tryParse(await store.getSetting('last_server_contact') ?? '');
    final now = DateTime.now().toUtc();
    final lastServerTime = DateTime.tryParse(await store.getSetting('last_server_time') ?? '');
    if (lastServerTime != null && now.isBefore(lastServerTime.subtract(const Duration(hours: 1)))) {
      return const LicenseEvaluation(LicenseMode.restricted, ['device clock is earlier than the last server time; fix the date and time']);
    }
    if (token == null || licensePublicJwk.isEmpty) {
      final setup = DateTime.tryParse(await store.getSetting('setup_at') ?? '') ?? now;
      final days = now.difference(setup).inDays;
      if (days > 14) return const LicenseEvaluation(LicenseMode.restricted, ['local trial ended; connect to AsensoPro cloud with a license key']);
      if (days > 10) return LicenseEvaluation(LicenseMode.grace, ['local trial ends in ${14 - days} day(s)']);
      return const LicenseEvaluation(LicenseMode.full, []);
    }
    try {
      final payload = await verifyLicenseToken(token, licensePublicJwk);
      return evaluateLicense(payload, now, lastContact ?? now);
    } on FormatException catch (e) {
      return LicenseEvaluation(LicenseMode.restricted, [e.message]);
    }
  }

  // Connecting ----------------------------------------------------------------

  /// Creates a cloud account for this standalone business (onboarding steps 1-7 on the server).
  Future<void> createCloudAccount({required String apiUrl, required Business business, required String ownerName, required String email, required String password, required String contactNumber, String? licenseKey}) async {
    await store.setSetting('api_url', apiUrl.replaceAll(RegExp(r'/+$'), ''));
    final r = await api.call('POST', '/api/v1/auth/register', auth: false, body: {
      'email': email,
      'password': password,
      'businessName': business.name,
      'ownerName': ownerName,
      'contactNumber': contactNumber,
      'address': business.address,
      'businessType': business.businessType,
      if (business.industry != null) 'industry': business.industry,
      if (business.industry == 'custom') 'industryLabel': business.industryLabel,
      'deploymentMode': 'standalone_tablet',
      'vatRegistered': business.vatRegistered,
      if (business.tin != null) 'tin': business.tin,
      if (licenseKey != null && licenseKey.isNotEmpty) 'licenseKey': licenseKey,
    }) as Map<String, dynamic>;
    await api.saveTokens(r);
    await _registerThisDevice(branchId: r['branchId'] as String, business: business, email: email, password: password);
  }

  /// Joins an existing cloud business (another branch, or a second terminal).
  Future<void> connectExisting({required String apiUrl, required String email, required String password, required Business business, String? branchId, String? totp}) async {
    await store.setSetting('api_url', apiUrl.replaceAll(RegExp(r'/+$'), ''));
    await api.login(email, password, totp: totp);
    final branches = (await api.call('GET', '/api/v1/branches') as List).cast<Map<String, dynamic>>();
    if (branches.isEmpty) throw const ApiException(403, 'no_branch', 'this account has no branch assigned');
    await _registerThisDevice(branchId: branchId ?? branches.first['id'] as String, business: business, email: email, password: password, totp: totp);
  }

  Future<void> _registerThisDevice({required String branchId, required Business business, required String email, required String password, String? totp}) async {
    var fingerprint = await store.getSetting('device_fingerprint');
    if (fingerprint == null) {
      fingerprint = '${Platform.operatingSystem}-${List.generate(16, (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0')).join()}';
      await store.setSetting('device_fingerprint', fingerprint);
    }
    final dev = await api.call('POST', '/api/v1/devices', body: {
      'branchId': branchId,
      'name': '${business.name} ${business.terminalCode}',
      'platform': Platform.isAndroid ? 'android' : Platform.isIOS ? 'ios' : Platform.isWindows ? 'windows' : Platform.isMacOS ? 'macos' : 'linux',
      'hardwareFingerprint': fingerprint,
      // Keep the local document prefix so receipts issued offline keep their numbers.
      'terminalCode': business.terminalCode,
    }) as Map<String, dynamic>;
    await store.setSetting('device_id', dev['deviceId'] as String);
    await store.setSetting('branch_id', branchId);
    await store.setSetting('license_token', dev['licenseToken'] as String);
    await store.setSetting('last_server_contact', DateTime.now().toUtc().toIso8601String());
    // Sessions bound to the device end if the device is revoked.
    await api.login(email, password, deviceId: dev['deviceId'] as String, totp: totp);
    final me = await api.call('GET', '/api/v1/auth/me') as Map<String, dynamic>;
    final owner = (await store.staff()).where((s) => s.role == 'owner' && s.serverId == null);
    if (owner.isNotEmpty && me['isOwner'] == true) await store.linkStaffToServer(owner.first.id, (me['user'] as Map)['id'] as String);
    await run();
  }

  Future<void> disconnect() async {
    for (final k in ['device_id', 'branch_id', 'access_token', 'refresh_token', 'pull_cursor']) {
      await store.setSetting(k, null);
    }
    await refreshStatus();
  }

  // Running -------------------------------------------------------------------

  Future<void> run() async {
    if (_running) return;
    if (!await connected) {
      _scheduleNext();
      return refreshStatus();
    }
    _running = true;
    state = SyncState.syncing;
    notifyListeners();
    try {
      await _push();
      await _pull();
      await _syncImages();
      if (DateTime.now().difference(_lastHeartbeat) >= heartbeatEvery) {
        await _heartbeat();
        _lastHeartbeat = DateTime.now();
      }
      await store.setSetting('last_server_contact', DateTime.now().toUtc().toIso8601String());
      lastError = null;
      lastSyncAt = DateTime.now();
    } on ApiException catch (e) {
      lastError = e.message;
    } finally {
      _running = false;
      _scheduleNext();
      await refreshStatus();
    }
  }

  Future<Map<String, Object?>> _prepare(Map<String, Object?> op) async {
    final payload = Map<String, Object?>.from(jsonDecode(op['payload'] as String) as Map);
    payload['branchId'] ??= await store.getSetting('branch_id');
    final localCashier = payload.remove('_localCashierId') as String?;
    if (localCashier != null) {
      final serverId = await store.serverIdForStaff(localCashier);
      // Staff created only on this tablet have no server account; the server
      // then records the signed-in owner as the cashier.
      if (serverId != null) payload['cashierId'] = serverId;
    }
    return {'idempotencyKey': op['idempotency_key'], 'entity': op['entity'], 'entityId': op['entity_id'], if (op['base_version'] != null) 'baseVersion': op['base_version'], 'createdAt': op['created_at'], 'payload': payload};
  }

  Future<void> _push() async {
    final deviceId = await store.getSetting('device_id');
    while (true) {
      final ops = await store.dueOps(100);
      if (ops.isEmpty) return;
      final keys = [for (final o in ops) o['idempotency_key'] as String];
      await store.markOps(keys, 'syncing');
      Map<String, dynamic> res;
      try {
        res = await api.call('POST', '/api/v1/sync/push', body: {'deviceId': deviceId, 'operations': [for (final o in ops) await _prepare(o)]}) as Map<String, dynamic>;
      } catch (_) {
        await store.markOps(keys, 'pending');
        rethrow;
      }
      final answered = <String>{};
      var stop = false;
      for (final r in (res['results'] as List).cast<Map<String, dynamic>>()) {
        final key = r['idempotencyKey'] as String;
        answered.add(key);
        if (safeToClearLocal(r['result'] as String)) {
          await store.deleteOp(key);
        } else {
          await store.failOp(key, r['error'] as String? ?? 'rejected', r['retryable'] == true);
          stop = true;
        }
      }
      await store.markOps(keys.where((k) => !answered.contains(k)).toList(), 'pending');
      final serverTime = res['serverTime'] as String?;
      if (serverTime != null) await store.setSetting('last_server_time', serverTime);
      if (stop || answered.length < ops.length) return;
    }
  }

  Future<void> _pull() async {
    final since = await store.getSetting('pull_cursor') ?? '0';
    final branch = await store.getSetting('branch_id');
    final data = await api.call('GET', '/api/v1/sync/pull?since=$since&branchId=$branch') as Map<String, dynamic>;
    await store.applyPull(data);
    // Modules switched on in the dashboard (Settings → Modules) apply here too.
    final biz = data['business'] as Map<String, dynamic>?;
    final local = await store.business();
    // Features, tab order and white label set in the Business Builder apply here too.
    if (biz != null && local != null) {
      final mods = biz['enabled_modules'] == null ? null : (jsonDecode(biz['enabled_modules'] as String) as List).cast<String>();
      final layout = biz['tablet_layout'] == null ? const <String>[] : (jsonDecode(biz['tablet_layout'] as String) as List).cast<String>();
      final brand = biz['brand'] == null ? const <String, String>{} : (jsonDecode(biz['brand'] as String) as Map).map((k, v) => MapEntry('$k', '$v'));
      await store.saveBusiness(local.copyWith(modules: mods, tabletLayout: layout, brand: brand));
      onBusinessChanged?.call();
    }
  }

  /// Photos move outside the JSON sync: upload new ones, remove deleted ones,
  /// download ones added on other devices. A failure here never blocks sales data.
  Future<void> _syncImages() async {
    for (final im in await store.imagesToUpload()) {
      try {
        final bytes = await File(im['local_path'] as String).readAsBytes();
        await api.upload('/api/v1/products/${im['product_id']}/images?id=${im['id']}', bytes, 'image/jpeg');
        await store.markImageUploaded(im['id'] as String);
      } on ApiException catch (e) {
        if (!e.retryable) await store.markImageUploaded(im['id'] as String); // e.g. too large; keep it local only
      } on FileSystemException {
        await store.purgeImage(im['id'] as String);
      }
    }
    for (final im in await store.imagesToDelete()) {
      try {
        await api.call('DELETE', '/api/v1/products/${im['product_id']}/images/${im['id']}');
      } on ApiException catch (e) {
        if (e.retryable) continue;
      }
      await store.purgeImage(im['id'] as String);
    }
    final dir = await imagesDirectory();
    for (final im in await store.imagesToDownload()) {
      try {
        final bytes = await api.download('/api/v1/products/${im['product_id']}/images/${im['id']}');
        final f = File('$dir/${im['id']}.jpg');
        await f.create(recursive: true);
        await f.writeAsBytes(bytes);
        await store.setImagePath(im['id'] as String, f.path);
      } on ApiException catch (e) {
        if (e.status == 404) await store.purgeImage(im['id'] as String);
      }
    }
  }

  Future<void> _heartbeat() async {
    final deviceId = await store.getSetting('device_id');
    final r = await api.call('POST', '/api/v1/devices/$deviceId/heartbeat', body: {'appVersion': '0.1.0'}) as Map<String, dynamic>;
    await store.setSetting('license_token', r['licenseToken'] as String);
    await store.setSetting('last_server_contact', DateTime.now().toUtc().toIso8601String());
    await store.setSetting('last_server_time', r['serverTime'] as String);
  }
}
