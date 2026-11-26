// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/industries.dart';

import '../../core/i18n.dart';
import '../../app_state.dart';
import '../../core/cart.dart';
import '../../core/money.dart';
import '../../core/rules.dart';
import '../../data/models.dart';
import '../../data/store.dart';
import '../../hardware/receipt_printer.dart';
import '../../receipts/receipt_pdf.dart';
import '../../sync/sync_service.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/option_sheet.dart';
import '../widgets/pay_panel.dart';
import '../widgets/weigh_sheet.dart';
import '../../core/codes.dart';
import 'jobs_screen.dart' show openAsensoCode;
import 'menu_orders_screen.dart' show openMenuOrderNumber;
import 'receipt_screen.dart';
import 'products_screen.dart' show ProductForm;

/// The order types this business offers (see [Business.orderTypes]).
Map<String, String> orderTypes(Business b) => b.orderTypes;

/// The cashier screen: product grid on the left, cart on the right.
/// On narrow screens the cart opens as its own page.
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
              if (product.priceTiers.isNotEmpty) Text('${formatPHP(product.priceTiers.first.price)} from ${_fmt(product.priceTiers.first.min)} ${product.unit}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: Color(0xFF1E7B48), fontWeight: FontWeight.w600)),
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
          onTap: app.cart.isEmpty ? null : () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CartPage())),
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

/// The cart on a phone: a full page, not a sheet over the products.
class CartPage extends StatelessWidget {
  const CartPage({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(tr('Current order'))),
        body: const CartPanel(page: true),
      );
}

enum _Tool { none, discount, scPwd, delivery, held }

/// The order, and everything done to it, in one panel. Nothing here opens a
/// pop-up: discounts, SC/PWD, delivery, held orders and the payment itself all
/// show inside the panel, and the next sale is ready as soon as one is paid.
class CartPanel extends StatefulWidget {
  const CartPanel({super.key, this.page = false});

  /// True on the phone's full-page cart: after a sale it offers "New sale" to go back to the products.
  final bool page;
  @override
  State<CartPanel> createState() => _CartPanelState();
}

class _CartPanelState extends State<CartPanel> {
  bool paying = false;
  _Tool tool = _Tool.none;
  CartItem? discountLine;

  /// The sale just finished, shown until the next item goes in.
  SaleReceipt? last;
  int lastCartLength = 0;

  void _open(_Tool t, {CartItem? line}) => setState(() {
        tool = tool == t && line == discountLine ? _Tool.none : t;
        discountLine = line;
      });

  void _close() => setState(() => (tool = _Tool.none, discountLine = null));

  Future<void> _paid(SaleReceipt r) async {
    final app = context.read<AppState>();
    setState(() {
      paying = false;
      tool = _Tool.none;
      last = r;
      lastCartLength = app.cart.length;
    });
    if (await app.store.getSetting('auto_print') == '1' && mounted) _print(r);
  }

  Future<void> _print(SaleReceipt r) async {
    final app = context.read<AppState>();
    try {
      final note = await ReceiptPrinter(app.store).printReceipt(app.business!, r);
      if (note != null && mounted) toast(context, note, error: true);
    } catch (_) {
      if (mounted) toast(context, 'No printer available. The receipt is saved and can be shared instead.', error: true);
    }
  }

  Future<void> _hold(AppState app) async {
    final n = (await app.store.heldOrders()).length + 1;
    await app.hold('Order $n');
    if (mounted) toast(context, 'Held as Order $n. Open it again from Held orders.');
  }

  void _clear(AppState app) {
    final undo = app.clearCartWithUndo();
    setState(() => tool = _Tool.none);
    final m = ScaffoldMessenger.of(context);
    m.hideCurrentSnackBar();
    m.showSnackBar(SnackBar(content: Text(tr('Order cleared')), action: SnackBarAction(label: tr('Undo'), onPressed: undo)));
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    if (paying && app.cart.isEmpty) paying = false;
    if (paying) {
      return Material(color: Colors.white, child: PayPanel(onBack: () => setState(() => paying = false), onPaid: _paid));
    }
    // The "sale saved" note stays until the cart changes.
    if (last != null && app.cart.length != lastCartLength) last = null;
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
    if (empty && tool != _Tool.held) tool = _Tool.none;

    final actions = <Widget>[
      if (app.can('pos.discount.apply')) _Action(icon: Icons.percent, label: app.orderDiscount == null ? 'Discount' : 'Discount on', active: app.orderDiscount != null || (tool == _Tool.discount && discountLine == null), onTap: empty ? null : () => _open(_Tool.discount)),
      if (scPwd) _Action(icon: Icons.elderly, label: app.scPwd.isEmpty ? 'SC / PWD' : 'SC/PWD on', active: app.scPwd.isNotEmpty || tool == _Tool.scPwd, onTap: empty ? null : () => _open(_Tool.scPwd)),
      if (kitchen)
        _Action(
          icon: Icons.soup_kitchen_outlined,
          label: 'To kitchen',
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
      if (app.channel == 'delivery') _Action(icon: Icons.local_shipping_outlined, label: app.delivery == null ? 'Delivery' : 'To ${app.delivery!.name.isEmpty ? 'customer' : app.delivery!.name.split(' ').first}', active: app.delivery != null || tool == _Tool.delivery, onTap: empty ? null : () => _open(_Tool.delivery)),
      if (app.can('pos.hold')) _Action(icon: Icons.pause_circle_outline, label: 'Hold', onTap: empty ? null : () => _hold(app)),
    ];

    Widget body;
    switch (tool) {
      case _Tool.discount:
        body = _DiscountEditor(key: ValueKey(discountLine?.lineId), line: discountLine, onDone: _close);
      case _Tool.scPwd:
        body = _ScPwdEditor(onDone: _close);
      case _Tool.delivery:
        body = _DeliveryEditor(onDone: _close);
      case _Tool.held:
        body = _HeldList(onDone: _close);
      case _Tool.none:
        body = empty ? (last != null ? _SaleDone(receipt: last!, page: widget.page, onPrint: () => _print(last!)) : const EmptyState(icon: Icons.shopping_basket_outlined, title: 'Cart is empty', body: 'Tap a product to add it. Scanning a barcode adds it too.')) : _lines(app, split, tot);
    }

    return Material(
      color: Colors.white,
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 8, 4),
          child: Row(children: [
            Expanded(child: Text(app.table != null ? 'Table ${app.table!['label']}' : tr('Current order'), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: brandNavy, letterSpacing: -0.3))),
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: tool == _Tool.held ? brandOrange : brandNavy),
              onPressed: () => _open(_Tool.held),
              icon: const Icon(Icons.pending_actions, size: 20),
              label: Text(tr('Held')),
            ),
            if (!empty) IconButton(tooltip: tr('Clear order'), icon: const Icon(Icons.delete_sweep_outlined, color: muted), onPressed: () => _clear(app)),
          ]),
        ),
        if (last != null && !empty) _SaleDoneStrip(receipt: last!, onPrint: () => _print(last!), onClose: () => setState(() => last = null)),
        if (channels.isNotEmpty && app.table == null && tool == _Tool.none && !(empty && last != null))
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
        const SizedBox(height: 4),
        Expanded(child: AnimatedSwitcher(duration: const Duration(milliseconds: 160), child: KeyedSubtree(key: ValueKey('$tool${discountLine?.lineId}${last?.saleId}$empty'), child: body))),
        if (actions.isNotEmpty && !empty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 8),
            child: LayoutBuilder(builder: (_, c) {
              final cols = c.maxWidth >= 330 ? 3 : 2;
              final w = (c.maxWidth - (cols - 1) * 6) / cols;
              return Wrap(spacing: 6, runSpacing: 6, children: [for (final a in actions) SizedBox(width: w, child: a)]);
            }),
          ),
        // Totals read like the bottom of a receipt.
        if (!empty)
          Container(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 14),
            decoration: const BoxDecoration(color: Color(0xFFF7F9FC), border: Border(top: BorderSide(color: brandLine))),
            child: SafeArea(
              top: false,
              child: Column(children: [
                if (t.error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(t.error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
                if (split != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(split.isEmpty ? 'Tick the items to pay now' : 'Paying ${split.length} of ${app.cart.length} line(s)', style: const TextStyle(color: brandOrange, fontWeight: FontWeight.w600))),
                if (tot != null) ...[
                  const SizedBox(height: 8),
                  _row('Subtotal', tot.grossSales),
                  if (tot.lineDiscounts + tot.orderDiscount > 0) _row('Discounts', -(tot.lineDiscounts + tot.orderDiscount)),
                  if (tot.scPwdDiscount > 0) _row('SC/PWD (VAT removed + 20%)', -(tot.scPwdDiscount + tot.scPwdVatRemoved)),
                  if (app.business!.vatRegistered) _row('VAT included', tot.vatAmount, faint: true),
                  const DashedRule(padding: EdgeInsets.symmetric(vertical: 6)),
                  Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                    Text(tr('Total'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: brandNavy)),
                    TweenAnimationBuilder<double>(
                      tween: Tween(end: tot.total.toDouble()),
                      duration: MediaQuery.of(context).disableAnimations ? Duration.zero : const Duration(milliseconds: 260),
                      builder: (_, v, __) => Text(formatPHP(v.round()), style: numStyle(28, weight: FontWeight.w800)),
                    ),
                  ]),
                ],
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  height: 60,
                  child: FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: brandNavy, disabledBackgroundColor: brandLine, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
                    onPressed: tot == null || restricted
                        ? null
                        : () => setState(() {
                              tool = _Tool.none;
                              paying = true;
                            }),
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

  Widget _lines(AppState app, Set<String>? split, CartTotals? tot) => ListView.builder(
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
              // Hold an item to give it its own discount.
              onLongPress: app.can('pos.discount.apply') ? () => _open(_Tool.discount, line: it) : null,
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
      );

  Widget _row(String label, int amount, {bool faint = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(label, style: TextStyle(color: faint ? muted : slate)),
          Text(formatPHP(amount), style: numStyle(15, weight: FontWeight.w500, color: faint ? muted : brandNavy)),
        ]),
      );
}

/// A titled box for the small forms that open inside the cart.
class _Editor extends StatelessWidget {
  const _Editor({required this.title, required this.onClose, required this.children});
  final String title;
  final VoidCallback onClose;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => CallbackShortcuts(
        bindings: {const SingleActivator(LogicalKeyboardKey.escape): onClose},
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 16), children: [
          Row(children: [
            Expanded(child: Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: brandNavy))),
            IconButton(tooltip: tr('Close'), onPressed: onClose, icon: const Icon(Icons.close, color: muted)),
          ]),
          const SizedBox(height: 6),
          ...children,
        ]),
      );
}

class _DiscountEditor extends StatefulWidget {
  const _DiscountEditor({super.key, this.line, required this.onDone});
  final CartItem? line;
  final VoidCallback onDone;
  @override
  State<_DiscountEditor> createState() => _DiscountEditorState();
}

class _DiscountEditorState extends State<_DiscountEditor> {
  final ctrl = TextEditingController();
  bool percent = true;

  @override
  void dispose() {
    ctrl.dispose();
    super.dispose();
  }

  void _set(Discount? d) {
    final app = context.read<AppState>();
    widget.line == null ? app.setOrderDiscount(d) : app.setLineDiscount(widget.line!, d);
    widget.onDone();
  }

  void _apply([String? _]) {
    final v = double.tryParse(ctrl.text.replaceAll(',', '')) ?? 0;
    if (v <= 0) return toast(context, tr('Enter an amount'), error: true);
    _set(percent ? PercentDiscount((v * 100).round().clamp(0, 10000).toInt()) : FixedDiscount(pesosToCentavos(v)));
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    final has = widget.line == null ? app.orderDiscount != null : widget.line!.discount != null;
    return _Editor(
      title: widget.line == null ? 'Discount on the whole order' : 'Discount on ${widget.line!.product.name}',
      onClose: widget.onDone,
      children: [
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final p in [5, 10, 15, 20, 50]) ActionChip(label: Text('$p%', style: const TextStyle(fontWeight: FontWeight.w700)), onPressed: () => _set(PercentDiscount(p * 100))),
        ]),
        const SizedBox(height: 14),
        Row(children: [
          SegmentedButton(segments: const [ButtonSegment(value: true, label: Text('%')), ButtonSegment(value: false, label: Text('₱'))], selected: {percent}, onSelectionChanged: (s) => setState(() => percent = s.first)),
          const SizedBox(width: 10),
          Expanded(child: TextField(controller: ctrl, autofocus: true, onSubmitted: _apply, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: percent ? 'Other percent' : 'Amount off'))),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          if (has) TextButton(onPressed: () => _set(null), child: Text(tr('Remove discount'))),
          const Spacer(),
          FilledButton(onPressed: _apply, child: Text(tr('Apply'))),
        ]),
      ],
    );
  }
}

class _ScPwdEditor extends StatefulWidget {
  const _ScPwdEditor({required this.onDone});
  final VoidCallback onDone;
  @override
  State<_ScPwdEditor> createState() => _ScPwdEditorState();
}

class _ScPwdEditorState extends State<_ScPwdEditor> {
  late final idCtrl = TextEditingController(text: context.read<AppState>().customer?.scPwdId ?? '');
  late final nameCtrl = TextEditingController(text: context.read<AppState>().customer?.name ?? '');
  late String type = context.read<AppState>().customer?.scPwdType ?? 'SC';
  int partyOf = 1;

  @override
  void dispose() {
    idCtrl.dispose();
    nameCtrl.dispose();
    super.dispose();
  }

  void _apply([String? _]) {
    if (idCtrl.text.trim().isEmpty) return toast(context, 'Type the ID number from their Senior or PWD card', error: true);
    context.read<AppState>().addScPwd(ScPwdClaim(type: type, idNumber: idCtrl.text.trim(), name: nameCtrl.text.trim(), share: 1 / partyOf));
    widget.onDone();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    return _Editor(title: tr('Senior Citizen / PWD'), onClose: widget.onDone, children: [
      for (final c in app.scPwd)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(children: [
            const Icon(Icons.check_circle, color: brandOrange, size: 20),
            const SizedBox(width: 8),
            Expanded(child: Text('${c.type} · ${c.name.isEmpty ? c.idNumber : c.name}', style: const TextStyle(fontWeight: FontWeight.w600))),
          ]),
        ),
      if (app.scPwd.isNotEmpty)
        Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
                onPressed: () {
                  app.clearScPwd();
                  widget.onDone();
                },
                child: Text(tr('Remove SC/PWD discount')))),
      SegmentedButton(segments: [ButtonSegment(value: 'SC', label: Text(tr('Senior'))), const ButtonSegment(value: 'PWD', label: Text('PWD'))], selected: {type}, onSelectionChanged: (s) => setState(() => type = s.first)),
      const SizedBox(height: 10),
      TextField(controller: nameCtrl, autofocus: true, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: tr('Name on ID'))),
      const SizedBox(height: 10),
      TextField(controller: idCtrl, onSubmitted: _apply, decoration: InputDecoration(labelText: tr('ID number'))),
      const SizedBox(height: 6),
      Row(children: [
        Expanded(child: Text(tr('Sharing the order with (people, including them)'))),
        IconButton(onPressed: partyOf > 1 ? () => setState(() => partyOf--) : null, icon: const Icon(Icons.remove)),
        Text('$partyOf', style: numStyle(16)),
        IconButton(onPressed: () => setState(() => partyOf++), icon: const Icon(Icons.add)),
      ]),
      Text(tr('For a shared order, the discount applies to their share only.'), style: const TextStyle(fontSize: 13, color: slate)),
      const SizedBox(height: 12),
      Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: _apply, child: Text(tr('Apply')))),
    ]);
  }
}

/// Name, number, address and fee for a delivery. The fee becomes its own line.
class _DeliveryEditor extends StatefulWidget {
  const _DeliveryEditor({required this.onDone});
  final VoidCallback onDone;
  @override
  State<_DeliveryEditor> createState() => _DeliveryEditorState();
}

class _DeliveryEditorState extends State<_DeliveryEditor> {
  late final AppState app = context.read<AppState>();
  late final name = TextEditingController(text: app.delivery?.name ?? app.customer?.name ?? '');
  late final phone = TextEditingController(text: app.delivery?.phone ?? app.customer?.contactNumber ?? '');
  late final address = TextEditingController(text: app.delivery?.address ?? '');
  late final fee = TextEditingController(text: app.delivery == null || app.delivery!.fee == 0 ? '' : (app.delivery!.fee / 100).toStringAsFixed(2));

  @override
  void dispose() {
    for (final c in [name, phone, address, fee]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final f = fee.text.trim().isEmpty ? 0 : parsePesos(fee.text);
    if (f == null) return toast(context, 'Delivery fee must be an amount in pesos', error: true);
    await app.setDelivery(name: name.text.trim(), phone: phone.text.trim(), address: address.text.trim(), fee: f);
    widget.onDone();
  }

  @override
  Widget build(BuildContext context) => _Editor(title: 'Delivery details', onClose: widget.onDone, children: [
        TextField(controller: name, autofocus: true, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Customer name')),
        const SizedBox(height: 10),
        TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number')),
        const SizedBox(height: 10),
        TextField(controller: address, minLines: 2, maxLines: 3, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'Address and landmark')),
        const SizedBox(height: 10),
        PesoField(controller: fee, label: 'Delivery fee (optional)', onSubmitted: (_) => _save()),
        const SizedBox(height: 12),
        Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: _save, child: Text(tr('Save')))),
      ]);
}

/// Orders put on hold, to pick up again. Opening one while the cart has items
/// holds those first, so nothing is lost.
class _HeldList extends StatefulWidget {
  const _HeldList({required this.onDone});
  final VoidCallback onDone;
  @override
  State<_HeldList> createState() => _HeldListState();
}

class _HeldListState extends State<_HeldList> {
  List<Map<String, Object?>>? rows;
  String? deleting;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final r = await context.read<AppState>().store.heldOrders();
    if (mounted) setState(() => rows = r);
  }

  Future<void> _open(Map<String, Object?> r) async {
    final app = context.read<AppState>();
    String? heldNow;
    if (app.cart.isNotEmpty) {
      heldNow = 'Order ${(rows?.length ?? 0) + 1}';
      await app.hold(heldNow);
    }
    await app.resume(r['id'] as String);
    widget.onDone();
    if (heldNow != null && mounted) toast(context, 'The order you had is held as $heldNow.');
  }

  @override
  Widget build(BuildContext context) {
    final list = rows;
    return _Editor(title: tr('Held orders'), onClose: widget.onDone, children: [
      if (list == null)
        const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
      else if (list.isEmpty)
        Padding(padding: const EdgeInsets.symmetric(vertical: 24), child: Text('${tr('No held orders')}. Press Hold on an order to keep it for later.', style: const TextStyle(color: slate)))
      else
        for (final r in list)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Material(
              color: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: brandLine)),
              child: ListTile(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                leading: const Icon(Icons.pending_actions, color: brandNavy),
                title: Text(r['label'] as String? ?? 'Held order', style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(_when(r['created_at'] as String?)),
                trailing: deleting == r['id']
                    ? TextButton(
                        style: TextButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error),
                        onPressed: () async {
                          await context.read<AppState>().store.cancelHeld(r['id'] as String);
                          deleting = null;
                          _load();
                        },
                        child: Text(tr('Delete')))
                    : IconButton(tooltip: tr('Delete'), icon: const Icon(Icons.delete_outline, color: muted), onPressed: () => setState(() => deleting = r['id'] as String)),
                onTap: () => _open(r),
              ),
            ),
          ),
    ]);
  }

  static String _when(String? iso) {
    final d = iso == null ? null : DateTime.tryParse(iso)?.toLocal();
    if (d == null) return '';
    final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
    return 'Held at $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
  }
}

/// Shown in the empty cart right after a sale: the change to hand back, and the receipt.
class _SaleDone extends StatelessWidget {
  const _SaleDone({required this.receipt, required this.page, required this.onPrint});
  final SaleReceipt receipt;
  final bool page;
  final VoidCallback onPrint;
  @override
  Widget build(BuildContext context) {
    final b = context.read<AppState>().business!;
    return ListView(padding: const EdgeInsets.fromLTRB(20, 16, 20, 20), children: [
      Center(
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: MediaQuery.of(context).disableAnimations ? 1 : 0, end: 1),
          duration: const Duration(milliseconds: 380),
          curve: Curves.easeOutBack,
          builder: (_, v, child) => Transform.scale(scale: v, child: child),
          child: Container(width: 56, height: 56, decoration: const BoxDecoration(color: brandOrange, shape: BoxShape.circle), child: const Icon(Icons.check_rounded, color: Colors.white, size: 34)),
        ),
      ),
      const SizedBox(height: 10),
      Text('${tr('Sale saved')} · ${receipt.docNumber}', textAlign: TextAlign.center, style: const TextStyle(color: slate, fontWeight: FontWeight.w600)),
      const SizedBox(height: 14),
      Text(receipt.change > 0 ? tr('Change') : tr('No change'), textAlign: TextAlign.center, style: const TextStyle(color: slate)),
      Text(formatPHP(receipt.change), textAlign: TextAlign.center, style: numStyle(44, weight: FontWeight.w800, color: receipt.change > 0 ? brandOrange : brandNavy)),
      const SizedBox(height: 18),
      Row(children: [
        Expanded(child: OutlinedButton.icon(onPressed: onPrint, icon: const Icon(Icons.print_outlined), label: Text(tr('Print')))),
        const SizedBox(width: 8),
        Expanded(child: OutlinedButton.icon(onPressed: () => shareReceipt(b, receipt), icon: const Icon(Icons.share_outlined), label: Text(tr('Share')))),
      ]),
      const SizedBox(height: 8),
      TextButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ReceiptScreen(receipt: receipt))), child: Text(tr('See the receipt'))),
      if (page) ...[
        const SizedBox(height: 8),
        SizedBox(height: 56, child: FilledButton.icon(onPressed: () => Navigator.of(context).maybePop(), icon: const Icon(Icons.add_shopping_cart), label: Text(tr('New sale'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)))),
      ] else
        Text(tr('Tap a product to start the next sale.'), textAlign: TextAlign.center, style: const TextStyle(color: muted)),
    ]);
  }
}

/// The same note, small, when items are still in the cart (a split bill).
class _SaleDoneStrip extends StatelessWidget {
  const _SaleDoneStrip({required this.receipt, required this.onPrint, required this.onClose});
  final SaleReceipt receipt;
  final VoidCallback onPrint, onClose;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 6),
        padding: const EdgeInsets.only(left: 12),
        decoration: BoxDecoration(color: softOrange, borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          const Icon(Icons.check_circle, color: brandOrange, size: 20),
          const SizedBox(width: 8),
          Expanded(child: Text('Paid ${receipt.docNumber}${receipt.change > 0 ? ' · change ${formatPHP(receipt.change)}' : ''}', style: const TextStyle(fontWeight: FontWeight.w700, color: brandNavy))),
          IconButton(tooltip: tr('Print'), onPressed: onPrint, icon: const Icon(Icons.print_outlined, color: brandNavy)),
          IconButton(tooltip: tr('Close'), onPressed: onClose, icon: const Icon(Icons.close, color: muted)),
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
  Widget build(BuildContext context) => Material(
        color: active ? softOrange : Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: active ? brandOrange : brandLine)),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: SizedBox(
            height: 42,
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(icon, size: 18, color: onTap == null ? brandLine : brandNavy),
              const SizedBox(width: 6),
              Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: onTap == null ? muted : brandNavy))),
            ]),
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
