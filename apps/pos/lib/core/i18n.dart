// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

// Filipino for the screens a cashier uses all day: selling, paying, receipts,
// shifts and sales history. Owners' screens stay in English. Words people at
// the counter already say in English (Cash, GCash, PWD, Shift, Stock) stay.

/// 'en' or 'fil'. Set by AppState from the device setting.
String appLanguage = 'en';

String tr(String en) => appLanguage == 'fil' ? (filipino[en] ?? en) : en;

const filipino = <String, String>{
  // Tabs
  'Sell': 'Benta',
  'Sales': 'Mga benta',
  'Products': 'Paninda',
  'Reports': 'Ulat',
  'My work': 'Trabaho ko',
  'Tables': 'Mga mesa',
  'Orders': 'Mga order',
  'Menu orders': 'Order sa menu',
  'Bookings': 'Mga booking',
  'Job orders': 'Mga job order',
  'Deposits': 'Mga deposito',
  'Members': 'Mga miyembro',
  'Rooms': 'Mga kwarto',
  'Expiry': 'Mag-e-expire',
  // Selling
  'Search or scan a barcode': 'Hanapin o i-scan ang barcode',
  'Clear search': 'Burahin ang hinahanap',
  'Clear order': 'Burahin ang order',
  'View cart': 'Tingnan ang order',
  'Items': 'Mga item',
  'Hold': 'I-hold',
  'Held': 'Naka-hold',
  'Still to pay': 'Kulang pa',
  'Sale saved': 'Na-save ang benta',
  'No change': 'Walang sukli',
  'Order cleared': 'Nabura ang order',
  'Undo': 'Ibalik',
  'Back to order': 'Bumalik sa order',
  'Tap a product to start the next sale.': 'Pindutin ang item para sa susunod na benta.',
  'Held orders': 'Mga naka-hold',
  'No held orders': 'Walang naka-hold na order',
  'Remove': 'Alisin',
  'Apply': 'Gamitin',
  'Total': 'Kabuuan',
  'Senior': 'Senior',
  'Senior Citizen / PWD': 'Senior Citizen / PWD',
  'Name on ID': 'Pangalan sa ID',
  'ID number': 'Numero ng ID',
  'Sharing the order with (people, including them)': 'Ilan ang kasalo (kasama sila)',
  'For a shared order, the discount applies to their share only.': 'Sa salu-salo, sa bahagi lang nila ang discount.',
  'Prescription reference': 'Numero ng reseta',
  // Paying
  'Payment': 'Bayad',
  'Payments': 'Mga bayad',
  'Exact': 'Sakto',
  'Change': 'Sukli',
  'Continue': 'Tuloy',
  'Last 4 digits (optional)': 'Huling 4 na numero (kung meron)',
  'Pay back by': 'Babayaran sa',
  // Receipt
  'New sale': 'Bagong benta',
  'Print': 'I-print',
  'Share / save PDF': 'I-share / i-save ang PDF',
  'Reprint / share': 'I-print ulit / i-share',
  // Shift
  'Open shift': 'Buksan ang shift',
  'Open your shift': 'Buksan ang shift mo',
  'Close shift': 'Isara ang shift',
  'Shift closed': 'Sarado na ang shift',
  'Cash in': 'Dagdag na pera',
  'Cash out': 'Kinuhang pera',
  'Count drawer and close shift': 'Bilangin ang kaha at isara',
  'Count the cash in the drawer and enter the total.': 'Bilangin ang pera sa kaha at ilagay ang kabuuan.',
  'Expected in drawer': 'Dapat nasa kaha',
  'Reason': 'Dahilan',
  'Reason (e.g. change fund, ice delivery)': 'Dahilan (hal. panukli, bayad sa yelo)',
  'Note (optional)': 'Tala (kung meron)',
  // Sales history
  'Refund': 'Refund',
  'Refunds': 'Mga refund',
  'Void': 'I-void',
  'Void sale': 'I-void ang benta',
  'Return items to stock': 'Ibalik sa stock',
  // Common
  'Save': 'I-save',
  'Cancel': 'Huwag na',
  'OK': 'OK',
};
