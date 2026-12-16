-- Alert delivery observability and subscription lifecycle controls.
-- Idempotent and intentionally sorts after zz-security-lockdown.sql and
-- zzz-alerts-pending.sql.

CREATE TABLE IF NOT EXISTS delivery_events (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT,
  channel TEXT NOT NULL,
  subscription_id BIGINT,
  contest_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  error TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS delivery_events_user_id_idx
  ON delivery_events (user_id);
CREATE INDEX IF NOT EXISTS delivery_events_attempted_at_idx
  ON delivery_events (attempted_at DESC);

CREATE TABLE IF NOT EXISTS cron_heartbeats (
  key TEXT PRIMARY KEY,
  last_run_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE alert_subscriptions
  ADD COLUMN IF NOT EXISTS paused_until TIMESTAMPTZ;
ALTER TABLE push_subscriptions
  ADD COLUMN IF NOT EXISTS paused_until TIMESTAMPTZ;

-- New tables follow the same hosted-Postgres lockdown as zz-security-lockdown:
-- RLS without permissive policies, and revoke privileges from API roles when
-- those roles exist.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['delivery_events', 'cron_heartbeats'];
BEGIN
  FOREACH app_table IN ARRAY app_tables LOOP
    IF to_regclass(format('public.%I', app_table)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', app_table);
    END IF;
  END LOOP;

  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      FOREACH app_table IN ARRAY app_tables LOOP
        IF to_regclass(format('public.%I', app_table)) IS NOT NULL THEN
          EXECUTE format(
            'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I',
            app_table,
            role_name
          );
        END IF;
      END LOOP;
    END IF;
  END LOOP;
END
$$;
