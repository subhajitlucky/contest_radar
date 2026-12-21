-- Unify the two Codeforces handle storage paths.
--
-- Codeforces handles can be linked either through the unified performance
-- tracker (user_platform_handles) or the legacy Codeforces identity route
-- (users.cf_handle + user_contest_history). Keep both representations in sync
-- and backfill any existing rows so older surfaces (watch rooms, leaderboard
-- opt-in, post-mortem prefill, ratings cron) immediately see linked handles.

-- 1. Backfill legacy users columns from the unified handles table.
UPDATE users u
   SET cf_handle = h.handle,
       cf_rating = COALESCE(h.rating, u.cf_rating),
       cf_synced_at = COALESCE(u.cf_synced_at, h.last_synced_at, NOW())
  FROM user_platform_handles h
 WHERE h.user_id = u.id
   AND h.platform = 'codeforces'
   AND (
     u.cf_handle IS NULL
     OR lower(u.cf_handle) <> lower(h.handle)
     OR (u.cf_rating IS NULL AND h.rating IS NOT NULL)
   );

-- 2. Backfill unified handles from legacy users.cf_handle rows.
INSERT INTO user_platform_handles
  (user_id, platform, handle, normalized_handle, rating, profile_url, last_synced_at)
SELECT u.id,
       'codeforces',
       trim(u.cf_handle),
       lower(trim(u.cf_handle)),
       u.cf_rating,
       'https://codeforces.com/profile/' || trim(u.cf_handle),
       u.cf_synced_at
  FROM users u
 WHERE u.cf_handle IS NOT NULL
   AND trim(u.cf_handle) <> ''
   AND NOT EXISTS (
     SELECT 1
       FROM user_platform_handles h
      WHERE h.user_id = u.id
        AND h.platform = 'codeforces'
   )
ON CONFLICT (user_id, platform) DO NOTHING;
