// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';
import 'dart:ui' show FontFeature;

import 'package:flutter/material.dart';

import '../theme.dart';

/// Building blocks shared by the redesigned screens. They follow the web
/// dashboards: navy for structure, orange used sparingly for the one thing
/// that needs attention, white cards on a cool grey page.

const tabular = [FontFeature.tabularFigures()];
const slate = Color(0xFF4F5B72);
const muted = Color(0xFF6B7690);
const softNavy = Color(0xFFDCE4F5);
const softOrange = Color(0xFFFFE6D6);

/// Money and counts line up in columns.
TextStyle numStyle(double size, {FontWeight weight = FontWeight.w600, Color color = brandNavy}) => TextStyle(fontSize: size, fontWeight: weight, color: color, fontFeatures: tabular, letterSpacing: -0.2);

/// Dashed rule, the same as the receipt on asensopro.com.
class DashedRule extends StatelessWidget {
  const DashedRule({super.key, this.color = brandLine, this.padding = const EdgeInsets.symmetric(vertical: 10)});
  final Color color;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) => Padding(
        padding: padding,
        child: LayoutBuilder(builder: (_, c) {
          final n = (c.maxWidth / 8).floor();
          return Row(children: [for (var i = 0; i < n; i++) Expanded(child: Container(height: 1, margin: const EdgeInsets.symmetric(horizontal: 2), color: color))]);
        }),
      );
}

/// Small rounded label for states such as Low stock, Sent, Ready.
class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.color = brandNavy, this.background = softNavy});
  final String text;
  final Color color;
  final Color background;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(999)),
        child: Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: color)),
      );
}

/// Empty screens say what to do next.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, this.body, this.action});
  final IconData icon;
  final String title;
  final String? body;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(width: 64, height: 64, decoration: const BoxDecoration(color: softNavy, shape: BoxShape.circle), child: Icon(icon, color: brandNavy, size: 30)),
            const SizedBox(height: 14),
            Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: brandNavy)),
            if (body != null) ...[const SizedBox(height: 6), Text(body!, textAlign: TextAlign.center, style: const TextStyle(color: slate))],
            if (action != null) ...[const SizedBox(height: 16), action!],
          ]),
        ),
      );
}

/// − 2 + control. Large enough for a thumb; the number stays readable.
class QtyStepper extends StatelessWidget {
  const QtyStepper({super.key, required this.value, required this.onMinus, required this.onPlus});
  final String value;
  final VoidCallback? onMinus;
  final VoidCallback? onPlus;
  @override
  Widget build(BuildContext context) {
    Widget btn(IconData icon, VoidCallback? on, String label) => Semantics(
          button: true,
          label: label,
          child: InkResponse(onTap: on, radius: 22, child: SizedBox(width: 36, height: 36, child: Icon(icon, size: 18, color: on == null ? brandLine : brandNavy))),
        );
    return Container(
      decoration: BoxDecoration(border: Border.all(color: brandLine), borderRadius: BorderRadius.circular(999), color: Colors.white),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        btn(Icons.remove, onMinus, 'Less'),
        ConstrainedBox(constraints: const BoxConstraints(minWidth: 24), child: Text(value, textAlign: TextAlign.center, style: numStyle(15))),
        btn(Icons.add, onPlus, 'More'),
      ]),
    );
  }
}

/// Product picture, or the first letters on a tinted square when there is no photo.
class ProductInitials extends StatelessWidget {
  const ProductInitials(this.name, {super.key});
  final String name;
  static const _tints = [Color(0xFFDCE4F5), Color(0xFFFFE6D6), Color(0xFFE3F1E8), Color(0xFFEDE7F8), Color(0xFFFDF0CF)];
  @override
  Widget build(BuildContext context) {
    final words = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
    final letters = words.take(2).map((w) => w[0].toUpperCase()).join();
    final tint = _tints[name.codeUnits.fold<int>(0, (a, b) => a + b) % _tints.length];
    return Container(
      decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(12)),
      alignment: Alignment.center,
      child: Text(letters, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: brandNavy, letterSpacing: -0.5)),
    );
  }
}

/// White card with the shared border and radius.
class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(16)});
  final Widget child;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) => Container(
        padding: padding,
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: brandLine)),
        child: child,
      );
}

/// Title row at the top of a tab: big navy title, one line of help, actions on the right.
class ScreenHeader extends StatelessWidget {
  const ScreenHeader(this.title, {super.key, this.subtitle, this.actions = const []});
  final String title;
  final String? subtitle;
  final List<Widget> actions;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, runSpacing: 8, children: [
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(title, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: brandNavy, letterSpacing: -0.5)),
              if (subtitle != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(subtitle!, style: const TextStyle(color: slate, fontSize: 14))),
            ]),
          ),
          if (actions.isNotEmpty) Wrap(spacing: 8, runSpacing: 8, children: actions),
        ]),
      );
}

/// A list inside one white card, rows split by thin lines. Used for products,
/// stock, sales and staff so every list looks the same.
class CardList extends StatelessWidget {
  const CardList({super.key, required this.itemCount, required this.itemBuilder, this.padding = const EdgeInsets.fromLTRB(16, 8, 16, 96)});
  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) => ListView.builder(
        padding: padding,
        itemCount: itemCount,
        itemBuilder: (c, i) => Container(
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border(
              left: const BorderSide(color: brandLine),
              right: const BorderSide(color: brandLine),
              top: i == 0 ? const BorderSide(color: brandLine) : BorderSide.none,
              bottom: const BorderSide(color: brandLine),
            ),
            borderRadius: BorderRadius.vertical(top: Radius.circular(i == 0 ? 18 : 0), bottom: Radius.circular(i == itemCount - 1 ? 18 : 0)),
          ),
          child: itemBuilder(c, i),
        ),
      );
}

/// Round photo or initials for list rows.
class Thumb extends StatelessWidget {
  const Thumb({super.key, required this.name, this.image, this.size = 44});
  final String name;
  final Widget? image;
  final double size;
  @override
  Widget build(BuildContext context) => SizedBox(width: size, height: size, child: image == null ? ProductInitials(name) : ClipRRect(borderRadius: BorderRadius.circular(12), child: image));
}

/// The business's own logo from the Business Builder, or the AsensoPro mark.
class BusinessLogo extends StatelessWidget {
  const BusinessLogo({super.key, required this.brand, this.size = 40, this.full = false});
  final Map<String, String> brand;
  final double size;
  /// Use the full AsensoPro logo (with tagline) when the business has none.
  final bool full;
  @override
  Widget build(BuildContext context) {
    final data = brand['logo'];
    if (data != null && data.startsWith('data:image/') && data.contains(',')) {
      try {
        return ClipRRect(borderRadius: BorderRadius.circular(size * 0.2), child: Image.memory(base64Decode(data.split(',').last), width: size, height: size, fit: BoxFit.contain, semanticLabel: brand['displayName']));
      } on FormatException {
        // fall through to the AsensoPro mark
      }
    }
    return Image.asset(full ? 'assets/brand/logo.png' : 'assets/brand/mark-512.png', width: size, height: size, semanticLabel: 'AsensoPro');
  }
}
