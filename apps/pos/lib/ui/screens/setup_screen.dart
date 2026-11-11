import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../../data/models.dart';
import '../widgets/common.dart';

const businessTypes = {
  'grocery': 'Grocery / sari-sari / minimart',
  'cafe': 'Café / coffee / milk tea',
  'restaurant': 'Restaurant',
  'fast_food': 'Fast food',
  'retail': 'Retail store',
  'pharmacy': 'Pharmacy',
  'salon': 'Salon / spa / barbershop',
  'other': 'Other',
};

/// First run. Everything here works without internet; cloud is optional and
/// can be connected later from Settings without losing what is recorded now.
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
  final header = TextEditingController(text: 'Salamat po!');
  String type = 'grocery';
  bool vat = false;
  bool saving = false;

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => saving = true);
    final b = Business(name: name.text.trim(), address: address.text.trim(), tin: tin.text.trim().isEmpty ? null : tin.text.trim(), businessType: type, vatRegistered: vat, receiptHeader: header.text.trim().isEmpty ? null : header.text.trim());
    await context.read<AppState>().completeSetup(b, owner.text.trim(), pin.text);
  }

  @override
  Widget build(BuildContext context) {
    String? req(String? v) => (v == null || v.trim().isEmpty) ? 'Required' : null;
    return Scaffold(
      appBar: AppBar(title: const Text('Set up AsensoPro'), bottom: const PreferredSize(preferredSize: Size.fromHeight(20), child: Padding(padding: EdgeInsets.only(bottom: 6), child: Text('by Precodes IT Solutions', style: TextStyle(fontSize: 12))))),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Form(
            key: _form,
            child: ListView(padding: const EdgeInsets.all(24), children: [
              Center(child: Image.asset('assets/brand/logo.png', width: 140, height: 140, semanticLabel: 'AsensoPro, Sell Manage Grow')),
              const SizedBox(height: 16),
              const Text('This tablet is all you need. No printer, scanner or cash drawer is required. You can add them, more terminals, branches and cloud backup later.'),
              const SectionTitle('Business'),
              TextFormField(controller: name, decoration: const InputDecoration(labelText: 'Business name'), validator: req),
              const SizedBox(height: 12),
              TextFormField(controller: address, decoration: const InputDecoration(labelText: 'Address (printed on receipts)'), validator: req),
              const SizedBox(height: 12),
              DropdownButtonFormField(value: type, decoration: const InputDecoration(labelText: 'Type of business'), items: [for (final e in businessTypes.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => setState(() => type = v!)),
              const SizedBox(height: 12),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('VAT-registered'), subtitle: const Text('Turn on only if your BIR registration says VAT. Prices you enter include 12% VAT.'), value: vat, onChanged: (v) => setState(() => vat = v)),
              TextFormField(controller: tin, decoration: const InputDecoration(labelText: 'TIN (optional)')),
              const SizedBox(height: 12),
              TextFormField(controller: header, decoration: const InputDecoration(labelText: 'Message on receipts (optional)')),
              const SectionTitle('Owner'),
              TextFormField(controller: owner, decoration: const InputDecoration(labelText: 'Your name'), validator: req),
              const SizedBox(height: 12),
              TextFormField(controller: pin, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'PIN (4 to 6 digits)'), validator: (v) => RegExp(r'^\d{4,6}$').hasMatch(v ?? '') ? null : '4 to 6 digits'),
              TextFormField(controller: pin2, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'Repeat PIN'), validator: (v) => v == pin.text ? null : 'PINs do not match'),
              const SizedBox(height: 8),
              const Text('Your data is saved on this tablet. If the tablet is lost, broken or reset, unsynced data is lost too. Back up from Settings, or connect to AsensoPro cloud.', style: TextStyle(fontSize: 14)),
              const SizedBox(height: 24),
              FilledButton(onPressed: saving ? null : _save, child: Text(saving ? 'Saving…' : 'Start selling')),
            ]),
          ),
        ),
      ),
    );
  }
}
