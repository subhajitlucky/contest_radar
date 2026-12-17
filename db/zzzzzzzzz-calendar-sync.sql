-- Free two-way calendar sync: per-user provider connections and tracked remote
-- event ids. Idempotent and intentionally sorts after zzzzzzzz-webhooks.sql.

CREATE TABLE IF NOT EXISTS calendar_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'microsoft', 'caldav')),
  label TEXT NOT NULL,
  account_email TEXT,
  encrypted_credentials TEXT NOT NULL,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  calendar_url TEXT,
  sync_platforms TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  sync_days INTEGER NOT NULL DEFAULT 30,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS calendar_connections_user_id_idx
  ON calendar_connections (user_id);

CREATE INDEX IF NOT EXISTS calendar_connections_active_idx
  ON calendar_connections (active)
  WHERE active = TRUE;

CREATE TABLE IF NOT EXISTS calendar_synced_events (
  connection_id UUID NOT NULL REFERENCES calendar_connections(id) ON DELETE CASCADE,
  contest_key TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (connection_id, contest_key)
);

CREATE INDEX IF NOT EXISTS calendar_synced_events_connection_id_idx
  ON calendar_synced_events (connection_id);

-- Default-deny posture for hosted Postgres (e.g. Supabase's exposed public
-- schema). Enabling RLS without FORCE keeps the owning app role working while
-- any other role is denied because no permissive policies exist.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['calendar_connections', 'calendar_synced_events'];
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
