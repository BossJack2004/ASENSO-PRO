// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

/// Dart port of apps/web/lib/csv.ts. Reads Excel/Sheets CSV exports for
/// product import: quoted fields, commas and line breaks inside quotes,
/// CRLF, UTF-8 BOM, peso signs and thousands separators.
library;

List<List<String>> parseCsv(String text) {
  final rows = <List<String>>[];
  var row = <String>[];
  final field = StringBuffer();
  var quoted = false;
  final s = text.startsWith('﻿') ? text.substring(1) : text;
  for (var i = 0; i < s.length; i++) {
    final c = s[i];
    if (quoted) {
      if (c == '"' && i + 1 < s.length && s[i + 1] == '"') {
        field.write('"');
        i++;
      } else if (c == '"') {
        quoted = false;
      } else {
        field.write(c);
      }
    } else if (c == '"') {
      quoted = true;
    } else if (c == ',') {
      row.add(field.toString());
      field.clear();
    } else if (c == '\n' || c == '\r') {
      if (c == '\r' && i + 1 < s.length && s[i + 1] == '\n') i++;
      row.add(field.toString());
      field.clear();
      if (row.any((x) => x.trim().isNotEmpty)) rows.add(row);
      row = <String>[];
    } else {
      field.write(c);
    }
  }
  row.add(field.toString());
  if (row.any((x) => x.trim().isNotEmpty)) rows.add(row);
  return rows;
}

/// A ready-to-fill spreadsheet: the column names the importer reads, and two
/// example rows to copy. Opens in Excel or Google Sheets; save it as CSV.
String productCsvTemplate({String unit = 'pc'}) => [
      'Name,Category,Unit,Price,Cost,Stock,Low stock,Barcode,SKU',
      'Sample item (replace me),General,$unit,50.00,35.00,20,5,,ITEM-001',
      'Another item,General,$unit,120.00,90.00,10,2,4800016644801,ITEM-002',
    ].join('\r\n');

const _aliases = <String, List<String>>{
  'name': ['name', 'product', 'product name', 'item', 'item name', 'description', 'pangalan'],
  'sku': ['sku', 'code', 'item code', 'product code'],
  'barcode': ['barcode', 'upc', 'ean'],
  'category': ['category', 'kategorya', 'group'],
  'selling_price': ['price', 'selling price', 'srp', 'retail price', 'presyo'],
  'cost_price': ['cost', 'cost price', 'puhunan', 'unit cost'],
  'unit': ['unit', 'uom'],
  'min_stock': ['min stock', 'minimum', 'reorder level', 'low stock'],
  'opening_stock': ['stock', 'qty', 'quantity', 'on hand', 'opening stock', 'beginning', 'bilang'],
};

int? _pesos(String v) {
  final n = double.tryParse(v.replaceAll(RegExp(r'[₱,\s]'), ''));
  return n == null ? null : (n * 100).round();
}

double? _num(String v) => double.tryParse(v.replaceAll(RegExp(r'[,\s]'), ''));

({List<Map<String, Object?>> rows, Map<String, String> columns, List<String> unknown}) csvToRows(String text) {
  final all = parseCsv(text);
  if (all.isEmpty) return (rows: const [], columns: const {}, unknown: const []);
  final header = all.first;
  final map = <int, String>{};
  final columns = <String, String>{};
  final unknown = <String>[];
  for (var i = 0; i < header.length; i++) {
    final key = header[i].trim().toLowerCase();
    final field = _aliases.entries.where((e) => e.value.contains(key)).map((e) => e.key).firstOrNull;
    if (field != null && !map.values.contains(field)) {
      map[i] = field;
      columns[field] = header[i].trim();
    } else if (key.isNotEmpty) {
      unknown.add(header[i].trim());
    }
  }
  final rows = <Map<String, Object?>>[];
  for (final cells in all.skip(1)) {
    final r = <String, Object?>{};
    for (var i = 0; i < cells.length; i++) {
      final f = map[i];
      final v = cells[i].trim();
      if (f == null || v.isEmpty) continue;
      r[f] = switch (f) {
        'selling_price' || 'cost_price' => _pesos(v),
        'min_stock' || 'opening_stock' => _num(v),
        _ => v,
      };
    }
    rows.add(r);
  }
  return (rows: rows, columns: columns, unknown: unknown);
}
