-- Verified Skill Passport Network: persistent published credentials,
-- verifier-initiated selective-disclosure requests, and response links.
-- Additive, idempotent, sorts after arena-code-judge.

CREATE TABLE IF NOT EXISTS verifiable_credentials (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_type TEXT NOT NULL CHECK (
    credential_type IN ('skill', 'arena_result', 'daily_radar', 'integrity_attestation')
  ),
  source_key TEXT NOT NULL,
  title TEXT NOT NULL,
  credential JSONB NOT NULL,
  signature TEXT NOT NULL,
  key_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS verifiable_credentials_user_idx
  ON verifiable_credentials (user_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS verifiable_credentials_type_idx
  ON verifiable_credentials (credential_type);

CREATE INDEX IF NOT EXISTS verifiable_credentials_source_idx
  ON verifiable_credentials (user_id, credential_type, source_key, issued_at DESC);

CREATE TABLE IF NOT EXISTS passport_verification_requests (
  id UUID PRIMARY KEY,
  verifier_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  verifier_name TEXT NOT NULL,
  verifier_type TEXT NOT NULL CHECK (
    verifier_type IN ('company', 'college', 'club', 'coach', 'community', 'other')
  ),
  note TEXT,
  requested_fields TEXT[] NOT NULL DEFAULT '{}'::text[],
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS passport_verification_requests_verifier_idx
  ON passport_verification_requests (verifier_user_id, created_at DESC);

ALTER TABLE passport_shares
  ADD COLUMN IF NOT EXISTS request_id UUID
  REFERENCES passport_verification_requests(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS passport_shares_request_idx
  ON passport_shares (request_id);

DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['verifiable_credentials', 'passport_verification_requests'];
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
