// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app_state.dart';
import '../../data/models.dart';
import '../../sync/api_client.dart';
import '../../sync/sync_service.dart';
import '../theme.dart';
import 'brand.dart';
import 'common.dart';

/// The address of the website this device talks to, for help and support links.
Future<String> siteUrl(BuildContext context) async {
  final saved = await context.read<AppState>().store.getSetting('api_url');
  return (saved ?? defaultApiUrl).replaceAll(RegExp(r'/+$'), '');
}

// First-use tour ---------------------------------------------------------------

/// A short walk through the three things everyone does, shown once per person.
Future<void> showTourOnce(BuildContext context) async {
  final app = context.read<AppState>();
  final key = 'tour_seen:${app.staff?.id ?? ''}';
  // 'tour_off' turns it off for the whole device (tests, and shops that do not want it).
  if (await app.store.getSetting(key) != null || await app.store.getSetting('tour_off') != null || !context.mounted) return;
  await showTour(context);
  await app.store.setSetting(key, DateTime.now().toUtc().toIso8601String());
}

Future<void> showTour(BuildContext context) {
  final fil = context.read<AppState>().language == 'fil';
  final steps = fil
      ? const [
          (Icons.touch_app_outlined, 'Pumili ng item', 'Pindutin ang item para idagdag sa order. Puwede ring i-scan ang barcode.'),
          (Icons.payments_outlined, 'Pindutin ang Charge', 'Pindutin ang Exact o ang perang inabot (₱100, ₱500). Tapos na, lalabas ang sukli.'),
          (Icons.logout_rounded, 'Mag-Log out pag tapos', 'Pindutin ang Log out sa itaas para ang susunod na tao naman ang mag-PIN.'),
        ]
      : const [
          (Icons.touch_app_outlined, 'Tap an item', 'Tap an item to add it to the order. You can also scan its barcode.'),
          (Icons.payments_outlined, 'Press Charge', 'Tap Exact or the bill the customer gave (₱100, ₱500). Done, the change shows.'),
          (Icons.logout_rounded, 'Log out when you finish', 'Press Log out at the top so the next person can use their PIN.'),
        ];
  var i = 0;
  return showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (c) => StatefulBuilder(
      builder: (c, set) {
        final (icon, title, body) = steps[i];
        final last = i == steps.length - 1;
        return AlertDialog(
          contentPadding: const EdgeInsets.fromLTRB(28, 28, 28, 12),
          content: SizedBox(
            width: 380,
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Container(width: 72, height: 72, decoration: const BoxDecoration(color: softNavy, shape: BoxShape.circle), child: Icon(icon, size: 36, color: brandNavy)),
              const SizedBox(height: 18),
              Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: brandNavy)),
              const SizedBox(height: 8),
              Text(body, textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, color: slate, height: 1.4)),
              const SizedBox(height: 18),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                for (var j = 0; j < steps.length; j++) Container(margin: const EdgeInsets.symmetric(horizontal: 4), width: j == i ? 22 : 8, height: 8, decoration: BoxDecoration(color: j == i ? brandOrange : brandLine, borderRadius: BorderRadius.circular(8))),
              ]),
            ]),
          ),
          actions: [
            if (!last) TextButton(onPressed: () => Navigator.pop(c), child: Text(fil ? 'Laktawan' : 'Skip')),
            FilledButton(onPressed: () => last ? Navigator.pop(c) : set(() => i++), child: Text(last ? (fil ? 'Sige, tara!' : 'Got it') : (fil ? 'Susunod' : 'Next'))),
          ],
        );
      },
    ),
  );
}

// Help ------------------------------------------------------------------------------

/// The help sheet behind the ? button: the tour again, the help pages, and how to reach us.
Future<void> showHelp(BuildContext context) async {
  final site = await siteUrl(context);
  if (!context.mounted) return;
  final fil = context.read<AppState>().language == 'fil';
  await showModalBottomSheet<void>(
    context: context,
    useSafeArea: true,
    builder: (c) => ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), children: [
      Text(fil ? 'Kailangan ng tulong?' : 'Need help?', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: brandNavy)),
      const SizedBox(height: 12),
      ListTile(
        leading: const Icon(Icons.slideshow_outlined),
        title: Text(fil ? 'Ipakita ulit ang maikling gabay' : 'Show the quick guide again'),
        onTap: () {
          Navigator.pop(c);
          showTour(context);
        },
      ),
      ListTile(
        leading: const Icon(Icons.menu_book_outlined),
        title: Text(fil ? 'Mga gabay at tanong' : 'Guides and questions'),
        subtitle: Text(site.replaceFirst(RegExp(r'^https?://'), '')),
        onTap: () => launchUrl(Uri.parse('$site/support'), mode: LaunchMode.externalApplication),
      ),
      ListTile(
        leading: const Icon(Icons.mail_outline),
        title: Text(fil ? 'Mag-email sa amin' : 'Email us'),
        subtitle: const Text('hello@asensopro.online'),
        onTap: () => launchUrl(Uri.parse('mailto:hello@asensopro.online?subject=${Uri.encodeComponent('Help with AsensoPro')}')),
      ),
    ]),
  );
}

// Forgot PIN ----------------------------------------------------------------------

/// The owner or a manager sets a new PIN for someone, on this device.
/// Staff from the website get it in the cloud too, so every device has it.
Future<void> forgotPin(BuildContext context) async {
  final app = context.read<AppState>();
  final fil = app.language == 'fil';
  final ok = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(fil ? 'Nakalimutan ang PIN?' : 'Forgot your PIN?'),
      content: Text(fil ? 'Ang owner o manager ang magbibigay ng bagong PIN. Tawagin sila, tapos ipa-type ang PIN nila.' : 'The owner or a manager sets a new one. Call them over and ask them to type their PIN.'),
      actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(fil ? 'Kanselahin' : 'Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(fil ? 'Owner o manager ako' : 'I am the owner or a manager'))],
    ),
  );
  if (ok != true || !context.mounted) return;
  final approver = await requireApproval(context, 'shifts.approve', fil ? 'bagong PIN' : 'new PIN');
  if (approver == null || !context.mounted) return;
  final people = (await app.store.staff()).where((s) => approver.role == 'owner' || s.role != 'owner').toList();
  if (!context.mounted) return;
  final who = await showDialog<Staff>(
    context: context,
    builder: (c) => SimpleDialog(
      title: Text(fil ? 'Kanino ang bagong PIN?' : 'New PIN for whom?'),
      children: [for (final s in people) SimpleDialogOption(onPressed: () => Navigator.pop(c, s), child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(s.fullName, style: const TextStyle(fontSize: 17))))],
    ),
  );
  if (who == null || !context.mounted) return;
  final pin = TextEditingController();
  final again = TextEditingController();
  final set = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(fil ? 'Bagong PIN para kay ${who.fullName}' : 'New PIN for ${who.fullName}'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: pin, autofocus: true, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: InputDecoration(labelText: fil ? '6-digit PIN' : '6-digit PIN', counterText: '')),
        const SizedBox(height: 10),
        TextField(controller: again, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: InputDecoration(labelText: fil ? 'Ulitin ang PIN' : 'Repeat the PIN', counterText: '')),
      ]),
      actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(fil ? 'Kanselahin' : 'Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(fil ? 'I-save' : 'Save'))],
    ),
  );
  if (set != true || !context.mounted) return;
  if (!RegExp(r'^\d{6}$').hasMatch(pin.text)) return toast(context, fil ? 'Dapat 6 na numero ang PIN.' : 'The PIN must be 6 digits.', error: true);
  if (pin.text != again.text) return toast(context, fil ? 'Hindi magkapareho ang dalawang PIN.' : 'The two PINs do not match.', error: true);
  try {
    await app.resetStaffPin(who, pin.text);
    if (context.mounted) toast(context, fil ? 'Na-save. Puwede nang mag-PIN si ${who.fullName}.' : 'Saved. ${who.fullName} can sign in with the new PIN.');
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
  } on StateError catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
  }
}
