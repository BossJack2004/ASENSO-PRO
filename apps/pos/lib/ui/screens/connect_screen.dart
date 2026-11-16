// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io' show Platform;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../sync/sync_service.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../../sync/api_client.dart';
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

  /// Phones and tablets usually have a second phone nearby to scan with; a
  /// Windows PC usually does not, so it starts on the sign-in form.
  late bool useQr = !Platform.isWindows && !Platform.isLinux && !Platform.isMacOS;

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
      Text(useQr ? 'Scan the code with your phone. Nothing to type here.' : 'Sign in once with your owner account. After that, everyone uses their PIN.', textAlign: wide ? TextAlign.start : TextAlign.center, style: TextStyle(color: const Color(0xCCFFFFFF), fontSize: wide ? 18 : 15, height: 1.4)),
    ]);

    final steps = Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: useQr
        ? [
            _StepRow(n: 1, dark: wide, title: 'Sign in on the website', body: 'On your phone or computer, open $_siteName and sign in.'),
            _StepRow(n: 2, dark: wide, title: 'Scan this code', body: 'Tap Connect a device, then point the camera at this screen.'),
            _StepRow(n: 3, dark: wide, title: 'Sign in here with your PIN', body: 'Your products and staff load by themselves. Everyone sees only what their role allows.', last: true),
          ]
        : [
            _StepRow(n: 1, dark: wide, title: 'Sign in with your account', body: 'The email and password you used on the website. Owners and managers only.'),
            _StepRow(n: 2, dark: wide, title: 'This device is registered', body: 'It counts as one terminal on your plan and gets its own receipt numbers.'),
            _StepRow(n: 3, dark: wide, title: 'Everyone uses a PIN', body: 'Your products and staff load by themselves. Each person sees only what their role allows.', last: true),
          ]);

    final toggle = Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: brandPage, borderRadius: BorderRadius.circular(14)),
      child: Row(children: [
        for (final (qr, label, icon) in [(true, 'Scan QR', Icons.qr_code_2_rounded), (false, 'Sign in', Icons.mail_outline_rounded)])
          Expanded(
            child: InkWell(
              borderRadius: BorderRadius.circular(11),
              onTap: () => setState(() => useQr = qr),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 160),
                height: 44,
                decoration: BoxDecoration(color: useQr == qr ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(11), boxShadow: useQr == qr ? const [BoxShadow(color: Color(0x1A02205F), blurRadius: 8, offset: Offset(0, 2))] : null),
                child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Icon(icon, size: 20, color: useQr == qr ? brandNavy : const Color(0xFF6B7690)),
                  const SizedBox(width: 8),
                  Text(label, style: TextStyle(fontWeight: FontWeight.w700, color: useQr == qr ? brandNavy : const Color(0xFF6B7690))),
                ]),
              ),
            ),
          ),
      ]),
    );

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
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        toggle,
        const SizedBox(height: 22),
        if (useQr) ConnectPanel(onCode: (p) => setState(() => site = Uri.parse(p.connectUrl))) else const _SignInForm(),
      ]),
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
            Container(height: top + 236, color: brandNavy),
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

/// Email and password of an owner or manager. One time: after this the
/// device is registered and everyone signs in with a PIN.
class _SignInForm extends StatefulWidget {
  const _SignInForm();
  @override
  State<_SignInForm> createState() => _SignInFormState();
}

class _SignInFormState extends State<_SignInForm> {
  final email = TextEditingController();
  final password = TextEditingController();
  final totp = TextEditingController();
  final pin = TextEditingController();
  final pin2 = TextEditingController();
  bool showPassword = false;
  bool needTotp = false;
  bool busy = false;
  String? error;

  /// Branches to choose from, when the account has more than one.
  List<Map<String, dynamic>>? branches;
  String? branchId;

  /// The approved registration, waiting for a PIN when the account has none.
  Map<String, dynamic>? approved;

  @override
  void dispose() {
    for (final c in [email, password, totp, pin, pin2]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    final sync = context.read<SyncService>();
    final e = email.text.trim();
    if (approved == null && (e.isEmpty || !e.contains('@') || password.text.isEmpty)) {
      setState(() => error = 'Enter your email and password.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      var r = approved;
      if (r == null) {
        r = await sync.connectWithAccount(email: e, password: password.text, totp: needTotp ? totp.text.trim() : null, branchId: branchId);
        if (!mounted) return;
        switch (r['status']) {
          case 'totp_required':
            setState(() => needTotp = true);
            return;
          case 'choose_branch':
            setState(() => branches = (r!['branches'] as List).cast<Map<String, dynamic>>());
            return;
        }
      }
      if (r['hasPin'] != true) {
        // No PIN yet: the owner picks one here, then the device finishes connecting.
        if (!RegExp(r'^\d{4,6}$').hasMatch(pin.text)) {
          setState(() {
            approved = r;
            error = pin.text.isEmpty ? null : 'PIN is 4 to 6 digits.';
          });
          return;
        }
        if (pin.text != pin2.text) {
          setState(() {
            approved = r;
            error = 'The two PINs do not match.';
          });
          return;
        }
        // The session from the registration is saved first so the PIN call is signed.
        await sync.api.saveTokens(r);
        await sync.api.call('PUT', '/api/v1/auth/pin', body: {'pin': pin.text});
      }
      await sync.completePairing(r);
    } on ApiException catch (ex) {
      if (!mounted) return;
      setState(() => error = ex.status == 0 ? 'No internet connection. Connect this device to Wi-Fi or mobile data, then try again.' : ex.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final r = approved;
    if (r != null) {
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        const Text('Choose your PIN', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
        const SizedBox(height: 4),
        const Text('You will sign in on this device with it, instead of your password. 4 to 6 digits.', style: TextStyle(color: slate)),
        const SizedBox(height: 16),
        TextField(controller: pin, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, autofocus: true, decoration: const InputDecoration(labelText: 'PIN', counterText: ''), onSubmitted: (_) => _submit()),
        const SizedBox(height: 12),
        TextField(controller: pin2, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'Repeat PIN', counterText: ''), onSubmitted: (_) => _submit()),
        if (error != null) ...[const SizedBox(height: 10), Text(error!, style: const TextStyle(color: Color(0xFFB42318), fontWeight: FontWeight.w600))],
        const SizedBox(height: 16),
        FilledButton(onPressed: busy ? null : _submit, child: Text(busy ? 'Connecting…' : 'Finish')),
      ]);
    }
    final br = branches;
    return AutofillGroup(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        TextField(
          controller: email,
          enabled: !busy && br == null,
          keyboardType: TextInputType.emailAddress,
          autocorrect: false,
          autofillHints: const [AutofillHints.username],
          decoration: const InputDecoration(labelText: 'Email', prefixIcon: Icon(Icons.mail_outline_rounded)),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: password,
          enabled: !busy && br == null,
          obscureText: !showPassword,
          autofillHints: const [AutofillHints.password],
          decoration: InputDecoration(labelText: 'Password', prefixIcon: const Icon(Icons.lock_outline_rounded), suffixIcon: IconButton(icon: Icon(showPassword ? Icons.visibility_off_outlined : Icons.visibility_outlined), tooltip: showPassword ? 'Hide password' : 'Show password', onPressed: () => setState(() => showPassword = !showPassword))),
          onSubmitted: (_) => _submit(),
        ),
        if (needTotp) ...[
          const SizedBox(height: 12),
          TextField(controller: totp, keyboardType: TextInputType.number, maxLength: 6, autofocus: true, autofillHints: const [AutofillHints.oneTimeCode], decoration: const InputDecoration(labelText: 'Authenticator code', helperText: '6 digits from your authenticator app', counterText: ''), onSubmitted: (_) => _submit()),
        ],
        if (br != null) ...[
          const SizedBox(height: 16),
          const Text('Which branch is this device in?', style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
          const SizedBox(height: 8),
          for (final b in br)
            RadioListTile<String>(
              value: b['id'] as String,
              groupValue: branchId,
              onChanged: (v) => setState(() => branchId = v),
              title: Text(b['name'] as String),
              contentPadding: EdgeInsets.zero,
              dense: true,
            ),
        ],
        if (error != null) ...[const SizedBox(height: 10), Text(error!, style: const TextStyle(color: Color(0xFFB42318), fontWeight: FontWeight.w600))],
        const SizedBox(height: 16),
        FilledButton(onPressed: busy || (br != null && branchId == null) ? null : _submit, child: Text(busy ? 'Signing in…' : br != null ? 'Connect to this branch' : 'Sign in and connect')),
        const SizedBox(height: 8),
        const Text('Owners and managers only. Cashiers sign in with their PIN after the device is connected.', textAlign: TextAlign.center, style: TextStyle(color: muted, fontSize: 12.5)),
      ]),
    );
  }
}
