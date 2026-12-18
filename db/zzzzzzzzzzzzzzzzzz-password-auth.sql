-- Normal email + password authentication. Existing magic-link accounts keep
-- working; they can set a password later from Profile.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_updated_at TIMESTAMPTZ;
