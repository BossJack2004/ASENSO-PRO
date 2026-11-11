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
  const PesoField({super.key, required this.controller, required this.label, this.autofocus = false, this.onChanged});
  final TextEditingController controller;
  final String label;
  final bool autofocus;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) => TextField(
        controller: controller,
        autofocus: autofocus,
        onChanged: onChanged,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))],
        decoration: InputDecoration(labelText: label, prefixText: '₱ '),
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
  const PinPad({super.key, required this.onSubmit, this.length = 4, this.maxLength = 6});
  final Future<bool> Function(String pin) onSubmit;
  final int length;
  final int maxLength;

  @override
  State<PinPad> createState() => _PinPadState();
}

class _PinPadState extends State<PinPad> {
  String pin = '';
  bool busy = false;
  bool wrong = false;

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
    if (k == 'ok' && pin.length >= widget.length) {
      setState(() => busy = true);
      final ok = await widget.onSubmit(pin);
      if (!mounted) return;
      setState(() {
        busy = false;
        wrong = !ok;
        pin = '';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '<', '0', 'ok'];
    return SizedBox(
      width: 300,
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text(busy ? 'Checking…' : wrong ? 'Wrong PIN' : '•' * pin.length + '○' * (widget.length - pin.length).clamp(0, 6).toInt(), style: TextStyle(fontSize: 28, letterSpacing: 8, color: wrong ? Theme.of(context).colorScheme.error : null)),
        const SizedBox(height: 16),
        GridView.count(
          shrinkWrap: true,
          crossAxisCount: 3,
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: 1.4,
          physics: const NeverScrollableScrollPhysics(),
          children: [
            for (final k in keys)
              FilledButton.tonal(
                onPressed: () => _press(k),
                child: k == '<' ? const Icon(Icons.backspace_outlined) : k == 'ok' ? const Icon(Icons.check) : Text(k, style: const TextStyle(fontSize: 24)),
              ),
          ],
        ),
      ]),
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
        final s = await app.findByPin(pin);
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
