-- Developer automation: per-key daily API usage and signed contest webhooks.
-- Idempotent and intentionally sorts after zzzz-api-keys.sql so api_keys exists.

CREATE TABLE IF NOT EXISTS api_usage_daily (
  api_key_id BIGINT NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0 CHECK (requests >= 0),
  PRIMARY KEY (api_key_id, day)
);

CREATE INDEX IF NOT EXISTS api_usage_daily_day_idx
  ON api_usage_daily (day);

CREATE TABLE IF NOT EXISTS user_webhooks (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  description TEXT,
  events TEXT[] NOT NULL DEFAULT '{contest.added,contest.updated}'::TEXT[],
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_triggered_at TIMESTAMPTZ,
  last_error TEXT,
  UNIQUE (user_id, url)
);

CREATE INDEX IF NOT EXISTS user_webhooks_user_id_idx
  ON user_webhooks (user_id);

CREATE INDEX IF NOT EXISTS user_webhooks_active_idx
  ON user_webhooks (active)
  WHERE active = TRUE;

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id BIGSERIAL PRIMARY KEY,
  webhook_id BIGINT NOT NULL REFERENCES user_webhooks(id) ON DELETE CASCADE,
  snapshot_id BIGINT,
  event TEXT NOT NULL,
  contest_key TEXT,
  status_code INTEGER,
  success BOOLEAN NOT NULL,
  error TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (webhook_id, snapshot_id)
);

CREATE INDEX IF NOT EXISTS webhook_deliveries_webhook_attempted_idx
  ON webhook_deliveries (webhook_id, attempted_at DESC);

CREATE INDEX IF NOT EXISTS webhook_deliveries_snapshot_idx
  ON webhook_deliveries (snapshot_id)
  WHERE snapshot_id IS NOT NULL;

-- Default-deny posture for hosted Postgres (e.g. Supabase's exposed public
-- schema). Enabling RLS without FORCE keeps the owning app role working while
-- any other role is denied because no permissive policies exist.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['api_usage_daily', 'user_webhooks', 'webhook_deliveries'];
  app_sequences text[] := ARRAY['user_webhooks_id_seq', 'webhook_deliveries_id_seq'];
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

      FOREACH app_table IN ARRAY app_sequences LOOP
        IF to_regclass(format('public.%I', app_table)) IS NOT NULL THEN
          EXECUTE format(
            'REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM %I',
            app_table,
            role_name
          );
        END IF;
      END LOOP;
    END IF;
  END LOOP;
END
$$;
