import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getPool, isDatabaseConfigured } from "./db";
import { hashUserId } from "./credentials";
import { getSkillGraphForUser } from "./skillGraph";
import { getWeekStreaks } from "./streak";
import { signJson, verifyJsonSignature } from "./signing";

export const PASSPORT_FIELDS = [
  "handles",
  "achievements",
  "integrity",
  "teams",
  "activity",
  "credentials",
] as const;
export type PassportField = (typeof PASSPORT_FIELDS)[number];

export function isPassportField(value: unknown): value is PassportField {
  return typeof value === "string" && (PASSPORT_FIELDS as readonly string[]).includes(value);
}

export function normalizePassportFields(value: unknown): PassportField[] {
  if (!Array.isArray(value)) return [];
  const selected = new Set<PassportField>();
  for (const item of value) {
    if (isPassportField(item)) selected.add(item);
  }
  return PASSPORT_FIELDS.filter((field) => selected.has(field));
}

export interface PassportHandle {
  platform: string;
  handle: string;
  rating: number | null;
  maxRating: number | null;
  tier: string;
  verified: boolean;
}

export interface PassportIntegrity {
  id: string;
  platform: string;
  contestId: string;
  contestName: string;
  aiUse: string;
  policy: string;
  createdAt: string;
}

export interface PassportTeam {
  id: string;
  name: string;
  role: string;
  joinedAt: string;
}

export interface PassportActivityItem {
  contestId: number;
  contestName: string;
  rank: number;
  date: string;
  ratingDelta: number;
}

export interface PassportCredentialSummary {
  id: string;
  credentialType: string;
  title: string;
  issuedAt: string;
  expiresAt: string | null;
  verifyPath: string;
}

export interface FullPassport {
  "@context": string[];
  type: string[];
  version: 1;
  issuer: string;
  issuedAt: string;
  subject: {
    userIdHash: string;
    handles?: PassportHandle[];
    achievements?: {
      overallLevel: string;
      overallRank: number;
      linkedHandles: number;
      verifiedHandles: number;
      contestsCount: number;
      currentStreak: number;
      longestStreak: number;
      upsolveCompleted: number;
      integrityAttestations: number;
      teamsCount: number;
    };
    integrity?: PassportIntegrity[];
    teams?: PassportTeam[];
    activity?: PassportActivityItem[];
    credentials?: PassportCredentialSummary[];
  };
  disclosure?: PassportField[];
}

export interface PassportSourceData {
  handles: PassportHandle[];
  overallLevel: string;
  overallRank: number;
  verifiedHandles: number;
  contestsCount: number;
  currentStreak: number;
  longestStreak: number;
  upsolveCompleted: number;
  integrity: PassportIntegrity[];
  teams: PassportTeam[];
  activity: PassportActivityItem[];
  credentials?: PassportCredentialSummary[];
}

export function buildFullPassport(
  userId: string,
  data: PassportSourceData,
  now: number | Date = Date.now()
): FullPassport {
  const issuedAt = (now instanceof Date ? now : new Date(now)).toISOString();
  return {
    "@context": [
      "https://www.w3.org/ns/credentials/v2",
      "https://contestradar.vercel.app/context/passport/v1",
    ],
    type: ["VerifiableCredential", "ContestRadarPassport"],
    version: 1,
    issuer: "https://contestradar.vercel.app",
    issuedAt,
    subject: {
      userIdHash: hashUserId(userId),
      handles: data.handles,
      achievements: {
        overallLevel: data.overallLevel,
        overallRank: data.overallRank,
        linkedHandles: data.handles.length,
        verifiedHandles: data.verifiedHandles,
        contestsCount: data.contestsCount,
        currentStreak: data.currentStreak,
        longestStreak: data.longestStreak,
        upsolveCompleted: data.upsolveCompleted,
        integrityAttestations: data.integrity.length,
        teamsCount: data.teams.length,
      },
      integrity: data.integrity,
      teams: data.teams,
      activity: data.activity,
      credentials: data.credentials ?? [],
    },
  };
}

export function buildSelectivePassport(
  full: FullPassport,
  fields: readonly PassportField[]
): FullPassport {
  const allowed = new Set(fields);
  const subject: FullPassport["subject"] = { userIdHash: full.subject.userIdHash };
  if (allowed.has("handles") && full.subject.handles) subject.handles = full.subject.handles;
  if (allowed.has("achievements") && full.subject.achievements) {
    subject.achievements = full.subject.achievements;
  }
  if (allowed.has("integrity") && full.subject.integrity) subject.integrity = full.subject.integrity;
  if (allowed.has("teams") && full.subject.teams) subject.teams = full.subject.teams;
  if (allowed.has("activity") && full.subject.activity) subject.activity = full.subject.activity;
  if (allowed.has("credentials") && full.subject.credentials) {
    subject.credentials = full.subject.credentials;
  }
  return {
    ...full,
    subject,
    disclosure: PASSPORT_FIELDS.filter((field) => allowed.has(field)),
  };
}

export async function loadPassportData(userId: string): Promise<PassportSourceData> {
  if (!isDatabaseConfigured()) {
    return {
      handles: [],
      overallLevel: "Unrated",
      overallRank: 0,
      verifiedHandles: 0,
      contestsCount: 0,
      currentStreak: 0,
      longestStreak: 0,
      upsolveCompleted: 0,
      integrity: [],
      teams: [],
      activity: [],
      credentials: [],
    };
  }
  const pool = getPool();
  const [
    graph,
    historyResult,
    upsolveResult,
    attestationResult,
    teamsResult,
    activityResult,
    credentialsResult,
  ] = await Promise.all([
      getSkillGraphForUser(userId),
      pool.query<{ timestamp: string | number }>(
        "SELECT timestamp FROM user_contest_history WHERE user_id = $1",
        [userId]
      ),
      pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM upsolve_items WHERE user_id = $1 AND status = 'done'",
        [userId]
      ),
      pool.query(
        `SELECT id::text, platform, contest_id, contest_name, ai_use, policy, created_at
           FROM integrity_attestations
          WHERE user_id = $1 AND revoked_at IS NULL
          ORDER BY created_at DESC
          LIMIT 50`,
        [userId]
      ),
      pool.query(
        `SELECT t.id::text, t.name, tm.role, tm.joined_at
           FROM team_members tm
           JOIN teams t ON t.id = tm.team_id
          WHERE tm.user_id = $1
          ORDER BY tm.joined_at DESC`,
        [userId]
      ),
      pool.query(
        `SELECT contest_id, contest_name, rank, timestamp, old_rating, new_rating
           FROM user_contest_history
          WHERE user_id = $1
          ORDER BY timestamp DESC
          LIMIT 10`,
        [userId]
      ),
      pool.query<{
        id: string;
        credential_type: string;
        title: string;
        issued_at: Date | string;
        expires_at: Date | string | null;
      }>(
        `SELECT id::text, credential_type, title, issued_at, expires_at
           FROM verifiable_credentials
          WHERE user_id = $1
            AND revoked_at IS NULL
            AND (expires_at IS NULL OR expires_at > NOW())
          ORDER BY issued_at DESC
          LIMIT 25`,
        [userId]
      ).catch(() => ({ rows: [] })),
    ]);
  const timestamps = historyResult.rows.map((row) => Number(row.timestamp));
  const streaks = getWeekStreaks(timestamps);
  return {
    handles: graph.platforms.map((entry) => ({
      platform: entry.platform,
      handle: entry.handle,
      rating: entry.rating,
      maxRating: entry.maxRating,
      tier: entry.tier.label,
      verified: entry.verified,
    })),
    overallLevel: graph.overall.label,
    overallRank: graph.overall.level,
    verifiedHandles: graph.verifiedCount,
    contestsCount: timestamps.length,
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
    upsolveCompleted: Number(upsolveResult.rows[0]?.count ?? 0),
    integrity: attestationResult.rows.map((row) => ({
      id: String(row.id),
      platform: String(row.platform),
      contestId: String(row.contest_id),
      contestName: String(row.contest_name),
      aiUse: String(row.ai_use),
      policy: String(row.policy),
      createdAt: new Date(row.created_at as string).toISOString(),
    })),
    teams: teamsResult.rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      role: String(row.role),
      joinedAt: new Date(row.joined_at as string).toISOString(),
    })),
    activity: activityResult.rows.map((row) => ({
      contestId: Number(row.contest_id),
      contestName: String(row.contest_name),
      rank: Number(row.rank),
      date: new Date(Number(row.timestamp) * 1000).toISOString(),
      ratingDelta: Number(row.new_rating) - Number(row.old_rating),
    })),
    credentials: Array.isArray(credentialsResult.rows)
      ? credentialsResult.rows.map((row) => ({
          id: String(row.id),
          credentialType: String(row.credential_type),
          title: String(row.title),
          issuedAt: new Date(row.issued_at as string).toISOString(),
          expiresAt: row.expires_at ? new Date(row.expires_at as string).toISOString() : null,
          verifyPath: `/verify/${row.id}`,
        }))
      : [],
  };
}

export function hashPassportShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createPassportShare(input: {
  userId: string;
  fullPassport: FullPassport;
  fields: PassportField[];
  label: string | null;
  expiresAt: Date | null;
  requestId?: string | null;
  client?: PoolClient;
}): Promise<{ shareId: string; token: string; urlPath: string; fields: PassportField[]; expiresAt: string | null } | null> {
  const selected = buildSelectivePassport(input.fullPassport, input.fields);
  const signed = signJson(selected);
  if (!signed) return null;
  const token = randomBytes(24).toString("base64url");
  const shareId = randomUUID();
  const db = input.client ?? getPool();
  await db.query(
    `INSERT INTO passport_shares
       (id, user_id, label, fields, token_hash, credential, signature, key_id, public_key, expires_at, request_id)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11)`,
    [
      shareId,
      input.userId,
      input.label,
      input.fields,
      hashPassportShareToken(token),
      JSON.stringify(selected),
      signed.signature,
      signed.keyId,
      signed.publicKey,
      input.expiresAt,
      input.requestId ?? null,
    ]
  );
  return {
    shareId,
    token,
    urlPath: `/passport/${token}`,
    fields: input.fields,
    expiresAt: input.expiresAt ? input.expiresAt.toISOString() : null,
  };
}

export interface PassportShareRequestContext {
  id: string;
  verifierName: string;
  verifierType: string;
  note: string | null;
  requestedFields: string[];
}

export interface PassportShareBundle {
  shareId: string;
  label: string | null;
  fields: string[];
  credential: FullPassport;
  signature: string;
  keyId: string;
  publicKey: string;
  algorithm: "Ed25519";
  createdAt: string;
  expiresAt: string | null;
  valid: boolean;
  request?: PassportShareRequestContext | null;
}

export async function readPassportShare(token: string): Promise<PassportShareBundle | null> {
  if (!isDatabaseConfigured() || !token || token.length > 200) return null;
  const result = await getPool().query(
    `SELECT s.id::text, s.label, s.fields, s.credential, s.signature, s.key_id, s.public_key,
            s.created_at, s.expires_at, s.revoked_at,
            r.id::text AS request_id, r.verifier_name, r.verifier_type,
            r.note AS request_note, r.requested_fields, r.revoked_at AS request_revoked_at
       FROM passport_shares s
       LEFT JOIN passport_verification_requests r ON r.id = s.request_id
      WHERE s.token_hash = $1
      LIMIT 1`,
    [hashPassportShareToken(token)]
  );
  const row = result.rows[0];
  if (!row || row.revoked_at || row.request_revoked_at) return null;
  if (row.expires_at && new Date(row.expires_at as string).getTime() <= Date.now()) return null;
  const credential = row.credential as FullPassport;
  const valid = verifyJsonSignature(credential, String(row.signature), String(row.public_key));
  return {
    shareId: String(row.id),
    label: row.label ? String(row.label) : null,
    fields: Array.isArray(row.fields) ? row.fields.map(String) : [],
    credential,
    signature: String(row.signature),
    keyId: String(row.key_id),
    publicKey: String(row.public_key),
    algorithm: "Ed25519",
    createdAt: new Date(row.created_at as string).toISOString(),
    expiresAt: row.expires_at ? new Date(row.expires_at as string).toISOString() : null,
    valid,
    request: row.request_id
      ? {
          id: String(row.request_id),
          verifierName: String(row.verifier_name ?? ""),
          verifierType: String(row.verifier_type ?? "other"),
          note: row.request_note ? String(row.request_note) : null,
          requestedFields: Array.isArray(row.requested_fields)
            ? row.requested_fields.map(String)
            : [],
        }
      : null,
  };
}
