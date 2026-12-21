import { getPool, isDatabaseConfigured } from "./db";

export type AuthCleanupResult = {
  sessions: number;
  loginTokens: number;
};

export async function cleanupExpiredAuthData(): Promise<AuthCleanupResult> {
  if (!isDatabaseConfigured()) {
    return { sessions: 0, loginTokens: 0 };
  }

  const pool = getPool();
  const sessions = await pool.query(
    "DELETE FROM sessions WHERE expires_at < NOW()",
  );
  const loginTokens = await pool.query(
    `DELETE FROM login_tokens
     WHERE expires_at < NOW()
        OR (used_at IS NOT NULL AND used_at < NOW() - INTERVAL '1 day')`,
  );
  await pool.query(
    `DELETE FROM pending_password_signups WHERE expires_at < NOW()`,
  ).catch(() => {});
  await pool.query(
    `DELETE FROM password_reset_tokens
     WHERE expires_at < NOW()
        OR (used_at IS NOT NULL AND used_at < NOW() - INTERVAL '1 day')`,
  ).catch(() => {});

  return {
    sessions: sessions.rowCount ?? 0,
    loginTokens: loginTokens.rowCount ?? 0,
  };
}
