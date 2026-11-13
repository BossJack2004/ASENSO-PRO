// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// Staff sign in with their PIN. Works offline: PIN hashes are stored on the device.
/// Navy screen with the logo, the same look as the web login panel.
class PinScreen extends StatelessWidget {
  const PinScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    return Scaffold(
      backgroundColor: Theme.of(context).colorScheme.primary,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              BusinessLogo(brand: app.business?.brand ?? const {}, size: 120, full: true),
              const SizedBox(height: 20),
              Text(app.business?.displayName ?? '', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w800, letterSpacing: -0.4)),
              const SizedBox(height: 6),
              Text(
                app.isPinLocked ? 'Too many wrong PIN attempts. Try again in ${(app.pinLockedUntil!.difference(DateTime.now().toUtc()).inMinutes + 1).clamp(1, 15)} min.' : (app.language == 'fil' ? 'Ilagay ang PIN mo para magsimula' : 'Enter your PIN to start'),
                textAlign: TextAlign.center,
                style: TextStyle(color: app.isPinLocked ? const Color(0xFFFC5E00) : const Color(0xB3FFFFFF), fontWeight: app.isPinLocked ? FontWeight.w700 : FontWeight.w400),
              ),
              const SizedBox(height: 28),
              // Sign-in is by PIN, and each person's role decides what opens after it.
              // PINs are set on the website; until someone has one, say so instead of showing a pad nobody can pass.
              FutureBuilder(
                future: app.store.staff(),
                builder: (context, snap) {
                  if (snap.hasData && snap.data!.isEmpty) {
                    return _NoPins(onRetry: () async {
                      await app.sync.run();
                      await app.load();
                    });
                  }
                  return PinPad(onSubmit: app.signIn, dark: true);
                },
              ),
              const SizedBox(height: 20),
              SegmentedButton<String>(
                style: SegmentedButton.styleFrom(foregroundColor: Colors.white, selectedForegroundColor: const Color(0xFF02205F), selectedBackgroundColor: Colors.white, side: const BorderSide(color: Color(0x66FFFFFF))),
                segments: const [ButtonSegment(value: 'en', label: Text('English')), ButtonSegment(value: 'fil', label: Text('Filipino'))],
                selected: {app.language},
                showSelectedIcon: false,
                onSelectionChanged: (s) => app.setLanguage(s.first),
              ),
              const SizedBox(height: 20),
              Text((app.business?.brand['displayName']?.isNotEmpty ?? false) ? 'Powered by AsensoPro' : 'AsensoPro by Precodes IT Solutions', style: const TextStyle(color: Color(0x80FFFFFF), fontSize: 12)),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Shown when the device is connected but nobody has a terminal PIN yet.
class _NoPins extends StatefulWidget {
  const _NoPins({required this.onRetry});
  final Future<void> Function() onRetry;
  @override
  State<_NoPins> createState() => _NoPinsState();
}

class _NoPinsState extends State<_NoPins> {
  bool busy = false;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(maxWidth: 380),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Icon(Icons.dialpad_rounded, size: 40, color: Color(0xFF02205F)),
        const SizedBox(height: 10),
        const Text('Nobody has a PIN yet', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: Color(0xFF02205F))),
        const SizedBox(height: 6),
        const Text(
          'On the website, open My account and set your terminal PIN. Give your staff theirs under Staff. Then tap Check again.',
          textAlign: TextAlign.center,
          style: TextStyle(color: Color(0xFF4F5B72), height: 1.35),
        ),
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed: busy
                ? null
                : () async {
                    setState(() => busy = true);
                    await widget.onRetry();
                    if (mounted) setState(() => busy = false);
                  },
            child: Text(busy ? 'Checking…' : 'Check again'),
          ),
        ),
      ]),
    );
  }
}
