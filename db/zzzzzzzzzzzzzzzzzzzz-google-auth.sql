-- Link Google accounts by their stable OpenID Connect subject id.
-- Existing email/password and magic-link accounts can be linked on first
-- verified Google sign-in with the same email.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_sub TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_idx
  ON users (google_sub)
  WHERE google_sub IS NOT NULL;
