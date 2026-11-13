// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../sync/sync_service.dart';
import '../theme.dart';
import '../widgets/connect_panel.dart';

/// First screen of a new install. There is nothing to fill in here: the
/// business is created on the website, and this device joins it when someone
/// signed in there scans the QR code. After that, staff sign in with a PIN and
/// see the screens their role allows.
class ConnectScreen extends StatefulWidget {
  const ConnectScreen({super.key});
  @override
  State<ConnectScreen> createState() => _ConnectScreenState();
}

class _ConnectScreenState extends State<ConnectScreen> {
  /// The website, once the first code arrives (it names the site inside the QR).
  Uri? site;

  String get _siteName => site == null ? 'the AsensoPro website' : site!.host + (site!.hasPort && site!.port != 443 && site!.port != 80 ? ':${site!.port}' : '');

  void _open(String path) {
    final base = site ?? Uri.parse(defaultApiUrl);
    launchUrl(Uri(scheme: base.scheme, host: base.host, port: base.hasPort ? base.port : null, path: path), mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 880;
    final top = MediaQuery.paddingOf(context).top;

    final intro = Column(crossAxisAlignment: wide ? CrossAxisAlignment.start : CrossAxisAlignment.center, mainAxisSize: MainAxisSize.min, children: [
      Image.asset('assets/brand/logo.png', width: wide ? 96 : 72, height: wide ? 96 : 72, semanticLabel: 'AsensoPro, Sell Manage Grow'),
      SizedBox(height: wide ? 28 : 14),
      Text('Connect this device', textAlign: wide ? TextAlign.start : TextAlign.center, style: TextStyle(color: Colors.white, fontSize: wide ? 38 : 26, fontWeight: FontWeight.w800, letterSpacing: -0.6, height: 1.1)),
      const SizedBox(height: 10),
      Text('Scan the code with your phone. No forms, no passwords to type here.', textAlign: wide ? TextAlign.start : TextAlign.center, style: TextStyle(color: const Color(0xCCFFFFFF), fontSize: wide ? 18 : 15, height: 1.4)),
    ]);

    final steps = Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      _StepRow(n: 1, dark: wide, title: 'Sign in on the website', body: 'On your phone or computer, open $_siteName and sign in.'),
      _StepRow(n: 2, dark: wide, title: 'Scan this code', body: 'Tap Connect a device, then point the camera at this screen.'),
      _StepRow(n: 3, dark: wide, title: 'Sign in here with your PIN', body: 'Your products and staff load by themselves. Everyone sees only what their role allows.', last: true),
    ]);

    final noAccount = Wrap(crossAxisAlignment: WrapCrossAlignment.center, alignment: wide ? WrapAlignment.start : WrapAlignment.center, children: [
      Text('No account yet? ', style: TextStyle(color: wide ? const Color(0xB3FFFFFF) : const Color(0xFF4F5B72))),
      InkWell(
        onTap: () => _open('/register'),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Text('Create one free on the website', style: TextStyle(color: wide ? Colors.white : brandNavy, fontWeight: FontWeight.w700, decoration: TextDecoration.underline, decorationColor: wide ? Colors.white : brandNavy)),
        ),
      ),
    ]);

    final card = Container(
      constraints: const BoxConstraints(maxWidth: 420),
      padding: const EdgeInsets.fromLTRB(24, 28, 24, 20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(28),
        boxShadow: const [BoxShadow(color: Color(0x1A02205F), blurRadius: 40, offset: Offset(0, 16))],
      ),
      child: ConnectPanel(onCode: (p) => setState(() => site = Uri.parse(p.connectUrl))),
    );

    if (wide) {
      return Scaffold(
        backgroundColor: brandPage,
        body: Row(children: [
          Expanded(
            flex: 11,
            child: Container(
              color: brandNavy,
              padding: EdgeInsets.fromLTRB(56, top + 40, 48, 40),
              child: Center(
                child: SingleChildScrollView(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 480),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [intro, const SizedBox(height: 40), steps, const SizedBox(height: 24), noAccount]),
                  ),
                ),
              ),
            ),
          ),
          Expanded(flex: 10, child: Center(child: SingleChildScrollView(padding: const EdgeInsets.all(32), child: card))),
        ]),
      );
    }

    return Scaffold(
      backgroundColor: brandPage,
      body: SingleChildScrollView(
        child: Column(children: [
          // The card overlaps the navy header so the code is the first thing seen.
          Stack(children: [
            Container(height: top + 250, color: brandNavy),
            Padding(
              padding: EdgeInsets.fromLTRB(20, top + 28, 20, 0),
              child: Column(children: [intro, const SizedBox(height: 24), Center(child: card)]),
            ),
          ]),
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 12),
            child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 420), child: steps),
          ),
          Padding(padding: const EdgeInsets.fromLTRB(24, 0, 24, 32), child: noAccount),
        ]),
      ),
    );
  }
}

class _StepRow extends StatelessWidget {
  const _StepRow({required this.n, required this.title, required this.body, required this.dark, this.last = false});
  final int n;
  final String title;
  final String body;

  /// On the navy panel (wide screens) or on the light page (phones).
  final bool dark;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final head = dark ? Colors.white : brandNavy;
    final text = dark ? const Color(0xB3FFFFFF) : const Color(0xFF4F5B72);
    return Padding(
      padding: EdgeInsets.only(bottom: last ? 0 : 20),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: 34,
          height: 34,
          alignment: Alignment.center,
          decoration: const BoxDecoration(color: brandOrange, shape: BoxShape.circle),
          child: Text('$n', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 16)),
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: TextStyle(color: head, fontWeight: FontWeight.w700, fontSize: 17)),
            const SizedBox(height: 2),
            Text(body, style: TextStyle(color: text, fontSize: 15, height: 1.35)),
          ]),
        ),
      ]),
    );
  }
}
