/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { code128B } from "@precodes/core";

/** Code 128 barcode as SVG, for counter scanners that cannot read QR. */
export function Barcode({ text, height = 64, className }: { text: string; height?: number; className?: string }) {
  const widths = code128B(text);
  const quiet = 10;
  const total = widths.reduce((a, b) => a + b, 0) + quiet * 2;
  let x = quiet;
  const bars: { x: number; w: number }[] = [];
  widths.forEach((w, i) => { if (i % 2 === 0) bars.push({ x, w }); x += w; });
  return (
    <svg viewBox={`0 0 ${total} ${height}`} preserveAspectRatio="none" className={className} shapeRendering="crispEdges" role="img" aria-label={`Barcode ${text}`}>
      <rect width={total} height={height} fill="#fff" />
      {bars.map((b, i) => <rect key={i} x={b.x} width={b.w} height={height} fill="#000" />)}
    </svg>
  );
}
