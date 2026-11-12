/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { EXTERNAL_ORDER_STATUSES, type ExternalOrderStatus } from "@precodes/core";
import { hmacHex, timingSafeEqual } from "../crypto.js";
import { ConnectorNotActivatedError, type Connector, type NormalizedEvent } from "./types.js";

/**
 * Mock connector. Used for development, demos and automated tests.
 * Orders it produces are stored with environment = 'mock' and are excluded
 * from production reports, so a simulated order is never shown as real.
 *
 * Signature: header x-precodes-signature = hex HMAC-SHA256 of the raw body.
 */
export const mockConnector: Connector = {
  platform: "mock",
  productionReady: false,
  async verifyWebhook(headers, rawBody, secret) {
    const sig = headers.get("x-precodes-signature");
    if (!sig || !secret) return false;
    return timingSafeEqual(sig, await hmacHex(secret, rawBody));
  },
  parseWebhook(rawBody) {
    const e = JSON.parse(rawBody) as NormalizedEvent;
    if (!e.eventId || !e.externalStoreId || !e.externalOrderId || !e.kind) throw new Error("mock event is missing eventId, kind, externalStoreId or externalOrderId");
    if (e.status && !EXTERNAL_ORDER_STATUSES.includes(e.status)) throw new Error(`unknown status ${e.status}`);
    if (e.kind === "order_created" && !e.order) throw new Error("order_created event needs an order");
    return e;
  },
  toPlatformStatus: (s) => s,
  async pushStatus() {
    // Mock platform accepts every update.
  },
  async pushAvailability() {},
};

/**
 * GrabFood connector.
 *
 * Status mapping, webhook verification and payload parsing must follow the
 * GrabFood Partner API documentation issued to the merchant. Precodes does not
 * have that contract yet, so every platform call raises
 * ConnectorNotActivatedError and production mode is refused. The order inbox,
 * stock rules and reports already work through the shared interface, using
 * the mock connector, so activation means filling in this file only.
 *
 * Activation checklist: docs/integrations/grabfood.md
 */
export const grabfoodConnector: Connector = {
  platform: "grabfood",
  productionReady: false,
  async verifyWebhook() {
    throw new ConnectorNotActivatedError("GrabFood", "webhook verification");
  },
  parseWebhook() {
    throw new ConnectorNotActivatedError("GrabFood", "webhook parsing");
  },
  toPlatformStatus(status: ExternalOrderStatus) {
    // Fill from the official order-state table. Left undefined on purpose so
    // nothing is sent with a guessed value.
    void status;
    return undefined;
  },
  async pushStatus() {
    throw new ConnectorNotActivatedError("GrabFood", "order status update");
  },
  async pushAvailability() {
    throw new ConnectorNotActivatedError("GrabFood", "menu availability update");
  },
};

/**
 * foodpanda connector. Same situation as GrabFood: the endpoints, auth flow
 * and status values differ between the two platforms, and neither is assumed.
 *
 * Activation checklist: docs/integrations/foodpanda.md
 */
export const foodpandaConnector: Connector = {
  platform: "foodpanda",
  productionReady: false,
  async verifyWebhook() {
    throw new ConnectorNotActivatedError("foodpanda", "webhook verification");
  },
  parseWebhook() {
    throw new ConnectorNotActivatedError("foodpanda", "webhook parsing");
  },
  toPlatformStatus(status: ExternalOrderStatus) {
    void status;
    return undefined;
  },
  async pushStatus() {
    throw new ConnectorNotActivatedError("foodpanda", "order status update");
  },
  async pushAvailability() {
    throw new ConnectorNotActivatedError("foodpanda", "menu availability update");
  },
};

/** In mock environment both platforms use the mock connector. */
export function connectorFor(platform: string, environment: string): Connector {
  if (environment === "mock") return mockConnector;
  if (platform === "grabfood") return grabfoodConnector;
  if (platform === "foodpanda") return foodpandaConnector;
  throw new Error(`unknown platform ${platform}`);
}
