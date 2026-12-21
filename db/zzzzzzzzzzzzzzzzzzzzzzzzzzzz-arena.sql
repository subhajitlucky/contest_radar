-- Radar Arena (Part 1): owned contests, club hosting, participants,
-- submissions, leaderboards, and signed result receipts.
-- Additive, idempotent, sorts after mastery-gym.

CREATE TABLE IF NOT EXISTS arena_contests (
  id UUID PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('daily', 'club')),
  host_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  policy TEXT NOT NULL DEFAULT 'human-only'
    CHECK (policy IN ('human-only', 'ai-assisted', 'agent-allowed')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS arena_contests_starts_idx
  ON arena_contests (starts_at);

CREATE INDEX IF NOT EXISTS arena_contests_ends_idx
  ON arena_contests (ends_at);

CREATE INDEX IF NOT EXISTS arena_contests_kind_idx
  ON arena_contests (kind);

CREATE INDEX IF NOT EXISTS arena_contests_host_idx
  ON arena_contests (host_user_id);

CREATE TABLE IF NOT EXISTS arena_contest_exercises (
  contest_id UUID NOT NULL REFERENCES arena_contests(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES gym_exercises(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL CHECK (position >= 0),
  points INTEGER NOT NULL CHECK (points BETWEEN 50 AND 2000),
  PRIMARY KEY (contest_id, exercise_id)
);

CREATE INDEX IF NOT EXISTS arena_contest_exercises_exercise_idx
  ON arena_contest_exercises (exercise_id);

CREATE TABLE IF NOT EXISTS arena_participants (
  contest_id UUID NOT NULL REFERENCES arena_contests(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (contest_id, user_id)
);

CREATE INDEX IF NOT EXISTS arena_participants_user_idx
  ON arena_participants (user_id);

CREATE TABLE IF NOT EXISTS arena_submissions (
  id BIGSERIAL PRIMARY KEY,
  contest_id UUID NOT NULL,
  user_id BIGINT NOT NULL,
  exercise_id TEXT NOT NULL,
  response TEXT NOT NULL,
  correct BOOLEAN NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (contest_id, user_id)
    REFERENCES arena_participants (contest_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (contest_id, exercise_id)
    REFERENCES arena_contest_exercises (contest_id, exercise_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS arena_submissions_contest_user_idx
  ON arena_submissions (contest_id, user_id);

CREATE INDEX IF NOT EXISTS arena_submissions_contest_time_idx
  ON arena_submissions (contest_id, submitted_at);

-- Default-deny RLS + revokes for all new tables and their sequence.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY[
    'arena_contests',
    'arena_contest_exercises',
    'arena_participants',
    'arena_submissions'
  ];
  app_sequences text[] := ARRAY['arena_submissions_id_seq'];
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
         WHERE n.nspname = 'public'
           AND c.relkind = 'S'
      LOOP
        EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM %I', app_table, role_name);
      END LOOP;
    END IF;
  END LOOP;
END
$$;
