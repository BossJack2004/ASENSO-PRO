// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

// Tells the owner when a newer app is on the download page. Reads the same
// releases/manifest.json the website uses. Never blocks selling: any error is ignored.

import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../data/store.dart';
import '../version.dart';

class UpdateInfo {
  const UpdateInfo(this.version, this.downloadUrl);
  final String version;
  final String downloadUrl;
}

/// -1, 0 or 1, comparing dotted numbers ("0.10.0" > "0.9.3").
int compareVersions(String a, String b) {
  List<int> parts(String v) => v.split('+').first.split('.').map((x) => int.tryParse(x) ?? 0).toList();
  final pa = parts(a), pb = parts(b);
  for (var i = 0; i < 3; i++) {
    final x = i < pa.length ? pa[i] : 0, y = i < pb.length ? pb[i] : 0;
    if (x != y) return x < y ? -1 : 1;
  }
  return 0;
}

/// Picks this platform's entry from the manifest when it is newer than [current].
UpdateInfo? newerRelease(Map<String, dynamic> manifest, String platform, String current, String origin) {
  final items = (manifest['items'] as List? ?? const []).whereType<Map<String, dynamic>>();
  for (final i in items) {
    if (i['platform'] != platform) continue;
    final v = i['version'] as String? ?? '0';
    if (compareVersions(v, current) <= 0) return null;
    final url = Uri.parse(origin).resolve('/downloads').toString();
    return UpdateInfo(v, url);
  }
  return null;
}

String? get _platformKey => Platform.isAndroid ? 'android' : Platform.isWindows ? 'windows' : null;

const _defaultOrigin = String.fromEnvironment('DEFAULT_API_URL', defaultValue: 'https://asensopro.pages.dev');

Future<UpdateInfo?> checkForUpdate(LocalStore store, {http.Client? client}) async {
  final platform = _platformKey;
  if (platform == null) return null;
  try {
    final last = DateTime.tryParse(await store.getSetting('update_checked_at') ?? '');
    if (last != null && DateTime.now().toUtc().difference(last) < const Duration(hours: 12)) {
      final cached = await store.getSetting('update_available');
      if (cached == null || cached.isEmpty) return null;
      final j = jsonDecode(cached) as Map<String, dynamic>;
      return compareVersions(j['version'] as String, appVersion) > 0 ? UpdateInfo(j['version'] as String, j['url'] as String) : null;
    }
    final origin = await store.getSetting('api_url') ?? _defaultOrigin;
    if (!origin.startsWith('https://')) return null;
    final c = client ?? http.Client();
    final res = await c.get(Uri.parse(origin).resolve('/releases/manifest.json')).timeout(const Duration(seconds: 8));
    if (client == null) c.close();
    await store.setSetting('update_checked_at', DateTime.now().toUtc().toIso8601String());
    if (res.statusCode != 200) return null;
    final found = newerRelease(jsonDecode(res.body) as Map<String, dynamic>, platform, appVersion, origin);
    await store.setSetting('update_available', found == null ? '' : jsonEncode({'version': found.version, 'url': found.downloadUrl}));
    return found;
  } catch (_) {
    return null;
  }
}

Future<bool> isDismissed(LocalStore store, String version) async => await store.getSetting('update_dismissed') == version;
Future<void> dismissUpdate(LocalStore store, String version) => store.setSetting('update_dismissed', version);
