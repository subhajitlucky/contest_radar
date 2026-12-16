-- Developer API keys for the versioned /api/v1 endpoints.
-- Idempotent and intentionally sorts after the other zzz* migrations.
-- Only key hashes are stored; raw keys are returned once at creation time.

CREATE TABLE IF NOT EXISTS api_keys (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  rate_limit_per_hour INTEGER NOT NULL DEFAULT 600,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS api_keys_user_id_idx
  ON api_keys (user_id);

CREATE INDEX IF NOT EXISTS api_keys_key_hash_idx
  ON api_keys (key_hash);

-- Default-deny posture for hosted Postgres (e.g. Supabase's exposed public
-- schema). Enabling RLS without FORCE keeps the owning app role working while
-- any other role is denied because no permissive policies exist.
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.api_keys FROM %I', role_name);
      IF to_regclass('public.api_keys_id_seq') IS NOT NULL THEN
        EXECUTE format(
          'REVOKE ALL PRIVILEGES ON SEQUENCE public.api_keys_id_seq FROM %I',
          role_name
        );
      END IF;
    END IF;
  END LOOP;
END
$$;
