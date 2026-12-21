-- Radar Arena Part 2: owned code problem bank, hidden tests, contest code
-- problems, and queued code submissions for the sandboxed Docker judge worker.
-- Additive, idempotent, sorts after arena.sql.

ALTER TABLE arena_contests
  ADD COLUMN IF NOT EXISTS track TEXT NOT NULL DEFAULT 'exercises';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'arena_contests_track_check'
  ) THEN
    ALTER TABLE arena_contests
      ADD CONSTRAINT arena_contests_track_check
      CHECK (track IN ('exercises', 'code'));
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS arena_problems (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  title TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('beginner', 'easy', 'medium', 'hard', 'elite')),
  topic TEXT NOT NULL,
  statement TEXT NOT NULL,
  input_format TEXT NOT NULL,
  output_format TEXT NOT NULL,
  constraints TEXT NOT NULL DEFAULT '',
  time_limit_ms INTEGER NOT NULL DEFAULT 2000 CHECK (time_limit_ms BETWEEN 500 AND 10000),
  memory_limit_mb INTEGER NOT NULL DEFAULT 256 CHECK (memory_limit_mb BETWEEN 64 AND 1024),
  starter_code JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS arena_problems_active_difficulty_idx
  ON arena_problems (active, difficulty);

CREATE TABLE IF NOT EXISTS arena_problem_tests (
  id BIGSERIAL PRIMARY KEY,
  problem_id TEXT NOT NULL REFERENCES arena_problems(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  input TEXT NOT NULL,
  expected_output TEXT NOT NULL,
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (problem_id, position)
);

CREATE INDEX IF NOT EXISTS arena_problem_tests_problem_idx
  ON arena_problem_tests (problem_id, position);

CREATE TABLE IF NOT EXISTS arena_contest_problems (
  contest_id UUID NOT NULL REFERENCES arena_contests(id) ON DELETE CASCADE,
  problem_id TEXT NOT NULL REFERENCES arena_problems(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL CHECK (position >= 0),
  points INTEGER NOT NULL CHECK (points BETWEEN 50 AND 2000),
  PRIMARY KEY (contest_id, problem_id)
);

CREATE INDEX IF NOT EXISTS arena_contest_problems_problem_idx
  ON arena_contest_problems (problem_id);

CREATE TABLE IF NOT EXISTS arena_code_submissions (
  id BIGSERIAL PRIMARY KEY,
  contest_id UUID NOT NULL,
  user_id BIGINT NOT NULL,
  problem_id TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('cpp', 'python', 'javascript')),
  source_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'judging', 'completed')),
  verdict TEXT CHECK (
    verdict IS NULL OR verdict IN (
      'accepted', 'wrong_answer', 'compile_error', 'runtime_error',
      'time_limit_exceeded', 'memory_limit_exceeded', 'internal_error'
    )
  ),
  passed_tests INTEGER NOT NULL DEFAULT 0 CHECK (passed_tests >= 0),
  total_tests INTEGER NOT NULL DEFAULT 0 CHECK (total_tests >= 0),
  runtime_ms INTEGER CHECK (runtime_ms IS NULL OR runtime_ms >= 0),
  message TEXT,
  worker_id TEXT,
  claimed_at TIMESTAMPTZ,
  judged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (contest_id, user_id)
    REFERENCES arena_participants (contest_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (contest_id, problem_id)
    REFERENCES arena_contest_problems (contest_id, problem_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS arena_code_submissions_queue_idx
  ON arena_code_submissions (status, created_at, id);

CREATE INDEX IF NOT EXISTS arena_code_submissions_contest_user_idx
  ON arena_code_submissions (contest_id, user_id, problem_id);

-- Default-deny RLS + revokes for all new tables and their sequences.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY[
    'arena_problems',
    'arena_problem_tests',
    'arena_contest_problems',
    'arena_code_submissions'
  ];
  app_sequences text[] := ARRAY[
    'arena_problem_tests_id_seq',
    'arena_code_submissions_id_seq'
  ];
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
