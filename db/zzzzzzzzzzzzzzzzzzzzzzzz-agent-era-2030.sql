-- Agent-era 2030 layer: proactive agent profile/memory/runs, integrity
-- attestations, calendar autopilot runs, team agent rooms, scoped commerce
-- mandates + registrations, and selective-disclosure passport shares.
-- Idempotent and intentionally sorts after the auth-hardening migration.

CREATE TABLE IF NOT EXISTS agent_profiles (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  goals TEXT[] NOT NULL DEFAULT '{}'::text[],
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  daily_minutes INTEGER NOT NULL DEFAULT 180 CHECK (daily_minutes BETWEEN 30 AND 720),
  weekly_cap INTEGER NOT NULL DEFAULT 4 CHECK (weekly_cap BETWEEN 1 AND 14),
  max_per_day INTEGER NOT NULL DEFAULT 1 CHECK (max_per_day BETWEEN 1 AND 4),
  upsolve_minutes INTEGER NOT NULL DEFAULT 30 CHECK (upsolve_minutes BETWEEN 0 AND 120),
  sleep_guard BOOLEAN NOT NULL DEFAULT TRUE,
  sleep_start INTEGER NOT NULL DEFAULT 23 CHECK (sleep_start BETWEEN 0 AND 23),
  sleep_end INTEGER NOT NULL DEFAULT 7 CHECK (sleep_end BETWEEN 0 AND 23),
  rest_day INTEGER CHECK (rest_day BETWEEN 1 AND 7),
  auto_plan BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_memories (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'goal', 'preference', 'insight')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_memories_user_idx
  ON agent_memories (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_runs (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed', 'approved', 'rejected', 'completed', 'failed')),
  summary TEXT,
  plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS agent_runs_user_idx
  ON agent_runs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS integrity_attestations (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  contest_id TEXT NOT NULL,
  contest_name TEXT NOT NULL,
  ai_use TEXT NOT NULL CHECK (ai_use IN ('none', 'limited', 'assisted', 'agent-allowed')),
  tools_used TEXT[] NOT NULL DEFAULT '{}'::text[],
  policy TEXT NOT NULL,
  policy_source_url TEXT,
  declaration TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS integrity_attestations_active_idx
  ON integrity_attestations (user_id, platform, contest_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS integrity_attestations_user_idx
  ON integrity_attestations (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS calendar_autopilot_runs (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  applied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS calendar_autopilot_runs_user_idx
  ON calendar_autopilot_runs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS team_agent_notes (
  id BIGSERIAL PRIMARY KEY,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  author_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'note'
    CHECK (kind IN ('note', 'goal', 'role', 'strategy')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS team_agent_notes_team_idx
  ON team_agent_notes (team_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_mandates (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  max_amount_cents BIGINT NOT NULL CHECK (max_amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR', 'USD')),
  allowed_platforms TEXT[] NOT NULL DEFAULT '{}'::text[],
  expires_at TIMESTAMPTZ NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_mandates_user_idx
  ON agent_mandates (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS contest_registrations (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contest_key TEXT NOT NULL,
  platform TEXT NOT NULL,
  contest_id TEXT NOT NULL,
  contest_name TEXT NOT NULL,
  contest_url TEXT NOT NULL,
  starts_at TIMESTAMPTZ,
  fee_cents BIGINT NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR', 'USD')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'awaiting_approval', 'ready', 'registered', 'cancelled')),
  mandate_id UUID REFERENCES agent_mandates(id) ON DELETE SET NULL,
  checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, contest_key)
);

CREATE INDEX IF NOT EXISTS contest_registrations_user_idx
  ON contest_registrations (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS passport_shares (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT,
  fields TEXT[] NOT NULL DEFAULT '{}'::text[],
  token_hash TEXT NOT NULL UNIQUE,
  credential JSONB NOT NULL,
  signature TEXT NOT NULL,
  key_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS passport_shares_user_idx
  ON passport_shares (user_id, created_at DESC);

-- Default-deny RLS + revokes for all new tables and their sequences.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY[
    'agent_profiles',
    'agent_memories',
    'agent_runs',
    'integrity_attestations',
    'calendar_autopilot_runs',
    'team_agent_notes',
    'agent_mandates',
    'contest_registrations',
    'passport_shares'
  ];
  app_sequences text[] := ARRAY[
    'agent_memories_id_seq',
    'team_agent_notes_id_seq'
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
