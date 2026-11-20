// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

/// Dart ports of payments.ts, shift.ts, license.ts (evaluation) and sync.ts.
library;

import 'dart:math';

// Payments -----------------------------------------------------------------

// 'credit' is utang on the palista; the sale needs a customer.
const paymentMethods = ['cash', 'gcash', 'maya', 'debit_card', 'credit_card', 'bank_transfer', 'credit', 'deposit', 'other'];

/// The pay buttons in the order this kind of business is usually paid, first
/// one picked by default. Nothing is removed: every method stays available.
/// Freelancers' clients pay by transfer or e-wallet; shops and markets by cash.
List<String> paymentMethodsFor({String? industry, bool credit = false}) {
  final freelance = industry != null && industry.startsWith('freelance_');
  final stay = industry == 'hotel' || industry == 'resort';
  final order = freelance
      ? ['bank_transfer', 'gcash', 'maya', 'cash', 'credit_card', 'debit_card', 'credit']
      : stay
          ? ['cash', 'credit_card', 'debit_card', 'gcash', 'maya', 'bank_transfer', 'credit']
          : ['cash', 'gcash', 'maya', 'debit_card', 'credit_card', 'bank_transfer', 'credit'];
  return [for (final m in order) if (m != 'credit' || credit) m];
}
const referenceRequired = {'gcash', 'maya', 'bank_transfer'};

const paymentLabels = {
  'cash': 'Cash',
  'gcash': 'GCash',
  'maya': 'Maya',
  'debit_card': 'Debit card',
  'credit_card': 'Credit card',
  'bank_transfer': 'Bank transfer',
  'credit': 'Palista (utang)',
  'deposit': 'Deposit paid',
  'other': 'Other',
};

class PaymentInput {
  final String method;
  final int amount;
  final String? reference;
  final String? cardLast4;
  const PaymentInput(this.method, this.amount, {this.reference, this.cardLast4});

  Map<String, Object?> toJson() => {'method': method, 'amount': amount, if (reference != null) 'reference': reference, if (cardLast4 != null) 'cardLast4': cardLast4};
}

class AppliedPayment {
  final String method;
  final int amount, tendered;
  final String? reference, cardLast4;
  const AppliedPayment(this.method, this.amount, this.tendered, this.reference, this.cardLast4);
}

class PaymentResult {
  final List<AppliedPayment> applied;
  final int paid, change, balance;
  const PaymentResult(this.applied, this.paid, this.change, this.balance);
}

PaymentResult applyPayments(int due, List<PaymentInput> payments) {
  if (payments.isEmpty && due > 0) throw ArgumentError('at least one payment is required');
  var remaining = due;
  var change = 0;
  final applied = <AppliedPayment>[];
  for (final p in payments) {
    if (!paymentMethods.contains(p.method)) throw ArgumentError('unknown payment method ${p.method}');
    if (p.amount <= 0) throw ArgumentError('payment amount must be positive');
    if (referenceRequired.contains(p.method) && (p.reference?.trim().isEmpty ?? true)) throw ArgumentError('${paymentLabels[p.method]} payment needs a reference number');
    if (p.cardLast4 != null && !RegExp(r'^\d{4}$').hasMatch(p.cardLast4!)) throw ArgumentError('store only the last 4 card digits');
    if (p.method != 'cash' && p.amount > remaining) throw ArgumentError('${paymentLabels[p.method]} payment is more than the balance');
    final take = min(p.amount, remaining);
    if (p.method == 'cash') change += p.amount - take;
    remaining -= take;
    applied.add(AppliedPayment(p.method, take, p.amount, p.reference?.trim(), p.cardLast4));
  }
  if (remaining > 0) throw ArgumentError('payment short by $remaining centavos');
  return PaymentResult(applied, due - remaining, change, remaining);
}

// Shifts -------------------------------------------------------------------

const _direction = {'opening': 1, 'cash_in': 1, 'cash_sale': 1, 'cash_out': -1, 'cash_refund': -1, 'payout': -1};

class ShiftSummary {
  final int opening, cashIn, cashOut, cashSales, cashRefunds, expected;
  final int? actual, discrepancy;
  const ShiftSummary(this.opening, this.cashIn, this.cashOut, this.cashSales, this.cashRefunds, this.expected, this.actual, this.discrepancy);
}

ShiftSummary summarizeShift(List<({String type, int amount})> movements, [int? actualCount]) {
  int total(String t) => movements.where((m) => m.type == t).fold(0, (a, m) => a + m.amount);
  final expected = movements.fold<int>(0, (a, m) => a + _direction[m.type]! * m.amount);
  return ShiftSummary(total('opening'), total('cash_in'), total('cash_out') + total('payout'), total('cash_sale'), total('cash_refund'), expected, actualCount, actualCount == null ? null : actualCount - expected);
}

// License evaluation -------------------------------------------------------

enum LicenseMode { full, grace, restricted }

class LicenseEvaluation {
  final LicenseMode mode;
  final List<String> reasons;
  const LicenseEvaluation(this.mode, this.reasons);
}

/// Same rules as evaluateLicense in packages/core/src/license.ts.
/// [payload] is the decoded, signature-verified token body.
LicenseEvaluation evaluateLicense(Map<String, dynamic> payload, DateTime now, DateTime lastServerContact) {
  const day = Duration(days: 1);
  final reasons = <String>[];
  var mode = LicenseMode.full;
  void worsen(LicenseMode m, String why) {
    reasons.add(why);
    if (m == LicenseMode.restricted || (m == LicenseMode.grace && mode == LicenseMode.full)) mode = m;
  }

  final status = payload['status'] as String;
  if (status == 'suspended' || status == 'cancelled' || status == 'unused') worsen(LicenseMode.restricted, 'license is $status');
  final expires = DateTime.parse(payload['expiresAt'] as String);
  final renewal = day * (payload['renewalGraceDays'] as int);
  if (now.isAfter(expires.add(renewal))) {
    worsen(LicenseMode.restricted, 'subscription expired and renewal grace period ended');
  } else if (now.isAfter(expires) || status == 'expired') {
    worsen(LicenseMode.grace, 'subscription expired; renewal grace period active');
  }
  final offlineGrace = day * (payload['offlineGraceDays'] as int);
  final offlineFor = now.difference(lastServerContact);
  if (offlineFor > offlineGrace) {
    worsen(LicenseMode.restricted, 'device has not reached the server for over ${payload['offlineGraceDays']} days');
  } else if (offlineFor > offlineGrace ~/ 2) {
    worsen(LicenseMode.grace, 'connect to the internet to renew this device\'s authorization');
  }
  return LicenseEvaluation(mode, reasons);
}

// Sync ---------------------------------------------------------------------

const maxAutomaticAttempts = 12;

Duration nextRetryDelay(int attempts, [Random? rng]) {
  final r = (rng ?? Random()).nextDouble();
  const base = 5000;
  const cap = 30 * 60000;
  final ceiling = min(cap, base * pow(2, max(0, attempts)).toInt());
  return Duration(milliseconds: (ceiling * (0.5 + r * 0.5)).round());
}

/// Local pending op may be deleted only after one of these server results.
bool safeToClearLocal(String result) => result == 'applied' || result == 'duplicate' || result == 'conflict';

String formatDocNumber(String prefix, String terminalCode, int seq) => '$prefix-$terminalCode-${seq.toString().padLeft(8, '0')}';
