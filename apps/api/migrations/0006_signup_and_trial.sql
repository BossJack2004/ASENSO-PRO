-- Sign-up questions and a hard 14-day trial.
ALTER TABLE businesses ADD COLUMN website TEXT;
-- The trial ends on day 14 with no renewal grace. Selling needs a license key after that.
UPDATE subscription_plans SET renewal_grace_days = 0 WHERE code = 'trial';
