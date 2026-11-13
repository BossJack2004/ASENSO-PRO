// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

// Where receipts print. On Android a paired Bluetooth thermal printer gets
// ESC/POS bytes directly (no extra app needed). Everywhere else, or if the
// Bluetooth printer is off, the receipt goes to the system print dialog.

import 'dart:io';

import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';

import '../data/models.dart';
import '../data/store.dart';
import '../receipts/receipt_pdf.dart';
import 'escpos.dart';

class PrinterChoice {
  const PrinterChoice({this.mac, this.name, this.width = PaperWidth.mm58});
  final String? mac;
  final String? name;
  final PaperWidth width;
  bool get hasBluetooth => mac != null && mac!.isNotEmpty;
}

class ReceiptPrinter {
  ReceiptPrinter(this.store);
  final LocalStore store;

  static bool get bluetoothSupported => Platform.isAndroid;

  Future<PrinterChoice> load() async {
    final w = await store.getSetting('printer_width');
    return PrinterChoice(
      mac: await store.getSetting('printer_bt_mac'),
      name: await store.getSetting('printer_bt_name'),
      width: w == '80' ? PaperWidth.mm80 : PaperWidth.mm58,
    );
  }

  Future<void> save(PrinterChoice c) async {
    await store.setSetting('printer_bt_mac', c.mac ?? '');
    await store.setSetting('printer_bt_name', c.name ?? '');
    await store.setSetting('printer_width', c.width == PaperWidth.mm80 ? '80' : '58');
  }

  /// Paired Bluetooth devices. Pair the printer first in Android Settings, Bluetooth.
  Future<List<BluetoothInfo>> paired() async {
    if (!bluetoothSupported) return const [];
    if (!await PrintBluetoothThermal.isPermissionBluetoothGranted) throw const PrinterProblem('Allow Nearby devices for AsensoPro, then try again.');
    if (!await PrintBluetoothThermal.bluetoothEnabled) throw const PrinterProblem('Turn on Bluetooth, then try again.');
    return PrintBluetoothThermal.pairedBluetooths;
  }

  Future<void> _send(PrinterChoice c, List<int> bytes) async {
    if (!await PrintBluetoothThermal.isPermissionBluetoothGranted) throw const PrinterProblem('Allow Nearby devices for AsensoPro to use the Bluetooth printer.');
    if (!await PrintBluetoothThermal.bluetoothEnabled) throw const PrinterProblem('Bluetooth is off.');
    if (!await PrintBluetoothThermal.connectionStatus) {
      final ok = await PrintBluetoothThermal.connect(macPrinterAddress: c.mac!);
      if (!ok) throw PrinterProblem('Could not reach ${c.name ?? 'the printer'}. Is it on and charged?');
    }
    if (!await PrintBluetoothThermal.writeBytes(bytes)) throw const PrinterProblem('The printer did not accept the receipt.');
  }

  Future<void> testPage(PrinterChoice c, String businessName) => _send(c, testPageEscPos(businessName, c.width));

  /// Prints to the Bluetooth printer when one is set; otherwise, or when it
  /// fails, opens the system print dialog. Returns a note when it fell back.
  Future<String?> printReceipt(Business b, SaleReceipt r) async {
    final c = await load();
    if (bluetoothSupported && c.hasBluetooth) {
      try {
        await _send(c, receiptEscPos(b, r, width: c.width));
        return null;
      } on PrinterProblem catch (e) {
        await printReceiptPdf(b, r, width: c.width);
        return '${e.message} Opened the print dialog instead.';
      } catch (_) {
        await printReceiptPdf(b, r, width: c.width);
        return 'Bluetooth printer failed. Opened the print dialog instead.';
      }
    }
    await printReceiptPdf(b, r, width: c.width);
    return null;
  }
}

class PrinterProblem implements Exception {
  const PrinterProblem(this.message);
  final String message;
  @override
  String toString() => message;
}
