/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Suki points: 1 point for every full `pesosPerPoint` pesos a named customer
 * pays. 0 turns earning off. Points are whole numbers and never negative per sale.
 */
export function loyaltyPointsEarned(totalCentavos: number, pesosPerPoint: number | null | undefined): number {
  if (!pesosPerPoint || pesosPerPoint <= 0 || totalCentavos <= 0) return 0;
  return Math.floor(totalCentavos / (pesosPerPoint * 100));
}
