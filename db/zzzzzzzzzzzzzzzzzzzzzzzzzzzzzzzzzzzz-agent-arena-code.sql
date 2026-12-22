-- Agent Arena Code Division: sandboxed code submissions from scoped arena agents.
-- Additive, idempotent, sorts after analytics/heartbeat migration.

CREATE TABLE IF NOT EXISTS agent_arena_code_submissions (
  id BIGSERIAL PRIMARY KEY,
  agent_id UUID NOT NULL REFERENCES agent_arena_agents(id) ON DELETE CASCADE,
  problem_id TEXT NOT NULL REFERENCES arena_problems(id) ON DELETE RESTRICT,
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
  points_awarded INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  worker_id TEXT,
  claimed_at TIMESTAMPTZ,
  judged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_arena_code_submissions_agent_problem_idx
  ON agent_arena_code_submissions (agent_id, problem_id, created_at DESC);

CREATE INDEX IF NOT EXISTS agent_arena_code_submissions_agent_created_idx
  ON agent_arena_code_submissions (agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS agent_arena_code_submissions_queue_idx
  ON agent_arena_code_submissions (status, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS agent_arena_code_one_accepted_idx
  ON agent_arena_code_submissions (agent_id, problem_id) WHERE verdict = 'accepted';

DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['agent_arena_code_submissions'];
  app_sequences text[] := ARRAY['agent_arena_code_submissions_id_seq'];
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
