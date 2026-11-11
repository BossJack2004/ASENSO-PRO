import 'package:flutter/material.dart';

/// Colors from the AsensoPro logo, the same values the web app uses.
const brandNavy = Color(0xFF02205F);
const brandOrange = Color(0xFFFC5E00);
const brandPage = Color(0xFFF2F4F8);
const brandLine = Color(0xFFD5DBE6);

/// Large touch targets for counter use: buttons are at least 56 px tall and
/// body text is 16 px, so a cashier can work without precise taps. Shapes,
/// colors and motion match the web dashboards.
ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: brandNavy, primary: brandNavy, secondary: brandOrange, tertiary: brandOrange, surface: Colors.white);
  final rounded = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
  return ThemeData(
    colorScheme: scheme,
    useMaterial3: true,
    scaffoldBackgroundColor: brandPage,
    visualDensity: VisualDensity.standard,
    textTheme: const TextTheme(
      bodyMedium: TextStyle(fontSize: 16),
      bodyLarge: TextStyle(fontSize: 17),
      headlineSmall: TextStyle(fontWeight: FontWeight.w700, color: brandNavy, letterSpacing: -0.4),
      titleLarge: TextStyle(fontWeight: FontWeight.w700, color: brandNavy),
    ),
    appBarTheme: const AppBarTheme(backgroundColor: Colors.white, foregroundColor: brandNavy, surfaceTintColor: Colors.transparent, elevation: 0, scrolledUnderElevation: 0.5, titleTextStyle: TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: brandNavy)),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(backgroundColor: brandNavy, minimumSize: const Size(64, 56), shape: rounded, textStyle: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: brandNavy, minimumSize: const Size(64, 56), shape: rounded, side: const BorderSide(color: brandLine))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: brandNavy, shape: rounded)),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: brandLine)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: brandLine)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: brandOrange, width: 2)),
    ),
    cardTheme: CardThemeData(margin: EdgeInsets.zero, color: Colors.white, surfaceTintColor: Colors.transparent, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: brandLine))),
    tabBarTheme: const TabBarThemeData(labelColor: brandNavy, unselectedLabelColor: Color(0xFF6B7690), indicatorColor: brandOrange, indicatorSize: TabBarIndicatorSize.label, labelStyle: TextStyle(fontWeight: FontWeight.w700, fontSize: 15), dividerColor: brandLine),
    listTileTheme: const ListTileThemeData(iconColor: brandNavy, titleTextStyle: TextStyle(fontSize: 16, color: Color(0xFF1A2238), fontWeight: FontWeight.w500)),
    switchTheme: SwitchThemeData(thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : null), trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? brandNavy : null)),
    chipTheme: ChipThemeData(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)), side: const BorderSide(color: brandLine)),
    navigationRailTheme: const NavigationRailThemeData(
      backgroundColor: brandNavy,
      indicatorColor: Colors.white,
      selectedIconTheme: IconThemeData(color: brandNavy),
      unselectedIconTheme: IconThemeData(color: Color(0xCCFFFFFF)),
      selectedLabelTextStyle: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13),
      unselectedLabelTextStyle: TextStyle(color: Color(0xB3FFFFFF), fontSize: 13),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      indicatorColor: const Color(0xFFDCE4F5),
      surfaceTintColor: Colors.transparent,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(fontSize: 12, fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500, color: s.contains(WidgetState.selected) ? brandNavy : const Color(0xFF6B7690))),
    ),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: brandNavy, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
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
