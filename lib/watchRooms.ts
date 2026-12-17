/**
 * Pure helpers for Live Contest Watch Rooms.
 *
 * Kept free of Node-only imports, network access, and database access so route
 * handlers and client components can share validation, formatting, and privacy
 * projection rules.
 */

export const WATCH_ROOM_TITLE_MAX_LENGTH = 60;
export const WATCH_ROOM_CODE_LENGTH = 9;
export const WATCH_ROOM_CODE_MIN_LENGTH = 8;
export const WATCH_ROOM_CODE_MAX_LENGTH = 10;
/** Unambiguous uppercase alphabet: no I, O, 0, or 1. */
export const WATCH_ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const MAX_WATCH_ROOM_MEMBERS = 20;
export const MAX_OWNED_ACTIVE_WATCH_ROOMS = 10;

export const WATCH_ROOM_RETENTION_AFTER_END_MS = 24 * 60 * 60 * 1000;
export const WATCH_ROOM_MIN_LIFETIME_MS = 60 * 60 * 1000;

export const POLL_INTERVAL_LIVE_MS = 15_000;
export const POLL_INTERVAL_UPCOMING_MS = 15_000;

export const RECENT_WATCH_ROOMS_STORAGE_KEY = "cr_recent_watch_rooms";

export const WATCH_ROOM_FALLBACK_TITLE = "Watch room";
export const DUPLICATE_HANDLE_ERROR =
  "This Codeforces handle is already in the room";

export const CF_HANDLE_PATTERN = /^[A-Za-z0-9_.-]{1,32}$/;
export const CF_HANDLE_ERROR = "Enter a valid Codeforces handle.";

const ROOM_CODE_PATTERN = new RegExp(
  `^[A-HJ-NP-Z2-9]{${WATCH_ROOM_CODE_MIN_LENGTH},${WATCH_ROOM_CODE_MAX_LENGTH}}$`,
);
const POSTGRES_INT_MAX = 2_147_483_647;

export const WATCH_ROOM_ROLES = ["owner", "member"] as const;
export type WatchRoomRole = (typeof WATCH_ROOM_ROLES)[number];

export type WatchValidationResult<T = string> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export type RoomStatus = "upcoming" | "live" | "ended";

export type WatchRoomTime = string | number | Date | null | undefined;

export type PublicWatchRoomSummary = {
  title: string;
  contestName: string;
  contestStart: string | null;
  contestEnd: string | null;
  memberCount: number;
};

export type SanitizedWatchRoomMember = {
  cfHandle: string;
  role: WatchRoomRole;
  joinedAt: string | null;
  isSelf: boolean;
};

export type JoinEligibility =
  | { ok: true }
  | { ok: false; code: "room_full" | "handle_taken"; error: string };

// ---------------------------------------------------------------------------
// Room codes
// ---------------------------------------------------------------------------

/**
 * Generates a random uppercase room code (9 characters by default) using
 * rejection sampling so every character is uniformly distributed.
 */
export function generateRoomCode(length: number = WATCH_ROOM_CODE_LENGTH): string {
  if (
    !Number.isInteger(length) ||
    length < WATCH_ROOM_CODE_MIN_LENGTH ||
    length > WATCH_ROOM_CODE_MAX_LENGTH
  ) {
    throw new RangeError(
      `Room code length must be between ${WATCH_ROOM_CODE_MIN_LENGTH} and ${WATCH_ROOM_CODE_MAX_LENGTH}.`,
    );
  }

  const alphabet = WATCH_ROOM_CODE_ALPHABET;
  const limit = 256 - (256 % alphabet.length);
  const bytes = new Uint8Array(length * 2);
  let code = "";

  while (code.length < length) {
    globalThis.crypto.getRandomValues(bytes);
    for (let index = 0; index < bytes.length && code.length < length; index += 1) {
      const byte = bytes[index];
      if (byte === undefined || byte >= limit) continue;
      code += alphabet[byte % alphabet.length];
    }
  }

  return code;
}

export function isValidRoomCode(value: unknown): value is string {
  return typeof value === "string" && ROOM_CODE_PATTERN.test(value);
}

/** Trims and uppercases a room code; returns null when malformed. */
export function normalizeRoomCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return isValidRoomCode(normalized) ? normalized : null;
}

/**
 * Accepts either a raw room code or a watch URL (`/watch/CODE` or
 * `/watch/join/CODE`, absolute or relative) and returns the normalized code.
 */
export function extractRoomCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const direct = normalizeRoomCode(trimmed);
  if (direct) return direct;

  const match = /\/watch\/(?:join\/)?([A-Za-z0-9]{8,10})\/?(?:[?#].*)?$/i.exec(
    trimmed,
  );
  if (!match?.[1]) return null;
  return normalizeRoomCode(match[1]);
}

// ---------------------------------------------------------------------------
// Titles
// ---------------------------------------------------------------------------

function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, "");
}

/** Validates a required room title: strips control characters, trims, 1-60 chars. */
export function validateRoomTitle(value: unknown): WatchValidationResult {
  if (typeof value !== "string") {
    return { ok: false, error: "Room title is required." };
  }

  const cleaned = stripControlChars(value).trim();
  if (cleaned.length === 0) {
    return { ok: false, error: "Room title is required." };
  }
  if (cleaned.length > WATCH_ROOM_TITLE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Room title must be ${WATCH_ROOM_TITLE_MAX_LENGTH} characters or fewer.`,
    };
  }

  return { ok: true, value: cleaned };
}

/** Derives a safe default room title from the contest name, capped at 60 chars. */
export function defaultRoomTitle(contestName: string): string {
  const cleaned = String(contestName ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return WATCH_ROOM_FALLBACK_TITLE;
  if (cleaned.length <= WATCH_ROOM_TITLE_MAX_LENGTH) return cleaned;
  return `${cleaned.slice(0, WATCH_ROOM_TITLE_MAX_LENGTH - 1).trimEnd()}…`;
}

/**
 * Resolves an optional user-supplied title. Missing or blank titles fall back to
 * the contest name; supplied titles must be text and within the 60-char limit.
 */
export function resolveRoomTitle(
  rawTitle: unknown,
  contestName: string,
): WatchValidationResult {
  if (rawTitle === undefined || rawTitle === null) {
    return { ok: true, value: defaultRoomTitle(contestName) };
  }
  if (typeof rawTitle !== "string") {
    return { ok: false, error: "Room title must be text." };
  }
  if (stripControlChars(rawTitle).trim().length === 0) {
    return { ok: true, value: defaultRoomTitle(contestName) };
  }
  return validateRoomTitle(rawTitle);
}

// ---------------------------------------------------------------------------
// Codeforces handles
// ---------------------------------------------------------------------------

export function isValidCfHandle(value: unknown): value is string {
  return typeof value === "string" && CF_HANDLE_PATTERN.test(value.trim());
}

export function validateCfHandle(value: unknown): WatchValidationResult {
  if (typeof value !== "string") {
    return { ok: false, error: CF_HANDLE_ERROR };
  }
  const trimmed = value.trim();
  if (!CF_HANDLE_PATTERN.test(trimmed)) {
    return { ok: false, error: CF_HANDLE_ERROR };
  }
  return { ok: true, value: trimmed };
}

/** Canonical lowercase handle used for storage, dedupe, and CF matching. */
export function normalizeCfHandle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!CF_HANDLE_PATTERN.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

export function handlesMatch(a: unknown, b: unknown): boolean {
  const left = normalizeCfHandle(a);
  const right = normalizeCfHandle(b);
  return left !== null && right !== null && left === right;
}

/**
 * Normalizes, lowercases, dedupes, and sorts a list of handles. Used for
 * deterministic CF queries and cache keys.
 */
export function normalizeHandleList(handles: readonly unknown[]): string[] {
  const unique = new Set<string>();
  for (const handle of handles) {
    const normalized = normalizeCfHandle(handle);
    if (normalized) unique.add(normalized);
  }
  return Array.from(unique).sort();
}

// ---------------------------------------------------------------------------
// Contest ids
// ---------------------------------------------------------------------------

/** Accepts a positive 32-bit integer (number or digit string), else null. */
export function normalizeContestId(value: unknown): number | null {
  let candidate: number;
  if (typeof value === "number") {
    candidate = value;
  } else if (typeof value === "string" && /^[1-9]\d{0,9}$/.test(value.trim())) {
    candidate = Number(value.trim());
  } else {
    return null;
  }

  if (
    !Number.isSafeInteger(candidate) ||
    candidate <= 0 ||
    candidate > POSTGRES_INT_MAX
  ) {
    return null;
  }
  return candidate;
}

// ---------------------------------------------------------------------------
// Permissions & limits
// ---------------------------------------------------------------------------

export function isWatchRoomRole(value: unknown): value is WatchRoomRole {
  return (
    typeof value === "string" &&
    (WATCH_ROOM_ROLES as readonly string[]).includes(value)
  );
}

export function isRoomOwner(role: unknown): boolean {
  return role === "owner";
}

/** Only the owner can manage or close a watch room. */
export function canManageRoom(role: unknown): boolean {
  return isRoomOwner(role);
}

export function canLeaveRoom(role: unknown): boolean {
  return role === "member";
}

export function isRoomFull(memberCount: number): boolean {
  return (
    Number.isFinite(memberCount) && memberCount >= MAX_WATCH_ROOM_MEMBERS
  );
}

export function hasReachedOwnedRoomLimit(ownedActiveRooms: number): boolean {
  return (
    Number.isFinite(ownedActiveRooms) &&
    ownedActiveRooms >= MAX_OWNED_ACTIVE_WATCH_ROOMS
  );
}

/**
 * Decides whether a user may join a room. Existing members are always allowed
 * (idempotent rejoin); otherwise capacity and per-room handle uniqueness apply.
 */
export function checkJoinEligibility(input: {
  memberCount: number;
  alreadyMember: boolean;
  duplicateHandle: boolean;
}): JoinEligibility {
  if (input.alreadyMember) return { ok: true };
  if (isRoomFull(input.memberCount)) {
    return {
      ok: false,
      code: "room_full",
      error: `This watch room is full (${MAX_WATCH_ROOM_MEMBERS} members max).`,
    };
  }
  if (input.duplicateHandle) {
    return {
      ok: false,
      code: "handle_taken",
      error: DUPLICATE_HANDLE_ERROR,
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// URLs
// ---------------------------------------------------------------------------

export function watchRoomPath(code: string): string {
  return `/watch/${encodeURIComponent(code)}`;
}

export function watchRoomInvitePath(code: string): string {
  return `/watch/join/${encodeURIComponent(code)}`;
}

/** Absolute invite URL when an origin is supplied, otherwise the relative path. */
export function watchRoomInviteUrl(
  code: string,
  origin?: string | null,
): string {
  const path = watchRoomInvitePath(code);
  const trimmed = typeof origin === "string" ? origin.trim().replace(/\/+$/, "") : "";
  return trimmed ? `${trimmed}${path}` : path;
}

// ---------------------------------------------------------------------------
// Time, status, countdowns
// ---------------------------------------------------------------------------

function resolveNowMs(now: Date | number): number {
  if (now instanceof Date) {
    const value = now.getTime();
    return Number.isFinite(value) ? value : Date.now();
  }
  return Number.isFinite(now) ? now : Date.now();
}

/** Parses a Date / ISO string / epoch-ms value to finite epoch milliseconds. */
export function toTimestampMs(value: WatchRoomTime): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toIsoOrNull(value: unknown): string | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const ms = toTimestampMs(value);
  return ms === null ? null : new Date(ms).toISOString();
}

export function getWatchRoomStatus(
  contestStart: WatchRoomTime,
  contestEnd: WatchRoomTime,
  now: Date | number = Date.now(),
): RoomStatus {
  const nowMs = resolveNowMs(now);
  const startMs = toTimestampMs(contestStart);
  const endMs = toTimestampMs(contestEnd);

  if (startMs !== null) {
    if (nowMs < startMs) return "upcoming";
    if (endMs !== null && nowMs >= endMs) return "ended";
    return "live";
  }
  if (endMs !== null && nowMs >= endMs) return "ended";
  return "upcoming";
}

export function roomStatusLabel(status: RoomStatus): string {
  if (status === "live") return "Live";
  if (status === "ended") return "Ended";
  return "Upcoming";
}

/**
 * Formats a non-negative duration in compact day/hour/minute/second units.
 * Examples: "1d 2h 5m", "2h 15m 03s", "14m 05s", "45s".
 */
export function formatCountdown(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return "0s";

  const totalSeconds = Math.floor(milliseconds / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`;
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`;
  return `${seconds}s`;
}

export function roomCountdownLabel(
  status: RoomStatus,
  contestStart: WatchRoomTime,
  contestEnd: WatchRoomTime,
  now: Date | number = Date.now(),
): string {
  if (status === "ended") return "Contest ended";
  const nowMs = resolveNowMs(now);
  if (status === "live") {
    const endMs = toTimestampMs(contestEnd);
    return endMs === null
      ? "Live now"
      : `Live now — ends in ${formatCountdown(endMs - nowMs)}`;
  }
  const startMs = toTimestampMs(contestStart);
  return startMs === null
    ? "Starts soon"
    : `Starts in ${formatCountdown(startMs - nowMs)}`;
}

/** Formats a Codeforces problem solve time (seconds) as m:ss or h:mm:ss. */
export function formatProblemTime(seconds: number | null | undefined): string {
  if (
    typeof seconds !== "number" ||
    !Number.isFinite(seconds) ||
    seconds < 0
  ) {
    return "—";
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const secs = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(secs)}`;
  return `${minutes}:${pad(secs)}`;
}

/** Formats standings points without noisy trailing zeros. */
export function formatPoints(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

/**
 * Rooms stay visible until 24 hours after the contest ends (always at least one
 * hour after creation so a freshly created room is never born expired).
 */
export function computeRoomExpiresAt(
  contestEnd: WatchRoomTime,
  now: Date | number = Date.now(),
): Date {
  const nowMs = resolveNowMs(now);
  const endMs = toTimestampMs(contestEnd);
  if (endMs === null) {
    return new Date(nowMs + WATCH_ROOM_RETENTION_AFTER_END_MS);
  }
  return new Date(
    Math.max(
      endMs + WATCH_ROOM_RETENTION_AFTER_END_MS,
      nowMs + WATCH_ROOM_MIN_LIFETIME_MS,
    ),
  );
}

// ---------------------------------------------------------------------------
// Polling
// ---------------------------------------------------------------------------

/** Poll interval for a room status; ended rooms stop polling (null). */
export function getPollIntervalMs(status: RoomStatus): number | null {
  if (status === "ended") return null;
  if (status === "upcoming") return POLL_INTERVAL_UPCOMING_MS;
  return POLL_INTERVAL_LIVE_MS;
}

export function shouldPausePolling(status: RoomStatus, hidden: boolean): boolean {
  return hidden || status === "ended";
}

// ---------------------------------------------------------------------------
// Local storage helpers (safe parse)
// ---------------------------------------------------------------------------

/** Parses stored recent room codes defensively; never throws. */
export function parseRecentRoomCodes(
  raw: string | null | undefined,
  max = 5,
): string[] {
  if (typeof raw !== "string" || raw.trim().length === 0) return [];
  if (!Number.isFinite(max) || max <= 0) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const codes: string[] = [];
  for (const item of parsed) {
    const code = normalizeRoomCode(item);
    if (code && !codes.includes(code)) {
      codes.push(code);
      if (codes.length >= Math.floor(max)) break;
    }
  }
  return codes;
}

export function serializeRecentRoomCodes(
  codes: readonly unknown[],
  max = 5,
): string {
  return JSON.stringify(buildRecentRoomList(codes, max));
}

function buildRecentRoomList(codes: readonly unknown[], max: number): string[] {
  if (!Number.isFinite(max) || max <= 0) return [];
  const limit = Math.floor(max);
  const normalized: string[] = [];
  for (const item of codes) {
    const code = normalizeRoomCode(item);
    if (code && !normalized.includes(code)) {
      normalized.push(code);
      if (normalized.length >= limit) break;
    }
  }
  return normalized;
}

/** Adds a valid code to the front of the recent list, deduped and bounded. */
export function addRecentRoomCode(
  existing: readonly string[],
  code: unknown,
  max = 5,
): string[] {
  const normalizedCode = normalizeRoomCode(code);
  const base = buildRecentRoomList(existing, max);
  if (!normalizedCode) return base;
  return buildRecentRoomList(
    [normalizedCode, ...base.filter((item) => item !== normalizedCode)],
    max,
  );
}

// ---------------------------------------------------------------------------
// Projections (privacy-preserving)
// ---------------------------------------------------------------------------

/**
 * Public invite landing summary: only title, contest name/time, and member
 * count. Extra database fields (owner ids, emails, handles) are dropped.
 */
export function projectPublicRoomSummary(
  room: Record<string, unknown>,
): PublicWatchRoomSummary {
  const rawTitle = room.title;
  const title =
    typeof rawTitle === "string" && rawTitle.trim().length > 0
      ? rawTitle.trim()
      : WATCH_ROOM_FALLBACK_TITLE;
  const rawContestName =
    room.contestName !== undefined ? room.contestName : room.contest_name;
  const contestName =
    typeof rawContestName === "string" && rawContestName.trim().length > 0
      ? rawContestName.trim()
      : "Codeforces contest";
  const rawStart =
    room.contestStart !== undefined ? room.contestStart : room.contest_start;
  const rawEnd = room.contestEnd !== undefined ? room.contestEnd : room.contest_end;
  const rawCount =
    room.memberCount !== undefined ? room.memberCount : room.member_count;
  const count = Number(rawCount);

  return {
    title,
    contestName,
    contestStart: toIsoOrNull(rawStart),
    contestEnd: toIsoOrNull(rawEnd),
    memberCount:
      Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
  };
}

/**
 * Returns a fresh member object containing only display-safe fields. It never
 * copies email addresses, user ids, or other unknown database columns.
 */
export function sanitizeRoomMemberRow(
  row: Record<string, unknown>,
  options: { isSelf?: boolean } = {},
): SanitizedWatchRoomMember {
  const rawHandle = row.cf_handle !== undefined ? row.cf_handle : row.cfHandle;
  const normalized = normalizeCfHandle(rawHandle);
  const cfHandle =
    normalized ??
    (typeof rawHandle === "string" ? rawHandle.trim().toLowerCase() : "");
  const rawRole = row.role;
  const rawJoined =
    row.joined_at !== undefined ? row.joined_at : row.joinedAt;
  const joinedMs = toTimestampMs(
    typeof rawJoined === "string" || rawJoined instanceof Date || typeof rawJoined === "number"
      ? rawJoined
      : null,
  );

  return {
    cfHandle,
    role: isWatchRoomRole(rawRole) ? rawRole : "member",
    joinedAt: joinedMs === null ? null : new Date(joinedMs).toISOString(),
    isSelf: options.isSelf ?? row.isSelf === true,
  };
}

// ---------------------------------------------------------------------------
// Hub ordering
// ---------------------------------------------------------------------------

/**
 * Orders rooms for the hub: live first, then upcoming (soonest first), then
 * ended (most recently ended first).
 */
export function sortWatchRoomsByActivity<
  T extends {
    contestStart?: string | null;
    contestEnd?: string | null;
  },
>(rooms: readonly T[], now: Date | number = Date.now()): T[] {
  const priority: Record<RoomStatus, number> = {
    live: 0,
    upcoming: 1,
    ended: 2,
  };

  return rooms
    .map((room, index) => ({
      room,
      index,
      status: getWatchRoomStatus(room.contestStart, room.contestEnd, now),
    }))
    .sort((a, b) => {
      const diff = priority[a.status] - priority[b.status];
      if (diff !== 0) return diff;

      const aStart = toTimestampMs(a.room.contestStart);
      const bStart = toTimestampMs(b.room.contestStart);
      const aEnd = toTimestampMs(a.room.contestEnd);
      const bEnd = toTimestampMs(b.room.contestEnd);

      if (a.status === "ended") {
        if (aEnd !== null && bEnd !== null && aEnd !== bEnd) return bEnd - aEnd;
      } else {
        if (aStart !== null && bStart !== null && aStart !== bStart) {
          return aStart - bStart;
        }
        if (aStart === null && bStart !== null) return 1;
        if (aStart !== null && bStart === null) return -1;
      }
      return a.index - b.index;
    })
    .map((entry) => entry.room);
}
