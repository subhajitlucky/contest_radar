export const COMMUNITY_REGIONS = [
  "global",
  "india",
  "us",
  "europe",
  "asia",
  "africa",
  "oceania",
  "other",
] as const;

export type CommunityRegion = (typeof COMMUNITY_REGIONS)[number];

export const COMMUNITY_REGION_LABELS: Record<CommunityRegion, string> = {
  global: "Global",
  india: "India",
  us: "United States",
  europe: "Europe",
  asia: "Asia",
  africa: "Africa",
  oceania: "Oceania",
  other: "Other",
};

export const COMMUNITY_MODES = ["online", "offline", "hybrid"] as const;

export type CommunityMode = (typeof COMMUNITY_MODES)[number];

export const COMMUNITY_MODE_LABELS: Record<CommunityMode, string> = {
  online: "Online",
  offline: "In person",
  hybrid: "Hybrid",
};

export const COMMUNITY_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "archived",
] as const;

export type CommunityStatus = (typeof COMMUNITY_STATUSES)[number];

export const COMMUNITY_STATUS_LABELS: Record<CommunityStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  archived: "Archived",
};

export const COMMUNITY_TAG_SUGGESTIONS = [
  "hackathon",
  "college-fest",
  "icpc",
  "ai",
  "web",
  "mobile",
  "open-source",
  "ctf",
  "data-science",
  "startup",
] as const;

export const COMMUNITY_MODERATION_ACTIONS = [
  "approve",
  "reject",
  "verify",
  "unverify",
  "archive",
] as const;

export type CommunityModerationAction =
  (typeof COMMUNITY_MODERATION_ACTIONS)[number];

export const COMMUNITY_TITLE_MIN = 5;
export const COMMUNITY_TITLE_MAX = 120;
export const COMMUNITY_DESCRIPTION_MIN = 20;
export const COMMUNITY_DESCRIPTION_MAX = 2000;
export const COMMUNITY_URL_MAX = 500;
export const COMMUNITY_ORGANIZER_MIN = 2;
export const COMMUNITY_ORGANIZER_MAX = 80;
export const COMMUNITY_LOCATION_MIN = 2;
export const COMMUNITY_LOCATION_MAX = 120;
export const COMMUNITY_SHORT_FIELD_MAX = 120;
export const COMMUNITY_SUBMITTER_MIN = 2;
export const COMMUNITY_SUBMITTER_MAX = 80;
export const COMMUNITY_TAG_MIN = 2;
export const COMMUNITY_TAG_MAX = 24;
export const COMMUNITY_TAGS_MAX = 8;
export const COMMUNITY_REASON_MIN = 3;
export const COMMUNITY_REASON_MAX = 300;
export const COMMUNITY_MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
export const COMMUNITY_START_PAST_TOLERANCE_MS = 60 * 60 * 1000;
export const COMMUNITY_LIST_LIMIT_DEFAULT = 20;
export const COMMUNITY_LIST_LIMIT_MAX = 50;
export const COMMUNITY_MODERATION_LIMIT_DEFAULT = 50;
export const COMMUNITY_MODERATION_LIMIT_MAX = 100;
export const COMMUNITY_CALENDAR_LIMIT_DEFAULT = 200;
export const COMMUNITY_CALENDAR_LIMIT_MAX = 200;

export const COMMUNITY_HONEYPOT_FIELD = "website";
export const VOTER_COOKIE = "cr_voter";
export const COMMUNITY_MODERATION_TOKEN_ENV = "COMMUNITY_MODERATION_TOKEN";
export const COMMUNITY_MODERATION_STORAGE_KEY =
  "contestradar:community:moderation:v1";

export type CommunityContestBase = {
  id: string;
  title: string;
  description: string;
  url: string;
  organizer: string | null;
  startTime: string;
  endTime: string;
  mode: CommunityMode;
  location: string | null;
  region: CommunityRegion;
  tags: string[];
  eligibility: string | null;
  prize: string | null;
  status: CommunityStatus;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CommunityContestPublic = CommunityContestBase & {
  upvoteCount: number;
  hasVoted: boolean;
};

export type CommunityContestModeration = CommunityContestBase & {
  upvoteCount: number;
  submitterName: string | null;
  rejectionReason: string | null;
  moderatedAt: string | null;
};

export type CommunityCalendarEvent = {
  id: string;
  title: string;
  description: string;
  url: string;
  organizer: string | null;
  startTime: string;
  endTime: string;
  mode: CommunityMode;
  location: string | null;
  region: CommunityRegion;
  tags: string[];
};

export type CommunitySubmissionValue = {
  title: string;
  description: string;
  url: string;
  organizer: string | null;
  startTime: string;
  endTime: string;
  mode: CommunityMode;
  location: string | null;
  region: CommunityRegion;
  tags: string[];
  eligibility: string | null;
  prize: string | null;
  submitterName: string | null;
};

export type CommunityFieldErrors = Partial<
  Record<
    | "form"
    | "title"
    | "description"
    | "url"
    | "organizer"
    | "startTime"
    | "endTime"
    | "mode"
    | "location"
    | "region"
    | "tags"
    | "eligibility"
    | "prize"
    | "submitterName"
    | "honeypot",
    string
  >
>;

export type CommunitySubmissionResult =
  | { ok: true; value: CommunitySubmissionValue }
  | { ok: false; errors: CommunityFieldErrors };

export type CommunityListFilters = {
  q: string;
  mode: CommunityMode | null;
  region: CommunityRegion | null;
  tag: string | null;
  timeframe: "upcoming" | "all";
  includePast: boolean;
  status: CommunityStatus | "all";
  limit: number;
  offset: number;
};

export type CommunityModerationQuery = {
  status: CommunityStatus | "all";
  limit: number;
  offset: number;
};

export type CommunityCalendarParams = {
  contestId: string | null;
  mode: CommunityMode | null;
  region: CommunityRegion | null;
  tag: string | null;
  limit: number;
};

export function isCommunityMode(value: unknown): value is CommunityMode {
  return (
    typeof value === "string" &&
    (COMMUNITY_MODES as readonly string[]).includes(value)
  );
}

export function isCommunityRegion(value: unknown): value is CommunityRegion {
  return (
    typeof value === "string" &&
    (COMMUNITY_REGIONS as readonly string[]).includes(value)
  );
}

export function isCommunityStatus(value: unknown): value is CommunityStatus {
  return (
    typeof value === "string" &&
    (COMMUNITY_STATUSES as readonly string[]).includes(value)
  );
}

export function countChars(value: string): number {
  return Array.from(value).length;
}

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizePlainText(
  value: string,
  options: { multiline?: boolean } = {},
): string {
  const withoutControls = value.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS_RE, "");

  if (!options.multiline) {
    return withoutControls
      .replace(/[\n\t]+/g, " ")
      .replace(/[ \u00a0]{2,}/g, " ")
      .trim();
  }

  return withoutControls
    .replace(/\t/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \u00a0]{2,}/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function truncateCommunityText(value: string, maxLength: number): string {
  const limit = Number.isFinite(maxLength) ? Math.max(1, Math.floor(maxLength)) : 1;
  const compact = value.replace(/\s+/g, " ").trim();
  if (countChars(compact) <= limit) return compact;
  return `${Array.from(compact).slice(0, Math.max(0, limit - 1)).join("").trimEnd()}…`;
}

export function normalizeCommunityTag(raw: string): string | null {
  if (typeof raw !== "string") return null;

  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (
    normalized.length < COMMUNITY_TAG_MIN ||
    normalized.length > COMMUNITY_TAG_MAX ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)
  ) {
    return null;
  }

  return normalized;
}

function isPrivateOrReservedIpv4(host: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return true;

  const octets = match.slice(1).map((part) => Number.parseInt(part, 10));
  if (octets.some((octet) => octet < 0 || octet > 255)) return true;

  const [a, b, c] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function isPrivateOrReservedIpv6(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  if (lower.startsWith("::")) return true; // IPv4-mapped/compatible forms
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
  if (/^fe[89ab]/.test(lower)) return true; // link-local
  if (lower.startsWith("ff")) return true; // multicast
  return false;
}

export function validateCommunityUrl(
  value: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  const invalid = (error: string) => ({ ok: false as const, error });

  if (typeof value !== "string") {
    return invalid("Enter the official contest link (https://…).");
  }

  const trimmed = value.trim();
  if (!trimmed) return invalid("Contest link is required.");
  if (trimmed.length > COMMUNITY_URL_MAX) {
    return invalid(`Contest link must be ${COMMUNITY_URL_MAX} characters or fewer.`);
  }
  if (/\s/.test(trimmed)) return invalid("Enter a valid https:// link.");

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return invalid("Enter a valid https:// link.");
  }

  if (parsed.protocol !== "https:") {
    return invalid("Contest link must use https://.");
  }
  if (parsed.username || parsed.password) {
    return invalid("Links with usernames or passwords are not allowed.");
  }

  let host = parsed.hostname.toLowerCase();
  if (!host) return invalid("Enter a valid https:// link.");

  if (host.startsWith("[") && host.endsWith("]")) {
    const inner = host.slice(1, -1);
    if (!inner || isPrivateOrReservedIpv6(inner)) {
      return invalid("Contest link must point to a public website.");
    }
  } else {
    host = host.replace(/\.+$/, "");
    if (!host) return invalid("Enter a valid https:// link.");
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".localdomain") ||
      host.endsWith(".internal") ||
      host.endsWith(".home.arpa")
    ) {
      return invalid("Contest link must point to a public website.");
    }

    if (/^\d+(?:\.\d+)*$/.test(host)) {
      if (
        !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
        isPrivateOrReservedIpv4(host)
      ) {
        return invalid("Contest link must point to a public website.");
      }
    } else if (!host.includes(".")) {
      return invalid("Contest link must point to a public website.");
    }
  }

  if (parsed.href.length > COMMUNITY_URL_MAX) {
    return invalid(`Contest link must be ${COMMUNITY_URL_MAX} characters or fewer.`);
  }

  return { ok: true, value: parsed.href };
}

const ISO_DATE_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})$/;

export function parseCommunityIsoDate(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < 16 || trimmed.length > 40) return null;

  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) return null;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);
  const second = match[6] ? Number.parseInt(match[6], 10) : 0;
  const zone = match[8];

  if (month < 1 || month > 12) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;

  if (zone !== "Z") {
    const raw = zone.slice(1).replace(":", "");
    const offsetHours = Number.parseInt(raw.slice(0, 2), 10);
    const offsetMinutes = Number.parseInt(raw.slice(2, 4), 10);
    if (offsetHours > 23 || offsetMinutes > 59) return null;
  }

  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function hasHoneypotValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return true;
}

function validateOptionalText(
  raw: unknown,
  label: string,
  min: number,
  max: number,
  multiline = false,
): { value: string | null; error?: string } {
  if (raw === undefined || raw === null) return { value: null };
  if (typeof raw !== "string") return { value: null, error: `${label} must be text.` };

  const cleaned = sanitizePlainText(raw, { multiline });
  if (!cleaned) return { value: null };

  const length = countChars(cleaned);
  if (length < min || length > max) {
    return { value: null, error: `${label} must be ${min}–${max} characters.` };
  }

  return { value: cleaned };
}

function extractRawTags(value: unknown): { tags: string[]; error?: string } {
  if (value === undefined || value === null) return { tags: [] };

  if (Array.isArray(value)) {
    const tags: string[] = [];
    for (const item of value) {
      if (typeof item !== "string") {
        return { tags: [], error: "Tags must be a list of short labels." };
      }
      const trimmed = item.trim();
      if (trimmed) tags.push(trimmed);
    }
    return { tags };
  }

  if (typeof value === "string") {
    return {
      tags: value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    };
  }

  return { tags: [], error: "Tags must be a list of short labels." };
}

export function validateCommunitySubmission(
  raw: unknown,
  now: Date | number = new Date(),
): CommunitySubmissionResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: { form: "Invalid submission." } };
  }

  const record = raw as Record<string, unknown>;
  if (
    hasHoneypotValue(record[COMMUNITY_HONEYPOT_FIELD]) ||
    hasHoneypotValue(record.honeypot)
  ) {
    return { ok: false, errors: { honeypot: "Submission rejected." } };
  }

  const errors: CommunityFieldErrors = {};

  const title = typeof record.title === "string"
    ? sanitizePlainText(record.title, { multiline: false })
    : "";
  if (!title) {
    errors.title = "Title is required.";
  } else {
    const titleLength = countChars(title);
    if (titleLength < COMMUNITY_TITLE_MIN || titleLength > COMMUNITY_TITLE_MAX) {
      errors.title = `Title must be ${COMMUNITY_TITLE_MIN}–${COMMUNITY_TITLE_MAX} characters.`;
    }
  }

  const description = typeof record.description === "string"
    ? sanitizePlainText(record.description, { multiline: true })
    : "";
  if (!description) {
    errors.description = "Description is required.";
  } else {
    const descriptionLength = countChars(description);
    if (
      descriptionLength < COMMUNITY_DESCRIPTION_MIN ||
      descriptionLength > COMMUNITY_DESCRIPTION_MAX
    ) {
      errors.description = `Description must be ${COMMUNITY_DESCRIPTION_MIN}–${COMMUNITY_DESCRIPTION_MAX} characters.`;
    }
  }

  const urlResult = validateCommunityUrl(record.url);
  if (!urlResult.ok) errors.url = urlResult.error;

  const organizerResult = validateOptionalText(
    record.organizer,
    "Organizer",
    COMMUNITY_ORGANIZER_MIN,
    COMMUNITY_ORGANIZER_MAX,
  );
  if (organizerResult.error) errors.organizer = organizerResult.error;

  const eligibilityResult = validateOptionalText(
    record.eligibility,
    "Eligibility",
    1,
    COMMUNITY_SHORT_FIELD_MAX,
  );
  if (eligibilityResult.error) errors.eligibility = eligibilityResult.error;

  const prizeResult = validateOptionalText(
    record.prize,
    "Prize",
    1,
    COMMUNITY_SHORT_FIELD_MAX,
  );
  if (prizeResult.error) errors.prize = prizeResult.error;

  const submitterNameResult = validateOptionalText(
    record.submitterName,
    "Submitter name",
    COMMUNITY_SUBMITTER_MIN,
    COMMUNITY_SUBMITTER_MAX,
  );
  if (submitterNameResult.error) errors.submitterName = submitterNameResult.error;

  let mode: CommunityMode = "online";
  if (record.mode !== undefined && record.mode !== null && record.mode !== "") {
    const rawMode = typeof record.mode === "string"
      ? record.mode.trim().toLowerCase()
      : "";
    if (isCommunityMode(rawMode)) {
      mode = rawMode;
    } else {
      errors.mode = "Choose online, offline, or hybrid.";
    }
  }

  let region: CommunityRegion = "global";
  if (record.region !== undefined && record.region !== null && record.region !== "") {
    const rawRegion = typeof record.region === "string"
      ? record.region.trim().toLowerCase()
      : "";
    if (isCommunityRegion(rawRegion)) {
      region = rawRegion;
    } else {
      errors.region = "Choose a supported region.";
    }
  }

  const locationResult = validateOptionalText(
    record.location,
    "Location",
    COMMUNITY_LOCATION_MIN,
    COMMUNITY_LOCATION_MAX,
  );
  if (locationResult.error) errors.location = locationResult.error;

  if (
    (mode === "offline" || mode === "hybrid") &&
    !locationResult.error &&
    !locationResult.value
  ) {
    errors.location = "Location is required for in-person or hybrid contests.";
  }

  const nowMs = now instanceof Date ? now.getTime() : now;
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();

  let startMs: number | null = null;
  let endMs: number | null = null;
  let startIso: string | null = null;
  let endIso: string | null = null;

  if (typeof record.startTime !== "string" || !record.startTime.trim()) {
    errors.startTime = "Start time is required.";
  } else {
    startMs = parseCommunityIsoDate(record.startTime);
    if (startMs === null) {
      errors.startTime = "Enter a valid start date and time (ISO 8601).";
    } else {
      startIso = new Date(startMs).toISOString();
      if (startMs <= safeNow - COMMUNITY_START_PAST_TOLERANCE_MS) {
        errors.startTime =
          "Start time must be in the future (or within the last hour for a live event).";
      }
    }
  }

  if (typeof record.endTime !== "string" || !record.endTime.trim()) {
    errors.endTime = "End time is required.";
  } else {
    endMs = parseCommunityIsoDate(record.endTime);
    if (endMs === null) {
      errors.endTime = "Enter a valid end date and time (ISO 8601).";
    } else {
      endIso = new Date(endMs).toISOString();
      if (endMs <= safeNow) {
        errors.endTime = "End time must be in the future.";
      }
    }
  }

  if (startMs !== null && endMs !== null) {
    if (endMs <= startMs) {
      errors.endTime = "End time must be after the start time.";
    } else if (endMs - startMs > COMMUNITY_MAX_DURATION_MS) {
      errors.endTime = "Contests can run for at most 30 days.";
    }
  }

  let tags: string[] = [];
  const rawTags = extractRawTags(record.tags);
  if (rawTags.error) {
    errors.tags = rawTags.error;
  } else if (rawTags.tags.length > 0) {
    const normalized = new Set<string>();
    let invalidTag = false;
    for (const rawTag of rawTags.tags) {
      const tag = normalizeCommunityTag(rawTag);
      if (!tag) {
        invalidTag = true;
        break;
      }
      normalized.add(tag);
    }
    if (invalidTag) {
      errors.tags = `Tags must be ${COMMUNITY_TAG_MIN}–${COMMUNITY_TAG_MAX} characters using lowercase letters, numbers, and hyphens.`;
    } else if (normalized.size > COMMUNITY_TAGS_MAX) {
      errors.tags = `Use at most ${COMMUNITY_TAGS_MAX} tags.`;
    } else {
      tags = [...normalized];
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      title,
      description,
      url: urlResult.ok ? urlResult.value : "",
      organizer: organizerResult.value,
      startTime: startIso ?? "",
      endTime: endIso ?? "",
      mode,
      location: locationResult.value,
      region,
      tags,
      eligibility: eligibilityResult.value,
      prize: prizeResult.value,
      submitterName: submitterNameResult.value,
    },
  };
}

function parseIntegerParam(value: string | null, fallback: number): number {
  if (value === null) return fallback;
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function parseCommunityQuery(params: URLSearchParams): CommunityListFilters {
  const q = truncateCommunityQuery(params.get("q") ?? "");
  const modeRaw = (params.get("mode") ?? "").trim().toLowerCase();
  const regionRaw = (params.get("region") ?? "").trim().toLowerCase();
  const tagRaw = params.get("tag");
  const timeframeRaw = (params.get("timeframe") ?? "").trim().toLowerCase();
  const includePastRaw = (
    params.get("includePast") ??
    params.get("include_past") ??
    ""
  )
    .trim()
    .toLowerCase();
  const statusRaw = (params.get("status") ?? "").trim().toLowerCase();

  const includePast =
    includePastRaw === "1" ||
    includePastRaw === "true" ||
    timeframeRaw === "all";

  const status: CommunityStatus | "all" =
    isCommunityStatus(statusRaw) || statusRaw === "all" ? statusRaw : "all";

  const limit = clampInt(
    parseIntegerParam(params.get("limit"), COMMUNITY_LIST_LIMIT_DEFAULT),
    1,
    COMMUNITY_LIST_LIMIT_MAX,
  );
  const offset = clampInt(
    parseIntegerParam(params.get("offset"), 0),
    0,
    1_000_000,
  );

  return {
    q,
    mode: isCommunityMode(modeRaw) ? modeRaw : null,
    region: isCommunityRegion(regionRaw) ? regionRaw : null,
    tag: tagRaw ? normalizeCommunityTag(tagRaw) : null,
    timeframe: includePast ? "all" : "upcoming",
    includePast,
    status,
    limit,
    offset,
  };
}

export function truncateCommunityQuery(value: string): string {
  const cleaned = sanitizePlainText(value, { multiline: false });
  return Array.from(cleaned).slice(0, 100).join("");
}

export function parseCommunityModerationStatus(
  value: unknown,
  fallback: CommunityStatus | "all" = "pending",
): CommunityStatus | "all" {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "all") return "all";
  return isCommunityStatus(normalized) ? normalized : fallback;
}

export function parseCommunityModerationQuery(
  params: URLSearchParams,
): CommunityModerationQuery {
  const rawStatus = params.get("status");
  const status =
    rawStatus === null || rawStatus.trim() === ""
      ? "pending"
      : parseCommunityModerationStatus(rawStatus, "pending");
  const limit = clampInt(
    parseIntegerParam(
      params.get("limit"),
      COMMUNITY_MODERATION_LIMIT_DEFAULT,
    ),
    1,
    COMMUNITY_MODERATION_LIMIT_MAX,
  );
  const offset = clampInt(
    parseIntegerParam(params.get("offset"), 0),
    0,
    1_000_000,
  );
  return { status, limit, offset };
}

export function parseCommunityCalendarParams(
  params: URLSearchParams,
): CommunityCalendarParams {
  const contestIdRaw = params.get("contestId");
  const contestId =
    contestIdRaw && contestIdRaw.trim()
      ? contestIdRaw.trim().slice(0, 64)
      : null;
  const modeRaw = (params.get("mode") ?? "").trim().toLowerCase();
  const regionRaw = (params.get("region") ?? "").trim().toLowerCase();
  const tagRaw = params.get("tag");
  const limit = clampInt(
    parseIntegerParam(params.get("limit"), COMMUNITY_CALENDAR_LIMIT_DEFAULT),
    1,
    COMMUNITY_CALENDAR_LIMIT_MAX,
  );

  return {
    contestId,
    mode: isCommunityMode(modeRaw) ? modeRaw : null,
    region: isCommunityRegion(regionRaw) ? regionRaw : null,
    tag: tagRaw ? normalizeCommunityTag(tagRaw) : null,
    limit,
  };
}

function toTimeMs(value: Date | number): number {
  const ms = value instanceof Date ? value.getTime() : value;
  return Number.isFinite(ms) ? ms : Date.now();
}

export function isCommunityContestUpcoming(
  contest: Pick<CommunityContestBase, "endTime">,
  now: Date | number = new Date(),
): boolean {
  const endMs = Date.parse(contest.endTime);
  return Number.isFinite(endMs) && endMs > toTimeMs(now);
}

export function sortCommunityContests<
  T extends { startTime: string; title: string; id?: string },
>(contests: readonly T[]): T[] {
  return [...contests].sort((a, b) => {
    const aStart = Date.parse(a.startTime);
    const bStart = Date.parse(b.startTime);
    const aSafe = Number.isFinite(aStart) ? aStart : Number.MAX_SAFE_INTEGER;
    const bSafe = Number.isFinite(bStart) ? bStart : Number.MAX_SAFE_INTEGER;
    if (aSafe !== bSafe) return aSafe - bSafe;
    const titleCompare = a.title.localeCompare(b.title);
    if (titleCompare !== 0) return titleCompare;
    return (a.id ?? "").localeCompare(b.id ?? "");
  });
}

export function filterCommunityContests<T extends CommunityContestPublic>(
  contests: readonly T[],
  filters: Partial<CommunityListFilters> = {},
  now: Date | number = new Date(),
): T[] {
  const nowMs = toTimeMs(now);
  const includePast = filters.includePast === true || filters.timeframe === "all";
  const mode = filters.mode ?? null;
  const region = filters.region ?? null;
  const tag = filters.tag ?? null;
  const qTokens = sanitizePlainText(filters.q ?? "", { multiline: false })
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const matched = contests.filter((contest) => {
    if (contest.status !== "approved") return false;

    if (!includePast) {
      const endMs = Date.parse(contest.endTime);
      if (!Number.isFinite(endMs) || endMs <= nowMs) return false;
    }
    if (mode && contest.mode !== mode) return false;
    if (region && contest.region !== region) return false;
    if (tag && !contest.tags.includes(tag)) return false;

    if (qTokens.length > 0) {
      const haystack = [
        contest.title,
        contest.organizer ?? "",
        contest.description,
        contest.location ?? "",
        contest.region,
        COMMUNITY_REGION_LABELS[contest.region] ?? contest.region,
        contest.mode,
        COMMUNITY_MODE_LABELS[contest.mode] ?? contest.mode,
        contest.tags.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      if (!qTokens.every((token) => haystack.includes(token))) return false;
    }

    return true;
  });

  return sortCommunityContests(matched);
}

export function paginateCommunityContests<T>(
  items: readonly T[],
  limit: number,
  offset: number,
): { items: T[]; total: number; hasMore: boolean } {
  const safeLimit = clampInt(
    Number.isFinite(limit) ? limit : COMMUNITY_LIST_LIMIT_DEFAULT,
    1,
    COMMUNITY_LIST_LIMIT_MAX,
  );
  const safeOffset = clampInt(Number.isFinite(offset) ? offset : 0, 0, 1_000_000);
  const page = items.slice(safeOffset, safeOffset + safeLimit);
  return {
    items: page,
    total: items.length,
    hasMore: safeOffset + page.length < items.length,
  };
}

export function filterCommunityEventsForWindow<
  T extends { startTime: string; endTime: string },
>(
  events: readonly T[],
  days: number | null,
  now: Date | number = new Date(),
): T[] {
  if (days === null) return [...events];
  if (!Number.isFinite(days) || days <= 0) return [];
  const nowMs = toTimeMs(now);
  const windowMs = days * 24 * 60 * 60 * 1000;
  return events.filter((event) => {
    const startMs = Date.parse(event.startTime);
    const endMs = Date.parse(event.endTime);
    return (
      Number.isFinite(startMs) &&
      Number.isFinite(endMs) &&
      endMs >= nowMs &&
      startMs <= nowMs + windowMs
    );
  });
}

export function normalizeVoteCount(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value));
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  return 0;
}

export function applyCommunityVoteState<T extends object>(
  contest: T,
  upvoteCount: unknown,
  hasVoted: unknown,
): T & { upvoteCount: number; hasVoted: boolean } {
  return {
    ...contest,
    upvoteCount: normalizeVoteCount(upvoteCount),
    hasVoted: hasVoted === true,
  };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCommunityUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export function normalizeVoterUuid(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

export function buildUserVoterKey(userId: string | number): string {
  return `user:${String(userId).trim()}`;
}

export function buildAnonVoterKey(cookieUuid: string): string | null {
  const normalized = normalizeVoterUuid(cookieUuid);
  return normalized ? `anon:${normalized}` : null;
}

export type VoterIdentity = {
  voterKey: string;
  cookieValue: string | null;
  setCookie: boolean;
  isAnon: boolean;
};

export function resolveVoterIdentity(input: {
  userId?: string | number | null;
  cookieValue?: string | null;
  freshUuid: string;
}): VoterIdentity {
  const userId =
    input.userId === undefined || input.userId === null
      ? ""
      : String(input.userId).trim();
  if (userId) {
    return {
      voterKey: `user:${userId}`,
      cookieValue: null,
      setCookie: false,
      isAnon: false,
    };
  }

  const existing = normalizeVoterUuid(input.cookieValue);
  if (existing) {
    return {
      voterKey: `anon:${existing}`,
      cookieValue: null,
      setCookie: false,
      isAnon: true,
    };
  }

  const fresh = normalizeVoterUuid(input.freshUuid) ?? input.freshUuid.trim().toLowerCase();
  return {
    voterKey: `anon:${fresh}`,
    cookieValue: fresh,
    setCookie: true,
    isAnon: true,
  };
}

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function toIcsUtcTimestamp(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

export function buildValarmLines(
  options: { triggerMinutes?: number; description?: string } = {},
): string[] {
  const rawMinutes = options.triggerMinutes;
  const minutes =
    typeof rawMinutes === "number" && Number.isFinite(rawMinutes) && rawMinutes > 0
      ? Math.floor(rawMinutes)
      : 60;
  const rawDescription = options.description;
  const description =
    typeof rawDescription === "string" && rawDescription.trim()
      ? rawDescription.trim()
      : "Contest starts in 1 hour";

  return [
    "BEGIN:VALARM",
    `TRIGGER:-PT${minutes}M`,
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(description)}`,
    "END:VALARM",
  ];
}

export function buildCommunityGoogleCalendarUrl(contest: {
  id?: string;
  title: string;
  description: string;
  url: string;
  organizer?: string | null;
  startTime: string;
  endTime: string;
  location?: string | null;
}): string {
  const details = [
    contest.organizer ? `Organizer: ${contest.organizer}` : "",
    contest.description,
    contest.url,
  ]
    .filter((line) => line.trim().length > 0)
    .join("\n\n");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: contest.title,
    dates: `${toIcsUtcTimestamp(contest.startTime)}/${toIcsUtcTimestamp(contest.endTime)}`,
    details,
    location: contest.location || contest.url,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildCommunityCalendarPath(
  options: {
    contestId?: string | null;
    mode?: string | null;
    region?: string | null;
    tag?: string | null;
    limit?: number | null;
  } = {},
): string {
  const params = new URLSearchParams();
  if (options.contestId && options.contestId.trim()) {
    params.set("contestId", options.contestId.trim());
  }
  if (isCommunityMode(options.mode)) params.set("mode", options.mode);
  if (isCommunityRegion(options.region)) params.set("region", options.region);
  if (options.tag) {
    const tag = normalizeCommunityTag(options.tag);
    if (tag) params.set("tag", tag);
  }
  if (
    typeof options.limit === "number" &&
    Number.isFinite(options.limit) &&
    options.limit > 0
  ) {
    params.set(
      "limit",
      String(clampInt(options.limit, 1, COMMUNITY_CALENDAR_LIMIT_MAX)),
    );
  }
  const query = params.toString();
  return `/api/community/calendar.ics${query ? `?${query}` : ""}`;
}

export function buildCommunityContestPath(id: string): string {
  return `/community/${encodeURIComponent(id)}`;
}

export function buildCommunityShareUrl(origin: string, id: string): string {
  return `${origin.replace(/\/+$/, "")}${buildCommunityContestPath(id)}`;
}

export function validateModerationReason(
  value: unknown,
  required = true,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return required
      ? {
          ok: false,
          error: `Provide a rejection reason (${COMMUNITY_REASON_MIN}–${COMMUNITY_REASON_MAX} characters).`,
        }
      : { ok: true, value: null };
  }

  if (typeof value !== "string") {
    return { ok: false, error: "Rejection reason must be text." };
  }

  const cleaned = sanitizePlainText(value, { multiline: true });
  if (!cleaned) {
    return required
      ? {
          ok: false,
          error: `Provide a rejection reason (${COMMUNITY_REASON_MIN}–${COMMUNITY_REASON_MAX} characters).`,
        }
      : { ok: true, value: null };
  }

  const length = countChars(cleaned);
  if (length < COMMUNITY_REASON_MIN) {
    return {
      ok: false,
      error: `Rejection reason must be at least ${COMMUNITY_REASON_MIN} characters.`,
    };
  }
  if (length > COMMUNITY_REASON_MAX) {
    return {
      ok: false,
      error: `Rejection reason must be ${COMMUNITY_REASON_MAX} characters or fewer.`,
    };
  }

  return { ok: true, value: cleaned };
}

export function parseCommunityModerationRequest(
  body: unknown,
):
  | { ok: true; action: CommunityModerationAction; reason: string | null }
  | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid request body." };
  }

  const record = body as Record<string, unknown>;
  const rawAction =
    typeof record.action === "string" ? record.action.trim().toLowerCase() : "";
  if (!(COMMUNITY_MODERATION_ACTIONS as readonly string[]).includes(rawAction)) {
    return {
      ok: false,
      error: "Action must be one of: approve, reject, verify, unverify, archive.",
    };
  }

  const action = rawAction as CommunityModerationAction;
  if (action === "reject") {
    const reason = validateModerationReason(record.reason, true);
    if (!reason.ok) return { ok: false, error: reason.error };
    return { ok: true, action, reason: reason.value };
  }

  return { ok: true, action, reason: null };
}

export type CommunityModerationTransition =
  | {
      ok: true;
      state: {
        status: CommunityStatus;
        verified: boolean;
        rejectionReason: string | null;
        moderatedAt: string;
      };
    }
  | { ok: false; error: string };

export function applyCommunityModerationAction(
  current: {
    status: CommunityStatus;
    verified: boolean;
    rejectionReason: string | null;
  },
  action: CommunityModerationAction,
  reason: string | null = null,
  now: Date | number = new Date(),
): CommunityModerationTransition {
  const moderatedAt = new Date(toTimeMs(now)).toISOString();

  switch (action) {
    case "approve":
      return {
        ok: true,
        state: {
          status: "approved",
          verified: current.verified,
          rejectionReason: null,
          moderatedAt,
        },
      };
    case "reject": {
      const validated = validateModerationReason(reason, true);
      if (!validated.ok) return { ok: false, error: validated.error };
      return {
        ok: true,
        state: {
          status: "rejected",
          verified: false,
          rejectionReason: validated.value,
          moderatedAt,
        },
      };
    }
    case "verify":
      return {
        ok: true,
        state: {
          status: current.status,
          verified: true,
          rejectionReason: current.rejectionReason,
          moderatedAt,
        },
      };
    case "unverify":
      return {
        ok: true,
        state: {
          status: current.status,
          verified: false,
          rejectionReason: current.rejectionReason,
          moderatedAt,
        },
      };
    case "archive":
      return {
        ok: true,
        state: {
          status: "archived",
          verified: current.verified,
          rejectionReason: current.rejectionReason,
          moderatedAt,
        },
      };
  }
}
