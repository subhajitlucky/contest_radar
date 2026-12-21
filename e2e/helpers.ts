import { createHash, randomBytes } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import { Client, type QueryResult, type QueryResultRow } from "pg";

export type TestAccount = {
  userId: string;
  email: string;
  sessionToken: string;
  cookieHeader: string;
  query: <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ) => Promise<QueryResult<T>>;
  cleanup: () => Promise<void>;
};

function sslOption(connectionString: string) {
  if (
    process.env.DATABASE_SSL === "disable" ||
    /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)[:/]/.test(connectionString)
  ) {
    return false;
  }
  return { rejectUnauthorized: true };
}

export async function createTestAccount(prefix = "e2e"): Promise<TestAccount> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for authenticated E2E tests.");
  }
  const client = new Client({ connectionString, ssl: sslOption(connectionString) });
  await client.connect();

  try {
    const email = `${prefix}-${Date.now()}-${randomBytes(4).toString("hex")}@example.com`;
    const sessionToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
    const inserted = await client.query<{ id: string }>(
      "INSERT INTO users (email, email_verified_at) VALUES ($1, NOW()) RETURNING id",
      [email],
    );
    const userId = String(inserted.rows[0].id);
    await client.query(
      "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 hour')",
      [userId, tokenHash],
    );

    let cleaned = false;
    return {
      userId,
      email,
      sessionToken,
      cookieHeader: `cr_session=${sessionToken}`,
      query: (text, params = []) => client.query(text, params),
      cleanup: async () => {
        if (cleaned) return;
        cleaned = true;
        try {
          await client.query("DELETE FROM users WHERE id = $1", [userId]);
        } finally {
          await client.end();
        }
      },
    };
  } catch (error) {
    await client.end().catch(() => {});
    throw error;
  }
}

export async function deleteUserByEmail(email: string): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return;
  const client = new Client({ connectionString, ssl: sslOption(connectionString) });
  await client.connect();
  try {
    await client.query("DELETE FROM users WHERE email = $1", [email]);
  } finally {
    await client.end();
  }
}

export async function signInContext(
  context: BrowserContext,
  account: TestAccount,
  baseURL?: string,
): Promise<void> {
  await context.addCookies([
    {
      name: "cr_session",
      value: account.sessionToken,
      url: baseURL ?? "http://127.0.0.1:3000",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

export function authHeaders(
  account: TestAccount,
  baseURL?: string,
): Record<string, string> {
  return {
    cookie: account.cookieHeader,
    origin: baseURL ?? "http://127.0.0.1:3000",
  };
}
