// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../data/models.dart';
import 'brand.dart';
import 'common.dart';

/// One line on a quotation or booking: a product with an editable quantity and price.
class EditLine {
  final Product product;
  final TextEditingController qty, price;
  EditLine(this.product)
      : qty = TextEditingController(text: '1'),
        price = TextEditingController(text: (product.sellingPrice / 100).toStringAsFixed(2));
  double get quantity => double.tryParse(qty.text.replaceAll(',', '.')) ?? 0;
  int get unitPrice => parsePesos(price.text) ?? 0;
  int get amount => (unitPrice * quantity).round();
  Map<String, Object?> toJson() => {'productId': product.id, 'name': product.name, 'quantity': quantity, 'unitPrice': unitPrice};
}

/// Pick products from this device's list, then adjust quantity and price.
class LinesEditor extends StatefulWidget {
  const LinesEditor({super.key, required this.lines, required this.onChanged});
  final List<EditLine> lines;
  final VoidCallback onChanged;
  @override
  State<LinesEditor> createState() => _LinesEditorState();
}

class _LinesEditorState extends State<LinesEditor> {
  List<Product> products = [];

  @override
  void initState() {
    super.initState();
    context.read<AppState>().store.products().then((p) {
      if (mounted) setState(() => products = p);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      DropdownButtonFormField<Product>(
        value: null,
        isExpanded: true,
        decoration: const InputDecoration(labelText: 'Add an item or service'),
        items: [for (final p in products) DropdownMenuItem(value: p, child: Text('${p.name} · ${formatPHP(p.sellingPrice)}', overflow: TextOverflow.ellipsis))],
        onChanged: (p) {
          if (p == null) return;
          setState(() => widget.lines.add(EditLine(p)));
          widget.onChanged();
        },
      ),
      for (final l in widget.lines)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Row(children: [
            Expanded(child: Text(l.product.name, maxLines: 2, overflow: TextOverflow.ellipsis)),
            SizedBox(width: 64, child: TextField(controller: l.qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(isDense: true, labelText: 'Qty'), onChanged: (_) => widget.onChanged())),
            const SizedBox(width: 6),
            SizedBox(width: 90, child: TextField(controller: l.price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(isDense: true, labelText: 'Price', prefixText: '₱'), onChanged: (_) => widget.onChanged())),
            IconButton(
              tooltip: 'Remove',
              onPressed: () {
                setState(() => widget.lines.remove(l));
                widget.onChanged();
              },
              icon: const Icon(Icons.close),
            ),
          ]),
        ),
      Padding(padding: const EdgeInsets.only(top: 8), child: Text('Subtotal ${formatPHP(widget.lines.fold(0, (s, l) => s + l.amount))}', textAlign: TextAlign.right, style: numStyle(15, weight: FontWeight.w800))),
    ]);
  }
}
