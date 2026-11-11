import 'dart:io';

import 'package:flutter/material.dart';

import '../../core/money.dart';
import '../../data/models.dart';

/// Size and add-on picker shown when a product with options is tapped.
/// Big chips, one tap each; single-choice groups act like radio buttons.
Future<({ProductVariant? variant, List<ProductModifier> modifiers})?> pickOptions(BuildContext context, Product p) {
  return showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => _OptionSheet(product: p));
}

class _OptionSheet extends StatefulWidget {
  const _OptionSheet({required this.product});
  final Product product;
  @override
  State<_OptionSheet> createState() => _OptionSheetState();
}

class _OptionSheetState extends State<_OptionSheet> {
  late ProductVariant? variant = widget.product.variants.firstOrNull;
  final chosen = <String>{};

  @override
  Widget build(BuildContext context) {
    final p = widget.product;
    final groups = modifierGroups(p.modifiers);
    final missing = [
      for (final g in groups)
        if (g.options.where((o) => chosen.contains(o.id)).length < g.min) g.name,
    ];
    final mods = p.modifiers.where((m) => chosen.contains(m.id)).toList();
    final price = p.sellingPrice + (variant?.priceDelta ?? 0) + mods.fold<int>(0, (a, m) => a + m.priceDelta);

    void toggle(({String name, int min, int max, List<ProductModifier> options}) g, ProductModifier o) {
      setState(() {
        if (chosen.remove(o.id)) return;
        if (g.max == 1) {
          chosen.removeAll(g.options.map((x) => x.id));
        } else if (g.options.where((x) => chosen.contains(x.id)).length >= g.max) {
          return;
        }
        chosen.add(o.id);
      });
    }

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              if (p.imagePath != null) Padding(padding: const EdgeInsets.only(right: 12), child: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.file(File(p.imagePath!), width: 64, height: 64, fit: BoxFit.cover))),
              Expanded(child: Text(p.name, style: Theme.of(context).textTheme.titleLarge)),
            ]),
            if (p.variants.isNotEmpty) ...[
              const SizedBox(height: 16),
              const Text('Size', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final v in p.variants) ChoiceChip(label: Text('${v.name}${v.priceDelta != 0 ? ' +${formatPHP(v.priceDelta)}' : ''}'), selected: variant?.id == v.id, onSelected: (_) => setState(() => variant = v)),
              ]),
            ],
            for (final g in groups) ...[
              const SizedBox(height: 16),
              Text('${g.name}  ${g.min > 0 ? 'pick ${g.min == g.max ? g.min : '${g.min}–${g.max}'}' : 'optional, up to ${g.max}'}', style: const TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final o in g.options) FilterChip(label: Text('${o.name}${o.priceDelta != 0 ? ' +${formatPHP(o.priceDelta)}' : ''}'), selected: chosen.contains(o.id), onSelected: (_) => toggle(g, o)),
              ]),
            ],
            const SizedBox(height: 24),
            if (missing.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Choose ${missing.join(', ')}', style: TextStyle(color: Theme.of(context).colorScheme.error))),
            SizedBox(
              width: double.infinity,
              child: FilledButton(onPressed: missing.isEmpty ? () => Navigator.pop(context, (variant: variant, modifiers: mods)) : null, child: Text('Add ${formatPHP(price)}')),
            ),
          ]),
        ),
      ),
    );
  }
}
