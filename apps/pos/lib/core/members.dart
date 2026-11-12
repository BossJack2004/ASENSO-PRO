// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

/// Membership status, the same rules as packages/core/src/members.ts, so the
/// front desk can check members in from the saved pass list during a brownout.
library;

String manilaDay([DateTime? at]) => (at ?? DateTime.now()).toUtc().add(const Duration(hours: 8)).toIso8601String().substring(0, 10);

({String state, int daysLeft, bool canCheckIn, String label}) membershipState(Map<String, dynamic> m, String today) {
  if (m['status'] == 'cancelled') return (state: 'cancelled', daysLeft: 0, canCheckIn: false, label: 'Cancelled');
  final start = m['starts_on'] as String?, end = m['ends_on'] as String?;
  if (m['status'] == 'pending_payment' || start == null || end == null) return (state: 'pending_payment', daysLeft: 0, canCheckIn: false, label: 'Not paid yet');
  if (today.compareTo(start) < 0) return (state: 'not_started', daysLeft: 0, canCheckIn: false, label: 'Starts $start');
  final daysLeft = DateTime.parse('${end}T00:00:00Z').difference(DateTime.parse('${today}T00:00:00Z')).inDays + 1;
  if (daysLeft <= 0) return (state: 'expired', daysLeft: 0, canCheckIn: false, label: 'Expired $end');
  final visits = m['visits_left'] as num?;
  if (visits != null && visits <= 0) return (state: 'used_up', daysLeft: daysLeft, canCheckIn: false, label: 'No visits left');
  return (state: 'active', daysLeft: daysLeft, canCheckIn: true, label: daysLeft == 1 ? 'Last day today' : 'Active, $daysLeft days left');
}
