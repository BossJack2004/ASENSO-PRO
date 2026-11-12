/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import type { ExternalOrderStatus } from "@precodes/core";

export type Platform = "grabfood" | "foodpanda";
export type Environment = "mock" | "sandbox" | "production";

export interface NormalizedOrderItem {
  externalProductId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  modifiers: { externalModifierId: string; name: string; price: number }[];
}

export interface NormalizedOrder {
  externalOrderId: string;
  shortCode?: string;
  customerName?: string;
  customerPhone?: string;
  specialInstructions?: string;
  items: NormalizedOrderItem[];
  grossValue: number;
  platformDiscount: number;
  merchantDiscount: number;
  customerPaid: number;
  commission?: number;
  platformCharges?: number;
  estimatedSettlement?: number;
  placedAt: string;
}

export interface NormalizedEvent {
  /** Unique per platform. Used to drop redelivered webhooks. */
  eventId: string;
  kind: "order_created" | "order_status" | "settlement";
  externalStoreId: string;
  externalOrderId: string;
  status?: ExternalOrderStatus;
  order?: NormalizedOrder;
  actualSettlement?: number;
  occurredAt: string;
}

export interface OutboundContext {
  environment: Environment;
  credentials: Record<string, string>;
  externalStoreId: string;
}

/**
 * Each delivery platform gets its own connector. The core POS talks only to
 * this interface, so adding or activating a platform does not change the
 * order inbox, inventory, or reports.
 */
export interface Connector {
  platform: Platform | "mock";
  /**
   * True once the connector implements the platform's current official API
   * contract and has passed sandbox tests. Production mode is refused until then.
   */
  productionReady: boolean;
  verifyWebhook(headers: Headers, rawBody: string, secret: string | undefined): Promise<boolean>;
  parseWebhook(rawBody: string): NormalizedEvent;
  /** Platform status value for an internal status, or undefined if the platform has no equivalent. */
  toPlatformStatus(status: ExternalOrderStatus): string | undefined;
  pushStatus(ctx: OutboundContext, externalOrderId: string, status: ExternalOrderStatus, reason?: string): Promise<void>;
  pushAvailability(ctx: OutboundContext, items: { externalProductId: string; available: boolean }[]): Promise<void>;
}

export class ConnectorNotActivatedError extends Error {
  readonly retryable = false;
  constructor(platform: string, operation: string) {
    super(
      `${platform} ${operation} is not available: the connector needs the official ${platform} API contract, merchant credentials and sandbox approval before it can call the platform`,
    );
  }
}
