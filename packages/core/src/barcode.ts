/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Code 128 (set B) barcode, for the 1D scanners many counters already have.
 * Returns the bar and space widths so any renderer (SVG, canvas, PDF) can
 * draw it. QR codes are drawn elsewhere; this is for scanners that cannot
 * read QR.
 */
const PATTERNS = "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232".split(" ");
const STOP = "2331112";

/** Widths of alternating bars and spaces, starting with a bar. Text must be printable ASCII. */
export function code128B(text: string): number[] {
  const values = [...text].map((ch) => {
    const v = ch.charCodeAt(0) - 32;
    if (v < 0 || v > 94) throw new Error("Code 128 B takes printable ASCII only");
    return v;
  });
  let sum = 104;
  values.forEach((v, i) => (sum += v * (i + 1)));
  const codes = [104, ...values, sum % 103];
  return [...codes.map((c) => PATTERNS[c]).join(""), ...STOP].map(Number);
}
