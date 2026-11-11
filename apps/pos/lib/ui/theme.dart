import 'package:flutter/material.dart';

/// Large touch targets for counter use: buttons are at least 56 px tall and
/// body text is 16 px, so a cashier can work without precise taps.
ThemeData buildTheme() {
  const brand = Color(0xFF0E5E4E);
  final scheme = ColorScheme.fromSeed(seedColor: brand);
  return ThemeData(
    colorScheme: scheme,
    useMaterial3: true,
    visualDensity: VisualDensity.standard,
    textTheme: const TextTheme(bodyMedium: TextStyle(fontSize: 16), bodyLarge: TextStyle(fontSize: 17)),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size(64, 56), textStyle: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: const Size(64, 56))),
    inputDecorationTheme: const InputDecorationTheme(border: OutlineInputBorder()),
    cardTheme: const CardThemeData(margin: EdgeInsets.zero),
  );
}
