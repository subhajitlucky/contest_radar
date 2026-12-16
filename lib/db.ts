import { Pool } from "pg";

let pool: Pool | null = null;

export type DatabaseSslConfig = false | { rejectUnauthorized: true; ca?: string };

export type DatabaseSslEnv = {
  DATABASE_SSL?: string;
  DATABASE_SSL_CA?: string;
};

export function resolveDatabaseSsl(env: DatabaseSslEnv = {
  DATABASE_SSL: process.env.DATABASE_SSL,
  DATABASE_SSL_CA: process.env.DATABASE_SSL_CA,
}): DatabaseSslConfig {
  if (env.DATABASE_SSL === "disable") return false;

  const ca = env.DATABASE_SSL_CA?.trim();
  if (ca) {
    return { rejectUnauthorized: true, ca: ca.replace(/\\n/g, "\n") };
  }

  return { rejectUnauthorized: true };
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getPool(): Pool {
  if (!isDatabaseConfigured()) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      ssl: resolveDatabaseSsl(),
    });
  }

  return pool;
}
