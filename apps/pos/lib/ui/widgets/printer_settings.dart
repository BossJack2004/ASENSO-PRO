// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../hardware/receipt_printer.dart';
import '../../receipts/receipt_pdf.dart';
import '../theme.dart';
import 'brand.dart';
import 'common.dart';

/// Settings, Printer: paper width, and on Android a paired Bluetooth thermal printer.
class PrinterSettings extends StatefulWidget {
  const PrinterSettings({super.key});
  @override
  State<PrinterSettings> createState() => _PrinterSettingsState();
}

class _PrinterSettingsState extends State<PrinterSettings> {
  PrinterChoice choice = const PrinterChoice();
  bool autoPrint = false;
  List<({String name, String mac})> devices = [];
  bool busy = false;
  String? error;

  ReceiptPrinter get printer => ReceiptPrinter(context.read<AppState>().store);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final store = context.read<AppState>().store;
      final c = await printer.load();
      final auto = await store.getSetting('auto_print') == '1';
      if (mounted) setState(() => (choice = c, autoPrint = auto));
    });
  }

  Future<void> _find() async {
    setState(() => (busy = true, error = null));
    try {
      final list = await printer.paired();
      setState(() => devices = [for (final d in list) (name: d.name, mac: d.macAdress)]);
      if (list.isEmpty) setState(() => error = 'No paired devices. Pair the printer in Android Settings, Bluetooth (PIN is often 0000 or 1234), then tap Find again.');
    } on PrinterProblem catch (e) {
      setState(() => error = e.message);
    } catch (e) {
      setState(() => error = 'Could not list Bluetooth devices: $e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _set(PrinterChoice c) async {
    await printer.save(c);
    setState(() => choice = c);
  }

  Future<void> _test() async {
    setState(() => (busy = true, error = null));
    try {
      await printer.testPage(choice, context.read<AppState>().business?.name ?? 'AsensoPro');
      if (mounted) toast(context, 'Test page sent');
    } on PrinterProblem catch (e) {
      setState(() => error = e.message);
    } catch (e) {
      setState(() => error = 'Printing failed: $e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(padding: const EdgeInsets.all(16), children: [
      const Text('Receipts always show on screen and can be shared as PDF. A printer is optional.', style: TextStyle(color: slate)),
      const SizedBox(height: 8),
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: autoPrint,
        title: const Text('Print the receipt after every sale', style: TextStyle(fontWeight: FontWeight.w600)),
        subtitle: const Text('Off: press Print after the sale only when the customer asks.'),
        onChanged: (v) async {
          await context.read<AppState>().store.setSetting('auto_print', v ? '1' : '0');
          setState(() => autoPrint = v);
        },
      ),
      const SizedBox(height: 8),
      const Text('Paper width', style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
      const SizedBox(height: 8),
      SegmentedButton<PaperWidth>(
        segments: const [ButtonSegment(value: PaperWidth.mm58, label: Text('58 mm (small)')), ButtonSegment(value: PaperWidth.mm80, label: Text('80 mm (wide)'))],
        selected: {choice.width},
        onSelectionChanged: (s) => _set(PrinterChoice(mac: choice.mac, name: choice.name, width: s.first)),
      ),
      const SizedBox(height: 24),
      if (!ReceiptPrinter.bluetoothSupported)
        const Text('On this device, Print uses the printers installed in the system (USB, network or Wi-Fi). Install the printer driver first, then choose it in the print dialog.', style: TextStyle(color: slate))
      else ...[
        const Text('Bluetooth thermal printer', style: TextStyle(fontWeight: FontWeight.w700, color: brandNavy)),
        const SizedBox(height: 4),
        Text(choice.hasBluetooth ? 'Using ${choice.name ?? choice.mac}' : 'None. Print opens the system print dialog.', style: const TextStyle(color: slate)),
        const SizedBox(height: 12),
        Wrap(spacing: 10, runSpacing: 10, children: [
          FilledButton.icon(onPressed: busy ? null : _find, icon: const Icon(Icons.bluetooth_searching), label: const Text('Find paired printers')),
          if (choice.hasBluetooth) OutlinedButton.icon(onPressed: busy ? null : _test, icon: const Icon(Icons.print_outlined), label: const Text('Print a test page')),
          if (choice.hasBluetooth) TextButton(onPressed: busy ? null : () => _set(PrinterChoice(width: choice.width)), child: const Text('Stop using it')),
        ]),
        for (final d in devices)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.print),
            title: Text(d.name.isEmpty ? d.mac : d.name),
            subtitle: Text(d.mac),
            trailing: choice.mac == d.mac ? const Icon(Icons.check_circle, color: brandOrange) : null,
            onTap: () => _set(PrinterChoice(mac: d.mac, name: d.name, width: choice.width)),
          ),
      ],
      if (busy) const Padding(padding: EdgeInsets.only(top: 16), child: LinearProgressIndicator()),
      if (error != null) Padding(padding: const EdgeInsets.only(top: 16), child: Text(error!, style: const TextStyle(color: Colors.red))),
    ]);
  }
}
