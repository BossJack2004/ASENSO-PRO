import 'dart:ui' show FontFeature;

import 'package:flutter/material.dart';

import '../../core/money.dart';
import '../../data/models.dart';
import '../theme.dart';

const measuredUnits = {'kg', 'g', 'liter', 'l', 'ml', 'm', 'ft', 'cu.m', 'ganta', 'cup'};
bool isMeasured(String unit) => measuredUnits.contains(unit.toLowerCase());

/// How much of a product sold by weight or measure: type the weight from the
/// scale, tap a quick amount, or type how much money the customer wants.
Future<double?> askQuantity(BuildContext context, Product p, {double? current}) {
  final weight = TextEditingController(text: current == null ? '' : current.toString());
  final amount = TextEditingController();
  var byAmount = false;
  return showModalBottomSheet<double>(
    context: context,
    isScrollControlled: true,
    builder: (c) => StatefulBuilder(builder: (c, set) {
      final w = double.tryParse(weight.text.replaceAll(',', '.'));
      final pesos = double.tryParse(amount.text.replaceAll(',', ''));
      final qty = byAmount ? (pesos == null || p.sellingPrice == 0 ? null : ((pesos * 100 / p.sellingPrice) * 1000).floor() / 1000) : w;
      final quick = p.unit == 'kg' ? [0.25, 0.5, 1.0, 2.0] : [1.0, 2.0, 3.0, 5.0];
      return Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(c).viewInsets.bottom + 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(p.name, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          Text('${formatPHP(p.sellingPrice)} per ${p.unit}', style: const TextStyle(color: Colors.black54)),
          const SizedBox(height: 14),
          SegmentedButton<bool>(
            segments: [ButtonSegment(value: false, label: Text('By ${p.unit}')), const ButtonSegment(value: true, label: Text('By peso amount'))],
            selected: {byAmount},
            onSelectionChanged: (s) => set(() => byAmount = s.first),
          ),
          const SizedBox(height: 12),
          if (!byAmount) ...[
            TextField(controller: weight, autofocus: true, keyboardType: const TextInputType.numberWithOptions(decimal: true), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, fontFeatures: [FontFeature.tabularFigures()]), decoration: InputDecoration(suffixText: p.unit, labelText: 'Weight from the scale'), onChanged: (_) => set(() {})),
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [for (final q in quick) ActionChip(label: Text('$q ${p.unit}'), onPressed: () => set(() => weight.text = q.toString()))]),
          ] else ...[
            TextField(controller: amount, autofocus: true, keyboardType: const TextInputType.numberWithOptions(decimal: true), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, fontFeatures: [FontFeature.tabularFigures()]), decoration: const InputDecoration(prefixText: '₱', labelText: 'How much will they buy?'), onChanged: (_) => set(() {})),
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [for (final a in [20, 50, 100, 200]) ActionChip(label: Text('₱$a'), onPressed: () => set(() => amount.text = '$a'))]),
          ],
          const SizedBox(height: 12),
          if (qty != null && qty > 0) Text('${qty.toStringAsFixed(3)} ${p.unit} = ${formatPHP((qty * p.sellingPrice).round())}', textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          const SizedBox(height: 12),
          FilledButton(onPressed: qty == null || qty <= 0 ? null : () => Navigator.pop(c, qty), child: const Text('Add to order')),
        ]),
      );
    }),
  );
}
