-- Auth verification hardening, password reset tokens, and residual grant cleanup.
-- Idempotent and intentionally sorts after the Google OAuth migration.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

-- Accounts created before this migration were either magic-link or Google
-- accounts (both prove email ownership) or legacy password accounts. Mark them
-- verified once so existing users are not locked out; all new accounts must
-- prove ownership before a password can be used.
UPDATE users
   SET email_verified_at = COALESCE(last_login_at, created_at, NOW())
 WHERE email_verified_at IS NULL;

CREATE TABLE IF NOT EXISTS pending_password_signups (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  binding_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS pending_password_signups_email_idx
  ON pending_password_signups (email);

CREATE INDEX IF NOT EXISTS pending_password_signups_expires_idx
  ON pending_password_signups (expires_at);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS password_reset_tokens_user_idx
  ON password_reset_tokens (user_id);

CREATE INDEX IF NOT EXISTS password_reset_tokens_expires_idx
  ON password_reset_tokens (expires_at);

-- Default-deny posture for hosted Postgres (e.g. Supabase's exposed public
-- schema) for the new tables, plus a sweep of every public sequence so the
-- original tables' sequences are covered too.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['pending_password_signups', 'password_reset_tokens'];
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
         WHERE n.nspname = 'public'
           AND c.relkind = 'S'
      LOOP
        EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM %I', app_table, role_name);
      END LOOP;
    END IF;
  END LOOP;
END
$$;
