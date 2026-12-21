import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { sendAlertEmail, siteUrl } from "@/lib/alerts";

export const SESSION_COOKIE = "cr_session";
export const SIGNUP_BINDING_COOKIE = "cr_signup_binding";
const SESSION_DAYS = 30;
const TOKEN_MINUTES = 15;

export interface SessionUser {
  id: string;
  email: string;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  if (!isDatabaseConfigured()) return null;

  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    const result = await getPool().query<SessionUser>(
      `SELECT u.id, u.email
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
      [hashToken(token)]
    );

    return result.rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function requestMagicLink(email: string, requestUrl: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    throw new Error("Auth database is not configured");
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + TOKEN_MINUTES * 60 * 1000);
  const pool = getPool();

  await pool.query("DELETE FROM login_tokens WHERE email = $1 AND used_at IS NULL", [email]);
  await pool.query(
    "INSERT INTO login_tokens (email, token_hash, expires_at) VALUES ($1, $2, $3)",
    [email, tokenHash, expiresAt]
  );

  // siteUrl ignores the request origin and always returns the canonical origin.
  const link = `${siteUrl(requestUrl)}/api/auth/verify?token=${token}`;

  await sendAlertEmail(
    email,
    "Sign in to ContestRadar",
    [
      "Click the link below to sign in. It expires in 15 minutes and can be used once.",
      "",
      link,
      "",
      "If you did not request this, ignore this email.",
    ].join("\n")
  );
}

export async function verifyMagicLink(token: string): Promise<SessionUser | null> {
  if (!isDatabaseConfigured()) return null;

  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    const tokenResult = await client.query<{ email: string }>(
      `UPDATE login_tokens
       SET used_at = NOW()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
       RETURNING email`,
      [hashToken(token)]
    );

    const email = tokenResult.rows[0]?.email;
    if (!email) {
      await client.query("ROLLBACK");
      return null;
    }

    const userResult = await client.query<SessionUser>(
      `INSERT INTO users (email, last_login_at, email_verified_at)
       VALUES ($1, NOW(), NOW())
       ON CONFLICT (email) DO UPDATE SET
         last_login_at = NOW(),
         email_verified_at = COALESCE(users.email_verified_at, NOW())
       RETURNING id, email`,
      [email]
    );
    const user = userResult.rows[0];

    const sessionToken = randomBytes(32).toString("hex");
    const sessionExpires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

    await client.query(
      "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [user.id, hashToken(sessionToken), sessionExpires]
    );

    await client.query("COMMIT");

    const store = await cookies();
    store.set(
      SESSION_COOKIE,
      sessionToken,
      sessionCookieOptions(SESSION_DAYS * 24 * 60 * 60)
    );

    return user;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export type VerifyPendingSignupResult =
  | { ok: true; user: SessionUser }
  | { ok: false; reason: "invalid" | "binding" };

/**
 * Consumes a pending password signup token. The email link proves ownership
 * and the browser-binding cookie ensures a link triggered by someone else
 * cannot set a password in the victim's browser. Existing accounts are signed
 * in without changing their password; new accounts are created verified.
 */
export async function verifyPendingPasswordSignup(
  token: string,
  bindingSecret: string | null | undefined
): Promise<VerifyPendingSignupResult> {
  if (!isDatabaseConfigured() || !token) return { ok: false, reason: "invalid" };
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const pendingResult = await client.query<{
      email: string;
      password_hash: string;
      binding_hash: string;
    }>(
      `SELECT email, password_hash, binding_hash
         FROM pending_password_signups
        WHERE token_hash = $1 AND expires_at > NOW()`,
      [hashToken(token)]
    );
    const pending = pendingResult.rows[0];
    if (!pending) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "invalid" };
    }
    const suppliedBinding = createHash("sha256")
      .update(bindingSecret ?? "")
      .digest("hex");
    if (!bindingSecret || suppliedBinding !== pending.binding_hash) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "binding" };
    }

    await client.query("DELETE FROM pending_password_signups WHERE token_hash = $1", [
      hashToken(token),
    ]);

    const existing = await client.query<SessionUser>(
      "SELECT id, email FROM users WHERE email = $1",
      [pending.email]
    );
    let user: SessionUser;
    if (existing.rows[0]) {
      // The account already exists (e.g. created via Google/magic link or
      // another verified signup). Never overwrite its password from a pending
      // signup link; just sign the verified owner in.
      const updated = await client.query<SessionUser>(
        `UPDATE users
            SET last_login_at = NOW(),
                email_verified_at = COALESCE(email_verified_at, NOW())
          WHERE id = $1
          RETURNING id, email`,
        [existing.rows[0].id]
      );
      user = updated.rows[0];
      await client.query("DELETE FROM pending_password_signups WHERE email = $1", [
        pending.email,
      ]);
    } else {
      const inserted = await client.query<SessionUser>(
        `INSERT INTO users
           (email, password_hash, password_updated_at, last_login_at, email_verified_at)
         VALUES ($1, $2, NOW(), NOW(), NOW())
         RETURNING id, email`,
        [pending.email, pending.password_hash]
      );
      user = inserted.rows[0];
      await client.query("DELETE FROM pending_password_signups WHERE email = $1", [
        pending.email,
      ]);
    }

    const sessionToken = randomBytes(32).toString("hex");
    const sessionExpires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    await client.query(
      "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [user.id, hashToken(sessionToken), sessionExpires]
    );

    await client.query("COMMIT");

    const store = await cookies();
    store.set(
      SESSION_COOKIE,
      sessionToken,
      sessionCookieOptions(SESSION_DAYS * 24 * 60 * 60)
    );
    return { ok: true, user };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function createSession(userId: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    throw new Error("Auth database is not configured");
  }
  const pool = getPool();
  const sessionToken = randomBytes(32).toString("hex");
  const sessionExpires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await pool.query(
    "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
    [userId, hashToken(sessionToken), sessionExpires]
  );
  const store = await cookies();
  store.set(
    SESSION_COOKIE,
    sessionToken,
    sessionCookieOptions(SESSION_DAYS * 24 * 60 * 60)
  );
}

export async function revokeOtherSessions(userId: string): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return;
  await getPool().query(
    "DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2",
    [userId, hashToken(token)]
  );
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;

  if (token && isDatabaseConfigured()) {
    await getPool().query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  }

  store.delete(SESSION_COOKIE);
}
