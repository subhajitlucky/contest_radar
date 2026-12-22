import { randomBytes, randomUUID } from "node:crypto";
import {
  buildFullPassport,
  createPassportShare,
  loadPassportData,
  type FullPassport,
  type PassportField,
} from "./passport";
import { attestationFromRow, buildIntegrityCredential } from "./integrity";
import { loadArenaReceiptData } from "./arenaStore";
import { buildSkillCredential } from "./credentials";
import { getPool, isDatabaseConfigured } from "./db";
import { dayKeyForTimeZone, isValidGymDayKey, resolveGymTimeZone } from "./gym";
import { getFrozenDailySet, loadGymAttemptsForDay } from "./gymStore";
import { buildArenaResultReceipt, buildDailyRadarReceipt, CREDENTIAL_ISSUER } from "./passportCredentials";
import {
  credentialExpiresAt,
  credentialStatusFor,
  hasOnlyRequestedFields,
  hashVerificationRequestToken,
  isUuid,
  isVerifiableCredentialType,
  VERIFIER_TYPE_LABELS,
  verificationRequestStatus,
  type VerifiableCredentialType,
  type VerifierType,
} from "./passportNetwork";
import { getSkillGraphForUser } from "./skillGraph";
import { keyIdForPublicKey, signJson, verifyJsonSignature } from "./signing";

export interface PublishedCredential {
  id: string;
  credentialType: VerifiableCredentialType;
  sourceKey: string;
  title: string;
  issuedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  status: "valid" | "revoked" | "expired" | "invalid";
  verifyPath: string;
  badgePath: string;
}

export interface VerifiedCredentialRecord extends PublishedCredential {
  credential: Record<string, unknown>;
  signature: string;
  keyId: string;
  publicKey: string;
  algorithm: "Ed25519";
  signatureValid: boolean;
  issuer: string | null;
  createdAt: string;
}

type CredentialRow = {
  id: string;
  credential_type: string;
  source_key: string;
  title: string;
  credential: Record<string, unknown>;
  signature: string;
  key_id: string;
  public_key: string;
  issued_at: Date | string;
  expires_at: Date | string | null;
  revoked_at: Date | string | null;
  created_at?: Date | string;
};

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function isoOrNull(value: Date | string | null | undefined): string | null {
  return value ? iso(value) : null;
}

function credentialSignatureValid(row: CredentialRow): boolean {
  return (
    verifyJsonSignature(row.credential, row.signature, row.public_key) &&
    keyIdForPublicKey(row.public_key) === row.key_id
  );
}

function mapCredentialRow(row: CredentialRow, now: number): PublishedCredential {
  const credentialType: VerifiableCredentialType = isVerifiableCredentialType(row.credential_type)
    ? row.credential_type
    : "skill";
  const revokedAt = isoOrNull(row.revoked_at);
  const expiresAt = isoOrNull(row.expires_at);
  return {
    id: String(row.id),
    credentialType,
    sourceKey: String(row.source_key),
    title: String(row.title),
    issuedAt: iso(row.issued_at),
    expiresAt,
    revokedAt,
    status: credentialStatusFor({ revokedAt, expiresAt }, credentialSignatureValid(row), now),
    verifyPath: `/verify/${row.id}`,
    badgePath: `/api/verify/${row.id}/badge`,
  };
}

const CREDENTIAL_COLUMNS = `id::text, credential_type, source_key, title, credential,
  signature, key_id, public_key, issued_at, expires_at, revoked_at`;

export async function listCredentialsForUser(
  userId: string,
  now: number = Date.now()
): Promise<PublishedCredential[]> {
  if (!isDatabaseConfigured()) return [];
  const result = await getPool().query<CredentialRow>(
    `SELECT ${CREDENTIAL_COLUMNS}
       FROM verifiable_credentials
      WHERE user_id = $1
      ORDER BY (revoked_at IS NULL AND (expires_at IS NULL OR expires_at > $2)) DESC,
               issued_at DESC
      LIMIT 100`,
    [userId, new Date(now)]
  );
  return result.rows.map((row) => mapCredentialRow(row, now));
}

export async function readCredentialForVerification(
  id: string,
  now: number = Date.now()
): Promise<VerifiedCredentialRecord | null> {
  if (!isDatabaseConfigured() || !isUuid(id)) return null;
  const result = await getPool().query<CredentialRow>(
    `SELECT ${CREDENTIAL_COLUMNS}, created_at
       FROM verifiable_credentials
      WHERE id = $1
      LIMIT 1`,
    [id]
  );
  const row = result.rows[0];
  if (!row) return null;
  const mapped = mapCredentialRow(row, now);
  const signatureValid = credentialSignatureValid(row);
  const credential = row.credential as Record<string, unknown>;
  const issuer = typeof credential.issuer === "string" ? credential.issuer : null;
  const status =
    issuer === CREDENTIAL_ISSUER
      ? mapped.status
      : mapped.status === "valid"
        ? "invalid"
        : mapped.status;
  return {
    ...mapped,
    status,
    credential,
    signature: String(row.signature),
    keyId: String(row.key_id),
    publicKey: String(row.public_key),
    algorithm: "Ed25519",
    signatureValid: signatureValid && issuer === CREDENTIAL_ISSUER,
    issuer,
    createdAt: iso(row.created_at ?? row.issued_at),
  };
}

export type PublishCredentialResult =
  | { ok: true; credential: PublishedCredential; created: boolean }
  | {
      ok: false;
      code: "invalid_type" | "invalid_source" | "not_eligible" | "signing_unavailable";
      error: string;
    };

export async function revokeCredentialForUser(input: {
  userId: string;
  id: string;
  now?: number;
}): Promise<boolean> {
  if (!isDatabaseConfigured() || !isUuid(input.id)) return false;
  const result = await getPool().query(
    `UPDATE verifiable_credentials
        SET revoked_at = $3
      WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
      RETURNING id::text`,
    [input.id, input.userId, new Date(input.now ?? Date.now())]
  );
  return (result.rowCount ?? 0) > 0;
}

export interface EligibleCredentialSource {
  credentialType: VerifiableCredentialType;
  sourceKey: string;
  title: string;
  meta: string;
}

export async function publishCredentialForUser(input: {
  userId: string;
  credentialType: unknown;
  sourceKey?: unknown;
  timeZone?: unknown;
  now?: number;
}): Promise<PublishCredentialResult> {
  const now = input.now ?? Date.now();
  if (!isVerifiableCredentialType(input.credentialType)) {
    return { ok: false, code: "invalid_type", error: "Unsupported credential type." };
  }
  const credentialType = input.credentialType;
  const sourceRaw = typeof input.sourceKey === "string" ? input.sourceKey.trim() : "";
  const pool = getPool();
  let sourceKey = sourceRaw;
  let title = "";
  let credential: Record<string, unknown>;

  if (credentialType === "skill") {
    const graph = await getSkillGraphForUser(input.userId);
    if (graph.linkedCount === 0) {
      return { ok: false, code: "not_eligible", error: "Link at least one platform handle first." };
    }
    sourceKey = "skill";
    title = `Skill credential · ${graph.overall.label}`;
    credential = buildSkillCredential(input.userId, graph, now) as unknown as Record<string, unknown>;
  } else if (credentialType === "daily_radar") {
    if (!isValidGymDayKey(sourceRaw)) {
      return { ok: false, code: "invalid_source", error: "sourceKey must be a YYYY-MM-DD day key." };
    }
    const timeZone = resolveGymTimeZone(typeof input.timeZone === "string" ? input.timeZone : null);
    if (sourceRaw > dayKeyForTimeZone(timeZone, now)) {
      return { ok: false, code: "invalid_source", error: "Cannot publish a future Daily Radar day." };
    }
    const daily = await getFrozenDailySet(sourceRaw);
    const attempts = await loadGymAttemptsForDay(input.userId, sourceRaw);
    const correctIds = new Set(
      attempts.filter((attempt) => attempt.correct).map((attempt) => attempt.exerciseId)
    );
    if (daily.ids.length === 0 || !daily.ids.every((id) => correctIds.has(id))) {
      return { ok: false, code: "not_eligible", error: "Complete the Daily Radar for that day first." };
    }
    sourceKey = sourceRaw;
    title = `Daily Radar · ${sourceRaw}`;
    credential = buildDailyRadarReceipt({
      userId: input.userId,
      dayKey: sourceRaw,
      exercises: daily.exercises,
      issuedAt: new Date(now).toISOString(),
    }) as unknown as Record<string, unknown>;
  } else if (credentialType === "arena_result") {
    if (
      !sourceRaw ||
      sourceRaw.length < 2 ||
      sourceRaw.length > 100 ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sourceRaw)
    ) {
      return { ok: false, code: "invalid_source", error: "sourceKey must be a valid contest slug." };
    }
    const receipt = await loadArenaReceiptData(sourceRaw, input.userId, now);
    if (!receipt.ok) {
      return { ok: false, code: "not_eligible", error: receipt.error };
    }
    const { contest, viewer, exercises, problems, participantCount, hostName } = receipt.detail;
    const solvedIds = new Set(viewer?.solvedExerciseIds ?? []);
    const solvedProblemIds = new Set(viewer?.solvedProblemIds ?? []);
    sourceKey = receipt.detail.contest.slug;
    title = `Arena result · ${contest.title}`.slice(0, 140);
    credential = buildArenaResultReceipt({
      userId: input.userId,
      contest,
      hostName,
      rank: viewer?.rank ?? null,
      participantCount,
      score: viewer?.score ?? 0,
      penaltySeconds: viewer?.penaltySeconds ?? 0,
      solvedExercises: exercises
        .filter((exercise) => solvedIds.has(exercise.id))
        .map((exercise) => ({
          id: exercise.id,
          title: exercise.title,
          kind: exercise.kind,
          difficulty: exercise.difficulty,
          topic: exercise.topic,
          points: exercise.points,
        })),
      solvedProblems: problems
        .filter((problem) => solvedProblemIds.has(problem.id))
        .map((problem) => ({
          id: problem.id,
          title: problem.title,
          difficulty: problem.difficulty,
          topic: problem.topic,
          points: problem.points,
        })),
      issuedAt: new Date(now).toISOString(),
    }) as unknown as Record<string, unknown>;
  } else {
    if (!isUuid(sourceRaw)) {
      return { ok: false, code: "invalid_source", error: "sourceKey must be an attestation id." };
    }
    const result = await pool.query(
      `SELECT id::text, platform, contest_id, contest_name, ai_use, tools_used,
              policy, policy_source_url, declaration, created_at, revoked_at
         FROM integrity_attestations
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
        LIMIT 1`,
      [sourceRaw, input.userId]
    );
    const row = result.rows[0];
    if (!row) {
      return { ok: false, code: "not_eligible", error: "Attestation not found or revoked." };
    }
    const attestation = attestationFromRow(row);
    sourceKey = attestation.id;
    title = `Integrity attestation · ${attestation.contestName}`.slice(0, 140);
    credential = buildIntegrityCredential(input.userId, attestation, now) as unknown as Record<string, unknown>;
  }

  const existing = await pool.query<CredentialRow>(
    `SELECT ${CREDENTIAL_COLUMNS}
       FROM verifiable_credentials
      WHERE user_id = $1 AND credential_type = $2 AND source_key = $3
        AND revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at > $4)
      ORDER BY issued_at DESC
      LIMIT 1`,
    [input.userId, credentialType, sourceKey, new Date(now)]
  );
  const existingRow = existing.rows[0];
  if (existingRow) {
    if (credentialSignatureValid(existingRow)) {
      return { ok: true, credential: mapCredentialRow(existingRow, now), created: false };
    }
    await pool.query(
      "UPDATE verifiable_credentials SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL",
      [existingRow.id, new Date(now)]
    );
  }

  const signed = signJson(credential);
  if (!signed) {
    return {
      ok: false,
      code: "signing_unavailable",
      error: "Credential signing is not configured on this server.",
    };
  }
  const id = randomUUID();
  const expiresAt = credentialExpiresAt(credentialType, now);
  const inserted = await pool.query<CredentialRow>(
    `INSERT INTO verifiable_credentials
       (id, user_id, credential_type, source_key, title, credential,
        signature, key_id, public_key, issued_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11)
     RETURNING ${CREDENTIAL_COLUMNS}`,
    [
      id,
      input.userId,
      credentialType,
      sourceKey,
      title,
      JSON.stringify(credential),
      signed.signature,
      signed.keyId,
      signed.publicKey,
      new Date(now),
      expiresAt ? new Date(expiresAt) : null,
    ]
  );
  return { ok: true, credential: mapCredentialRow(inserted.rows[0], now), created: true };
}

export async function loadEligibleCredentials(
  userId: string,
  now: number = Date.now()
): Promise<EligibleCredentialSource[]> {
  if (!isDatabaseConfigured()) return [];
  const pool = getPool();
  const [graph, arenaResult, dailyResult, attestationResult] = await Promise.all([
    getSkillGraphForUser(userId),
    pool
      .query<{ slug: string; title: string; ends_at: Date | string }>(
        `SELECT c.slug, c.title, c.ends_at
           FROM arena_contests c
           JOIN arena_participants p ON p.contest_id = c.id AND p.user_id = $1
          WHERE c.cancelled_at IS NULL AND c.ends_at <= $2
          ORDER BY c.ends_at DESC
          LIMIT 20`,
        [userId, new Date(now)]
      )
      .catch(() => ({ rows: [] })),
    pool
      .query<{ day_key: string; exercise_ids: string[]; correct_ids: string[] }>(
        `SELECT ds.day_key, ds.exercise_ids,
                COALESCE((
                  SELECT array_agg(DISTINCT ga.exercise_id)
                    FROM gym_attempts ga
                   WHERE ga.user_id = $1 AND ga.day_key = ds.day_key AND ga.correct = TRUE
                ), '{}'::text[]) AS correct_ids
           FROM gym_daily_sets ds
          ORDER BY ds.day_key DESC
          LIMIT 30`,
        [userId]
      )
      .catch(() => ({ rows: [] })),
    pool
      .query<{ id: string; contest_name: string }>(
        `SELECT id::text, contest_name
           FROM integrity_attestations
          WHERE user_id = $1 AND revoked_at IS NULL
          ORDER BY created_at DESC
          LIMIT 20`,
        [userId]
      )
      .catch(() => ({ rows: [] })),
  ]);

  const sources: EligibleCredentialSource[] = [];
  if (graph.linkedCount > 0) {
    sources.push({
      credentialType: "skill",
      sourceKey: "skill",
      title: `Skill credential · ${graph.overall.label}`,
      meta: "Expires after 90 days · re-publish after expiry",
    });
  }
  for (const row of arenaResult.rows) {
    sources.push({
      credentialType: "arena_result",
      sourceKey: String(row.slug),
      title: `Arena result · ${row.title}`,
      meta: `Contest ended ${iso(row.ends_at).slice(0, 10)}`,
    });
  }
  for (const row of dailyResult.rows) {
    const ids = Array.isArray(row.exercise_ids) ? row.exercise_ids : [];
    const correct = new Set(Array.isArray(row.correct_ids) ? row.correct_ids : []);
    if (ids.length > 0 && ids.every((id) => correct.has(id))) {
      sources.push({
        credentialType: "daily_radar",
        sourceKey: String(row.day_key),
        title: `Daily Radar · ${row.day_key}`,
        meta: `Completed ${ids.length}/${ids.length} exercises`,
      });
    }
  }
  for (const row of attestationResult.rows) {
    sources.push({
      credentialType: "integrity_attestation",
      sourceKey: String(row.id),
      title: `Integrity attestation · ${row.contest_name}`,
      meta: "Revoked automatically if the attestation is revoked",
    });
  }
  return sources;
}

export interface VerificationRequestResponseSummary {
  id: string;
  label: string | null;
  fields: string[];
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  status: "active" | "expired" | "revoked";
}

export interface VerificationRequestSummary {
  id: string;
  verifierName: string;
  verifierType: VerifierType;
  verifierTypeLabel: string;
  note: string | null;
  requestedFields: string[];
  status: "active" | "expired" | "revoked";
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
  responseCount: number;
  responses: VerificationRequestResponseSummary[];
}

export interface CreatedVerificationRequest extends VerificationRequestSummary {
  token: string;
  urlPath: string;
}

export interface PublicVerificationRequest {
  id: string;
  verifierName: string;
  verifierType: VerifierType;
  verifierTypeLabel: string;
  note: string | null;
  requestedFields: string[];
  status: "active" | "expired" | "revoked";
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
}

function mapVerifierType(value: unknown): VerifierType {
  return typeof value === "string" && value in VERIFIER_TYPE_LABELS
    ? (value as VerifierType)
    : "other";
}

function mapRequestRow(row: Record<string, unknown>, now: number): PublicVerificationRequest {
  const verifierType = mapVerifierType(row.verifier_type);
  const expiresAt = iso(row.expires_at as Date | string);
  const revokedAt = isoOrNull(row.revoked_at as Date | string | null);
  return {
    id: String(row.id),
    verifierName: String(row.verifier_name ?? ""),
    verifierType,
    verifierTypeLabel: VERIFIER_TYPE_LABELS[verifierType],
    note: row.note ? String(row.note) : null,
    requestedFields: Array.isArray(row.requested_fields)
      ? (row.requested_fields as unknown[]).map(String)
      : [],
    status: verificationRequestStatus({ expiresAt, revokedAt }, now),
    expiresAt,
    createdAt: iso(row.created_at as Date | string),
    revokedAt,
  };
}

export async function createVerificationRequestForVerifier(input: {
  verifierUserId: string;
  verifierName: string;
  verifierType: VerifierType;
  note: string | null;
  requestedFields: PassportField[];
  expiresAt: string;
}): Promise<CreatedVerificationRequest> {
  const token = randomBytes(24).toString("base64url");
  const id = randomUUID();
  const result = await getPool().query(
    `INSERT INTO passport_verification_requests
       (id, verifier_user_id, token_hash, verifier_name, verifier_type, note,
        requested_fields, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id::text, verifier_name, verifier_type, note, requested_fields,
               expires_at, revoked_at, created_at`,
    [
      id,
      input.verifierUserId,
      hashVerificationRequestToken(token),
      input.verifierName,
      input.verifierType,
      input.note,
      input.requestedFields,
      new Date(input.expiresAt),
    ]
  );
  const now = Date.now();
  return {
    ...mapRequestRow(result.rows[0], now),
    token,
    urlPath: `/verify/request/${token}`,
    responseCount: 0,
    responses: [],
  };
}

export async function listVerificationRequestsForVerifier(
  verifierUserId: string,
  now: number = Date.now()
): Promise<VerificationRequestSummary[]> {
  if (!isDatabaseConfigured()) return [];
  const pool = getPool();
  const [requestsResult, responsesResult] = await Promise.all([
    pool.query(
      `SELECT id::text, verifier_name, verifier_type, note, requested_fields,
              expires_at, revoked_at, created_at
         FROM passport_verification_requests
        WHERE verifier_user_id = $1
        ORDER BY created_at DESC
        LIMIT 50`,
      [verifierUserId]
    ),
    pool.query(
      `SELECT s.id::text, s.request_id::text, s.label, s.fields, s.created_at,
              s.expires_at, s.revoked_at
         FROM passport_shares s
         JOIN passport_verification_requests r ON r.id = s.request_id
        WHERE r.verifier_user_id = $1
        ORDER BY s.created_at DESC`,
      [verifierUserId]
    ),
  ]);
  const responsesByRequest = new Map<string, VerificationRequestResponseSummary[]>();
  for (const row of responsesResult.rows) {
    const requestId = String(row.request_id);
    const expiresAt = isoOrNull(row.expires_at as Date | string | null);
    const revokedAt = isoOrNull(row.revoked_at as Date | string | null);
    const status: VerificationRequestResponseSummary["status"] = revokedAt
      ? "revoked"
      : expiresAt && Date.parse(expiresAt) <= now
        ? "expired"
        : "active";
    const list = responsesByRequest.get(requestId) ?? [];
    list.push({
      id: String(row.id),
      label: row.label ? String(row.label) : null,
      fields: Array.isArray(row.fields) ? (row.fields as unknown[]).map(String) : [],
      createdAt: iso(row.created_at as Date | string),
      expiresAt,
      revokedAt,
      status,
    });
    responsesByRequest.set(requestId, list);
  }
  return requestsResult.rows.map((row) => {
    const base = mapRequestRow(row, now);
    const responses = responsesByRequest.get(String(row.id)) ?? [];
    return { ...base, responseCount: responses.length, responses };
  });
}

export async function readVerificationRequestByToken(
  token: string,
  now: number = Date.now()
): Promise<PublicVerificationRequest | null> {
  if (!isDatabaseConfigured() || !token || token.length > 200) return null;
  const result = await getPool().query(
    `SELECT id::text, verifier_name, verifier_type, note, requested_fields,
            expires_at, revoked_at, created_at
       FROM passport_verification_requests
      WHERE token_hash = $1
      LIMIT 1`,
    [hashVerificationRequestToken(token)]
  );
  const row = result.rows[0];
  return row ? mapRequestRow(row, now) : null;
}

export async function revokeVerificationRequestForVerifier(input: {
  verifierUserId: string;
  id: string;
  now?: number;
}): Promise<boolean> {
  if (!isDatabaseConfigured() || !isUuid(input.id)) return false;
  const result = await getPool().query(
    `WITH updated AS (
       UPDATE passport_verification_requests
          SET revoked_at = $3
        WHERE id = $1 AND verifier_user_id = $2 AND revoked_at IS NULL
        RETURNING id
     ),
     revoked_shares AS (
       UPDATE passport_shares
          SET revoked_at = $3
        WHERE request_id IN (SELECT id FROM updated) AND revoked_at IS NULL
        RETURNING id
     )
     SELECT id::text FROM updated`,
    [input.id, input.verifierUserId, new Date(input.now ?? Date.now())]
  );
  return (result.rowCount ?? 0) > 0;
}

export type RespondToVerificationRequestResult =
  | {
      ok: true;
      share: {
        shareId: string;
        token: string;
        urlPath: string;
        fields: PassportField[];
        expiresAt: string | null;
      };
      request: {
        id: string;
        verifierName: string;
        verifierType: VerifierType;
        verifierTypeLabel: string;
        requestedFields: string[];
        expiresAt: string;
      };
    }
  | {
      ok: false;
      code: "not_found" | "already_responded" | "self" | "fields" | "signing_unavailable";
      error: string;
    };

export async function respondToVerificationRequest(input: {
  token: string;
  userId: string;
  fields: PassportField[];
  label: string | null;
  now?: number;
}): Promise<RespondToVerificationRequestResult> {
  const now = input.now ?? Date.now();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT id::text, verifier_user_id::text, verifier_name, verifier_type,
              note, requested_fields, expires_at, revoked_at
         FROM passport_verification_requests
        WHERE token_hash = $1
        FOR UPDATE`,
      [hashVerificationRequestToken(input.token)]
    );
    const row = result.rows[0];
    const expiresAt = row ? iso(row.expires_at as Date | string) : "";
    const revokedAt = row ? isoOrNull(row.revoked_at as Date | string | null) : null;
    if (!row || verificationRequestStatus({ expiresAt, revokedAt }, now) !== "active") {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "not_found",
        error: "Verification request not found, expired, or revoked.",
      };
    }
    if (String(row.verifier_user_id) === input.userId) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "self",
        error: "You cannot respond to your own verification request.",
      };
    }
    const requestedFields = Array.isArray(row.requested_fields)
      ? (row.requested_fields as unknown[]).map(String)
      : [];
    if (!hasOnlyRequestedFields(input.fields, requestedFields)) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "fields",
        error: "Only fields requested by the verifier can be disclosed.",
      };
    }
    const data = await loadPassportData(input.userId);
    const full: FullPassport = buildFullPassport(input.userId, data, now);
    const share = await createPassportShare({
      userId: input.userId,
      fullPassport: full,
      fields: input.fields,
      label: input.label,
      expiresAt: new Date(expiresAt),
      requestId: String(row.id),
      client,
    });
    if (!share) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "signing_unavailable",
        error: "Credential signing is not configured on this server.",
      };
    }
    await client.query("COMMIT");
    const verifierType = mapVerifierType(row.verifier_type);
    return {
      ok: true,
      share: {
        shareId: share.shareId,
        token: share.token,
        urlPath: share.urlPath,
        fields: share.fields,
        expiresAt: share.expiresAt,
      },
      request: {
        id: String(row.id),
        verifierName: String(row.verifier_name ?? ""),
        verifierType,
        verifierTypeLabel: VERIFIER_TYPE_LABELS[verifierType],
        requestedFields,
        expiresAt,
      },
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export interface PassportNetworkStats {
  activeCredentials: number;
  byType: Record<VerifiableCredentialType, number>;
  activeVerificationRequests: number;
}

export async function getPassportNetworkStats(
  now: number = Date.now()
): Promise<PassportNetworkStats> {
  const byType: Record<VerifiableCredentialType, number> = {
    skill: 0,
    arena_result: 0,
    daily_radar: 0,
    integrity_attestation: 0,
  };
  if (!isDatabaseConfigured()) {
    return { activeCredentials: 0, byType, activeVerificationRequests: 0 };
  }
  const pool = getPool();
  const at = new Date(now);
  const [credResult, requestResult] = await Promise.all([
    pool
      .query<{ credential_type: string; count: number }>(
        `SELECT credential_type, COUNT(*)::int AS count
           FROM verifiable_credentials
          WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > $1)
          GROUP BY credential_type`,
        [at]
      )
      .catch(() => ({ rows: [] })),
    pool
      .query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
           FROM passport_verification_requests
          WHERE revoked_at IS NULL AND expires_at > $1`,
        [at]
      )
      .catch(() => ({ rows: [] })),
  ]);
  let activeCredentials = 0;
  for (const row of credResult.rows) {
    if (isVerifiableCredentialType(row.credential_type)) {
      const count = Number(row.count);
      byType[row.credential_type] = count;
      activeCredentials += count;
    }
  }
  return {
    activeCredentials,
    byType,
    activeVerificationRequests: Number(requestResult.rows[0]?.count ?? 0),
  };
}
