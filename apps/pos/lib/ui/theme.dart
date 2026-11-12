// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';

/// Colors from the AsensoPro logo, the same values the web app uses.
const brandNavy = Color(0xFF02205F);
const brandOrange = Color(0xFFFC5E00);
const brandPage = Color(0xFFF2F4F8);
const brandLine = Color(0xFFD5DBE6);

/// Large touch targets for counter use: buttons are at least 56 px tall and
/// body text is 16 px, so a cashier can work without precise taps. Shapes,
/// colors and motion match the web dashboards.
///
/// A business with its own colors from the Business Builder (white label)
/// passes them as [primary] and [accent]; buttons, the side rail, focus rings
/// and highlights follow them. Status colors (green, red) never change.
ThemeData buildTheme({Color? primary, Color? accent}) {
  final p = primary ?? brandNavy;
  final a = accent ?? brandOrange;
  final scheme = ColorScheme.fromSeed(seedColor: p, primary: p, secondary: a, tertiary: a, surface: Colors.white);
  final rounded = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
  return ThemeData(
    colorScheme: scheme,
    useMaterial3: true,
    scaffoldBackgroundColor: brandPage,
    visualDensity: VisualDensity.standard,
    textTheme: TextTheme(
      bodyMedium: const TextStyle(fontSize: 16),
      bodyLarge: const TextStyle(fontSize: 17),
      headlineSmall: TextStyle(fontWeight: FontWeight.w700, color: p, letterSpacing: -0.4),
      titleLarge: TextStyle(fontWeight: FontWeight.w700, color: p),
    ),
    appBarTheme: AppBarTheme(backgroundColor: Colors.white, foregroundColor: p, surfaceTintColor: Colors.transparent, elevation: 0, scrolledUnderElevation: 0.5, titleTextStyle: TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: p)),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(backgroundColor: p, minimumSize: const Size(64, 56), shape: rounded, textStyle: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: p, minimumSize: const Size(64, 56), shape: rounded, side: const BorderSide(color: brandLine))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: p, shape: rounded)),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: brandLine)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: brandLine)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: a, width: 2)),
    ),
    cardTheme: CardThemeData(margin: EdgeInsets.zero, color: Colors.white, surfaceTintColor: Colors.transparent, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: brandLine))),
    tabBarTheme: TabBarThemeData(labelColor: p, unselectedLabelColor: const Color(0xFF6B7690), indicatorColor: a, indicatorSize: TabBarIndicatorSize.label, labelStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15), dividerColor: brandLine),
    listTileTheme: ListTileThemeData(iconColor: p, titleTextStyle: const TextStyle(fontSize: 16, color: Color(0xFF1A2238), fontWeight: FontWeight.w500)),
    switchTheme: SwitchThemeData(thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : null), trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p : null)),
    chipTheme: ChipThemeData(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)), side: const BorderSide(color: brandLine)),
    navigationRailTheme: NavigationRailThemeData(
      backgroundColor: p,
      indicatorColor: Colors.white,
      selectedIconTheme: IconThemeData(color: p),
      unselectedIconTheme: const IconThemeData(color: Color(0xCCFFFFFF)),
      selectedLabelTextStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13),
      unselectedLabelTextStyle: const TextStyle(color: Color(0xB3FFFFFF), fontSize: 13),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      indicatorColor: const Color(0xFFDCE4F5),
      surfaceTintColor: Colors.transparent,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(fontSize: 12, fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500, color: s.contains(WidgetState.selected) ? p : const Color(0xFF6B7690))),
    ),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: p, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
    bottomSheetTheme: const BottomSheetThemeData(showDragHandle: true, shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24)))),
    dialogTheme: DialogThemeData(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20))),
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: FadeUpwardsPageTransitionsBuilder(),
      TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
      TargetPlatform.windows: FadeUpwardsPageTransitionsBuilder(),
      TargetPlatform.macOS: CupertinoPageTransitionsBuilder(),
      TargetPlatform.linux: FadeUpwardsPageTransitionsBuilder(),
    }),
  );
}

/// Parses #RRGGBB from the Business Builder. Returns null for anything else.
Color? hexColor(String? hex) {
  if (hex == null || !RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(hex)) return null;
  return Color(int.parse('FF${hex.substring(1)}', radix: 16));
}
