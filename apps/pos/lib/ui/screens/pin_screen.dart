import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// Staff sign in with their PIN. Works offline: PIN hashes are stored on the device.
/// Navy screen with the logo, the same look as the web login panel.
class PinScreen extends StatelessWidget {
  const PinScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    return Scaffold(
      backgroundColor: brandNavy,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Image.asset('assets/brand/logo.png', width: 120, height: 120, semanticLabel: 'AsensoPro, Sell Manage Grow'),
              const SizedBox(height: 20),
              Text(app.business?.name ?? '', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w800, letterSpacing: -0.4)),
              const SizedBox(height: 6),
              const Text('Enter your PIN to start', style: TextStyle(color: Color(0xB3FFFFFF))),
              const SizedBox(height: 28),
              PinPad(onSubmit: app.signIn, dark: true),
              const SizedBox(height: 28),
              const Text('AsensoPro by Precodes IT Solutions', style: TextStyle(color: Color(0x80FFFFFF), fontSize: 12)),
            ]),
          ),
        ),
      ),
    );
  }
}
