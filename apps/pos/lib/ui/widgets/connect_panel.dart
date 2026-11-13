// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:async';

import 'package:barcode/barcode.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../sync/api_client.dart';
import '../../sync/sync_service.dart';
import '../theme.dart';
import 'brand.dart';

/// A QR code drawn as plain squares, always black on white so any camera reads it.
class QrCode extends StatelessWidget {
  const QrCode(this.data, {super.key, this.size = 220});
  final String data;
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'QR code',
        image: true,
        child: CustomPaint(size: Size.square(size), painter: _QrPainter(data)),
      );
}

class _QrPainter extends CustomPainter {
  _QrPainter(this.data);
  final String data;

  @override
  void paint(Canvas canvas, Size size) {
    final ink = Paint()
      ..color = Colors.black
      ..isAntiAlias = false;
    final qr = Barcode.qrCode(errorCorrectLevel: BarcodeQRCorrectionLevel.medium);
    for (final e in qr.make(data, width: size.width, height: size.height)) {
      if (e is BarcodeBar && e.black) canvas.drawRect(Rect.fromLTWH(e.left, e.top, e.width, e.height), ink);
    }
  }

  @override
  bool shouldRepaint(_QrPainter old) => old.data != data;
}

enum _Step { loading, waiting, expired, offline, finishing }

/// Shows this device's QR code and waits for someone on the website to scan
/// and approve it. Used on the first screen of a new install and in
/// Settings, Cloud for a device that is not connected.
///
/// While it is on screen it asks the server every few seconds; it stops when
/// the code expires or the app goes to the background, so an idle tablet does
/// not keep calling the server.
class ConnectPanel extends StatefulWidget {
  const ConnectPanel({super.key, this.onCode, this.onConnected});

  /// Called with each new code, so the screen around it can name the website.
  final ValueChanged<DevicePairing>? onCode;
  final VoidCallback? onConnected;

  @override
  State<ConnectPanel> createState() => _ConnectPanelState();
}

class _ConnectPanelState extends State<ConnectPanel> with WidgetsBindingObserver {
  _Step step = _Step.loading;
  DevicePairing? pairing;
  String? problem;
  Timer? _ticker;
  int _seconds = 0;
  bool _checking = false;
  bool _foreground = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => _newCode());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _ticker?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    if (_foreground && step == _Step.waiting) unawaited(_check());
  }

  Future<void> _newCode() async {
    _ticker?.cancel();
    setState(() {
      step = _Step.loading;
      problem = null;
    });
    final sync = context.read<SyncService>();
    try {
      final p = await sync.startPairing();
      if (!mounted) return;
      setState(() {
        pairing = p;
        step = _Step.waiting;
        _seconds = 0;
      });
      widget.onCode?.call(p);
      _ticker = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        step = _Step.offline;
        problem = e.status == 0 ? 'No internet connection. Connect this device to Wi-Fi or mobile data, then try again.' : e.message;
      });
    }
  }

  void _tick() {
    final p = pairing;
    if (!mounted || p == null || step != _Step.waiting) return;
    if (p.expired) {
      _ticker?.cancel();
      setState(() => step = _Step.expired);
      return;
    }
    _seconds++;
    if (_foreground && _seconds % p.pollSeconds == 0) unawaited(_check());
    setState(() {}); // the countdown
  }

  Future<void> _check() async {
    final p = pairing;
    if (p == null || _checking || step != _Step.waiting) return;
    _checking = true;
    final sync = context.read<SyncService>();
    try {
      final approved = await sync.checkPairing(p);
      if (approved == null || !mounted) return;
      _ticker?.cancel();
      setState(() => step = _Step.finishing);
      await sync.completePairing(approved);
      if (mounted) widget.onConnected?.call();
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.code == 'pairing_expired' || e.status == 404) {
        _ticker?.cancel();
        setState(() => step = _Step.expired);
      } else {
        // A dropped connection: keep the code on screen and try again on the next tick.
        setState(() => problem = e.status == 0 ? 'No internet connection. Still trying…' : e.message);
      }
      return;
    } finally {
      _checking = false;
    }
    if (mounted && problem != null) setState(() => problem = null);
  }

  String get _timeLeft {
    final left = pairing!.expiresAt.difference(DateTime.now().toUtc());
    final s = left.isNegative ? 0 : left.inSeconds;
    return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final p = pairing;
    final Widget square = switch (step) {
      _Step.loading => const Center(child: SizedBox(width: 36, height: 36, child: CircularProgressIndicator(strokeWidth: 3))),
      _Step.offline => const Center(child: Icon(Icons.wifi_off_rounded, size: 64, color: muted)),
      _Step.finishing => const Center(child: Icon(Icons.check_circle_rounded, size: 88, color: Color(0xFF1E7B48))),
      _Step.waiting => QrCode(p!.connectUrl),
      _Step.expired => Stack(alignment: Alignment.center, children: [
          Opacity(opacity: 0.08, child: QrCode(p!.connectUrl)),
          const Icon(Icons.timer_off_outlined, size: 64, color: muted),
        ]),
    };

    return Column(mainAxisSize: MainAxisSize.min, children: [
      Container(
        width: 252,
        height: 252,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: brandLine)),
        child: square,
      ),
      const SizedBox(height: 18),
      if (step == _Step.waiting) ...[
        const Text('Or type this code on the website', style: TextStyle(color: muted, fontSize: 13)),
        const SizedBox(height: 4),
        InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () {
            Clipboard.setData(ClipboardData(text: p.prettyCode));
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Code copied')));
          },
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            child: Text(p!.prettyCode, style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800, letterSpacing: 4, color: brandNavy, fontFeatures: tabular)),
          ),
        ),
        const SizedBox(height: 12),
        _Status(icon: Icons.hourglass_top_rounded, color: brandNavy, background: softNavy, text: problem ?? 'Waiting for you to scan · $_timeLeft left'),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: () => launchUrl(Uri.parse(p.connectUrl), mode: LaunchMode.externalApplication),
          icon: const Icon(Icons.open_in_new_rounded, size: 20),
          label: const Text('Approve on this device instead'),
        ),
        TextButton(onPressed: _newCode, child: const Text('Get a new code')),
      ],
      if (step == _Step.loading) const Text('Getting your code…', style: TextStyle(color: slate)),
      if (step == _Step.expired) ...[
        const Text('This code expired', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: brandNavy)),
        const SizedBox(height: 4),
        const Text('Codes last 10 minutes to keep your business safe.', textAlign: TextAlign.center, style: TextStyle(color: slate)),
        const SizedBox(height: 16),
        FilledButton.icon(onPressed: _newCode, icon: const Icon(Icons.refresh_rounded), label: const Text('Get a new code')),
      ],
      if (step == _Step.offline) ...[
        const Text('Cannot reach AsensoPro', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: brandNavy)),
        const SizedBox(height: 4),
        Text(problem ?? '', textAlign: TextAlign.center, style: const TextStyle(color: slate)),
        const SizedBox(height: 16),
        FilledButton.icon(onPressed: _newCode, icon: const Icon(Icons.refresh_rounded), label: const Text('Try again')),
      ],
      if (step == _Step.finishing) ...[
        const Text('Connected', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: brandNavy)),
        const SizedBox(height: 4),
        const Text('Getting your products and staff…', style: TextStyle(color: slate)),
        const SizedBox(height: 16),
        const SizedBox(width: 160, child: LinearProgressIndicator(minHeight: 6, borderRadius: BorderRadius.all(Radius.circular(6)))),
      ],
    ]);
  }
}

class _Status extends StatelessWidget {
  const _Status({required this.icon, required this.color, required this.background, required this.text});
  final IconData icon;
  final Color color;
  final Color background;
  final String text;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(999)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 8),
          Flexible(child: Text(text, style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 14, fontFeatures: tabular))),
        ]),
      );
}
