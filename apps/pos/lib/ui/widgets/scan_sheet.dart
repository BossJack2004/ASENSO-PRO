// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../../core/codes.dart';
import '../theme.dart';

/// Phones, iPads and Macs can read a QR with the camera. Windows and Linux
/// use a USB or Bluetooth scanner, which types into the box like a keyboard.
bool get cameraScanAvailable => !kIsWeb && (Platform.isAndroid || Platform.isIOS || Platform.isMacOS);

/// Asks for an Asenso Code by scanner, camera or typing. Returns the parsed code.
Future<ParsedCode?> scanCode(BuildContext context) {
  return showModalBottomSheet<ParsedCode>(context: context, isScrollControlled: true, builder: (_) => const _ScanSheet());
}

class _ScanSheet extends StatefulWidget {
  const _ScanSheet();
  @override
  State<_ScanSheet> createState() => _ScanSheetState();
}

class _ScanSheetState extends State<_ScanSheet> {
  final text = TextEditingController();
  bool camera = false;
  String? error;
  bool done = false;

  void _try(String v) {
    if (done) return;
    final c = parseCode(v);
    if (c == null) {
      setState(() => error = 'That is not an AsensoPro code. Product barcodes go in the Sell search box.');
      return;
    }
    done = true;
    Navigator.pop(context, c);
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('Scan a code', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
        const Text('Claim stubs and other AsensoPro slips', style: TextStyle(color: Colors.black54)),
        const SizedBox(height: 12),
        if (camera)
          ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: SizedBox(
              height: 280,
              child: MobileScanner(onDetect: (cap) {
                for (final b in cap.barcodes) {
                  final v = b.rawValue;
                  if (v != null && parseCode(v) != null) return _try(v);
                }
              }),
            ),
          ),
        TextField(controller: text, autofocus: !camera, decoration: const InputDecoration(labelText: 'Scan or type AP-JO-000123-…', prefixIcon: Icon(Icons.qr_code_2)), textInputAction: TextInputAction.go, onSubmitted: _try),
        if (error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
        const SizedBox(height: 12),
        Row(children: [
          if (cameraScanAvailable && !camera) OutlinedButton.icon(onPressed: () => setState(() => camera = true), icon: const Icon(Icons.photo_camera_outlined), label: const Text('Use camera')),
          const Spacer(),
          FilledButton(onPressed: () => _try(text.text), child: const Text('Open')),
        ]),
      ]),
    );
  }
}
