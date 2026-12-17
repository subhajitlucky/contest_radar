-- Alert convenience features: per-platform lead times, repeated reminders,
-- weekly email digest idempotency, and snooze presets.
-- Idempotent and intentionally sorts after zzzzzzz-webhooks.sql.

ALTER TABLE alert_subscriptions
  ADD COLUMN IF NOT EXISTS platform_lead_minutes JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS reminder_offsets_minutes INTEGER[] NOT NULL DEFAULT '{}'::integer[],
  ADD COLUMN IF NOT EXISTS digest_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ;

ALTER TABLE alert_subscriptions
  ADD COLUMN IF NOT EXISTS pending_platform_lead_minutes JSONB,
  ADD COLUMN IF NOT EXISTS pending_reminder_offsets_minutes INTEGER[],
  ADD COLUMN IF NOT EXISTS pending_digest_enabled BOOLEAN;

ALTER TABLE push_subscriptions
  ADD COLUMN IF NOT EXISTS platform_lead_minutes JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS reminder_offsets_minutes INTEGER[] NOT NULL DEFAULT '{}'::integer[],
  ADD COLUMN IF NOT EXISTS digest_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ;

ALTER TABLE alert_deliveries
  ADD COLUMN IF NOT EXISTS slot TEXT NOT NULL DEFAULT 'primary';
ALTER TABLE push_deliveries
  ADD COLUMN IF NOT EXISTS slot TEXT NOT NULL DEFAULT 'primary';

-- Extend delivery dedupe keys so primary and repeated reminders can each be
-- delivered once per contest. Existing rows default to 'primary'.
DO $$
DECLARE
  pk_name text;
  pk_has_slot boolean;
BEGIN
  IF to_regclass('public.alert_deliveries') IS NOT NULL THEN
    SELECT c.conname,
           EXISTS (
             SELECT 1
             FROM unnest(c.conkey) AS k(attnum)
             JOIN pg_attribute a
               ON a.attrelid = c.conrelid AND a.attnum = k.attnum
             WHERE a.attname = 'slot'
           )
    INTO pk_name, pk_has_slot
    FROM pg_constraint c
    WHERE c.conrelid = 'public.alert_deliveries'::regclass
      AND c.contype = 'p'
    LIMIT 1;

    IF pk_name IS NOT NULL AND NOT COALESCE(pk_has_slot, FALSE) THEN
      EXECUTE format(
        'ALTER TABLE public.alert_deliveries DROP CONSTRAINT %I',
        pk_name
      );
      pk_name := NULL;
    END IF;

    IF pk_name IS NULL THEN
      ALTER TABLE public.alert_deliveries
        ADD CONSTRAINT alert_deliveries_pkey
        PRIMARY KEY (subscription_id, contest_key, slot);
    END IF;
  END IF;

  IF to_regclass('public.push_deliveries') IS NOT NULL THEN
    SELECT c.conname,
           EXISTS (
             SELECT 1
             FROM unnest(c.conkey) AS k(attnum)
             JOIN pg_attribute a
               ON a.attrelid = c.conrelid AND a.attnum = k.attnum
             WHERE a.attname = 'slot'
           )
    INTO pk_name, pk_has_slot
    FROM pg_constraint c
    WHERE c.conrelid = 'public.push_deliveries'::regclass
      AND c.contype = 'p'
    LIMIT 1;

    IF pk_name IS NOT NULL AND NOT COALESCE(pk_has_slot, FALSE) THEN
      EXECUTE format(
        'ALTER TABLE public.push_deliveries DROP CONSTRAINT %I',
        pk_name
      );
      pk_name := NULL;
    END IF;

    IF pk_name IS NULL THEN
      ALTER TABLE public.push_deliveries
        ADD CONSTRAINT push_deliveries_pkey
        PRIMARY KEY (subscription_id, contest_key, slot);
    END IF;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS alert_digest_runs (
  subscription_id BIGINT NOT NULL REFERENCES alert_subscriptions(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (subscription_id, week_start)
);

CREATE INDEX IF NOT EXISTS alert_digest_runs_week_start_idx
  ON alert_digest_runs (week_start);

-- Default-deny posture for hosted Postgres. alert_digest_runs has no
-- sequence, so only the table privilege block is needed.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['alert_digest_runs'];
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
