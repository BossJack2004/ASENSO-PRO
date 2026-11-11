import 'dart:io';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/cart.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
import '../../data/models.dart';
import '../../sync/sync_service.dart';
import '../widgets/common.dart';
import '../widgets/option_sheet.dart';
import 'payment_screen.dart';

const channels = {'dine_in': 'Dine-in', 'takeout': 'Takeout', 'delivery': 'Delivery', 'pickup': 'Pickup'};

/// The cashier screen: product grid on the left, cart on the right.
/// On narrow screens the cart opens as a bottom sheet.
class PosScreen extends StatefulWidget {
  const PosScreen({super.key});
  @override
  State<PosScreen> createState() => _PosScreenState();
}

class _PosScreenState extends State<PosScreen> {
  final search = TextEditingController();
  String? categoryId;
  List<Product> products = [];
  List<Category> categories = [];
  Map<String, double> stock = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final store = context.read<AppState>().store;
    final p = await store.products(search: search.text, categoryId: categoryId);
    final c = await store.categories();
    final s = await store.onHand();
    if (!mounted) return;
    setState(() {
      products = p;
      categories = c;
      stock = s;
    });
  }

  /// A hardware barcode scanner types the code and presses Enter; this handles both scanners and typed codes.
  Future<void> _submitSearch(String v) async {
    final app = context.read<AppState>();
    final hit = await app.store.productByBarcode(v.trim());
    if (hit != null) {
      app.add(hit);
      search.clear();
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 840;
    final grid = Column(children: [
      Padding(
        padding: const EdgeInsets.all(12),
        child: TextField(
          controller: search,
          decoration: InputDecoration(hintText: 'Search name, SKU or scan barcode', prefixIcon: const Icon(Icons.search), suffixIcon: search.text.isEmpty ? null : IconButton(
                  icon: const Icon(Icons.clear),
                  onPressed: () {
                    search.clear();
                    _load();
                  })),
          onChanged: (_) => _load(),
          onSubmitted: _submitSearch,
        ),
      ),
      SizedBox(
        height: 48,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
          Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(
                  label: const Text('All'),
                  selected: categoryId == null,
                  onSelected: (_) {
                    categoryId = null;
                    _load();
                  })),
          for (final c in categories) Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(
                  label: Text(c.name),
                  selected: categoryId == c.id,
                  onSelected: (_) {
                    categoryId = c.id;
                    _load();
                  })),
        ]),
      ),
      Expanded(
        child: products.isEmpty
            ? const Center(child: Text('No products yet. Add them under Products.'))
            : GridView.builder(
                padding: const EdgeInsets.all(12),
                gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 180, mainAxisExtent: products.any((p) => p.imagePath != null) ? 190 : 110, crossAxisSpacing: 8, mainAxisSpacing: 8),
                itemCount: products.length,
                itemBuilder: (_, i) => _ProductTile(product: products[i], onHand: stock[products[i].id]),
              ),
      ),
    ]);
    if (wide) {
      return Row(children: [Expanded(flex: 3, child: grid), const VerticalDivider(width: 1), const SizedBox(width: 380, child: CartPanel())]);
    }
    return Stack(children: [
      grid,
      Positioned(left: 12, right: 12, bottom: 12, child: _CartButton()),
    ]);
  }
}

class _ProductTile extends StatelessWidget {
  const _ProductTile({required this.product, this.onHand});
  final Product product;
  final double? onHand;

  @override
  Widget build(BuildContext context) {
    final low = product.trackStock && onHand != null && onHand! <= product.minStock;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () async {
          final app = context.read<AppState>();
          if (!product.hasOptions) {
            app.add(product);
            return;
          }
          final pick = await pickOptions(context, product);
          if (pick != null) app.add(product, variant: pick.variant, modifiers: pick.modifiers);
        },
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (product.imagePath != null)
              Expanded(flex: 3, child: ClipRRect(borderRadius: BorderRadius.circular(6), child: Image.file(File(product.imagePath!), width: double.infinity, fit: BoxFit.cover, cacheWidth: 300))),
            Expanded(flex: 2, child: Text(product.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
            Text(formatPHP(product.sellingPrice)),
            if (product.trackStock && onHand != null) Text('${_fmt(onHand!)} ${product.unit}', style: TextStyle(fontSize: 13, color: low ? Theme.of(context).colorScheme.error : null)),
          ]),
        ),
      ),
    );
  }
}

String _fmt(double q) => q == q.roundToDouble() ? q.toStringAsFixed(0) : q.toStringAsFixed(2);

class _CartButton extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    if (app.cart.isEmpty) return const SizedBox.shrink();
    final t = app.totals.totals;
    return FilledButton(
      onPressed: () => showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => const FractionallySizedBox(heightFactor: 0.9, child: CartPanel())),
      child: Text('${app.cart.length} item(s) · ${t == null ? '' : formatPHP(t.total)}'),
    );
  }
}

class CartPanel extends StatelessWidget {
  const CartPanel({super.key});

  Future<void> _scPwd(BuildContext context, AppState app) async {
    final idCtrl = TextEditingController(text: app.customer?.scPwdId ?? '');
    final nameCtrl = TextEditingController(text: app.customer?.name ?? '');
    var type = app.customer?.scPwdType ?? 'SC';
    var partyOf = 1;
    final result = await showDialog<ScPwdClaim>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: const Text('Senior Citizen / PWD'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            SegmentedButton(segments: const [ButtonSegment(value: 'SC', label: Text('Senior')), ButtonSegment(value: 'PWD', label: Text('PWD'))], selected: {type}, onSelectionChanged: (s) => set(() => type = s.first)),
            const SizedBox(height: 12),
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Name on ID')),
            const SizedBox(height: 12),
            TextField(controller: idCtrl, decoration: const InputDecoration(labelText: 'ID number')),
            const SizedBox(height: 12),
            Row(children: [
              const Expanded(child: Text('Sharing the order with (people, including them)')),
              IconButton(onPressed: partyOf > 1 ? () => set(() => partyOf--) : null, icon: const Icon(Icons.remove)),
              Text('$partyOf'),
              IconButton(onPressed: () => set(() => partyOf++), icon: const Icon(Icons.add)),
            ]),
            const Text('For a shared order, the discount applies to their share only.', style: TextStyle(fontSize: 13)),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(c, ScPwdClaim(type: type, idNumber: idCtrl.text.trim(), name: nameCtrl.text.trim(), share: 1 / partyOf)), child: const Text('Apply')),
          ],
        ),
      ),
    );
    if (result != null) app.addScPwd(result);
  }

  Future<void> _discount(BuildContext context, AppState app, {CartItem? line}) async {
    final ctrl = TextEditingController();
    var percent = true;
    final d = await showDialog<Discount?>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: Text(line == null ? 'Discount on whole order' : 'Discount on ${line.product.name}'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            SegmentedButton(segments: const [ButtonSegment(value: true, label: Text('%')), ButtonSegment(value: false, label: Text('₱'))], selected: {percent}, onSelectionChanged: (s) => set(() => percent = s.first)),
            const SizedBox(height: 12),
            TextField(controller: ctrl, autofocus: true, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: percent ? 'Percent' : 'Amount')),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, null), child: const Text('Remove')),
            FilledButton(
              onPressed: () {
                final v = double.tryParse(ctrl.text) ?? 0;
                Navigator.pop(c, percent ? PercentDiscount((v * 100).round().clamp(0, 10000).toInt()) : FixedDiscount(pesosToCentavos(v)));
              },
              child: const Text('Apply'),
            ),
          ],
        ),
      ),
    );
    line == null ? app.setOrderDiscount(d) : app.setLineDiscount(line, d);
  }

  Future<void> _hold(BuildContext context, AppState app) async {
    final ctrl = TextEditingController(text: 'Order ${TimeOfDay.now().format(context)}');
    final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: const Text('Hold order'), content: TextField(controller: ctrl, decoration: const InputDecoration(labelText: 'Label (table, name)')), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Hold'))]));
    if (ok == true) await app.hold(ctrl.text);
  }

  Future<void> _held(BuildContext context, AppState app) async {
    final rows = await app.store.heldOrders();
    if (!context.mounted) return;
    await showModalBottomSheet(
      context: context,
      builder: (c) => rows.isEmpty
          ? const Padding(padding: EdgeInsets.all(24), child: Text('No held orders'))
          : ListView(children: [
              for (final r in rows)
                ListTile(
                  title: Text(r['label'] as String? ?? 'Held order'),
                  subtitle: Text(r['created_at'] as String),
                  trailing: IconButton(
                      icon: const Icon(Icons.delete_outline),
                      onPressed: () async {
                        await app.store.cancelHeld(r['id'] as String);
                        if (c.mounted) Navigator.pop(c);
                      }),
                  onTap: () async {
                    if (app.cart.isNotEmpty && !await confirm(c, 'Replace current cart?', 'The items in the cart now will be removed.')) return;
                    await app.resume(r['id'] as String);
                    if (c.mounted) Navigator.pop(c);
                  },
                ),
            ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final restricted = context.watch<SyncService>().license?.mode == LicenseMode.restricted;
    final t = app.payingTotals;
    final tot = t.totals;
    final split = app.splitLines;
    final kitchen = app.business!.has('kitchen_tickets') || app.business!.has('order_queue') || app.table != null;
    return Material(
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.all(8),
          child: Row(children: [
            Expanded(
              child: DropdownButtonFormField<String>(value: app.channel, isDense: true, decoration: const InputDecoration(labelText: 'Order type'), items: [for (final e in channels.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => app.setChannel(v!)),
            ),
            IconButton(tooltip: 'Held orders', icon: const Icon(Icons.pending_actions), onPressed: () => _held(context, app)),
          ]),
        ),
        Expanded(
          child: app.cart.isEmpty
              ? const Center(child: Text('Tap a product to add it'))
              : ListView.separated(
                  itemCount: app.cart.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final it = app.cart[i];
                    final payIndex = app.payingItems.indexOf(it);
                    final line = payIndex >= 0 ? tot?.lines[payIndex] : null;
                    return ListTile(
                      leading: split == null ? null : Checkbox(value: split.contains(it.lineId), onChanged: (_) => app.toggleSplitLine(it.lineId)),
                      title: Text(it.displayName),
                      subtitle: Text([formatPHP(it.unitPrice + it.modifierTotal), if (line != null && line.lineDiscount > 0) 'less ${formatPHP(line.lineDiscount)}', if (it.sent > 0) '${it.sent.toStringAsFixed(0)} in kitchen'].join(' · ')),
                      onLongPress: app.can('pos.discount.apply') ? () => _discount(context, app, line: it) : null,
                      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                        IconButton(icon: const Icon(Icons.remove_circle_outline), onPressed: () => app.setQuantity(it, it.quantity - 1)),
                        Text(it.quantity == it.quantity.roundToDouble() ? it.quantity.toStringAsFixed(0) : it.quantity.toStringAsFixed(3)),
                        IconButton(icon: const Icon(Icons.add_circle_outline), onPressed: () => app.setQuantity(it, it.quantity + 1)),
                      ]),
                    );
                  },
                ),
        ),
        const Divider(height: 1),
        Padding(
          padding: const EdgeInsets.all(12),
          child: Column(children: [
            Wrap(spacing: 8, runSpacing: 8, children: [
              if (app.can('pos.discount.apply')) OutlinedButton.icon(onPressed: app.cart.isEmpty ? null : () => _discount(context, app), icon: const Icon(Icons.percent), label: Text(app.orderDiscount == null ? 'Discount' : 'Discount ✓')),
              OutlinedButton.icon(onPressed: app.cart.isEmpty
                      ? null
                      : () {
                          if (app.scPwd.isEmpty) {
                            _scPwd(context, app);
                          } else {
                            app.clearScPwd();
                          }
                        }, icon: const Icon(Icons.elderly), label: Text(app.scPwd.isEmpty ? 'SC / PWD' : 'SC/PWD ✓ (tap to remove)')),
              if (app.can('pos.hold')) OutlinedButton.icon(onPressed: app.cart.isEmpty ? null : () => _hold(context, app), icon: const Icon(Icons.pause), label: const Text('Hold')),
              if (kitchen)
                OutlinedButton.icon(
                  onPressed: app.cart.isEmpty
                      ? null
                      : () async {
                          final n = await app.sendToKitchen();
                          if (context.mounted) toast(context, n == null ? 'Everything is already in the kitchen' : 'Sent to kitchen as #$n');
                        },
                  icon: const Icon(Icons.soup_kitchen_outlined),
                  label: const Text('Send to kitchen'),
                ),
              if (app.table != null)
                OutlinedButton.icon(
                  onPressed: () async {
                    await app.saveTable();
                    if (context.mounted) Navigator.of(context).maybePop();
                  },
                  icon: const Icon(Icons.table_restaurant),
                  label: const Text('Save to table'),
                ),
              if (app.cart.length > 1) OutlinedButton.icon(onPressed: app.toggleSplit, icon: const Icon(Icons.call_split), label: Text(split == null ? 'Split bill' : 'Cancel split')),
              TextButton(
                  onPressed: app.cart.isEmpty
                      ? null
                      : () async {
                          if (await confirm(context, 'Clear cart?', 'Remove all items?')) app.clearCart();
                        },
                  child: const Text('Clear')),
            ]),
            const SizedBox(height: 8),
            if (t.error != null) Text(t.error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
            if (split != null) Text(split.isEmpty ? 'Tick the items to pay now' : 'Paying ${split.length} of ${app.cart.length} line(s)'),
            if (tot != null) ...[
              _row('Subtotal', tot.grossSales),
              if (tot.lineDiscounts + tot.orderDiscount > 0) _row('Discounts', -(tot.lineDiscounts + tot.orderDiscount)),
              if (tot.scPwdDiscount > 0) _row('SC/PWD (VAT removed + 20%)', -(tot.scPwdDiscount + tot.scPwdVatRemoved)),
              if (app.business!.vatRegistered) _row('VAT included', tot.vatAmount),
              const SizedBox(height: 4),
              _row('Total', tot.total, big: true),
            ],
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: tot == null || restricted ? null : () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PaymentScreen(total: tot.total))),
                child: Text(restricted ? 'Selling paused (license)' : 'Charge ${tot == null ? '' : formatPHP(tot.total)}'),
              ),
            ),
          ]),
        ),
      ]),
    );
  }

  Widget _row(String label, int amount, {bool big = false}) {
    final style = big ? const TextStyle(fontSize: 22, fontWeight: FontWeight.bold) : null;
    return Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text(label, style: style), Text(formatPHP(amount), style: style)]);
  }
}
