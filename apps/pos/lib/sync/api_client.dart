// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';

import 'package:http/http.dart' as http;

import '../data/store.dart';

class ApiException implements Exception {
  final int status;
  final String code;
  final String message;
  const ApiException(this.status, this.code, this.message);
  bool get retryable => status >= 500 || status == 429 || status == 0;
  @override
  String toString() => message;
}

/// Thin client for apps/api. Tokens live in the local settings table.
/// A 401 triggers one refresh attempt; refresh tokens are single-use, so the
/// new pair is saved before the request is retried.
class ApiClient {
  ApiClient(this.store, {http.Client? client}) : _http = client ?? http.Client();
  final LocalStore store;
  final http.Client _http;

  Future<String?> get baseUrl async {
    final raw = await store.getSetting('api_url');
    if (raw == null) return null;
    final uri = Uri.tryParse(raw);
    if (uri == null || (uri.scheme != 'https' && uri.scheme != 'http')) {
      throw const ApiException(400, 'invalid_url', 'server URL must start with https://');
    }
    const localHosts = {'localhost', '127.0.0.1', '::1', '[::1]', '10.0.2.2'};
    if (uri.scheme == 'http' && !localHosts.contains(uri.host.toLowerCase())) {
      throw const ApiException(400, 'insecure_url', 'server URL must use https:// outside local testing');
    }
    return raw;
  }

  Future<dynamic> call(String method, String path, {Object? body, bool auth = true, bool retried = false}) async {
    final base = await baseUrl;
    if (base == null) throw const ApiException(0, 'not_connected', 'This device is not connected to AsensoPro yet. The owner can connect it in Settings.');
    final headers = {'content-type': 'application/json'};
    if (auth) {
      final token = await store.getSetting('access_token');
      if (token != null) headers['authorization'] = 'Bearer $token';
    }
    http.Response res;
    try {
      final req = http.Request(method, Uri.parse('$base$path'))..headers.addAll(headers);
      if (body != null) req.body = jsonEncode(body);
      res = await http.Response.fromStream(await _http.send(req).timeout(const Duration(seconds: 30)));
    } catch (e) {
      throw const ApiException(0, 'network', 'No internet right now. Sales are saved on this device and upload when the internet is back.');
    }
    if (res.statusCode == 401 && auth && !retried && await _refresh()) {
      return call(method, path, body: body, auth: auth, retried: true);
    }
    final data = res.body.isEmpty ? null : jsonDecode(res.body);
    if (res.statusCode >= 400) {
      final err = (data is Map ? data['error'] : null) as Map<String, dynamic>?;
      throw ApiException(res.statusCode, err?['code'] as String? ?? 'error', err?['message'] as String? ?? 'HTTP ${res.statusCode}');
    }
    return data;
  }

  /// Raw upload (photos). Returns the decoded JSON body.
  Future<Map<String, dynamic>> upload(String path, List<int> bytes, String contentType, {bool retried = false}) async {
    final base = await baseUrl;
    final token = await store.getSetting('access_token');
    final res = await _http.post(Uri.parse('$base$path'), headers: {'content-type': contentType, if (token != null) 'authorization': 'Bearer $token'}, body: bytes).timeout(const Duration(seconds: 60));
    if (res.statusCode == 401 && !retried && await _refresh()) return upload(path, bytes, contentType, retried: true);
    final data = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) throw ApiException(res.statusCode, (data['error'] as Map?)?['code'] as String? ?? 'error', (data['error'] as Map?)?['message'] as String? ?? 'HTTP ${res.statusCode}');
    return data;
  }

  /// Raw download (photos).
  Future<List<int>> download(String path, {bool retried = false}) async {
    final base = await baseUrl;
    final token = await store.getSetting('access_token');
    final res = await _http.get(Uri.parse('$base$path'), headers: {if (token != null) 'authorization': 'Bearer $token'}).timeout(const Duration(seconds: 60));
    if (res.statusCode == 401 && !retried && await _refresh()) return download(path, retried: true);
    if (res.statusCode >= 400) throw ApiException(res.statusCode, 'download_failed', 'HTTP ${res.statusCode}');
    return res.bodyBytes;
  }

  Future<bool> _refresh() async {
    final refresh = await store.getSetting('refresh_token');
    if (refresh == null) return false;
    try {
      final r = await call('POST', '/api/v1/auth/refresh', body: {'refreshToken': refresh}, auth: false, retried: true) as Map<String, dynamic>;
      await saveTokens(r);
      return true;
    } on ApiException {
      return false;
    }
  }

  Future<void> saveTokens(Map<String, dynamic> r) async {
    await store.setSetting('access_token', r['accessToken'] as String);
    await store.setSetting('refresh_token', r['refreshToken'] as String);
  }

  Future<Map<String, dynamic>> login(String email, String password, {String? deviceId, String? totp}) async {
    final r = await call('POST', '/api/v1/auth/login', body: {'email': email, 'password': password, if (deviceId != null) 'deviceId': deviceId, if (totp != null) 'totpCode': totp}, auth: false) as Map<String, dynamic>;
    await saveTokens(r);
    return r;
  }
}
