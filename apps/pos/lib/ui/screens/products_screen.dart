// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart' hide Thumb;
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../data/models.dart';
import '../../data/store.dart';
import '../../core/industries.dart';
import '../../data/csv.dart';
import '../../sync/sync_service.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'prices_screen.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

class ProductsScreen extends StatefulWidget {
  const ProductsScreen({super.key});
  @override
  State<ProductsScreen> createState() => _ProductsScreenState();
}

class _ProductsScreenState extends State<ProductsScreen> {
  List<Product> items = [];
  List<Category> categories = [];
  final search = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final store = context.read<AppState>().store;
    final p = await store.products(search: search.text, includeIngredients: true);
    final c = await store.categories();
    if (mounted) {
      setState(() {
        items = p;
        categories = c;
      });
    }
  }

  /// Saves the spreadsheet template and offers it to Excel, Sheets, email or Files.
  Future<void> _template() async {
    final b = context.read<AppState>().business;
    final unit = industryById(b?.industry)?.units.first ?? 'pc';
    final dir = await getTemporaryDirectory();
    final f = File('${dir.path}/AsensoPro-products-template.csv');
    await f.writeAsString(productCsvTemplate(unit: unit));
    await Share.shareXFiles([XFile(f.path, mimeType: 'text/csv')], text: 'Fill in one product per row, save as CSV, then tap Import CSV.');
  }

  Future<void> _edit([Product? p, String? barcode]) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ProductForm(product: p, categories: categories, initialBarcode: barcode)));
    _load();
  }

  Future<void> _importCsv() async {
    final app = context.read<AppState>();
    final picked = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['csv'], withData: true);
    final bytes = picked?.files.single.bytes;
    if (bytes == null || !mounted) return;
    final parsed = csvToRows(String.fromCharCodes(bytes));
    if (parsed.rows.isEmpty) return toast(context, 'No rows found. The first line must be the column names.', error: true);
    final ok = await confirm(context, 'Import ${parsed.rows.length} products?', 'Columns found: ${parsed.columns.entries.map((e) => '${e.value} → ${e.key}').join(', ')}.${parsed.unknown.isNotEmpty ? ' Ignored: ${parsed.unknown.join(', ')}.' : ''}\n\nProducts with the same SKU or barcode are updated. Stock in the file is added as a delivery.', action: 'Import');
    if (!ok || !mounted) return;
    final r = await app.store.importProducts(parsed.rows, app.staff!);
    app.sync.run();
    if (!mounted) return;
    await showDialog(context: context, builder: (c) => AlertDialog(title: const Text('Import finished'), content: Text('Added ${r.created}, updated ${r.updated}.${r.errors.isEmpty ? '' : '\n\nSkipped:\n${r.errors.take(15).join('\n')}'}'), actions: [FilledButton(onPressed: () => Navigator.pop(c), child: const Text('OK'))]));
    _load();
  }

  Future<void> _addCategory() async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: const Text('New category'), content: TextField(controller: ctrl, autofocus: true), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add'))]));
    if (ok == true && ctrl.text.trim().isNotEmpty && mounted) {
      try {
        await context.read<AppState>().store.addCategory(ctrl.text.trim());
      } catch (_) {
        if (mounted) toast(context, 'That category already exists', error: true);
      }
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final catName = {for (final c in categories) c.id: c.name};
    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(backgroundColor: brandNavy, foregroundColor: Colors.white, onPressed: () => _edit(), icon: const Icon(Icons.add), label: const Text('Product')),
      body: Column(children: [
        ScreenHeader('Products', subtitle: '${items.length} item(s). Tap one to edit its price, photo, sizes or stock settings.', actions: [
          OutlinedButton.icon(onPressed: _addCategory, icon: const Icon(Icons.label_outline), label: const Text('Category')),
          OutlinedButton.icon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const Scaffold(body: SafeArea(child: PricesScreen())))).then((_) => _load()), icon: const Icon(Icons.sell_outlined), label: const Text('Change prices')),
          OutlinedButton.icon(onPressed: _template, icon: const Icon(Icons.download_outlined), label: const Text('Spreadsheet template')),
          OutlinedButton.icon(onPressed: _importCsv, icon: const Icon(Icons.upload_file), label: const Text('Import CSV')),
        ]),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          child: TextField(controller: search, decoration: const InputDecoration(hintText: 'Search products', prefixIcon: Icon(Icons.search, color: brandNavy)), onChanged: (_) => _load()),
        ),
        Expanded(
          child: items.isEmpty
              ? EmptyState(icon: Icons.inventory_2_outlined, title: search.text.isEmpty ? 'No products yet' : 'No match', body: search.text.isEmpty ? 'Add your first product, start with typical items for your kind of business, or import a CSV saved from Excel or Google Sheets.' : 'Try another word or SKU.', action: search.text.isEmpty
                      ? Wrap(spacing: 10, runSpacing: 10, alignment: WrapAlignment.center, children: [
                          FilledButton.icon(onPressed: () => _edit(), icon: const Icon(Icons.add), label: const Text('Add a product')),
                          OutlinedButton.icon(
                            onPressed: () async {
                              final n = await context.read<AppState>().addStarterItems();
                              await _load();
                              if (context.mounted) toast(context, n == 0 ? 'Sample items are already in your list' : 'Added $n sample items. Tap one to change its price.');
                            },
                            icon: const Icon(Icons.auto_awesome_outlined),
                            label: const Text('Add sample items'),
                          ),
                        ])
                      : null)
              : CardList(
                  itemCount: items.length,
                  itemBuilder: (_, i) {
                    final p = items[i];
                    return ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                      leading: Thumb(name: p.name, image: p.imagePath == null ? null : Image.file(File(p.imagePath!), fit: BoxFit.cover, cacheWidth: 120)),
                      title: Text(p.name, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy)),
                      subtitle: Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                        if (p.categoryId != null && catName[p.categoryId] != null) Text(catName[p.categoryId]!, style: const TextStyle(color: slate)),
                        if (p.sku != null) Text('SKU ${p.sku}', style: const TextStyle(color: muted)),
                        if (p.isService) const Pill('Service'),
                        if (p.isIngredient) const Pill('Ingredient'),
                        if (p.recipe.isNotEmpty) const Pill('Recipe'),
                        if (p.hasOptions) Pill('${p.variants.length + p.modifiers.length} options'),
                        if (p.rxRequired) const Pill('Rx', color: Color(0xFFB54708), background: softOrange),
                      ]),
                      trailing: Text(formatPHP(p.sellingPrice), style: numStyle(16)),
                      onTap: () => _edit(p),
                    );
                  },
                ),
        ),
      ]),
    );
  }
}

class ProductForm extends StatefulWidget {
  const ProductForm({super.key, this.product, required this.categories, this.initialBarcode});
  final Product? product;

  /// A barcode scanned at the counter that is not in the list yet.
  final String? initialBarcode;
  final List<Category> categories;
  @override
  State<ProductForm> createState() => _ProductFormState();
}

class _ProductFormState extends State<ProductForm> {
  final _form = GlobalKey<FormState>();
  late final name = TextEditingController(text: widget.product?.name);
  late final price = TextEditingController(text: widget.product == null ? '' : (widget.product!.sellingPrice / 100).toStringAsFixed(2));
  late final cost = TextEditingController(text: widget.product == null ? '' : (widget.product!.costPrice / 100).toStringAsFixed(2));
  late final sku = TextEditingController(text: widget.product?.sku);
  late final barcode = TextEditingController(text: widget.product?.barcode ?? widget.initialBarcode);
  late final unit = TextEditingController(text: widget.product?.unit ?? 'pc');
  late final minStock = TextEditingController(text: '${widget.product?.minStock ?? 0}');
  late String? categoryId = widget.product?.categoryId;
  late bool trackStock = widget.product?.trackStock ?? true;
  late bool vatExempt = widget.product?.vatExempt ?? false;
  late bool isIngredient = widget.product?.isIngredient ?? false;
  late List<({String ingredientId, double quantity})> recipe = List.of(widget.product?.recipe ?? const []);
  List<Product> ingredients = [];

  /// Wholesale prices being edited: quantity and peso price per unit.
  late final List<(TextEditingController, TextEditingController)> tiers = [
    for (final t in widget.product?.priceTiers ?? const <({double min, int price})>[]) (TextEditingController(text: _num(t.min)), TextEditingController(text: (t.price / 100).toStringAsFixed(2))),
  ];

  static String _num(double q) => q == q.roundToDouble() ? q.toStringAsFixed(0) : '$q';
  late List<ProductVariant> variants = List.of(widget.product?.variants ?? const []);
  late List<ProductModifier> modifiers = List.of(widget.product?.modifiers ?? const []);
  bool optionsChanged = false;
  List<Map<String, Object?>> photos = [];
  final newPhotos = <File>[];

  @override
  void initState() {
    super.initState();
    final store = context.read<AppState>().store;
    store.products(includeIngredients: true).then((all) {
      // Ingredients first, then everything else that is sold: packs and combo meals are made of sellable items.
      if (mounted) setState(() => ingredients = [...all.where((p) => p.isIngredient), ...all.where((p) => !p.isIngredient && p.id != widget.product?.id && p.sku != deliveryFeeSku)]);
    });
    if (widget.product != null) {
      store.imagesFor(widget.product!.id).then((r) {
        if (mounted) setState(() => photos = r);
      });
    }
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final app = context.read<AppState>();
    final isNew = widget.product == null;
    final priceTiers = <({double min, int price})>[];
    for (final (q, pr) in tiers) {
      final min = double.tryParse(q.text.trim());
      final price = parsePesos(pr.text);
      if (q.text.trim().isEmpty && pr.text.trim().isEmpty) continue;
      if (min == null || min <= 0 || price == null) return toast(context, 'Each wholesale price needs a quantity and a price.', error: true);
      if (priceTiers.any((t) => t.min == min)) return toast(context, 'Two wholesale prices have the same quantity.', error: true);
      priceTiers.add((min: min, price: price));
    }
    priceTiers.sort((a, b) => a.min.compareTo(b.min));
    final p = Product(
      id: widget.product?.id ?? newId(),
      categoryId: categoryId,
      name: name.text.trim(),
      sku: sku.text.trim().isEmpty ? null : sku.text.trim(),
      barcode: barcode.text.trim().isEmpty ? null : barcode.text.trim(),
      unit: unit.text.trim().isEmpty ? 'pc' : unit.text.trim(),
      costPrice: parsePesos(cost.text) ?? 0,
      sellingPrice: parsePesos(price.text)!,
      trackStock: trackStock && recipe.isEmpty,
      minStock: double.tryParse(minStock.text) ?? 0,
      vatExempt: vatExempt,
      isIngredient: isIngredient,
      // Set on the web or by starter items; the tablet form keeps them as they are.
      rxRequired: widget.product?.rxRequired ?? false,
      isService: widget.product?.isService ?? false,
      version: widget.product?.version ?? 1,
      recipe: recipe,
      priceTiers: priceTiers,
    );
    await app.store.saveProduct(p, isNew: isNew);
    if (optionsChanged) await app.store.saveOptions(p.id, variants, modifiers);
    final dir = await imagesDirectory();
    for (final f in newPhotos) {
      await app.store.addImage(p.id, f, dir);
    }
    app.sync.run();
    if (mounted) Navigator.pop(context);
  }

  /// Camera or gallery; the picker resizes to 800 px so uploads stay small.
  Future<void> _addPhoto(ImageSource source) async {
    final x = await ImagePicker().pickImage(source: source, maxWidth: 800, maxHeight: 800, imageQuality: 85);
    if (x != null) setState(() => newPhotos.add(File(x.path)));
  }

  static final _presets = <String, ({List<ProductVariant> v, List<ProductModifier> m})>{
    'Sizes: Regular / Large': (v: [ProductVariant(newId(), 'Regular', 0), ProductVariant(newId(), 'Large', 2000)], m: const []),
    'Sugar level': (v: const [], m: [for (final n in ['0%', '25%', '50%', '75%', '100%']) ProductModifier(id: newId(), group: 'Sugar', name: n, minSelect: 1, maxSelect: 1)]),
    'Ice level': (v: const [], m: [for (final n in ['No ice', 'Less ice', 'Regular ice']) ProductModifier(id: newId(), group: 'Ice', name: n, minSelect: 1, maxSelect: 1)]),
    'Add-ons (up to 3)': (v: const [], m: [for (final e in {'Pearls': 1500, 'Nata': 1500, 'Cream cheese': 2500}.entries) ProductModifier(id: newId(), group: 'Add-ons', name: e.key, priceDelta: e.value, maxSelect: 3)]),
    'Rice choice': (v: const [], m: [for (final e in {'Plain rice': 0, 'Garlic rice': 1000, 'Extra rice': 2000}.entries) ProductModifier(id: newId(), group: 'Rice', name: e.key, priceDelta: e.value, minSelect: 1, maxSelect: 1)]),
  };

  void _applyPreset(({List<ProductVariant> v, List<ProductModifier> m}) preset) => setState(() {
        // Fresh ids each time so the same preset can be used on many products.
        variants = [...variants, for (final x in preset.v) if (!variants.any((y) => y.name == x.name)) ProductVariant(newId(), x.name, x.priceDelta)];
        modifiers = [
          ...modifiers,
          for (final x in preset.m)
            if (!modifiers.any((y) => y.group == x.group && y.name == x.name)) ProductModifier(id: newId(), group: x.group, name: x.name, priceDelta: x.priceDelta, minSelect: x.minSelect, maxSelect: x.maxSelect),
        ];
        optionsChanged = true;
      });

  Future<void> _addOption({required bool size}) async {
    final name = TextEditingController();
    final group = TextEditingController(text: modifiers.isEmpty ? '' : modifiers.last.group);
    final price = TextEditingController(text: '0');
    var max = 1;
    var required = false;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: Text(size ? 'Add size' : 'Add option'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            if (!size) TextField(controller: group, decoration: const InputDecoration(labelText: 'Group (e.g. Sugar, Add-ons, Sauce)')),
            const SizedBox(height: 8),
            TextField(controller: name, autofocus: true, decoration: InputDecoration(labelText: size ? 'Size name (e.g. Large)' : 'Option name')),
            const SizedBox(height: 8),
            PesoField(controller: price, label: 'Extra price'),
            if (!size) ...[
              SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Customer must choose one'), value: required, onChanged: (v) => set(() => required = v)),
              Row(children: [const Expanded(child: Text('Can pick up to')), IconButton(onPressed: max > 1 ? () => set(() => max--) : null, icon: const Icon(Icons.remove)), Text('$max'), IconButton(onPressed: () => set(() => max++), icon: const Icon(Icons.add))]),
            ],
          ]),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add'))],
        ),
      ),
    );
    if (ok != true || name.text.trim().isEmpty) return;
    final delta = parsePesos(price.text) ?? 0;
    setState(() {
      if (size) {
        variants = [...variants, ProductVariant(newId(), name.text.trim(), delta)];
      } else {
        final g = group.text.trim().isEmpty ? 'Options' : group.text.trim();
        // Group limits are shared; adding to an existing group keeps its limits.
        final existing = modifiers.where((m) => m.group == g).firstOrNull;
        modifiers = [...modifiers, ProductModifier(id: newId(), group: g, name: name.text.trim(), priceDelta: delta, minSelect: existing?.minSelect ?? (required ? 1 : 0), maxSelect: existing?.maxSelect ?? max)];
      }
      optionsChanged = true;
    });
  }

  Future<void> _addIngredient() async {
    if (ingredients.isEmpty) return toast(context, 'Add the items that go inside first.', error: true);
    String id = ingredients.first.id;
    final qty = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: Text(context.read<AppState>().business?.has('combos') == true ? 'Add an item' : 'Add ingredient'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            DropdownButtonFormField(value: id, items: [for (final i in ingredients) DropdownMenuItem(value: i.id, child: Text('${i.name} (${i.unit})'))], onChanged: (v) => set(() => id = v!)),
            const SizedBox(height: 12),
            TextField(controller: qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'How many per one sold')),
          ]),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add'))],
        ),
      ),
    );
    final q = double.tryParse(qty.text);
    if (ok == true && q != null && q > 0) setState(() => recipe = [...recipe.where((r) => r.ingredientId != id), (ingredientId: id, quantity: q)]);
  }

  @override
  Widget build(BuildContext context) {
    final ingName = {for (final i in ingredients) i.id: i};
    return Scaffold(
      appBar: AppBar(title: Text(widget.product == null ? 'New product' : 'Edit product'), actions: [
        if (widget.product != null)
          IconButton(
            tooltip: 'Archive',
            icon: const Icon(Icons.archive_outlined),
            onPressed: () async {
              if (!await confirm(context, 'Archive product?', 'It will be hidden from the POS. Sales history keeps it.')) return;
              if (!context.mounted) return;
              await context.read<AppState>().store.archiveProduct(widget.product!.id);
              if (context.mounted) Navigator.pop(context);
            },
          ),
      ]),
      body: Form(
        key: _form,
        child: ListView(padding: EdgeInsets.symmetric(horizontal: MediaQuery.sizeOf(context).width > 760 ? (MediaQuery.sizeOf(context).width - 720) / 2 : 16, vertical: 16), children: [
          TextFormField(controller: name, decoration: const InputDecoration(labelText: 'Name'), validator: (v) => v == null || v.trim().isEmpty ? 'Required' : null),
          const SizedBox(height: 12),
          DropdownButtonFormField<String?>(value: categoryId, decoration: const InputDecoration(labelText: 'Category'), items: [const DropdownMenuItem(value: null, child: Text('None')), for (final c in widget.categories) DropdownMenuItem(value: c.id, child: Text(c.name))], onChanged: (v) => setState(() => categoryId = v)),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextFormField(controller: price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Selling price', prefixText: '₱ '), validator: (v) => parsePesos(v ?? '') == null ? 'Enter a price' : null)),
            const SizedBox(width: 12),
            Expanded(child: TextFormField(controller: cost, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Cost (for profit reports)', prefixText: '₱ '))),
          ]),
          if (!isIngredient && (context.read<AppState>().business?.has('bulk_pricing') == true || tiers.isNotEmpty)) ...[
            const SectionTitle('Wholesale prices'),
            Text('A lower price per ${unit.text.isEmpty ? 'unit' : unit.text} when someone buys more. The cart uses it by itself.', style: const TextStyle(color: slate)),
            const SizedBox(height: 8),
            for (final (i, (q, pr)) in tiers.indexed)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(children: [
                  Expanded(child: TextField(controller: q, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'From', suffixText: unit.text))),
                  const SizedBox(width: 12),
                  Expanded(child: TextField(controller: pr, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'Price each', prefixText: '₱ '))),
                  IconButton(tooltip: 'Remove', icon: const Icon(Icons.close), onPressed: () => setState(() => tiers.removeAt(i))),
                ]),
              ),
            if (tiers.length < 5) Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(onPressed: () => setState(() => tiers.add((TextEditingController(), TextEditingController()))), icon: const Icon(Icons.add), label: const Text('Wholesale price'))),
          ],
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextFormField(controller: sku, decoration: const InputDecoration(labelText: 'SKU (optional)'))),
            const SizedBox(width: 12),
            Expanded(child: TextFormField(controller: barcode, decoration: const InputDecoration(labelText: 'Barcode (optional)'))),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextFormField(controller: unit, decoration: const InputDecoration(labelText: 'Unit'))),
            const SizedBox(width: 12),
            Expanded(child: TextFormField(controller: minStock, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Low-stock alert at'))),
          ]),
          const SizedBox(height: 8),
          // Units this kind of business sells in most, e.g. bag, m and kg for construction supply.
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final u in {...?industryById(context.read<AppState>().business?.industry)?.units, 'pc', 'kg', 'liter', 'box'})
              ChoiceChip(label: Text(u), selected: unit.text == u, onSelected: (_) => setState(() => unit.text = u)),
          ]),
          SwitchListTile(title: const Text('Track stock'), subtitle: const Text('Off for services or items you do not count. Products with a recipe deduct their ingredients instead.'), value: trackStock && recipe.isEmpty, onChanged: recipe.isEmpty ? (v) => setState(() => trackStock = v) : null),
          SwitchListTile(title: const Text('VAT-exempt item'), value: vatExempt, onChanged: (v) => setState(() => vatExempt = v)),
          SwitchListTile(title: const Text('This is an ingredient'), subtitle: const Text('Hidden from the POS grid; used in recipes (e.g. pearls, cups, milk).'), value: isIngredient, onChanged: (v) => setState(() => isIngredient = v)),
          const SectionTitle('Photos'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final ph in photos)
              Stack(children: [
                ClipRRect(borderRadius: BorderRadius.circular(8), child: (ph['local_path'] as String).isEmpty ? Container(width: 88, height: 88, color: Colors.black12, child: const Icon(Icons.cloud_download_outlined)) : Image.file(File(ph['local_path'] as String), width: 88, height: 88, fit: BoxFit.cover)),
                Positioned(right: 0, top: 0, child: IconButton.filledTonal(iconSize: 16, onPressed: () async {
                  await context.read<AppState>().store.removeImage(ph['id'] as String);
                  setState(() => photos.remove(ph));
                }, icon: const Icon(Icons.close))),
              ]),
            for (final f in newPhotos) ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.file(f, width: 88, height: 88, fit: BoxFit.cover)),
            OutlinedButton.icon(onPressed: () => _addPhoto(ImageSource.camera), icon: const Icon(Icons.photo_camera_outlined), label: const Text('Camera')),
            OutlinedButton.icon(onPressed: () => _addPhoto(ImageSource.gallery), icon: const Icon(Icons.photo_library_outlined), label: const Text('Gallery')),
          ]),
          if (!isIngredient) ...[
            const SectionTitle('Sizes, sugar level, add-ons'),
            const Text('The cashier picks these when selling. Extra prices are added to the selling price.', style: TextStyle(fontSize: 14)),
            const SizedBox(height: 8),
            Wrap(spacing: 8, runSpacing: 8, children: [for (final e in _presets.entries) ActionChip(label: Text('+ ${e.key}'), onPressed: () => _applyPreset(e.value))]),
            for (final v in variants)
              ListTile(dense: true, leading: const Icon(Icons.straighten), title: Text(v.name), subtitle: v.priceDelta == 0 ? null : Text('+${formatPHP(v.priceDelta)}'), trailing: IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => (variants = [...variants]..remove(v), optionsChanged = true)))),
            for (final g in modifierGroups(modifiers)) ...[
              Padding(padding: const EdgeInsets.only(top: 8), child: Text('${g.name} · ${g.min > 0 ? 'required' : 'optional'}, up to ${g.max}', style: const TextStyle(fontWeight: FontWeight.w600))),
              for (final m in g.options)
                ListTile(dense: true, title: Text(m.name), subtitle: m.priceDelta == 0 ? null : Text('+${formatPHP(m.priceDelta)}'), trailing: IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => (modifiers = [...modifiers]..remove(m), optionsChanged = true)))),
            ],
            Wrap(spacing: 8, children: [
              OutlinedButton.icon(onPressed: () => _addOption(size: true), icon: const Icon(Icons.add), label: const Text('Size')),
              OutlinedButton.icon(onPressed: () => _addOption(size: false), icon: const Icon(Icons.add), label: const Text('Option')),
            ]),
            SectionTitle(context.read<AppState>().business?.has('combos') == true ? "What's in this combo or recipe" : 'Recipe'),
            if (context.read<AppState>().business?.has('combos') == true) const Text('For a meal or bundle: add the items that come with it, for example 1 Fried chicken, 1 Rice and 1 Iced tea. Selling the combo takes each item out of stock.', style: TextStyle(color: slate)),
            const Text('Also for packs: a Sack of rice with "Rice 50 kg", or a Tray of eggs with "Egg 30". Selling the pack takes the base item out of stock, and receiving a pack adds base items.', style: TextStyle(color: slate)),
            for (final r in recipe)
              ListTile(title: Text(ingName[r.ingredientId]?.name ?? r.ingredientId), subtitle: Text('${r.quantity} ${ingName[r.ingredientId]?.unit ?? ''} per item'), trailing: IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => recipe.remove(r)))),
            OutlinedButton.icon(onPressed: _addIngredient, icon: const Icon(Icons.add), label: Text(context.read<AppState>().business?.has('combos') == true ? 'Add an item' : 'Add ingredient')),
          ],
          const SizedBox(height: 24),
          FilledButton(onPressed: _save, child: const Text('Save')),
        ]),
      ),
    );
  }
}
