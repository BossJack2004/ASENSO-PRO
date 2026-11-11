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

  Future<String?> get baseUrl => store.getSetting('api_url');

  Future<dynamic> call(String method, String path, {Object? body, bool auth = true, bool retried = false}) async {
    final base = await baseUrl;
    if (base == null) throw const ApiException(0, 'not_connected', 'cloud is not set up on this device');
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
      throw ApiException(0, 'network', 'cannot reach the server: $e');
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
