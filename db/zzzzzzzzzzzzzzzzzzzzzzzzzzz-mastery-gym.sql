-- Mastery Gym + Daily Radar: owned exercise library, frozen daily sets,
-- and signed-in attempt ledger. Additive and idempotent; sorts after all
-- previous migrations (including codeforces-link-sync).

CREATE TABLE IF NOT EXISTS gym_exercises (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('debug', 'predict', 'complexity', 'edge', 'fix')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('beginner', 'easy', 'medium', 'hard', 'elite')),
  topic TEXT NOT NULL,
  prompt TEXT NOT NULL,
  code TEXT,
  language TEXT CHECK (language IS NULL OR language IN ('python', 'cpp', 'js', 'text')),
  response_mode TEXT NOT NULL CHECK (response_mode IN ('choice', 'text')),
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_option INTEGER,
  accepted_answers TEXT[] NOT NULL DEFAULT '{}'::text[],
  hints JSONB NOT NULL DEFAULT '[]'::jsonb,
  explanation TEXT NOT NULL,
  estimated_seconds INTEGER NOT NULL DEFAULT 90
    CHECK (estimated_seconds BETWEEN 15 AND 1800),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS gym_exercises_active_difficulty_idx
  ON gym_exercises (active, difficulty);

CREATE INDEX IF NOT EXISTS gym_exercises_topic_idx
  ON gym_exercises (topic);

CREATE INDEX IF NOT EXISTS gym_exercises_kind_idx
  ON gym_exercises (kind);

CREATE TABLE IF NOT EXISTS gym_daily_sets (
  day_key TEXT PRIMARY KEY CHECK (day_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  exercise_ids TEXT[] NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gym_attempts (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES gym_exercises(id) ON DELETE CASCADE,
  correct BOOLEAN NOT NULL,
  response TEXT NOT NULL,
  hints_used INTEGER NOT NULL DEFAULT 0 CHECK (hints_used BETWEEN 0 AND 20),
  elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds BETWEEN 0 AND 7200),
  source TEXT NOT NULL DEFAULT 'practice' CHECK (source IN ('daily', 'practice')),
  day_key TEXT NOT NULL CHECK (day_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  time_zone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS gym_attempts_user_day_idx
  ON gym_attempts (user_id, day_key);

CREATE INDEX IF NOT EXISTS gym_attempts_user_exercise_idx
  ON gym_attempts (user_id, exercise_id);

CREATE INDEX IF NOT EXISTS gym_attempts_user_created_idx
  ON gym_attempts (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS gym_attempts_day_key_idx
  ON gym_attempts (day_key);

-- Default-deny RLS + revokes for all new tables and their sequence.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY[
    'gym_exercises',
    'gym_daily_sets',
    'gym_attempts'
  ];
  app_sequences text[] := ARRAY['gym_attempts_id_seq'];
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
