/**
 * Pure helpers for Teams / Clubs / College Spaces.
 *
 * Kept free of Node-only imports and database access so both route handlers
 * and client components can share validation rules, constants, and types.
 */

export const TEAM_NAME_MAX_LENGTH = 60;
export const TEAM_DESCRIPTION_MAX_LENGTH = 280;
export const MAX_OWNED_TEAMS = 10;
/** Maximum total team memberships per user, including teams they own. */
export const MAX_JOINED_TEAMS = 20;

export const TEAM_ROLES = ["owner", "admin", "member"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const TEAM_INVITE_CODE_BYTES = 12; // 24 lowercase hex characters (URL-safe)

const TEAM_INVITE_CODE_PATTERN = /^[A-Za-z0-9_-]{8,32}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TeamValidationResult<T = string> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function validateTeamName(value: unknown): TeamValidationResult {
  if (typeof value !== "string") {
    return { ok: false, error: "Team name is required." };
  }
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, error: "Team name contains invalid characters." };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "Team name is required." };
  }
  if (trimmed.length > TEAM_NAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `Team name must be ${TEAM_NAME_MAX_LENGTH} characters or fewer.`,
    };
  }

  return { ok: true, value: trimmed };
}

export function validateTeamDescription(
  value: unknown,
): TeamValidationResult<string | null> {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false, error: "Description must be text." };
  }
  // Allow tabs and newlines in descriptions, reject other C0 controls and DEL.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    return { ok: false, error: "Description contains invalid characters." };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  if (trimmed.length > TEAM_DESCRIPTION_MAX_LENGTH) {
    return {
      ok: false,
      error: `Description must be ${TEAM_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
    };
  }

  return { ok: true, value: trimmed };
}

/**
 * Generates a random URL-safe invite code. Uses 12 random bytes rendered as
 * lowercase hex (24 characters), well within the accepted 8-32 range.
 */
export function generateInviteCode(): string {
  const bytes = new Uint8Array(TEAM_INVITE_CODE_BYTES);
  globalThis.crypto.getRandomValues(bytes);

  let code = "";
  for (const byte of bytes) {
    code += byte.toString(16).padStart(2, "0");
  }
  return code;
}

export function isValidInviteCode(value: unknown): value is string {
  return typeof value === "string" && TEAM_INVITE_CODE_PATTERN.test(value);
}

/** Trims and validates a user-supplied invite code; returns null if invalid. */
export function normalizeInviteCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return isValidInviteCode(trimmed) ? trimmed : null;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function teamJoinPath(inviteCode: string): string {
  return `/teams/join/${encodeURIComponent(inviteCode)}`;
}

export function isTeamRole(value: unknown): value is TeamRole {
  return (
    typeof value === "string" && (TEAM_ROLES as readonly string[]).includes(value)
  );
}

export function canManageTeam(role: unknown): boolean {
  return role === "owner" || role === "admin";
}

export function canDeleteTeam(role: unknown): boolean {
  return role === "owner";
}

export function canLeaveTeam(role: unknown): boolean {
  return role === "member" || role === "admin";
}

function fnv1a32(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Stable, privacy-preserving display alias for a member without a linked
 * Codeforces handle. Never derived from email or other account identifiers.
 */
export function memberFallbackAlias(userId: string | number | bigint): string {
  const hex = fnv1a32(String(userId)).toString(16).padStart(4, "0");
  return `Member-${hex.slice(-4)}`;
}

export function memberDisplayName(input: {
  userId: string | number | bigint;
  cfHandle?: string | null;
}): string {
  const handle =
    typeof input.cfHandle === "string" ? input.cfHandle.trim() : "";
  if (handle.length > 0) return handle;
  return memberFallbackAlias(input.userId);
}

export type TeamLeaderboardSortable = {
  userId: string;
  displayName: string;
  cfHandle?: string | null;
  cfRating?: number | null;
  contests: number;
  streak: number;
};

/**
 * A member is "rated" only when they have a linked handle AND a finite rating.
 * A numeric rating without a linked handle is never treated as rated, so it
 * cannot leak into team rankings.
 */
export function isRatedMember(member: {
  cfHandle?: string | null;
  cfRating?: number | null;
}): boolean {
  const handle =
    typeof member.cfHandle === "string" ? member.cfHandle.trim() : "";
  return (
    handle.length > 0 &&
    typeof member.cfRating === "number" &&
    Number.isFinite(member.cfRating)
  );
}

function compareLeaderboardMembers<T extends TeamLeaderboardSortable>(
  a: T,
  b: T,
): number {
  const aRated = isRatedMember(a);
  const bRated = isRatedMember(b);
  if (aRated !== bRated) return aRated ? -1 : 1;

  if (aRated && bRated) {
    const ratingDiff = Number(b.cfRating) - Number(a.cfRating);
    if (ratingDiff !== 0) return ratingDiff;
  }

  const streakDiff = b.streak - a.streak;
  if (streakDiff !== 0) return streakDiff;

  const contestsDiff = b.contests - a.contests;
  if (contestsDiff !== 0) return contestsDiff;

  const nameDiff = a.displayName.localeCompare(b.displayName, "en", {
    sensitivity: "base",
  });
  if (nameDiff !== 0) return nameDiff;

  return a.userId.localeCompare(b.userId);
}

/**
 * Returns a new array sorted for the team leaderboard: rated members by
 * rating descending first, unrated members last. Remaining ties fall back to
 * streak, contest count, display name, then user id for deterministic order.
 */
export function sortTeamLeaderboard<T extends TeamLeaderboardSortable>(
  members: readonly T[],
): T[] {
  return [...members].sort(compareLeaderboardMembers);
}
