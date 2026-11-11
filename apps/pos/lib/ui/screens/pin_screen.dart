import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app_state.dart';
import '../widgets/common.dart';

/// Staff sign in with their PIN. Works offline: PIN hashes are stored on the device.
class PinScreen extends StatelessWidget {
  const PinScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    return Scaffold(
      body: Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(app.business?.name ?? '', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text('Enter your PIN'),
          const SizedBox(height: 24),
          PinPad(onSubmit: app.signIn),
        ]),
      ),
    );
  }
}
