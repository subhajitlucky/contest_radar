-- Security lockdown for hosted Postgres (e.g. Supabase's exposed public schema).
-- Idempotent: safe to re-run and safe on plain Postgres/Neon where the
-- anon/authenticated roles do not exist.

DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY[
    'users',
    'login_tokens',
    'sessions',
    'user_favorites',
    'user_contest_history',
    'alert_subscriptions',
    'alert_deliveries',
    'push_subscriptions',
    'push_deliveries',
    'contests',
    'contest_snapshots',
    'source_health',
    'rate_limits',
    'schema_migrations'
  ];
BEGIN
  -- Enable RLS without FORCE: the application's owning role continues to work,
  -- while any other role is denied by default because no permissive policies exist.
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

-- Add missing user_id foreign keys after clearing any orphaned links to NULL.
-- ON DELETE SET NULL keeps subscriptions alive when an account is removed.
DO $$
BEGIN
  IF to_regclass('public.alert_subscriptions') IS NOT NULL
     AND to_regclass('public.users') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'alert_subscriptions_user_id_fkey'
        AND conrelid = 'public.alert_subscriptions'::regclass
    ) THEN
      UPDATE public.alert_subscriptions AS a
      SET user_id = NULL
      WHERE a.user_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.users AS u WHERE u.id = a.user_id);

      ALTER TABLE public.alert_subscriptions
        ADD CONSTRAINT alert_subscriptions_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;
    END IF;
  END IF;

  IF to_regclass('public.push_subscriptions') IS NOT NULL
     AND to_regclass('public.users') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'push_subscriptions_user_id_fkey'
        AND conrelid = 'public.push_subscriptions'::regclass
    ) THEN
      UPDATE public.push_subscriptions AS p
      SET user_id = NULL
      WHERE p.user_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.users AS u WHERE u.id = p.user_id);

      ALTER TABLE public.push_subscriptions
        ADD CONSTRAINT push_subscriptions_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;
    END IF;
  END IF;
END
$$;
