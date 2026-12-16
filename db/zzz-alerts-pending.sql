-- Pending preference changes for already-confirmed alert subscriptions.
-- Idempotent and intentionally sorts after zz-security-lockdown.sql.
-- Unauthenticated subscribe requests store proposed preferences and their
-- confirmation token here so an existing confirmed subscription stays active
-- and unchanged until the owner confirms the new link.

ALTER TABLE alert_subscriptions
  ADD COLUMN IF NOT EXISTS pending_platforms TEXT[],
  ADD COLUMN IF NOT EXISTS pending_lead_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS pending_confirm_token TEXT,
  ADD COLUMN IF NOT EXISTS pending_created_at TIMESTAMPTZ;

-- Email lookups already use the UNIQUE (channel, destination) constraint.
CREATE INDEX IF NOT EXISTS alert_subscriptions_pending_confirm_token_idx
  ON alert_subscriptions (pending_confirm_token)
  WHERE pending_confirm_token IS NOT NULL;
