// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

import 'app_state.dart';
import 'data/store.dart';
import 'sync/api_client.dart';
import 'sync/sync_service.dart';
import 'ui/screens/home_shell.dart';
import 'ui/screens/pin_screen.dart';
import 'ui/screens/connect_screen.dart';
import 'ui/theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    if (Platform.isWindows || Platform.isLinux || Platform.isMacOS) {
      sqfliteFfiInit();
      databaseFactory = databaseFactoryFfi;
    }
    final store = await LocalStore.open();
    final sync = SyncService(store, ApiClient(store));
    final app = AppState(store, sync);
    await app.load();
    await sync.start();
    runApp(MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: app),
        ChangeNotifierProvider.value(value: sync),
      ],
      child: const PrecodesPosApp(),
    ));
  } catch (e, st) {
    runApp(MaterialApp(
      title: 'AsensoPro',
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: SelectableText('AsensoPro could not open its local database:\n\n$e\n\n$st'),
          ),
        ),
      ),
    ));
  }
}

class PrecodesPosApp extends StatelessWidget {
  const PrecodesPosApp({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final Widget home;
    if (app.business == null) {
      // Nothing is set up on the device: the business is made on the website and this device joins it by QR.
      home = const ConnectScreen();
    } else if (app.staff == null) {
      home = const PinScreen();
    } else {
      home = const HomeShell();
    }
    final brand = app.business?.brand ?? const {};
    return MaterialApp(title: app.business?.displayName ?? 'AsensoPro', theme: buildTheme(primary: hexColor(brand['primary']), accent: hexColor(brand['accent'])), debugShowCheckedModeBanner: false, home: home);
  }
}
