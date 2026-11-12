// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

/// Asenso Codes, the same rules as packages/core/src/codes.ts.
/// A code looks like AP-JO-000123-K7F2Q9XM. See that file for the layout.
library;

const codeKinds = {
  'JO': 'job_order',
  'DP': 'deposit',
  'MB': 'membership',
  'QT': 'quotation',
  'BK': 'booking',
};

class ParsedCode {
  final String code, prefix, kind, number;
  const ParsedCode(this.code, this.prefix, this.kind, this.number);
}

final _re = RegExp(r'AP-?([A-Z]{2})-?(\d{6})-?([2-9A-HJ-NP-Z]{8})$');

/// Reads a scanned or typed code, or a tracking link ending in one. Null for
/// anything else, so the Sell screen can treat it as a product barcode.
ParsedCode? parseCode(String text) {
  final m = _re.firstMatch(text.trim().toUpperCase().replaceAll(RegExp(r'\s+'), ''));
  if (m == null) return null;
  final prefix = m.group(1)!;
  final kind = codeKinds[prefix];
  if (kind == null) return null;
  return ParsedCode('AP-$prefix-${m.group(2)}-${m.group(3)}', prefix, kind, '$prefix-${m.group(2)}');
}
