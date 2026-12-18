-- Change & cancellation alerts: cursor for processed contest_snapshots and
-- per-subscription delivery claims so a schedule change notifies each watch
-- once. Idempotent and sorts after the other zzz* migrations.

CREATE TABLE IF NOT EXISTS contest_change_cursor (
  key TEXT PRIMARY KEY,
  last_snapshot_id BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contest_change_deliveries (
  snapshot_id BIGINT NOT NULL REFERENCES contest_snapshots(id) ON DELETE CASCADE,
  subscription_type TEXT NOT NULL CHECK (subscription_type IN ('alert', 'push')),
  subscription_id BIGINT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'sent', 'failed')),
  error TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (snapshot_id, subscription_type, subscription_id)
);

CREATE INDEX IF NOT EXISTS contest_change_deliveries_attempted_idx
  ON contest_change_deliveries (attempted_at DESC);

-- Default-deny posture for hosted Postgres: RLS enabled without permissive
-- policies; owning app role keeps working, API roles are revoked if present.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['contest_change_cursor', 'contest_change_deliveries'];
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
    END IF;
  END LOOP;
END
$$;
