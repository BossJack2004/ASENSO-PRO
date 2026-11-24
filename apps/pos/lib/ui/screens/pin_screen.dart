// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../data/models.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/help.dart';

/// Staff sign in with their PIN. Works offline: PIN hashes are stored on the device.
///
/// Wide screens: the business, the time and who works here on an animated navy
/// panel; the PIN card on the right. Tapping a name greets that person on the
/// card (the PIN still decides who signs in). Phones: a short header, then the card.
class PinScreen extends StatefulWidget {
  const PinScreen({super.key});
  @override
  State<PinScreen> createState() => _PinScreenState();
}

class _PinScreenState extends State<PinScreen> {
  Staff? picked;

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final primary = Theme.of(context).colorScheme.primary;
    final accent = Theme.of(context).colorScheme.secondary;
    final wide = MediaQuery.sizeOf(context).width >= 900;
    final fil = app.language == 'fil';
    final biz = app.business;
    final first = picked?.fullName.trim().split(RegExp(r'\s+')).first;

    final header = AnimatedSwitcher(
      duration: const Duration(milliseconds: 260),
      transitionBuilder: (c, a) => FadeTransition(opacity: a, child: SlideTransition(position: Tween(begin: const Offset(0, 0.25), end: Offset.zero).animate(CurvedAnimation(parent: a, curve: Curves.easeOutCubic)), child: c)),
      child: Column(key: ValueKey(picked?.id), mainAxisSize: MainAxisSize.min, children: [
        if (picked != null) ...[
          _Avatar(name: picked!.fullName, size: 56, color: accent),
          const SizedBox(height: 12),
        ],
        Text(
          picked != null ? (fil ? 'Hi, $first!' : 'Hi, $first!') : (fil ? 'Ilagay ang PIN mo' : 'Enter your PIN'),
          style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: primary, letterSpacing: -0.5),
        ),
        const SizedBox(height: 6),
        Text(
          app.isPinLocked
              ? 'Too many wrong tries. Try again in ${(app.pinLockedUntil!.difference(DateTime.now().toUtc()).inMinutes + 1).clamp(1, 15)} min.'
              : picked != null
                  ? (fil ? 'Ilagay ang 6-digit PIN mo.' : 'Enter your 6-digit PIN.')
                  : (fil ? 'Bawat isa ay may sariling PIN.' : 'Everyone has their own PIN.'),
          textAlign: TextAlign.center,
          style: TextStyle(color: app.isPinLocked ? const Color(0xFFB42318) : slate, fontWeight: app.isPinLocked ? FontWeight.w700 : FontWeight.w400),
        ),
      ]),
    );

    final card = _Entrance(
      delay: 120,
      offset: const Offset(0, 0.06),
      child: Container(
        constraints: const BoxConstraints(maxWidth: 420),
        padding: const EdgeInsets.fromLTRB(28, 32, 28, 24),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(28),
          boxShadow: const [BoxShadow(color: Color(0x1A02205F), blurRadius: 60, offset: Offset(0, 24)), BoxShadow(color: Color(0x0A02205F), blurRadius: 6, offset: Offset(0, 2))],
        ),
        child: FutureBuilder<List<Staff>>(
          future: app.store.staff(),
          builder: (context, snap) {
            if (snap.hasData && snap.data!.isEmpty) {
              return _NoPins(onRetry: () async {
                await app.sync.run();
                await app.load();
              });
            }
            return Column(mainAxisSize: MainAxisSize.min, children: [
              AnimatedSize(duration: const Duration(milliseconds: 260), curve: Curves.easeOutCubic, child: header),
              const SizedBox(height: 24),
              PinPad(onSubmit: app.signIn),
              const SizedBox(height: 4),
              TextButton(onPressed: () => forgotPin(context), child: Text(fil ? 'Nakalimutan ang PIN?' : 'Forgot your PIN?')),
            ]);
          },
        ),
      ),
    );

    final language = SegmentedButton<String>(
      style: SegmentedButton.styleFrom(
        foregroundColor: wide ? Colors.white : primary,
        selectedForegroundColor: wide ? primary : Colors.white,
        selectedBackgroundColor: wide ? Colors.white : primary,
        side: BorderSide(color: wide ? const Color(0x55FFFFFF) : brandLine),
        visualDensity: VisualDensity.compact,
      ),
      segments: const [ButtonSegment(value: 'en', label: Text('English')), ButtonSegment(value: 'fil', label: Text('Filipino'))],
      selected: {app.language},
      showSelectedIcon: false,
      onSelectionChanged: (s) => app.setLanguage(s.first),
    );

    if (wide) {
      return Scaffold(
        backgroundColor: brandPage,
        body: Row(children: [
          Expanded(
            flex: 5,
            child: _Backdrop(
              primary: primary,
              accent: accent,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(56, 48, 48, 32),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  _Entrance(
                    // The business's own name and logo first; ours is the small line under it.
                    child: Row(children: [
                      Container(padding: const EdgeInsets.all(4), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18)), child: BusinessLogo(brand: biz?.brand ?? const {}, size: 60)),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                          Text(biz?.displayName ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 30, fontWeight: FontWeight.w800, letterSpacing: -0.6, height: 1.1)),
                          const SizedBox(height: 4),
                          const Text('Powered by AsensoPro', style: TextStyle(color: Color(0x99FFFFFF), fontSize: 13, fontWeight: FontWeight.w600, letterSpacing: 0.2)),
                        ]),
                      ),
                    ]),
                  ),
                  const Spacer(),
                  const _Entrance(delay: 80, child: _Clock()),
                  const SizedBox(height: 36),
                  _Team(fil: fil, picked: picked, onPick: (s) => setState(() => picked = picked?.id == s.id ? null : s)),
                  const Spacer(),
                  _Entrance(delay: 300, child: Row(children: [language, const Spacer(), Text(biz?.address ?? '', style: const TextStyle(color: Color(0x80FFFFFF), fontSize: 12))])),
                ]),
              ),
            ),
          ),
          Expanded(flex: 6, child: Center(child: SingleChildScrollView(padding: const EdgeInsets.all(32), child: card))),
        ]),
      );
    }

    final top = MediaQuery.paddingOf(context).top;
    return Scaffold(
      backgroundColor: brandPage,
      body: SingleChildScrollView(
        child: Column(children: [
          Stack(children: [
            SizedBox(height: top + 170, width: double.infinity, child: _Backdrop(primary: primary, accent: accent, child: const SizedBox.expand())),
            Padding(
              padding: EdgeInsets.fromLTRB(20, top + 20, 20, 0),
              child: Column(children: [
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  BusinessLogo(brand: biz?.brand ?? const {}, size: 40),
                  const SizedBox(width: 12),
                  Flexible(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                      Text(biz?.displayName ?? '', overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800)),
                      const Text('Powered by AsensoPro', style: TextStyle(color: Color(0x99FFFFFF), fontSize: 11.5, fontWeight: FontWeight.w600)),
                    ]),
                  ),
                ]),
                const SizedBox(height: 4),
                const _Clock(compact: true),
                const SizedBox(height: 20),
                Center(child: card),
              ]),
            ),
          ]),
          const SizedBox(height: 20),
          language,
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}

/// Fades and slides its child in once, after [delay] milliseconds.
class _Entrance extends StatelessWidget {
  const _Entrance({required this.child, this.delay = 0, this.offset = const Offset(0, 0.12)});
  final Widget child;
  final int delay;
  final Offset offset;

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.of(context).disableAnimations) return child;
    final total = 520 + delay;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: total),
      builder: (_, t, c) {
        final v = Curves.easeOutCubic.transform(((t * total - delay) / 520).clamp(0.0, 1.0));
        return Opacity(opacity: v, child: FractionalTranslation(translation: offset * (1 - v), child: c));
      },
      child: child,
    );
  }
}

/// The navy panel: one flat brand color with a faint dot grid.
class _Backdrop extends StatelessWidget {
  const _Backdrop({required this.primary, required this.accent, required this.child});
  final Color primary;
  final Color accent;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: primary,
      child: Stack(fit: StackFit.expand, children: [
        const RepaintBoundary(child: CustomPaint(painter: _Dots())),
        child,
      ]),
    );
  }
}

class _Dots extends CustomPainter {
  const _Dots();

  @override
  void paint(Canvas canvas, Size size) {
    final dot = Paint()..color = const Color(0x14FFFFFF);
    for (var x = 24.0; x < size.width; x += 28) {
      for (var y = 24.0; y < size.height; y += 28) {
        canvas.drawCircle(Offset(x, y), 1.1, dot);
      }
    }
  }

  @override
  bool shouldRepaint(_Dots old) => false;
}

class _Avatar extends StatelessWidget {
  const _Avatar({required this.name, required this.size, required this.color});
  final String name;
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final initials = name.trim().split(RegExp(r'\s+')).take(2).map((w) => w.isEmpty ? '' : w[0].toUpperCase()).join();
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(shape: BoxShape.circle, color: color),
      child: Text(initials, style: TextStyle(color: Colors.white, fontSize: size * 0.38, fontWeight: FontWeight.w800)),
    );
  }
}

/// The time and date in Manila, updated every few seconds.
class _Clock extends StatefulWidget {
  const _Clock({this.compact = false});
  final bool compact;
  @override
  State<_Clock> createState() => _ClockState();
}

class _ClockState extends State<_Clock> {
  late final Timer _t = Timer.periodic(const Duration(seconds: 5), (_) => setState(() {}));

  @override
  void dispose() {
    _t.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now().toUtc().add(const Duration(hours: 8));
    final time = DateFormat('h:mm').format(now);
    final ampm = DateFormat('a').format(now);
    final date = DateFormat('EEEE, MMMM d').format(now);
    if (widget.compact) {
      return Text('$time $ampm · $date', style: const TextStyle(color: Color(0xB3FFFFFF), fontSize: 14, fontFeatures: tabular));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
        Text(time, style: const TextStyle(color: Colors.white, fontSize: 88, fontWeight: FontWeight.w200, letterSpacing: -3, height: 1, fontFeatures: tabular)),
        const SizedBox(width: 10),
        Text(ampm, style: const TextStyle(color: Color(0xB3FFFFFF), fontSize: 24, fontWeight: FontWeight.w600)),
      ]),
      const SizedBox(height: 8),
      Text(date, style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 18)),
    ]);
  }
}

/// Who can sign in on this device. Tap a name to greet them on the PIN card.
class _Team extends StatelessWidget {
  const _Team({required this.fil, required this.picked, required this.onPick});
  final bool fil;
  final Staff? picked;
  final ValueChanged<Staff> onPick;

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    final accent = Theme.of(context).colorScheme.secondary;
    return FutureBuilder<List<Staff>>(
      future: app.store.staff(),
      builder: (context, snap) {
        final list = snap.data ?? const <Staff>[];
        if (list.isEmpty) return const SizedBox.shrink();
        String role(Staff s) => switch (s.role) { 'owner' => 'Owner', 'branch_manager' => 'Manager', 'cashier' => 'Cashier', _ => 'Staff' };
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          _Entrance(delay: 160, child: Text(fil ? 'SINO KA?' : 'WHO ARE YOU?', style: const TextStyle(color: Color(0x99FFFFFF), fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1.4))),
          const SizedBox(height: 12),
          Wrap(spacing: 10, runSpacing: 10, children: [
            for (final (i, s) in list.take(12).indexed)
              _Entrance(
                delay: 200 + i * 60,
                child: _StaffChip(name: s.fullName, role: role(s), selected: picked?.id == s.id, accent: accent, onTap: () => onPick(s)),
              ),
          ]),
        ]);
      },
    );
  }
}

class _StaffChip extends StatefulWidget {
  const _StaffChip({required this.name, required this.role, required this.selected, required this.accent, required this.onTap});
  final String name;
  final String role;
  final bool selected;
  final Color accent;
  final VoidCallback onTap;
  @override
  State<_StaffChip> createState() => _StaffChipState();
}

class _StaffChipState extends State<_StaffChip> {
  bool hover = false;

  @override
  Widget build(BuildContext context) {
    final on = widget.selected;
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => hover = true),
      onExit: (_) => setState(() => hover = false),
      child: GestureDetector(
        onTap: widget.onTap,
        child: AnimatedScale(
          scale: on ? 1.06 : (hover ? 1.03 : 1),
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOutBack,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            padding: const EdgeInsets.fromLTRB(6, 6, 16, 6),
            decoration: BoxDecoration(
              color: on ? Colors.white : (hover ? const Color(0x29FFFFFF) : const Color(0x1AFFFFFF)),
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: on ? widget.accent : const Color(0x14FFFFFF), width: 2),
              boxShadow: on ? [BoxShadow(color: widget.accent.withAlpha(90), blurRadius: 18, offset: const Offset(0, 6))] : null,
            ),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              _Avatar(name: widget.name, size: 34, color: widget.accent),
              const SizedBox(width: 10),
              Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text(widget.name.split(' ').first, style: TextStyle(color: on ? brandNavy : Colors.white, fontWeight: FontWeight.w700, fontSize: 15)),
                Text(widget.role, style: TextStyle(color: on ? muted : const Color(0x99FFFFFF), fontSize: 11.5)),
              ]),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Shown when the device is connected but nobody has a terminal PIN yet.
class _NoPins extends StatefulWidget {
  const _NoPins({required this.onRetry});
  final Future<void> Function() onRetry;
  @override
  State<_NoPins> createState() => _NoPinsState();
}

class _NoPinsState extends State<_NoPins> {
  bool busy = false;

  @override
  Widget build(BuildContext context) {
    return Container(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Icon(Icons.dialpad_rounded, size: 40, color: Color(0xFF02205F)),
        const SizedBox(height: 10),
        const Text('Nobody has a PIN yet', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: Color(0xFF02205F))),
        const SizedBox(height: 6),
        const Text(
          'On the website, open My account and set your terminal PIN. Give your staff theirs under Staff. Then tap Check again.',
          textAlign: TextAlign.center,
          style: TextStyle(color: Color(0xFF4F5B72), height: 1.35),
        ),
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed: busy
                ? null
                : () async {
                    setState(() => busy = true);
                    await widget.onRetry();
                    if (mounted) setState(() => busy = false);
                  },
            child: Text(busy ? 'Checking…' : 'Check again'),
          ),
        ),
      ]),
    );
  }
}
