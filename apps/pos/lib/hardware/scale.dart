// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'dart:typed_data';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_libserialport/flutter_libserialport.dart';
import 'package:usb_serial/usb_serial.dart';

import '../core/scale.dart';

/// A weighing scale on USB or RS-232 (through a USB-serial cable).
///
/// Windows, macOS and Linux use libserialport; Android uses USB host mode
/// (a USB-OTG cable). iPhone and iPad cannot reach serial scales, so the
/// weight is typed there. Bluetooth scales are not supported yet.
class ScaleService {
  static bool get supported => !kIsWeb && (Platform.isWindows || Platform.isMacOS || Platform.isLinux || Platform.isAndroid);

  /// Port names to pick from in Settings.
  static Future<List<String>> ports() async {
    if (!supported) return [];
    if (Platform.isAndroid) {
      final devs = await UsbSerial.listDevices();
      return [for (final d in devs) '${d.productName ?? 'USB device'} (${d.vid}:${d.pid})#${d.deviceId}'];
    }
    return SerialPort.availablePorts;
  }

  /// Live readings until the subscription is cancelled.
  static Stream<ScaleReading> read(String portName, {int baud = 9600}) {
    late StreamController<ScaleReading> out;
    StreamSubscription<Uint8List>? sub;
    SerialPort? desktop;
    UsbPort? usb;
    var buf = '';
    void feed(Uint8List bytes) {
      buf += latin1.decode(bytes, allowInvalid: true);
      final parts = buf.split(RegExp(r'\r\n|\n|\r'));
      buf = parts.removeLast();
      for (final line in parts) {
        final r = parseScaleLine(line);
        if (r != null) out.add(r);
      }
    }

    out = StreamController<ScaleReading>(
      onListen: () async {
        try {
          if (Platform.isAndroid) {
            final id = int.tryParse(portName.split('#').last);
            final dev = (await UsbSerial.listDevices()).where((d) => d.deviceId == id).firstOrNull;
            if (dev == null) throw StateError('Scale not connected');
            usb = await dev.create();
            if (usb == null || !await usb!.open()) throw StateError('Could not open the scale. Allow USB access when asked.');
            await usb!.setPortParameters(baud, UsbPort.DATABITS_8, UsbPort.STOPBITS_1, UsbPort.PARITY_NONE);
            sub = usb!.inputStream?.listen(feed, onError: out.addError);
          } else {
            desktop = SerialPort(portName);
            if (!desktop!.openRead()) throw StateError('Could not open $portName. Is another app using the scale?');
            desktop!.config = SerialPortConfig()
              ..baudRate = baud
              ..bits = 8
              ..stopBits = 1
              ..parity = SerialPortParity.none;
            sub = SerialPortReader(desktop!).stream.listen(feed, onError: out.addError);
          }
        } catch (e) {
          out.addError(e);
        }
      },
      onCancel: () async {
        await sub?.cancel();
        await usb?.close();
        desktop?.close();
        desktop?.dispose();
      },
    );
    return out.stream;
  }
}
