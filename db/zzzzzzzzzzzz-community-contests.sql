-- Community & College Contest Board: moderated, free public contest listings
-- plus anonymous upvotes.
-- Idempotent and intentionally sorts after the other zzz* migrations.

CREATE TABLE IF NOT EXISTS community_contests (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  url TEXT NOT NULL,
  organizer TEXT,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  mode TEXT NOT NULL DEFAULT 'online' CHECK (mode IN ('online', 'offline', 'hybrid')),
  location TEXT,
  region TEXT NOT NULL DEFAULT 'global',
  tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  eligibility TEXT,
  prize TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'archived')),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  submitter_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  submitter_name TEXT,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  moderated_at TIMESTAMPTZ,
  UNIQUE (url, start_time)
);

CREATE INDEX IF NOT EXISTS community_contests_status_start_idx
  ON community_contests (status, start_time);

CREATE INDEX IF NOT EXISTS community_contests_start_idx
  ON community_contests (start_time);

CREATE INDEX IF NOT EXISTS community_contests_status_idx
  ON community_contests (status);

CREATE INDEX IF NOT EXISTS community_contests_tags_idx
  ON community_contests USING GIN (tags);

CREATE INDEX IF NOT EXISTS community_contests_submitter_user_idx
  ON community_contests (submitter_user_id);

CREATE TABLE IF NOT EXISTS community_contest_votes (
  contest_id UUID NOT NULL REFERENCES community_contests(id) ON DELETE CASCADE,
  voter_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (contest_id, voter_key)
);

CREATE INDEX IF NOT EXISTS community_contest_votes_contest_idx
  ON community_contest_votes (contest_id);

CREATE INDEX IF NOT EXISTS community_contest_votes_voter_idx
  ON community_contest_votes (voter_key);

-- Default-deny posture for hosted Postgres (e.g. Supabase's exposed public
-- schema): enable RLS without FORCE so the owning app role keeps working, and
-- revoke privileges from API roles when those roles exist.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['community_contests', 'community_contest_votes'];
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
