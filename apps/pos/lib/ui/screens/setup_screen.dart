// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../core/industries.dart';
import '../../data/models.dart';
import '../theme.dart';
import '../widgets/brand.dart';

/// First run. Everything here works without internet; cloud is optional and
/// can be connected later from Settings without losing what is recorded now.
/// Navy header with the logo, then three short cards: business, kind of
/// business, owner.
class SetupScreen extends StatefulWidget {
  const SetupScreen({super.key});
  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  final _form = GlobalKey<FormState>();
  final name = TextEditingController();
  final address = TextEditingController();
  final tin = TextEditingController();
  final owner = TextEditingController();
  final pin = TextEditingController();
  final pin2 = TextEditingController();
  final custom = TextEditingController();
  final header = TextEditingController(text: 'Salamat po!');
  final cashier = TextEditingController();
  final cashierPin = TextEditingController();
  String? industry;
  bool vat = false;
  bool starters = true;
  bool saving = false;

  Future<void> _pickIndustry() async {
    final picked = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (c) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.85,
        maxChildSize: 0.95,
        builder: (_, scroll) => ListView(controller: scroll, padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
          const Text('What kind of business is it?', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: brandNavy)),
          const SizedBox(height: 4),
          const Text('This picks the screens you start with. You can change features later.', style: TextStyle(color: slate)),
          for (final g in industryGroups) ...[
            Padding(padding: const EdgeInsets.fromLTRB(4, 18, 0, 6), child: Text(g, style: const TextStyle(fontWeight: FontWeight.w700, color: muted))),
            for (final i in industries.where((i) => i.group == g))
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Material(
                  color: industry == i.id ? softNavy : Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: industry == i.id ? brandNavy : brandLine)),
                  child: ListTile(
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    title: Text(i.label, style: const TextStyle(fontWeight: FontWeight.w600, color: brandNavy)),
                    subtitle: Text(i.note),
                    trailing: industry == i.id ? const Icon(Icons.check_circle, color: brandOrange) : null,
                    onTap: () => Navigator.pop(c, i.id),
                  ),
                ),
              ),
          ],
        ]),
      ),
    );
    if (picked != null) setState(() => industry = picked);
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final ind = industryById(industry);
    if (ind == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Choose the kind of business')));
      return;
    }
    setState(() => saving = true);
    final b = Business(
      name: name.text.trim(),
      address: address.text.trim(),
      tin: tin.text.trim().isEmpty ? null : tin.text.trim(),
      businessType: ind.base,
      industry: ind.id,
      industryLabel: ind.id == 'custom' ? custom.text.trim() : null,
      modules: ind.modules,
      vatRegistered: vat,
      receiptHeader: header.text.trim().isEmpty ? null : header.text.trim(),
    );
    await context.read<AppState>().completeSetup(
      b,
      owner.text.trim(),
      pin.text,
      cashierName: cashier.text.trim().isEmpty ? null : cashier.text.trim(),
      cashierPin: cashier.text.trim().isEmpty ? null : cashierPin.text,
      starterItems: starters,
    );
  }

  @override
  Widget build(BuildContext context) {
    String? req(String? v) => (v == null || v.trim().isEmpty) ? 'Required' : null;
    final ind = industryById(industry);
    Widget card(String title, List<Widget> children) => Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: Panel(
            padding: const EdgeInsets.all(18),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: brandNavy)),
              const SizedBox(height: 12),
              ...children,
            ]),
          ),
        );
    return Scaffold(
      body: Form(
        key: _form,
        child: CustomScrollView(slivers: [
          SliverToBoxAdapter(
            child: Container(
              color: brandNavy,
              padding: EdgeInsets.fromLTRB(24, MediaQuery.paddingOf(context).top + 24, 24, 28),
              child: Column(children: [
                Image.asset('assets/brand/logo.png', width: 110, height: 110, semanticLabel: 'AsensoPro, Sell Manage Grow'),
                const SizedBox(height: 14),
                const Text('Set up your business', style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w800, letterSpacing: -0.4)),
                const SizedBox(height: 6),
                const Text('This tablet is all you need. Printer, scanner, more counters and cloud backup can come later.', textAlign: TextAlign.center, style: TextStyle(color: Color(0xB3FFFFFF))),
              ]),
            ),
          ),
          SliverToBoxAdapter(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 600),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    card('Business', [
                      TextFormField(controller: name, decoration: const InputDecoration(labelText: 'Business name'), validator: req),
                      const SizedBox(height: 12),
                      TextFormField(controller: address, decoration: const InputDecoration(labelText: 'Address (printed on receipts)'), validator: req),
                      const SizedBox(height: 4),
                      SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('VAT-registered'), subtitle: const Text('Only if your BIR registration says VAT. Prices you enter include 12% VAT.'), value: vat, onChanged: (v) => setState(() => vat = v)),
                      if (vat) ...[TextFormField(controller: tin, decoration: const InputDecoration(labelText: 'TIN')), const SizedBox(height: 12)],
                      TextFormField(controller: header, decoration: const InputDecoration(labelText: 'Message on receipts (optional)')),
                    ]),
                    card('Kind of business', [
                      InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: _pickIndustry,
                        child: Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: ind == null ? brandLine : brandNavy)),
                          child: Row(children: [
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(ind?.label ?? 'Choose one', style: TextStyle(fontWeight: FontWeight.w700, color: ind == null ? muted : brandNavy)),
                                if (ind != null) Text(ind.note, style: const TextStyle(color: slate, fontSize: 13)),
                              ]),
                            ),
                            const Icon(Icons.expand_more, color: brandNavy),
                          ]),
                        ),
                      ),
                      if (industry == 'custom') ...[
                        const SizedBox(height: 12),
                        TextFormField(controller: custom, decoration: const InputDecoration(labelText: 'What kind of business?', hintText: 'Ukay-ukay, rice dealer, gym…'), validator: (v) => industry == 'custom' && (v ?? '').trim().length < 2 ? 'Type the kind of business' : null),
                      ],
                    ]),
                    card('Owner', [
                      TextFormField(controller: owner, decoration: const InputDecoration(labelText: 'Your name'), validator: req),
                      const SizedBox(height: 12),
                      Row(children: [
                        Expanded(child: TextFormField(controller: pin, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'PIN (4 to 6 digits)'), validator: (v) => RegExp(r'^\d{4,6}$').hasMatch(v ?? '') ? null : '4 to 6 digits')),
                        const SizedBox(width: 12),
                        Expanded(child: TextFormField(controller: pin2, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'Repeat PIN'), validator: (v) => v == pin.text ? null : 'PINs do not match')),
                      ]),
                    ]),
                    card('First cashier (optional)', [
                      const Text('Add one now so you can hand over the tablet. You can add more staff later in Settings.', style: TextStyle(fontSize: 13, color: slate)),
                      const SizedBox(height: 8),
                      Row(children: [
                        Expanded(child: TextFormField(controller: cashier, decoration: const InputDecoration(labelText: 'Cashier name'))),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextFormField(
                            controller: cashierPin,
                            obscureText: true,
                            keyboardType: TextInputType.number,
                            maxLength: 6,
                            decoration: const InputDecoration(labelText: 'Cashier PIN'),
                            validator: (v) {
                              if (cashier.text.trim().isEmpty) return null;
                              if (!RegExp(r'^\d{4,6}$').hasMatch(v ?? '')) return '4 to 6 digits';
                              if (v == pin.text) return 'Use a different PIN from the owner';
                              return null;
                            },
                          ),
                        ),
                      ]),
                    ]),
                    card('Products', [
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(isFreelanceIndustry(industry) ? 'Start with sample services and rates' : 'Start with sample items and prices'),
                        subtitle: Text(ind == null ? 'Typical items for your kind of business. Edit or delete them any time.' : 'Typical items for ${ind.label.toLowerCase()}. Edit or delete them any time.'),
                        value: starters,
                        onChanged: (v) => setState(() => starters = v),
                      ),
                    ]),
                    const Text('Your data is saved on this tablet. If the tablet is lost, broken or reset, unsynced data is lost too. Back up from Settings, or connect to AsensoPro cloud.', style: TextStyle(fontSize: 13, color: slate)),
                    const SizedBox(height: 20),
                    SizedBox(height: 58, child: FilledButton(onPressed: saving ? null : _save, child: Text(saving ? 'Saving…' : (isFreelanceIndustry(industry) ? 'Open workspace' : 'Start selling'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)))),
                    const SizedBox(height: 16),
                    const Center(child: Text('AsensoPro by Precodes IT Solutions', style: TextStyle(fontSize: 12, color: muted))),
                  ]),
                ),
              ),
            ),
          ),
        ]),
      ),
    );
  }
}
