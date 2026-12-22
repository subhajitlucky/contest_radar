import { createHash } from "node:crypto";
import { normalizePassportFields, type PassportField } from "./passport";

export const VERIFIABLE_CREDENTIAL_TYPES = [
  "skill",
  "arena_result",
  "daily_radar",
  "integrity_attestation",
] as const;
export type VerifiableCredentialType = (typeof VERIFIABLE_CREDENTIAL_TYPES)[number];

export const VERIFIABLE_CREDENTIAL_TYPE_LABELS: Record<VerifiableCredentialType, string> = {
  skill: "Skill credential",
  arena_result: "Arena result receipt",
  daily_radar: "Daily Radar receipt",
  integrity_attestation: "Integrity attestation",
};

export const VERIFIABLE_CREDENTIAL_BADGE_LABELS: Record<VerifiableCredentialType, string> = {
  skill: "ContestRadar Skill",
  arena_result: "ContestRadar Arena",
  daily_radar: "ContestRadar Daily",
  integrity_attestation: "ContestRadar Integrity",
};

export function isVerifiableCredentialType(value: unknown): value is VerifiableCredentialType {
  return (
    typeof value === "string" &&
    (VERIFIABLE_CREDENTIAL_TYPES as readonly string[]).includes(value)
  );
}

export const CREDENTIAL_SKILL_TTL_DAYS = 90;

export function credentialExpiresAt(
  type: VerifiableCredentialType,
  now: number = Date.now()
): string | null {
  if (type !== "skill") return null;
  return new Date(now + CREDENTIAL_SKILL_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export const VERIFIER_TYPES = [
  "company",
  "college",
  "club",
  "coach",
  "community",
  "other",
] as const;
export type VerifierType = (typeof VERIFIER_TYPES)[number];

export const VERIFIER_TYPE_LABELS: Record<VerifierType, string> = {
  company: "Company / recruiter",
  college: "College / university",
  club: "Club / community",
  coach: "Coach / mentor",
  community: "Community organizer",
  other: "Other verifier",
};

export function isVerifierType(value: unknown): value is VerifierType {
  return typeof value === "string" && (VERIFIER_TYPES as readonly string[]).includes(value);
}

export const VERIFICATION_REQUEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,160}$/;

export function hashVerificationRequestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export interface VerificationRequestInput {
  verifierName: string;
  verifierType: VerifierType;
  note: string | null;
  requestedFields: PassportField[];
  expiresAt: string;
}

export function validateVerificationRequestInput(
  input: unknown,
  now: number = Date.now()
): { ok: true; value: VerificationRequestInput } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a verification request object." };
  }
  const raw = input as Record<string, unknown>;
  const verifierName =
    typeof raw.verifierName === "string" ? raw.verifierName.trim().replace(/\s+/g, " ") : "";
  if (verifierName.length < 2 || verifierName.length > 80) {
    return { ok: false, error: "verifierName must be between 2 and 80 characters." };
  }
  if (!isVerifierType(raw.verifierType)) {
    return { ok: false, error: `verifierType must be one of: ${VERIFIER_TYPES.join(", ")}.` };
  }
  let note: string | null = null;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== "string") return { ok: false, error: "note must be text." };
    const trimmed = raw.note.trim();
    if (trimmed.length > 300) {
      return { ok: false, error: "note must be 300 characters or fewer." };
    }
    note = trimmed || null;
  }
  const fields = normalizePassportFields(raw.requestedFields ?? raw.fields);
  if (fields.length === 0) {
    return { ok: false, error: "Select at least one field to request." };
  }
  const rawDays = raw.expiresInDays === undefined ? 30 : raw.expiresInDays;
  if (
    typeof rawDays !== "number" ||
    !Number.isFinite(rawDays) ||
    !Number.isInteger(rawDays) ||
    rawDays < 1 ||
    rawDays > 90
  ) {
    return { ok: false, error: "expiresInDays must be an integer between 1 and 90." };
  }
  return {
    ok: true,
    value: {
      verifierName,
      verifierType: raw.verifierType,
      note,
      requestedFields: fields,
      expiresAt: new Date(now + rawDays * 24 * 60 * 60 * 1000).toISOString(),
    },
  };
}

export function validateVerificationResponseInput(
  input: unknown
): { ok: true; value: { token: string; fields: PassportField[]; label: string | null } } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a response object." };
  }
  const raw = input as Record<string, unknown>;
  const token = typeof raw.token === "string" ? raw.token.trim() : "";
  if (!VERIFICATION_REQUEST_TOKEN_PATTERN.test(token)) {
    return { ok: false, error: "Invalid verification request token." };
  }
  const fields = normalizePassportFields(raw.fields);
  if (fields.length === 0) {
    return { ok: false, error: "Select at least one field to disclose." };
  }
  let label: string | null = null;
  if (raw.label !== undefined && raw.label !== null) {
    if (typeof raw.label !== "string") return { ok: false, error: "label must be text." };
    const trimmed = raw.label.trim().slice(0, 80);
    label = trimmed || null;
  }
  return { ok: true, value: { token, fields, label } };
}

export function hasOnlyRequestedFields(
  selected: readonly PassportField[],
  requested: readonly string[]
): boolean {
  const allowed = new Set(requested);
  return selected.length > 0 && selected.every((field) => allowed.has(field));
}

export type VerificationRequestStatus = "active" | "expired" | "revoked";

export function verificationRequestStatus(
  request: { expiresAt: string; revokedAt: string | null },
  now: number = Date.now()
): VerificationRequestStatus {
  if (request.revokedAt) return "revoked";
  const expires = Date.parse(request.expiresAt);
  if (!Number.isFinite(expires) || expires <= now) return "expired";
  return "active";
}

export function escapeBadgeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildVerificationBadgeSvg(
  label: string,
  status: "valid" | "revoked" | "expired" | "invalid" | "not_found"
): string {
  const rightText =
    status === "valid"
      ? "Verified"
      : status === "revoked"
        ? "Revoked"
        : status === "expired"
          ? "Expired"
          : status === "invalid"
            ? "Invalid"
            : "Not found";
  const rightColor =
    status === "valid" ? "#16a34a" : status === "not_found" ? "#6b7280" : "#dc2626";
  const leftText = escapeBadgeXml(label.slice(0, 26));
  const safeRight = escapeBadgeXml(rightText);
  const leftWidth = Math.max(110, Math.min(210, 18 + leftText.length * 7));
  const rightWidth = 78;
  const total = leftWidth + rightWidth;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="28" role="img" aria-label="${leftText}: ${safeRight}">
  <linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.12"/><stop offset="1" stop-opacity="0.12"/></linearGradient>
  <clipPath id="r"><rect width="${total}" height="28" rx="6" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftWidth}" height="28" fill="#1f2937"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="28" fill="${rightColor}"/>
    <rect width="${total}" height="28" fill="url(#s)"/>
    <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
      <text x="${leftWidth / 2}" y="18">${leftText}</text>
      <text x="${leftWidth + rightWidth / 2}" y="18" font-weight="bold">${safeRight}</text>
    </g>
  </g>
</svg>`;
}

export function credentialStatusFor(
  row: { revokedAt: string | null; expiresAt: string | null },
  signatureValid: boolean,
  now: number = Date.now()
): "valid" | "revoked" | "expired" | "invalid" {
  if (row.revokedAt) return "revoked";
  if (row.expiresAt && Date.parse(row.expiresAt) <= now) return "expired";
  if (!signatureValid) return "invalid";
  return "valid";
}

export function credentialBadgeLabel(type: string): string {
  if (isVerifiableCredentialType(type)) return VERIFIABLE_CREDENTIAL_BADGE_LABELS[type];
  return "ContestRadar Credential";
}
