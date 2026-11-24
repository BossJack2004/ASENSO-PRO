// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/industries.dart';

import '../../core/i18n.dart';
import '../../app_state.dart';
import '../../core/cart.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
import '../../data/models.dart';
import '../../sync/sync_service.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/option_sheet.dart';
import '../widgets/weigh_sheet.dart';
import '../../core/codes.dart';
import 'jobs_screen.dart' show openAsensoCode;
import 'menu_orders_screen.dart' show openMenuOrderNumber;
import 'payment_screen.dart';
import 'products_screen.dart' show ProductForm;

/// The order types this business offers (see [Business.orderTypes]).
Map<String, String> orderTypes(Business b) => b.orderTypes;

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
    final counted = await store.stockCounted();
    if (!mounted) return;
    setState(() {
      products = p;
      categories = c;
      stock = {
        for (final e in s.entries)
          if (counted.contains(e.key)) e.key: e.value
      };
    });
  }

  /// A hardware barcode scanner types the code and presses Enter; this handles both scanners and typed codes.
  Future<void> _submitSearch(String v) async {
    final app = context.read<AppState>();
    // A claim stub or other AsensoPro slip scanned here opens what it belongs to.
    // A typed menu order number from the QR menu.
    if (RegExp(r'^\s*OR-?\d{1,6}\s*$', caseSensitive: false).hasMatch(v)) {
      search.clear();
      await openMenuOrderNumber(context, v);
      return;
    }
    final code = parseCode(v);
    if (code != null) {
      search.clear();
      await openAsensoCode(context, code);
      return;
    }
    final hit = await app.store.productByBarcode(v.trim());
    if (hit != null) {
      app.add(hit);
      search.clear();
      _load();
      return;
    }
    // A scanner reading something we do not sell yet: offer to add it, barcode filled in.
    final barcode = v.trim();
    if (!RegExp(r'^[0-9A-Za-z-]{6,32}$').hasMatch(barcode) || barcode.contains(' ')) return;
    if (!mounted) return;
    if (!app.can('products.manage')) {
      toast(context, 'Barcode $barcode is not in the products list. Ask the owner or manager to add it.', error: true);
      return;
    }
    final add = await confirm(context, 'New barcode', '$barcode is not in your products yet. Add it now? You only type the name and price.', action: 'Add product');
    if (!add || !mounted) return;
    search.clear();
    final cats = await app.store.categories();
    if (!mounted) return;
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ProductForm(categories: cats, initialBarcode: barcode)));
    _load();
    final made = await app.store.productByBarcode(barcode);
    if (made != null) app.add(made);
  }

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final wide = width >= 840;
    final anyPhoto = products.any((p) => p.imagePath != null);
    final grid = Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: TextField(
          controller: search,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: tr('Search or scan a barcode'),
            prefixIcon: const Icon(Icons.search, color: brandNavy),
            suffixIcon: search.text.isEmpty
                ? const Padding(padding: EdgeInsets.only(right: 12), child: Icon(Icons.qr_code_scanner, color: muted))
                : IconButton(
                    tooltip: tr('Clear search'),
                    icon: const Icon(Icons.close),
                    onPressed: () {
                      search.clear();
                      _load();
                    }),
          ),
          onChanged: (_) => _load(),
          onSubmitted: _submitSearch,
        ),
      ),
      SizedBox(
        height: 44,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
          _CategoryPill(
              label: 'All',
              selected: categoryId == null,
              onTap: () {
                categoryId = null;
                _load();
              }),
          for (final c in categories)
            _CategoryPill(
                label: c.name,
                selected: categoryId == c.id,
                onTap: () {
                  categoryId = c.id;
                  _load();
                }),
        ]),
      ),
      Expanded(
        child: products.isEmpty
            ? EmptyState(icon: Icons.inventory_2_outlined, title: search.text.isEmpty ? 'No products yet' : 'Nothing matches "${search.text}"', body: search.text.isEmpty ? 'Add products under Products, or import a spreadsheet from the dashboard.' : 'Check the spelling, or scan the barcode instead.')
            : GridView.builder(
                padding: EdgeInsets.fromLTRB(16, 8, 16, wide ? 16 : 96),
                gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: width < 420 ? 200 : 190, mainAxisExtent: anyPhoto ? 214 : 176, crossAxisSpacing: 12, mainAxisSpacing: 12),
                itemCount: products.length,
                itemBuilder: (_, i) => _ProductTile(product: products[i], onHand: stock[products[i].id], showPhoto: anyPhoto),
              ),
      ),
    ]);
    if (wide) {
      return Row(children: [
        Expanded(child: grid),
        Container(width: 400, decoration: const BoxDecoration(color: Colors.white, border: Border(left: BorderSide(color: brandLine))), child: const CartPanel()),
      ]);
    }
    return Stack(children: [
      grid,
      Positioned(left: 16, right: 16, bottom: 16, child: _CartButton()),
    ]);
  }
}

class _CategoryPill extends StatelessWidget {
  const _CategoryPill({required this.label, required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(right: 8, top: 4, bottom: 4),
        child: Material(
          color: selected ? brandNavy : Colors.white,
          shape: StadiumBorder(side: BorderSide(color: selected ? brandNavy : brandLine)),
          child: InkWell(
            customBorder: const StadiumBorder(),
            onTap: onTap,
            child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Center(child: Text(label, style: TextStyle(fontWeight: FontWeight.w600, color: selected ? Colors.white : brandNavy)))),
          ),
        ),
      );
}

class _ProductTile extends StatefulWidget {
  const _ProductTile({required this.product, this.onHand, required this.showPhoto});
  final Product product;
  final double? onHand;
  final bool showPhoto;
  @override
  State<_ProductTile> createState() => _ProductTileState();
}

class _ProductTileState extends State<_ProductTile> {
  bool pressed = false;

  Future<void> _tap() async {
    final app = context.read<AppState>();
    final product = widget.product;
    if (!product.hasOptions) {
      // Sold by kilo, liter or meter: ask for the weight or the peso amount.
      if (isMeasured(product.unit)) {
        final q = await askQuantity(context, product);
        if (q != null) app.add(product, quantity: q);
        return;
      }
      app.add(product);
      return;
    }
    final pick = await pickOptions(context, product);
    if (pick != null) app.add(product, variant: pick.variant, modifiers: pick.modifiers);
  }

  @override
  Widget build(BuildContext context) {
    final product = widget.product;
    final onHand = widget.onHand;
    final low = product.trackStock && onHand != null && onHand <= product.minStock;
    final out = product.trackStock && onHand != null && onHand <= 0;
    final inCart = context.select<AppState, double>((a) => a.cart.where((c) => c.product.id == product.id).fold(0.0, (n, c) => n + c.quantity));
    return AnimatedScale(
      scale: pressed ? 0.97 : 1,
      duration: const Duration(milliseconds: 90),
      child: Material(
        color: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: inCart > 0 ? brandNavy : brandLine, width: inCart > 0 ? 1.5 : 1)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: _tap,
          onHighlightChanged: (v) => setState(() => pressed = v),
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: Stack(fit: StackFit.expand, children: [
                  product.imagePath != null ? ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.file(File(product.imagePath!), fit: BoxFit.cover, cacheWidth: 360)) : ProductInitials(product.name),
                  if (inCart > 0)
                    Positioned(
                      top: 6,
                      right: 6,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(color: brandOrange, borderRadius: BorderRadius.circular(999)),
                        child: Text(_fmt(inCart), style: numStyle(13, color: Colors.white, weight: FontWeight.w700)),
                      ),
                    ),
                ]),
              ),
              const SizedBox(height: 8),
              Text(product.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.2)),
              if (product.priceTiers.isNotEmpty)
                Text('${formatPHP(product.priceTiers.first.price)} from ${_fmt(product.priceTiers.first.min)} ${product.unit}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: Color(0xFF1E7B48), fontWeight: FontWeight.w600)),
              const SizedBox(height: 4),
              Row(children: [
                Expanded(child: Text(formatPHP(product.sellingPrice), style: numStyle(15, weight: FontWeight.w700))),
                if (product.trackStock && onHand != null)
                  out
                      ? const Pill('Out', color: Color(0xFFB42318), background: Color(0xFFFDE4E1))
                      : low
                          ? Pill('${_fmt(onHand)} left', color: const Color(0xFFB54708), background: softOrange)
                          : Text('${_fmt(onHand)} ${product.unit}', style: const TextStyle(fontSize: 12, color: muted)),
              ]),
            ]),
          ),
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
    final count = app.cart.fold<double>(0, (n, c) => n + c.quantity);
    final t = app.payingTotals.totals;
    return AnimatedSlide(
      offset: app.cart.isEmpty ? const Offset(0, 1.6) : Offset.zero,
      duration: const Duration(milliseconds: 220),
      curve: Curves.easeOutCubic,
      child: Material(
        color: brandNavy,
        elevation: 6,
        shadowColor: const Color(0x5502205F),
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: app.cart.isEmpty ? null : () => showModalBottomSheet(context: context, isScrollControlled: true, useSafeArea: true, builder: (_) => const FractionallySizedBox(heightFactor: 0.92, child: CartPanel())),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
            child: Row(children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(color: brandOrange, borderRadius: BorderRadius.circular(999)),
                child: Text(_fmt(count), style: numStyle(14, color: Colors.white, weight: FontWeight.w700)),
              ),
              const SizedBox(width: 12),
              Expanded(child: Text(tr('View cart'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 16))),
              Text(t == null ? '' : formatPHP(t.total), style: numStyle(18, color: Colors.white, weight: FontWeight.w800)),
            ]),
          ),
        ),
      ),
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
          title: Text(tr('Senior Citizen / PWD')),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            SegmentedButton(segments: [ButtonSegment(value: 'SC', label: Text(tr('Senior'))), const ButtonSegment(value: 'PWD', label: Text('PWD'))], selected: {type}, onSelectionChanged: (s) => set(() => type = s.first)),
            const SizedBox(height: 12),
            TextField(controller: nameCtrl, decoration: InputDecoration(labelText: tr('Name on ID'))),
            const SizedBox(height: 12),
            TextField(controller: idCtrl, decoration: InputDecoration(labelText: tr('ID number'))),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: Text(tr('Sharing the order with (people, including them)'))),
              IconButton(onPressed: partyOf > 1 ? () => set(() => partyOf--) : null, icon: const Icon(Icons.remove)),
              Text('$partyOf'),
              IconButton(onPressed: () => set(() => partyOf++), icon: const Icon(Icons.add)),
            ]),
            Text(tr('For a shared order, the discount applies to their share only.'), style: const TextStyle(fontSize: 13)),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c), child: Text(tr('Cancel'))),
            FilledButton(onPressed: () => Navigator.pop(c, ScPwdClaim(type: type, idNumber: idCtrl.text.trim(), name: nameCtrl.text.trim(), share: 1 / partyOf)), child: Text(tr('Apply'))),
          ],
        ),
      ),
    );
    if (result != null) app.addScPwd(result);
  }

  /// Name, number, address and fee for a delivery. The fee becomes its own line.
  Future<void> _delivery(BuildContext context, AppState app) async {
    final d = app.delivery;
    final name = TextEditingController(text: d?.name ?? app.customer?.name ?? '');
    final phone = TextEditingController(text: d?.phone ?? app.customer?.contactNumber ?? '');
    final address = TextEditingController(text: d?.address ?? '');
    final fee = TextEditingController(text: d == null || d.fee == 0 ? '' : (d.fee / 100).toStringAsFixed(2));
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Delivery details'),
        content: SizedBox(
          width: 420,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: name, autofocus: true, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Customer name')),
            const SizedBox(height: 10),
            TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number')),
            const SizedBox(height: 10),
            TextField(controller: address, minLines: 2, maxLines: 3, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'Address and landmark')),
            const SizedBox(height: 10),
            TextField(controller: fee, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Delivery fee (optional)', prefixText: '₱ ')),
          ]),
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save'))],
      ),
    );
    if (ok != true) return;
    final f = fee.text.trim().isEmpty ? 0 : parsePesos(fee.text);
    if (f == null) {
      if (context.mounted) toast(context, 'Delivery fee must be an amount in pesos', error: true);
      return;
    }
    await app.setDelivery(name: name.text.trim(), phone: phone.text.trim(), address: address.text.trim(), fee: f);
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
            TextButton(onPressed: () => Navigator.pop(c, null), child: Text(tr('Remove'))),
            FilledButton(
              onPressed: () {
                final v = double.tryParse(ctrl.text) ?? 0;
                Navigator.pop(c, percent ? PercentDiscount((v * 100).round().clamp(0, 10000).toInt()) : FixedDiscount(pesosToCentavos(v)));
              },
              child: Text(tr('Apply')),
            ),
          ],
        ),
      ),
    );
    line == null ? app.setOrderDiscount(d) : app.setLineDiscount(line, d);
  }

  Future<void> _hold(BuildContext context, AppState app) async {
    final ctrl = TextEditingController(text: 'Order ${TimeOfDay.now().format(context)}');
    final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: Text(tr('Hold order')), content: TextField(controller: ctrl, decoration: const InputDecoration(labelText: 'Label (table, name)')), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Cancel'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Hold')))]));
    if (ok == true) await app.hold(ctrl.text);
  }

  Future<void> _held(BuildContext context, AppState app) async {
    final rows = await app.store.heldOrders();
    if (!context.mounted) return;
    await showModalBottomSheet(
      context: context,
      builder: (c) => rows.isEmpty
          ? Padding(padding: const EdgeInsets.all(24), child: Text(tr('No held orders')))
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
    final empty = app.cart.isEmpty;
    final channels = orderTypes(app.business!);
    // A sale is always recorded with a type the business offers (a table order stays dine-in).
    if (app.table == null && !channels.containsKey(app.channel)) app.channel = app.business!.defaultOrderType;
    // Senior/PWD discounts are for goods and services sold to the public, not freelance invoices.
    final scPwd = !isFreelanceIndustry(app.business!.industry);

    // Order actions sit in one scrollable row so the cart keeps its height.
    final actions = <Widget>[
      if (app.can('pos.discount.apply')) _Action(icon: Icons.percent, label: app.orderDiscount == null ? 'Discount' : 'Discount on', active: app.orderDiscount != null, onTap: empty ? null : () => _discount(context, app)),
      if (scPwd)
        _Action(
            icon: Icons.elderly,
            label: app.scPwd.isEmpty ? 'SC / PWD' : 'SC/PWD on',
            active: app.scPwd.isNotEmpty,
            onTap: empty
                ? null
                : () {
                    if (app.scPwd.isEmpty) {
                      _scPwd(context, app);
                    } else {
                      app.clearScPwd();
                    }
                  }),
      if (kitchen)
        _Action(
          icon: Icons.soup_kitchen_outlined,
          label: 'Send to kitchen',
          onTap: empty
              ? null
              : () async {
                  final n = await app.sendToKitchen();
                  if (context.mounted) toast(context, n == null ? 'Everything is already in the kitchen' : 'Sent to kitchen as #$n');
                },
        ),
      if (app.table != null)
        _Action(
          icon: Icons.table_restaurant,
          label: 'Save to table',
          onTap: () async {
            await app.saveTable();
            if (context.mounted) Navigator.of(context).maybePop();
          },
        ),
      if (app.cart.length > 1 && (app.business!.has('split_bill') || app.table != null)) _Action(icon: Icons.call_split, label: split == null ? 'Split bill' : 'Cancel split', active: split != null, onTap: app.toggleSplit),
      if (app.channel == 'delivery') _Action(icon: Icons.local_shipping_outlined, label: app.delivery == null ? 'Delivery details' : 'Deliver to ${app.delivery!.name.isEmpty ? 'customer' : app.delivery!.name.split(' ').first}', active: app.delivery != null, onTap: empty ? null : () => _delivery(context, app)),
      if (app.can('pos.hold')) _Action(icon: Icons.pause_circle_outline, label: 'Hold', onTap: empty ? null : () => _hold(context, app)),
    ];

    return Material(
      color: Colors.white,
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 8, 6),
          child: Row(children: [
            Expanded(child: Text(app.table != null ? 'Table ${app.table!['label']}' : 'Current order', style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: brandNavy, letterSpacing: -0.3))),
            IconButton(tooltip: tr('Held orders'), icon: const Icon(Icons.pending_actions, color: brandNavy), onPressed: () => _held(context, app)),
            if (!empty)
              IconButton(
                tooltip: tr('Clear order'),
                icon: const Icon(Icons.delete_sweep_outlined, color: muted),
                onPressed: () async {
                  if (await confirm(context, 'Clear the order?', 'All items will be removed from the cart.', action: 'Clear')) app.clearCart();
                },
              ),
          ]),
        ),
        if (channels.isNotEmpty && app.table == null)
          SizedBox(
            height: 40,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
              for (final e in channels.entries)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: _Segment(label: e.value, selected: app.channel == e.key, onTap: () => app.setChannel(e.key)),
                ),
            ]),
          ),
        const SizedBox(height: 6),
        Expanded(
          child: empty
              ? const EmptyState(icon: Icons.shopping_basket_outlined, title: 'Cart is empty', body: 'Tap a product to add it. Scanning a barcode adds it too.')
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  itemCount: app.cart.length,
                  itemBuilder: (_, i) {
                    final it = app.cart[i];
                    final payIndex = app.payingItems.indexOf(it);
                    final line = payIndex >= 0 ? tot?.lines[payIndex] : null;
                    final qty = it.quantity == it.quantity.roundToDouble() ? it.quantity.toStringAsFixed(0) : it.quantity.toStringAsFixed(3);
                    return Dismissible(
                      key: ValueKey(it.lineId),
                      direction: it.sent > 0 ? DismissDirection.none : DismissDirection.endToStart,
                      background: Container(alignment: Alignment.centerRight, padding: const EdgeInsets.only(right: 20), decoration: BoxDecoration(color: const Color(0xFFFDE4E1), borderRadius: BorderRadius.circular(14)), child: const Icon(Icons.delete_outline, color: Color(0xFFB42318))),
                      onDismissed: (_) => app.setQuantity(it, 0),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onLongPress: app.can('pos.discount.apply') ? () => _discount(context, app, line: it) : null,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
                          child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
                            if (split != null) Checkbox(value: split.contains(it.lineId), onChanged: (_) => app.toggleSplitLine(it.lineId)),
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(it.displayName, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy)),
                                const SizedBox(height: 2),
                                Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                                  Text('${formatPHP(it.unitPrice + it.modifierTotal)} each', style: const TextStyle(fontSize: 13, color: muted, fontFeatures: tabular)),
                                  if (line != null && line.lineDiscount > 0) Pill('less ${formatPHP(line.lineDiscount)}', color: const Color(0xFFB54708), background: softOrange),
                                  if (it.sent > 0) Pill('${it.sent.toStringAsFixed(0)} in kitchen'),
                                ]),
                              ]),
                            ),
                            const SizedBox(width: 8),
                            if (isMeasured(it.product.unit))
                              ActionChip(
                                  label: Text('$qty ${it.product.unit}', style: const TextStyle(fontWeight: FontWeight.w700)),
                                  onPressed: () async {
                                    final q = await askQuantity(context, it.product, current: it.quantity);
                                    if (q != null) app.setQuantity(it, q);
                                  })
                            else
                              QtyStepper(value: qty, onMinus: () => app.setQuantity(it, it.quantity - 1), onPlus: () => app.setQuantity(it, it.quantity + 1)),
                            SizedBox(width: 84, child: Text(formatPHP(((it.unitPrice + it.modifierTotal) * it.quantity).round()), textAlign: TextAlign.right, style: numStyle(15))),
                          ]),
                        ),
                      ),
                    );
                  },
                ),
        ),
        if (actions.isNotEmpty) SizedBox(height: 52, child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 6, 16, 6), children: actions)),
        // Totals read like the bottom of a receipt.
        Container(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
          decoration: const BoxDecoration(color: Color(0xFFF7F9FC), border: Border(top: BorderSide(color: brandLine))),
          child: SafeArea(
            top: false,
            child: Column(children: [
              if (t.error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(t.error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
              if (split != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(split.isEmpty ? 'Tick the items to pay now' : 'Paying ${split.length} of ${app.cart.length} line(s)', style: const TextStyle(color: brandOrange, fontWeight: FontWeight.w600))),
              if (tot != null) ...[
                const SizedBox(height: 10),
                _row('Subtotal', tot.grossSales),
                if (tot.lineDiscounts + tot.orderDiscount > 0) _row('Discounts', -(tot.lineDiscounts + tot.orderDiscount)),
                if (tot.scPwdDiscount > 0) _row('SC/PWD (VAT removed + 20%)', -(tot.scPwdDiscount + tot.scPwdVatRemoved)),
                if (app.business!.vatRegistered) _row('VAT included', tot.vatAmount, faint: true),
                const DashedRule(padding: EdgeInsets.symmetric(vertical: 8)),
                Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  Text(tr('Total'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: brandNavy)),
                  TweenAnimationBuilder<double>(
                    tween: Tween(end: tot.total.toDouble()),
                    duration: MediaQuery.of(context).disableAnimations ? Duration.zero : const Duration(milliseconds: 260),
                    builder: (_, v, __) => Text(formatPHP(v.round()), style: numStyle(28, weight: FontWeight.w800)),
                  ),
                ]),
              ],
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                height: 60,
                child: FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: brandNavy, disabledBackgroundColor: brandLine, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
                  onPressed: tot == null || restricted ? null : () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PaymentScreen(total: tot.total))),
                  child: Text(
                      restricted
                          ? 'Selling paused (license)'
                          : tot == null
                              ? 'Charge'
                              : 'Charge ${formatPHP(tot.total)}',
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                ),
              ),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _row(String label, int amount, {bool faint = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(label, style: TextStyle(color: faint ? muted : slate)),
          Text(formatPHP(amount), style: numStyle(15, weight: FontWeight.w500, color: faint ? muted : brandNavy)),
        ]),
      );
}

class _Action extends StatelessWidget {
  const _Action({required this.icon, required this.label, this.onTap, this.active = false});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final bool active;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(right: 8),
        child: Material(
          color: active ? softOrange : Colors.white,
          shape: StadiumBorder(side: BorderSide(color: active ? brandOrange : brandLine)),
          child: InkWell(
            customBorder: const StadiumBorder(),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(icon, size: 18, color: onTap == null ? brandLine : brandNavy),
                const SizedBox(width: 6),
                Text(label, style: TextStyle(fontWeight: FontWeight.w600, color: onTap == null ? muted : brandNavy)),
              ]),
            ),
          ),
        ),
      );
}

class _Segment extends StatelessWidget {
  const _Segment({required this.label, required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        decoration: BoxDecoration(color: selected ? softNavy : Colors.transparent, borderRadius: BorderRadius.circular(10)),
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: onTap,
          child: Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9), child: Text(label, style: TextStyle(fontWeight: selected ? FontWeight.w700 : FontWeight.w500, color: selected ? brandNavy : slate))),
        ),
      );
}
