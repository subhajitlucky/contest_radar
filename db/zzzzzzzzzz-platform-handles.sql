-- Multi-platform rating & performance tracker: saved user handles plus a
-- short-lived public profile cache. Idempotent and intentionally sorts after
-- the other zzz* migrations.

CREATE TABLE IF NOT EXISTS user_platform_handles (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (
    platform IN ('codeforces', 'atcoder', 'leetcode', 'codechef', 'hackerrank')
  ),
  handle TEXT NOT NULL,
  normalized_handle TEXT NOT NULL,
  rating INTEGER,
  max_rating INTEGER,
  rank_title TEXT,
  contests_count INTEGER NOT NULL DEFAULT 0 CHECK (contests_count >= 0),
  profile_url TEXT,
  rating_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  tag_stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, platform)
);

CREATE INDEX IF NOT EXISTS user_platform_handles_platform_handle_idx
  ON user_platform_handles (platform, normalized_handle);

CREATE TABLE IF NOT EXISTS platform_profile_cache (
  platform TEXT NOT NULL CHECK (
    platform IN ('codeforces', 'atcoder', 'leetcode', 'codechef', 'hackerrank')
  ),
  normalized_handle TEXT NOT NULL,
  profile_json JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (platform, normalized_handle)
);

-- Default-deny posture for hosted Postgres (e.g. Supabase's exposed public
-- schema): enable RLS without FORCE so the owning app role keeps working, and
-- revoke privileges from API roles when those roles exist.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['user_platform_handles', 'platform_profile_cache'];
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
