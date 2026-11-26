// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/scale.dart';
import '../../hardware/scale.dart';
import '../theme.dart';
import 'brand.dart';
import 'common.dart';

/// Settings, Scale: pick the port the weighing scale is on, its speed, and test it.
class ScaleSettings extends StatefulWidget {
  const ScaleSettings({super.key});
  @override
  State<ScaleSettings> createState() => _ScaleSettingsState();
}

class _ScaleSettingsState extends State<ScaleSettings> {
  List<String> ports = [];
  String? port;
  int baud = 9600;
  ScaleReading? last;
  StreamSubscription<ScaleReading>? sub;
  String? error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final store = context.read<AppState>().store;
    final p = await ScaleService.ports();
    final saved = await store.getSetting('scale_port');
    final b = int.tryParse(await store.getSetting('scale_baud') ?? '') ?? 9600;
    if (mounted) {
      setState(() {
        ports = p;
        port = p.contains(saved) ? saved : null;
        baud = b;
      });
    }
  }

  Future<void> _save() async {
    final store = context.read<AppState>().store;
    await store.setSetting('scale_port', port ?? '');
    await store.setSetting('scale_baud', '$baud');
    if (mounted) toast(context, port == null ? 'Scale turned off' : 'Scale saved');
  }

  void _test() {
    sub?.cancel();
    setState(() => error = null);
    if (port == null) return;
    sub = ScaleService.read(port!, baud: baud).listen((r) => setState(() => last = r), onError: (e) => setState(() => error = '$e'));
  }

  @override
  void dispose() {
    sub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!ScaleService.supported) {
      return const EmptyState(icon: Icons.scale_outlined, title: 'No scale on this device', body: 'iPhone and iPad cannot connect to serial scales. Type the weight on the Sell screen, or use the app on Android, Windows or Mac.');
    }
    return ListView(padding: const EdgeInsets.all(20), children: [
      const Text('Weighing scale', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: brandNavy)),
      const Text('Plug the scale into this device with its cable, then tap Look for the scale. Items sold by the kilo then read their weight by themselves. No scale? Skip this; you can type the weight when selling.', style: TextStyle(color: slate)),
      const SizedBox(height: 12),
      DropdownButtonFormField<String?>(
        value: port,
        decoration: const InputDecoration(labelText: 'Scale'),
        items: [const DropdownMenuItem(value: null, child: Text('No scale')), for (final p in ports) DropdownMenuItem(value: p, child: Text(p, overflow: TextOverflow.ellipsis))],
        onChanged: (v) => setState(() => port = v),
      ),
      const SizedBox(height: 12),
      DropdownButtonFormField<int>(
        value: baud,
        decoration: const InputDecoration(labelText: 'Scale speed', helperText: 'Leave at 9600 unless the scale manual says another number.'),
        items: [for (final b in const [1200, 2400, 4800, 9600, 19200, 38400]) DropdownMenuItem(value: b, child: Text('$b'))],
        onChanged: (v) => setState(() => baud = v ?? 9600),
      ),
      const SizedBox(height: 12),
      Wrap(spacing: 8, runSpacing: 8, children: [
        OutlinedButton.icon(onPressed: _load, icon: const Icon(Icons.search), label: const Text('Look for the scale')),
        OutlinedButton.icon(onPressed: port == null ? null : _test, icon: const Icon(Icons.monitor_weight_outlined), label: const Text('Try it')),
        FilledButton(onPressed: _save, child: const Text('Save')),
      ]),
      const SizedBox(height: 16),
      if (last != null)
        Panel(
          child: Column(children: [
            Text('${(last!.grams / 1000).toStringAsFixed(3)} kg', style: numStyle(36, weight: FontWeight.w800)),
            Text(last!.stable ? 'Steady' : 'Moving…', style: TextStyle(color: last!.stable ? const Color(0xFF067647) : brandOrange, fontWeight: FontWeight.w700)),
          ]),
        ),
      if (error != null) Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
    ]);
  }
}
