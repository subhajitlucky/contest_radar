-- Arena Studio: sandboxed sample/custom code runs and Agent Bridge attribution.
-- Additive, idempotent, sorts after agent-arena.

CREATE TABLE IF NOT EXISTS arena_code_runs (
  id BIGSERIAL PRIMARY KEY,
  contest_id UUID NOT NULL,
  user_id BIGINT NOT NULL,
  problem_id TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('cpp', 'python', 'javascript')),
  source_code TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('sample', 'custom')),
  sample_index INTEGER CHECK (sample_index IS NULL OR sample_index >= 0),
  input TEXT NOT NULL DEFAULT '',
  expected_output TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'judging', 'completed')),
  verdict TEXT CHECK (
    verdict IS NULL OR verdict IN (
      'ok', 'wrong_answer', 'compile_error', 'runtime_error',
      'time_limit_exceeded', 'memory_limit_exceeded', 'internal_error'
    )
  ),
  output TEXT,
  message TEXT,
  runtime_ms INTEGER,
  worker_id TEXT,
  claimed_at TIMESTAMPTZ,
  judged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (contest_id, user_id)
    REFERENCES arena_participants (contest_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (contest_id, problem_id)
    REFERENCES arena_contest_problems (contest_id, problem_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS arena_code_runs_contest_user_idx
  ON arena_code_runs (contest_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS arena_code_runs_queue_idx
  ON arena_code_runs (status, created_at);

ALTER TABLE arena_code_submissions
  ADD COLUMN IF NOT EXISTS agent_id UUID REFERENCES agent_arena_agents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS arena_code_submissions_agent_idx
  ON arena_code_submissions (agent_id, contest_id, created_at DESC);

DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['arena_code_runs'];
  app_sequences text[] := ARRAY['arena_code_runs_id_seq'];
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
         WHERE n.nspname = 'public' AND c.relkind = 'S'
      LOOP
        EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM %I', app_table, role_name);
      END LOOP;
    END IF;
  END LOOP;
END
$$;
