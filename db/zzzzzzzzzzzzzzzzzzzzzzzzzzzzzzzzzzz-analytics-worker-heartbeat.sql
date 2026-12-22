-- First-party privacy-friendly analytics + always-on judge worker heartbeats.
-- Additive, idempotent, sorts after arena-studio.

CREATE TABLE IF NOT EXISTS analytics_events (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL DEFAULT 'page_view' CHECK (event_type IN ('page_view')),
  path TEXT NOT NULL,
  session_id TEXT,
  user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  referrer_host TEXT,
  country TEXT,
  device TEXT NOT NULL DEFAULT 'unknown' CHECK (device IN ('desktop', 'mobile', 'tablet', 'bot', 'unknown')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS analytics_events_created_idx
  ON analytics_events (created_at DESC);

CREATE INDEX IF NOT EXISTS analytics_events_type_created_idx
  ON analytics_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS analytics_events_session_idx
  ON analytics_events (session_id) WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS analytics_events_path_idx
  ON analytics_events (path, created_at DESC);

CREATE TABLE IF NOT EXISTS judge_worker_heartbeats (
  worker_id TEXT PRIMARY KEY,
  version TEXT,
  sandbox_image TEXT,
  processed_count INTEGER NOT NULL DEFAULT 0 CHECK (processed_count >= 0),
  current_job TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS judge_worker_heartbeats_seen_idx
  ON judge_worker_heartbeats (last_seen_at DESC);

DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['analytics_events', 'judge_worker_heartbeats'];
  app_sequences text[] := ARRAY['analytics_events_id_seq'];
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
          EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', app_table, role_name);
        END IF;
      END LOOP;
      FOREACH app_table IN ARRAY app_sequences LOOP
        IF to_regclass(format('public.%I', app_table)) IS NOT NULL THEN
          EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM %I', app_table, role_name);
        END IF;
      END LOOP;
      FOR app_table IN
        SELECT c.relname
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'S'
      LOOP
        EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM %I', app_table, role_name);
      END LOOP;
    END IF;
  END LOOP;
END
$$;
