// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:crypto/crypto.dart' as hash;
import 'package:cryptography/cryptography.dart';

/// PIN hashes use the server's format, `pbkdf2$<iterations>$<salt b64>$<hash b64>`,
/// so PINs created on the dashboard work on the tablet offline and the reverse.
const _iterations = 100000;

Future<String> hashPin(String pin) async {
  final salt = Uint8List.fromList(List.generate(16, (_) => Random.secure().nextInt(256)));
  final bytes = await _derive(pin, salt, _iterations);
  return 'pbkdf2\$$_iterations\$${base64.encode(salt)}\$${base64.encode(bytes)}';
}

Future<bool> verifyPin(String pin, String stored) async {
  final parts = stored.split('\$');
  if (parts.length != 4 || parts[0] != 'pbkdf2') return false;
  final iterations = int.tryParse(parts[1]);
  if (iterations == null || iterations < 10000 || iterations > 1000000) return false;
  try {
    final bytes = await _derive(pin, base64.decode(parts[2]), iterations);
    final expected = base64.decode(parts[3]);
    if (bytes.length != expected.length) return false;
    var diff = 0;
    for (var i = 0; i < bytes.length; i++) {
      diff |= bytes[i] ^ expected[i];
    }
    return diff == 0;
  } catch (_) {
    return false;
  }
}

Future<List<int>> _derive(String pin, List<int> salt, int iterations) async {
  final pbkdf2 = Pbkdf2(macAlgorithm: Hmac.sha256(), iterations: iterations, bits: 256);
  final key = await pbkdf2.deriveKeyFromPassword(password: pin, nonce: salt);
  return key.extractBytes();
}

String sha256Hex(String s) => hash.sha256.convert(utf8.encode(s)).toString();
String sha256HexBytes(List<int> b) => hash.sha256.convert(b).toString();

Uint8List _unb64url(String s) => base64Url.decode(base64Url.normalize(s));

/// Verifies a license token from the API (see packages/core/src/license.ts)
/// with the Ed25519 public key built into the app. Returns the payload, or
/// throws if the signature does not match.
Future<Map<String, dynamic>> verifyLicenseToken(String token, String publicJwk) async {
  final parts = token.split('.');
  if (parts.length != 2) throw const FormatException('malformed license token');
  final body = _unb64url(parts[0]);
  final sig = _unb64url(parts[1]);
  final jwk = jsonDecode(publicJwk) as Map<String, dynamic>;
  final publicKey = SimplePublicKey(_unb64url(jwk['x'] as String), type: KeyPairType.ed25519);
  final ok = await Ed25519().verify(body, signature: Signature(sig, publicKey: publicKey));
  if (!ok) throw const FormatException('license signature is invalid');
  final payload = jsonDecode(utf8.decode(body)) as Map<String, dynamic>;
  if (payload['v'] != 1) throw const FormatException('unsupported license token version');
  return payload;
}
