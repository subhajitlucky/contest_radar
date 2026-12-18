-- Agent-era layer: scoped agent tokens + audit log, upsolve queue,
-- contest AI-policy registry, handle verification metadata, and team
-- availability. Idempotent and sorts after all other migrations.

CREATE TABLE IF NOT EXISTS agent_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS agent_tokens_user_idx
  ON agent_tokens (user_id);

CREATE INDEX IF NOT EXISTS agent_tokens_user_active_idx
  ON agent_tokens (user_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS agent_action_log (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT,
  token_id BIGINT,
  tool TEXT NOT NULL,
  arguments JSONB,
  status TEXT NOT NULL CHECK (status IN ('ok', 'error')),
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_action_log_user_created_idx
  ON agent_action_log (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS upsolve_items (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'codeforces',
  contest_id TEXT NOT NULL DEFAULT '',
  problem_key TEXT NOT NULL,
  problem_name TEXT NOT NULL,
  url TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  difficulty INTEGER,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
  source TEXT NOT NULL DEFAULT 'manual',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (user_id, platform, contest_id, problem_key)
);

CREATE INDEX IF NOT EXISTS upsolve_items_user_status_idx
  ON upsolve_items (user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS contest_ai_policies (
  platform TEXT NOT NULL,
  contest_id TEXT NOT NULL DEFAULT '*',
  policy TEXT NOT NULL CHECK (policy IN ('unknown', 'human-only', 'ai-allowed', 'ai-assisted-disclosure')),
  source_url TEXT,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (platform, contest_id)
);

ALTER TABLE user_platform_handles
  ADD COLUMN IF NOT EXISTS verification_code TEXT,
  ADD COLUMN IF NOT EXISTS verification_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS team_availability (
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dates TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, user_id)
);

CREATE INDEX IF NOT EXISTS team_availability_team_idx
  ON team_availability (team_id);

-- Default-deny posture for hosted Postgres (RLS without permissive policies;
-- owning app role keeps working).
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY[
    'agent_tokens',
    'agent_action_log',
    'upsolve_items',
    'contest_ai_policies',
    'team_availability'
  ];
  app_sequences text[] := ARRAY[
    'agent_tokens_id_seq',
    'agent_action_log_id_seq',
    'upsolve_items_id_seq'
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
    END IF;
  END LOOP;
END
$$;
