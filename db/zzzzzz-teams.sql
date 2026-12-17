-- Teams / Clubs / College Spaces: private team spaces with shareable invite codes.
-- Idempotent and intentionally sorts after the other zzz* migrations
-- (runs after zzzz-alerts-lifecycle.sql and zzzz-api-keys.sql).

CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  invite_code TEXT NOT NULL UNIQUE,
  owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS teams_owner_user_id_idx
  ON teams (owner_user_id);

CREATE TABLE IF NOT EXISTS team_members (
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, user_id)
);

CREATE INDEX IF NOT EXISTS team_members_user_id_idx
  ON team_members (user_id);

CREATE INDEX IF NOT EXISTS team_members_team_id_idx
  ON team_members (team_id);

-- Default-deny posture for hosted Postgres (e.g. Supabase's exposed public
-- schema): enable RLS without FORCE so the owning app role keeps working, and
-- revoke privileges from API roles when those roles exist.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['teams', 'team_members'];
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
