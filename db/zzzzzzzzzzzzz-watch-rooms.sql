-- Live Contest Watch Rooms: private, invite-only Codeforces live standings for
-- friends and teammates. Idempotent and intentionally sorts after the other
-- zzz* migrations.

CREATE TABLE IF NOT EXISTS watch_rooms (
  id UUID PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  contest_id INTEGER NOT NULL,
  contest_name TEXT NOT NULL,
  contest_start TIMESTAMPTZ,
  contest_end TIMESTAMPTZ,
  owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS watch_rooms_owner_user_id_idx
  ON watch_rooms (owner_user_id);

CREATE INDEX IF NOT EXISTS watch_rooms_expires_at_idx
  ON watch_rooms (expires_at);

CREATE TABLE IF NOT EXISTS watch_room_members (
  room_id UUID NOT NULL REFERENCES watch_rooms(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cf_handle TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS watch_room_members_user_id_idx
  ON watch_room_members (user_id);

CREATE INDEX IF NOT EXISTS watch_room_members_room_id_idx
  ON watch_room_members (room_id);

-- One Codeforces handle per room keeps standings rows unambiguous. Handles are
-- stored normalized (lowercase) and compared case-insensitively.
CREATE UNIQUE INDEX IF NOT EXISTS watch_room_members_room_handle_idx
  ON watch_room_members (room_id, lower(cf_handle));

-- Default-deny posture for hosted Postgres (e.g. Supabase's exposed public
-- schema): enable RLS without FORCE so the owning app role keeps working, and
-- revoke privileges from API roles when those roles exist.
DO $$
DECLARE
  app_table text;
  role_name text;
  app_tables text[] := ARRAY['watch_rooms', 'watch_room_members'];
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
