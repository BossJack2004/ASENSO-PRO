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
import 'package:flutter/widgets.dart';
import 'package:path_provider/path_provider.dart';

import '../core/rules.dart';
import '../data/crypto_util.dart';
import '../data/models.dart';
import '../data/store.dart';
import '../version.dart';
import 'api_client.dart';

Future<String> imagesDirectory() async => '${(await getApplicationDocumentsDirectory()).path}/product_images';

/// The app's build-time copy of the API's LICENSE_PUBLIC_JWK.
/// Override with: flutter build apk --dart-define=LICENSE_PUBLIC_JWK='{"kty":"OKP",...}'
const licensePublicJwk = String.fromEnvironment(
  'LICENSE_PUBLIC_JWK',
  defaultValue: '{"key_ops":["verify"],"ext":true,"crv":"Ed25519","x":"xw9WnKB5ilHwIyBa2K7GU33NwdreQuawSUVWkAw_wBI","kty":"OKP"}',
);

/// Where the app finds AsensoPro cloud. Set at build time with
/// --dart-define=DEFAULT_API_URL=...; nobody types it in.
const defaultApiUrl = String.fromEnvironment('DEFAULT_API_URL', defaultValue: kDebugMode ? 'http://127.0.0.1:8787' : 'https://asensopro.pages.dev');

/// A code this device is showing as a QR, waiting for someone on the website to approve it.
class DevicePairing {
  const DevicePairing({required this.id, required this.code, required this.secret, required this.connectUrl, required this.expiresAt, this.pollSeconds = 4});
  final String id;
  final String code;
  final String secret;

  /// What the QR holds: the website's Connect a device page with the code filled in.
  final String connectUrl;
  final DateTime expiresAt;
  final int pollSeconds;

  /// ABCD-EFGH, easier to read aloud and type.
  String get prettyCode => code.length == 8 ? '${code.substring(0, 4)}-${code.substring(4)}' : code;
  bool get expired => !DateTime.now().toUtc().isBefore(expiresAt);

  factory DevicePairing.fromJson(Map<String, dynamic> j) => DevicePairing(
        id: j['pairingId'] as String,
        code: j['code'] as String,
        secret: j['secret'] as String,
        connectUrl: j['connectUrl'] as String,
        expiresAt: DateTime.parse(j['expiresAt'] as String).toUtc(),
        pollSeconds: (j['pollSeconds'] as num?)?.toInt() ?? 4,
      );
}

enum SyncState { standalone, synced, pending, syncing, failed, attention }

/// Sends pending work and pulls cloud changes. Follows docs/offline-sync.md:
/// a local op is deleted only after the server answers applied, duplicate or
/// conflict for it; anything else keeps it on the device.
class SyncService extends ChangeNotifier with WidgetsBindingObserver {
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
    if (!_observing) {
      WidgetsBinding.instance.addObserver(this);
      _observing = true;
    }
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
  static const busyInterval = Duration(seconds: 20);
  static const quietInterval = Duration(minutes: 4);
  static const heartbeatEvery = Duration(minutes: 30);
  DateTime _lastActivity = DateTime.fromMillisecondsSinceEpoch(0);
  DateTime _lastHeartbeat = DateTime.fromMillisecondsSinceEpoch(0);
  bool liveScreens = false;

  /// Set by AppState so a new layout or brand from the cloud redraws the app.
  VoidCallback? onBusinessChanged;

  /// Call when the cashier does something that other devices should see soon.
  void touch() => _lastActivity = DateTime.now();

  /// False after a sync could not reach the server. While offline the app
  /// tries again soon (10 s, doubling to a minute) so records upload within
  /// moments of the internet coming back, instead of at the next quiet tick.
  bool online = true;
  bool _observing = false;
  int _offlineTries = 0;

  void _scheduleNext() {
    _timer?.cancel();
    if (!online) {
      final wait = Duration(seconds: (10 * (1 << _offlineTries.clamp(0, 3))).clamp(10, 60));
      _timer = Timer(wait, () => unawaited(run()));
      return;
    }
    final busy = liveScreens || DateTime.now().difference(_lastActivity) < const Duration(minutes: 10);
    _timer = Timer(busy ? busyInterval : quietInterval, () => unawaited(run()));
  }

  /// Back in the app (unlocked tablet, restored window): sync now.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(run());
  }

  @override
  void dispose() {
    // Only an app that called start() is watching the app lifecycle.
    if (_observing) WidgetsBinding.instance.removeObserver(this);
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
  //
  // Accounts are made on the website. A device joins a business by showing a
  // QR code that someone signed in on the website scans and approves; the app
  // never asks for an email, password, server address or license key.

  Future<String> _fingerprint() async {
    var fingerprint = await store.getSetting('device_fingerprint');
    if (fingerprint == null) {
      fingerprint = '${Platform.operatingSystem}-${List.generate(16, (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0')).join()}';
      await store.setSetting('device_fingerprint', fingerprint);
    }
    return fingerprint;
  }

  /// Asks the server for a code to show as a QR.
  Future<DevicePairing> startPairing() async {
    if (await store.getSetting('api_url') == null) await store.setSetting('api_url', defaultApiUrl);
    // A device that already sold on its own keeps its name and receipt prefix.
    final local = await store.business();
    final r = await api.call('POST', '/api/v1/device-pairings', auth: false, body: {
      'platform': Platform.isAndroid ? 'android' : Platform.isIOS ? 'ios' : Platform.isWindows ? 'windows' : Platform.isMacOS ? 'macos' : 'linux',
      'hardwareFingerprint': await _fingerprint(),
      'appVersion': appVersion,
      if (local != null) 'name': '${local.name} ${local.terminalCode}',
      if (local != null) 'terminalCode': local.terminalCode,
    }) as Map<String, dynamic>;
    return DevicePairing.fromJson(r);
  }

  /// Null while nobody has approved the code yet; the registration once they have.
  /// Throws [ApiException] with code `pairing_expired` when a new code is needed.
  Future<Map<String, dynamic>?> checkPairing(DevicePairing p) async {
    final r = await api.call('POST', '/api/v1/device-pairings/${p.id}/claim', auth: false, body: {'secret': p.secret}) as Map<String, dynamic>;
    return r['status'] == 'approved' ? r : null;
  }

  /// The other way to connect: the owner or manager signs in once here.
  /// Returns the registration to pass to [completePairing]; or a map with
  /// `status` `totp_required` or `choose_branch` (with `branches`) when more
  /// is needed. Cashiers get an [ApiException] explaining who can connect.
  Future<Map<String, dynamic>> connectWithAccount({required String email, required String password, String? totp, String? branchId, String? pin}) async {
    if (await store.getSetting('api_url') == null) await store.setSetting('api_url', defaultApiUrl);
    final local = await store.business();
    return await api.call('POST', '/api/v1/devices/connect', auth: false, body: {
      'email': email,
      'password': password,
      if (totp != null && totp.isNotEmpty) 'totpCode': totp,
      if (branchId != null) 'branchId': branchId,
      if (pin != null && pin.isNotEmpty) 'pin': pin,
      'platform': Platform.isAndroid ? 'android' : Platform.isIOS ? 'ios' : Platform.isWindows ? 'windows' : Platform.isMacOS ? 'macos' : 'linux',
      'hardwareFingerprint': await _fingerprint(),
      'appVersion': appVersion,
      if (local != null) 'name': '${local.name} ${local.terminalCode}',
      if (local != null) 'terminalCode': local.terminalCode,
    }) as Map<String, dynamic>;
  }

  /// Saves an approved registration, then loads the business, products and staff.
  Future<void> completePairing(Map<String, dynamic> r) async {
    await api.saveTokens(r);
    final now = DateTime.now().toUtc().toIso8601String();
    await store.setSetting('device_id', r['deviceId'] as String);
    await store.setSetting('branch_id', r['branchId'] as String);
    await store.setSetting('license_token', r['licenseToken'] as String);
    await store.setSetting('last_server_contact', now);
    if (r['serverTime'] != null) await store.setSetting('last_server_time', r['serverTime'] as String);
    await store.setSetting('pull_cursor', null);

    final local = await store.business();
    final cloud = r['business'] as Map<String, dynamic>?;
    if (local == null) {
      await store.saveBusiness(Business.fromCloud(cloud ?? const {}, terminalCode: r['terminalCode'] as String));
      await store.setSetting('setup_at', now);
    } else {
      // This device sold on its own before: its owner becomes the cloud owner, so past sales keep their cashier.
      try {
        final me = await api.call('GET', '/api/v1/auth/me') as Map<String, dynamic>;
        final owner = (await store.staff()).where((s) => s.role == 'owner' && s.serverId == null);
        if (owner.isNotEmpty && me['isOwner'] == true) await store.linkStaffToServer(owner.first.id, (me['user'] as Map)['id'] as String);
      } on ApiException {
        // Not essential; sales still upload under the account that approved the device.
      }
    }
    // Products and staff first, so the PIN screen that appears next already knows who may sign in.
    await run();
    onBusinessChanged?.call();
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
      online = true;
      _offlineTries = 0;
    } on ApiException catch (e) {
      lastError = e.message;
      if (e.status == 0) {
        online = false;
        _offlineTries++;
      }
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
    // The website is where the business is set up: its name, receipt details,
    // features, tab order and white label all apply here.
    final biz = data['business'] as Map<String, dynamic>?;
    final local = await store.business();
    if (biz != null && local != null) {
      await store.saveBusiness(Business.fromCloud(biz, terminalCode: local.terminalCode, previous: local));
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
    final missing = await store.imagesToDownload();
    if (missing.isEmpty) return;
    final dir = await imagesDirectory();
    for (final im in missing) {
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
    final r = await api.call('POST', '/api/v1/devices/$deviceId/heartbeat', body: {'appVersion': appVersion}) as Map<String, dynamic>;
    await store.setSetting('license_token', r['licenseToken'] as String);
    await store.setSetting('last_server_contact', DateTime.now().toUtc().toIso8601String());
    await store.setSetting('last_server_time', r['serverTime'] as String);
  }
}
