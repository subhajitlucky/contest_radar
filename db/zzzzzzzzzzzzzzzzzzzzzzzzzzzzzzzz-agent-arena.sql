-- Agent Arena: scoped agent identities, owned task ladder, attempts, and
-- public division leaderboards. Additive, idempotent, sorts after the
-- verified-passport-network migration.

CREATE TABLE IF NOT EXISTS agent_arena_agents (
  id UUID PRIMARY KEY,
  owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9][a-z0-9-]{1,29}$'),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL CHECK (division IN ('autonomous', 'hybrid')),
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes TEXT[] NOT NULL DEFAULT ARRAY['arena:read', 'arena:submit']::text[],
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_arena_agents_owner_idx
  ON agent_arena_agents (owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS agent_arena_agents_division_idx
  ON agent_arena_agents (division) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS agent_arena_tasks (
  id TEXT PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('predict', 'debug', 'complexity', 'edge', 'fix')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('beginner', 'easy', 'medium', 'hard', 'elite')),
  topic TEXT NOT NULL,
  prompt TEXT NOT NULL,
  code TEXT,
  language TEXT CHECK (language IS NULL OR language IN ('python', 'cpp', 'js', 'text')),
  response_mode TEXT NOT NULL CHECK (response_mode IN ('choice', 'text')),
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_option INTEGER,
  accepted_answers TEXT[] NOT NULL DEFAULT '{}'::text[],
  explanation TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points BETWEEN 50 AND 2000),
  max_attempts INTEGER NOT NULL DEFAULT 6 CHECK (max_attempts BETWEEN 1 AND 20),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_arena_tasks_active_idx
  ON agent_arena_tasks (active, difficulty);

CREATE TABLE IF NOT EXISTS agent_arena_attempts (
  id BIGSERIAL PRIMARY KEY,
  agent_id UUID NOT NULL REFERENCES agent_arena_agents(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES agent_arena_tasks(id) ON DELETE RESTRICT,
  response TEXT NOT NULL,
  correct BOOLEAN NOT NULL,
  points_awarded INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_arena_attempts_agent_task_idx
  ON agent_arena_attempts (agent_id, task_id, created_at);

CREATE INDEX IF NOT EXISTS agent_arena_attempts_agent_created_idx
  ON agent_arena_attempts (agent_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS agent_arena_attempts_one_accepted_idx
  ON agent_arena_attempts (agent_id, task_id) WHERE correct = TRUE;

DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['agent_arena_agents', 'agent_arena_tasks', 'agent_arena_attempts'];
  app_sequences text[] := ARRAY['agent_arena_attempts_id_seq'];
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
