// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../data/models.dart';

/// Parses "1,250.50" or "1250.5" into centavos. Returns null if not a number.
int? parsePesos(String s) {
  final clean = s.replaceAll(',', '').trim();
  final v = double.tryParse(clean);
  if (v == null || v < 0) return null;
  return pesosToCentavos(v);
}

class PesoField extends StatelessWidget {
  const PesoField({super.key, required this.controller, required this.label, this.autofocus = false, this.onChanged, this.onSubmitted, this.focusNode, this.hint, this.big = false});
  final TextEditingController controller;
  final String label;
  final bool autofocus;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final FocusNode? focusNode;
  final String? hint;

  /// Large digits, for the amount the cashier types at the counter.
  final bool big;

  @override
  Widget build(BuildContext context) => TextField(
        controller: controller,
        autofocus: autofocus,
        focusNode: focusNode,
        onChanged: onChanged,
        onSubmitted: onSubmitted,
        textInputAction: TextInputAction.done,
        style: big ? const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, fontFeatures: [FontFeature.tabularFigures()]) : null,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))],
        decoration: InputDecoration(labelText: label, hintText: hint, prefixText: '₱ '),
      );
}

void toast(BuildContext context, String message, {bool error = false}) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message), backgroundColor: error ? Theme.of(context).colorScheme.error : null));
}

Future<bool> confirm(BuildContext context, String title, String body, {String action = 'Continue'}) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(title: Text(title), content: Text(body), actions: [
      TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
      FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(action)),
    ]),
  );
  return ok ?? false;
}

/// Numeric keypad for PIN entry. Large keys for counter use.
class PinPad extends StatefulWidget {
  const PinPad({super.key, required this.onSubmit, this.length = 6, this.maxLength = 6, this.dark = false});
  /// White keys on a navy background; light keys on a white card.
  final bool dark;
  final Future<bool> Function(String pin) onSubmit;
  final int length;
  final int maxLength;

  @override
  State<PinPad> createState() => _PinPadState();
}

class _PinPadState extends State<PinPad> with SingleTickerProviderStateMixin {
  String pin = '';
  bool busy = false;
  bool wrong = false;
  final focus = FocusNode();
  late final shake = AnimationController(vsync: this, duration: const Duration(milliseconds: 420));

  @override
  void dispose() {
    focus.dispose();
    shake.dispose();
    super.dispose();
  }

  Future<void> _press(String k) async {
    if (busy) return;
    setState(() {
      wrong = false;
      if (k == '<') {
        if (pin.isNotEmpty) pin = pin.substring(0, pin.length - 1);
      } else if (k != 'ok' && pin.length < widget.maxLength) {
        pin += k;
      }
    });
    // Signs in by itself on the sixth digit. Enter still works from 4 digits,
    // for PINs set before every PIN became 6 digits.
    final full = k != 'ok' && k != '<' && pin.length == widget.maxLength;
    if (full || (k == 'ok' && pin.length >= 4)) {
      setState(() => busy = true);
      final ok = await widget.onSubmit(pin);
      if (!mounted) return;
      setState(() {
        busy = false;
        wrong = !ok;
        pin = '';
      });
      if (!ok) shake.forward(from: 0);
    }
  }

  /// Number keys, the number pad, Backspace and Enter work on PCs and tablets with a keyboard.
  KeyEventResult _key(FocusNode _, KeyEvent e) {
    if (e is! KeyDownEvent && e is! KeyRepeatEvent) return KeyEventResult.ignored;
    final k = e.logicalKey;
    final ch = e.character;
    if (ch != null && RegExp(r'^\d$').hasMatch(ch)) {
      _press(ch);
      return KeyEventResult.handled;
    }
    if (k == LogicalKeyboardKey.backspace || k == LogicalKeyboardKey.delete) {
      _press('<');
      return KeyEventResult.handled;
    }
    if (k == LogicalKeyboardKey.enter || k == LogicalKeyboardKey.numpadEnter) {
      _press('ok');
      return KeyEventResult.handled;
    }
    if (k == LogicalKeyboardKey.escape) {
      setState(() => pin = '');
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '<', '0', 'ok'];
    final primary = Theme.of(context).colorScheme.primary;
    final accent = Theme.of(context).colorScheme.secondary;
    final fg = widget.dark ? Colors.white : primary;
    final keyBg = widget.dark ? const Color(0x1AFFFFFF) : const Color(0xFFF4F6FA);
    final ready = pin.length >= 4;

    final dots = Row(mainAxisSize: MainAxisSize.min, children: [
      for (var i = 0; i < widget.maxLength; i++)
        AnimatedContainer(
          duration: const Duration(milliseconds: 140),
          curve: Curves.easeOutBack,
          margin: const EdgeInsets.symmetric(horizontal: 6),
          width: i < pin.length ? 18 : 14,
          height: i < pin.length ? 18 : 14,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: i < pin.length ? (wrong ? const Color(0xFFD92D20) : accent) : Colors.transparent,
            border: Border.all(color: i < pin.length ? Colors.transparent : fg.withAlpha(90), width: 2),
          ),
        ),
    ]);

    return Focus(
      focusNode: focus,
      autofocus: true,
      onKeyEvent: _key,
      child: SizedBox(
        width: 320,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          SizedBox(
            height: 28,
            child: Center(
              child: busy
                  ? SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: accent))
                  : AnimatedBuilder(
                      animation: shake,
                      builder: (_, child) => Transform.translate(offset: Offset(12 * (1 - shake.value) * (shake.value * 20).remainder(2) < 1 ? 1 : -1, 0) * (shake.isAnimating ? 1 : 0), child: child),
                      child: dots,
                    ),
            ),
          ),
          const SizedBox(height: 10),
          SizedBox(
            height: 20,
            child: Text(
              wrong ? 'Wrong PIN. Try again.' : '${widget.maxLength}-digit PIN',
              style: TextStyle(color: wrong ? const Color(0xFFD92D20) : fg.withAlpha(140), fontSize: 13, fontWeight: wrong ? FontWeight.w700 : FontWeight.w500),
            ),
          ),
          const SizedBox(height: 18),
          GridView.count(
            shrinkWrap: true,
            crossAxisCount: 3,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.35,
            physics: const NeverScrollableScrollPhysics(),
            children: [
              for (final k in keys)
                _PadKey(
                  label: k,
                  fg: fg,
                  background: k == 'ok' ? (ready ? accent : accent.withAlpha(90)) : keyBg,
                  onTap: () {
                    focus.requestFocus();
                    _press(k);
                  },
                ),
            ],
          ),
          if (!widget.dark) ...[
            const SizedBox(height: 14),
            Text('You can also type it on the keyboard', style: TextStyle(color: fg.withAlpha(110), fontSize: 12)),
          ],
        ]),
      ),
    );
  }
}

/// One key on the PIN pad: sinks a little when pressed, lifts on hover.
class _PadKey extends StatefulWidget {
  const _PadKey({required this.label, required this.fg, required this.background, required this.onTap});
  final String label;
  final Color fg;
  final Color background;
  final VoidCallback onTap;
  @override
  State<_PadKey> createState() => _PadKeyState();
}

class _PadKeyState extends State<_PadKey> {
  bool down = false;
  bool hover = false;

  @override
  Widget build(BuildContext context) {
    final k = widget.label;
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => hover = true),
      onExit: (_) => setState(() => hover = false),
      child: GestureDetector(
        onTapDown: (_) => setState(() => down = true),
        onTapCancel: () => setState(() => down = false),
        onTapUp: (_) => setState(() => down = false),
        onTap: widget.onTap,
        child: AnimatedScale(
          scale: down ? 0.9 : 1,
          duration: const Duration(milliseconds: 90),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 140),
            decoration: BoxDecoration(
              color: down ? Color.lerp(widget.background, widget.fg, 0.12) : (hover ? Color.lerp(widget.background, widget.fg, 0.05) : widget.background),
              borderRadius: BorderRadius.circular(18),
              boxShadow: hover && !down ? [BoxShadow(color: widget.fg.withAlpha(20), blurRadius: 12, offset: const Offset(0, 4))] : null,
            ),
            child: Center(
              child: k == '<'
                  ? Icon(Icons.backspace_outlined, color: widget.fg.withAlpha(200), semanticLabel: 'Delete')
                  : k == 'ok'
                      ? const Icon(Icons.arrow_forward_rounded, color: Colors.white, size: 28, semanticLabel: 'Sign in')
                      : Text(k, style: TextStyle(fontSize: 26, fontWeight: FontWeight.w600, color: widget.fg, fontFeatures: const [FontFeature.tabularFigures()])),
            ),
          ),
        ),
      ),
    );
  }
}

/// Asks for a PIN from someone allowed to do [permission]. Returns that person,
/// or the current user if they already have the permission.
Future<Staff?> requireApproval(BuildContext context, String permission, String what) async {
  final app = context.read<AppState>();
  if (app.can(permission)) return app.staff;
  return showDialog<Staff>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text('Manager approval: $what'),
      content: PinPad(onSubmit: (pin) async {
        final s = await app.authenticatePin(pin);
        if (s == null || !s.can(permission)) return false;
        if (c.mounted) Navigator.pop(c, s);
        return true;
      }),
      actions: [TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel'))],
    ),
  );
}

class Money extends StatelessWidget {
  const Money(this.centavos, {super.key, this.style});
  final int centavos;
  final TextStyle? style;
  @override
  Widget build(BuildContext context) => Text(formatPHP(centavos), style: style);
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.fromLTRB(0, 16, 0, 8), child: Text(text, style: Theme.of(context).textTheme.titleMedium));
}

/// Grey shimmering placeholder shown while data loads from the cloud, the
/// same look as the web dashboards. Stops moving when the system asks for
/// reduced motion.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.height = 16, this.width, this.radius = 10});
  final double height;
  final double? width;
  final double radius;
  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..repeat(reverse: true);
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.of(context).disableAnimations;
    return AnimatedBuilder(
      animation: _c,
      builder: (_, __) => Container(
        height: widget.height,
        width: widget.width,
        decoration: BoxDecoration(color: Color.lerp(const Color(0xFFE8ECF3), const Color(0xFFF4F6FA), still ? 0 : _c.value), borderRadius: BorderRadius.circular(widget.radius)),
      ),
    );
  }
}
