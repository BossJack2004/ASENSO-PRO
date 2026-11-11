import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/money.dart';
import '../../data/models.dart';
import '../../data/store.dart';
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

  Future<void> _edit([Product? p]) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ProductForm(product: p, categories: categories)));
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
      floatingActionButton: FloatingActionButton.extended(onPressed: () => _edit(), icon: const Icon(Icons.add), label: const Text('Product')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: Row(children: [
            Expanded(child: TextField(controller: search, decoration: const InputDecoration(hintText: 'Search', prefixIcon: Icon(Icons.search)), onChanged: (_) => _load())),
            const SizedBox(width: 8),
            OutlinedButton.icon(onPressed: _addCategory, icon: const Icon(Icons.label_outline), label: const Text('Category')),
          ]),
        ),
        Expanded(
          child: ListView.separated(
            itemCount: items.length,
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemBuilder: (_, i) {
              final p = items[i];
              return ListTile(
                title: Text(p.name),
                subtitle: Text([if (p.categoryId != null) catName[p.categoryId], if (p.sku != null) 'SKU ${p.sku}', if (p.isIngredient) 'ingredient', if (p.recipe.isNotEmpty) 'recipe'].whereType<String>().join(' · ')),
                trailing: Text(formatPHP(p.sellingPrice)),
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
  const ProductForm({super.key, this.product, required this.categories});
  final Product? product;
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
  late final barcode = TextEditingController(text: widget.product?.barcode);
  late final unit = TextEditingController(text: widget.product?.unit ?? 'pc');
  late final minStock = TextEditingController(text: '${widget.product?.minStock ?? 0}');
  late String? categoryId = widget.product?.categoryId;
  late bool trackStock = widget.product?.trackStock ?? true;
  late bool vatExempt = widget.product?.vatExempt ?? false;
  late bool isIngredient = widget.product?.isIngredient ?? false;
  late List<({String ingredientId, double quantity})> recipe = List.of(widget.product?.recipe ?? const []);
  List<Product> ingredients = [];

  @override
  void initState() {
    super.initState();
    context.read<AppState>().store.products(includeIngredients: true).then((all) {
      if (mounted) setState(() => ingredients = all.where((p) => p.isIngredient).toList());
    });
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final app = context.read<AppState>();
    final isNew = widget.product == null;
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
      version: widget.product?.version ?? 1,
      recipe: recipe,
    );
    await app.store.saveProduct(p, isNew: isNew);
    app.sync.run();
    if (mounted) Navigator.pop(context);
  }

  Future<void> _addIngredient() async {
    if (ingredients.isEmpty) return toast(context, 'Create ingredient products first (turn on "This is an ingredient")', error: true);
    String id = ingredients.first.id;
    final qty = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: const Text('Add ingredient'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            DropdownButtonFormField(value: id, items: [for (final i in ingredients) DropdownMenuItem(value: i.id, child: Text('${i.name} (${i.unit})'))], onChanged: (v) => set(() => id = v!)),
            const SizedBox(height: 12),
            TextField(controller: qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Quantity used per item sold')),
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
        child: ListView(padding: const EdgeInsets.all(16), children: [
          TextFormField(controller: name, decoration: const InputDecoration(labelText: 'Name'), validator: (v) => v == null || v.trim().isEmpty ? 'Required' : null),
          const SizedBox(height: 12),
          DropdownButtonFormField<String?>(value: categoryId, decoration: const InputDecoration(labelText: 'Category'), items: [const DropdownMenuItem(value: null, child: Text('None')), for (final c in widget.categories) DropdownMenuItem(value: c.id, child: Text(c.name))], onChanged: (v) => setState(() => categoryId = v)),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextFormField(controller: price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Selling price', prefixText: '₱ '), validator: (v) => parsePesos(v ?? '') == null ? 'Enter a price' : null)),
            const SizedBox(width: 12),
            Expanded(child: TextFormField(controller: cost, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Cost (for profit reports)', prefixText: '₱ '))),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextFormField(controller: sku, decoration: const InputDecoration(labelText: 'SKU (optional)'))),
            const SizedBox(width: 12),
            Expanded(child: TextFormField(controller: barcode, decoration: const InputDecoration(labelText: 'Barcode (optional)'))),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextFormField(controller: unit, decoration: const InputDecoration(labelText: 'Unit (pc, kg, g, L)'))),
            const SizedBox(width: 12),
            Expanded(child: TextFormField(controller: minStock, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Low-stock alert at'))),
          ]),
          SwitchListTile(title: const Text('Track stock'), subtitle: const Text('Off for services or items you do not count. Products with a recipe deduct their ingredients instead.'), value: trackStock && recipe.isEmpty, onChanged: recipe.isEmpty ? (v) => setState(() => trackStock = v) : null),
          SwitchListTile(title: const Text('VAT-exempt item'), value: vatExempt, onChanged: (v) => setState(() => vatExempt = v)),
          SwitchListTile(title: const Text('This is an ingredient'), subtitle: const Text('Hidden from the POS grid; used in recipes (e.g. pearls, cups, milk).'), value: isIngredient, onChanged: (v) => setState(() => isIngredient = v)),
          if (!isIngredient) ...[
            const SectionTitle('Recipe'),
            for (final r in recipe)
              ListTile(title: Text(ingName[r.ingredientId]?.name ?? r.ingredientId), subtitle: Text('${r.quantity} ${ingName[r.ingredientId]?.unit ?? ''} per item'), trailing: IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => recipe.remove(r)))),
            OutlinedButton.icon(onPressed: _addIngredient, icon: const Icon(Icons.add), label: const Text('Add ingredient')),
          ],
          const SizedBox(height: 24),
          FilledButton(onPressed: _save, child: const Text('Save')),
        ]),
      ),
    );
  }
}
