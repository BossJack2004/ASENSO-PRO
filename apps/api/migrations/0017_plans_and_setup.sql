-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- New plans (Libre, Tindahan, Negosyo, Asenso, Pro; Custom is quoted by Precodes),
-- add-ons on licenses, setup answers from sign-up, and owner feature switches.
INSERT OR IGNORE INTO subscription_plans (id, code, name, billing_period, price, max_branches, max_terminals, max_users, trial_days, created_at) VALUES
  ('plan_libre', 'libre', 'Libre', 'monthly', 0, 1, 1, 1, 0, '2026-11-12T00:00:00.000Z'),
  ('plan_tindahan', 'tindahan', 'Tindahan', 'monthly', 19900, 1, 2, 3, 0, '2026-11-12T00:00:00.000Z'),
  ('plan_tindahan_yearly', 'tindahan_yearly', 'Tindahan (yearly)', 'yearly', 199000, 1, 2, 3, 0, '2026-11-12T00:00:00.000Z'),
  ('plan_negosyo', 'negosyo', 'Negosyo', 'monthly', 49900, 1, 3, 10, 0, '2026-11-12T00:00:00.000Z'),
  ('plan_negosyo_yearly', 'negosyo_yearly', 'Negosyo (yearly)', 'yearly', 499000, 1, 3, 10, 0, '2026-11-12T00:00:00.000Z'),
  ('plan_asenso', 'asenso', 'Asenso', 'monthly', 99900, 3, 10, 30, 0, '2026-11-12T00:00:00.000Z'),
  ('plan_asenso_yearly', 'asenso_yearly', 'Asenso (yearly)', 'yearly', 999000, 3, 10, 30, 0, '2026-11-12T00:00:00.000Z'),
  ('plan_pro', 'pro', 'Pro', 'monthly', 199900, 10, 30, 100000, 0, '2026-11-12T00:00:00.000Z'),
  ('plan_pro_yearly', 'pro_yearly', 'Pro (yearly)', 'yearly', 1999000, 10, 30, 100000, 0, '2026-11-12T00:00:00.000Z');

-- The free trial unlocks everything, with Pro limits.
UPDATE subscription_plans SET max_branches = 10, max_terminals = 30, max_users = 100000 WHERE code = 'trial';
-- Older plans stay valid for businesses already on them but are no longer sold.
UPDATE subscription_plans SET active = 0 WHERE code IN ('starter','growth','business_yearly');

ALTER TABLE license_keys ADD COLUMN addons TEXT;
ALTER TABLE payments ADD COLUMN details TEXT;
ALTER TABLE businesses ADD COLUMN setup_answers TEXT;
-- Business tools the owner switched off (on by default when the plan includes them).
ALTER TABLE businesses ADD COLUMN hidden_tools TEXT;
-- A cheaper plan chosen mid-period; it starts when the current period ends.
ALTER TABLE businesses ADD COLUMN pending_plan TEXT;
