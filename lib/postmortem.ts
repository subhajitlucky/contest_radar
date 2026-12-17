/* -------------------------------------------------------------------------- */
/* Constants & small validators                                               */
/* -------------------------------------------------------------------------- */

export const POSTMORTEM_HANDLE_PATTERN = /^[A-Za-z0-9_.-]{1,32}$/;
export const POSTMORTEM_HANDLE_MAX_LENGTH = 32;
export const POSTMORTEM_RECENT_CONTEST_LIMIT = 5;
export const POSTMORTEM_MAX_CONTEST_ID = 2_147_483_647;
export const POSTMORTEM_MAX_RATED_HISTORY = 2000;
export const POSTMORTEM_STATUS_MAX_ENTRIES = 10_000;
export const POSTMORTEM_STANDINGS_MAX_PROBLEMS = 50;
export const POSTMORTEM_STANDINGS_MAX_ROWS = 1000;
export const POSTMORTEM_MAX_UPSOLVE_ITEMS = 6;
export const POSTMORTEM_MAX_UNATTEMPTED_RECOMMENDATIONS = 2;

export const POSTMORTEM_UPSOLVE_STORAGE_KEY = "contestradar:postmortem:upsolve:v1";
export const POSTMORTEM_UPSOLVE_EVENT = "contestradar:postmortem:upsolve:updated";

export const CSCOSMOS_TOPICS_URL = "https://cscosmos.vercel.app/topics";

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** Codeforces handle rules used across ContestRadar: 1-32 letters, digits, `_`, `.`, `-`. */
export function isValidPostmortemHandle(handle: unknown): handle is string {
  return typeof handle === "string" && POSTMORTEM_HANDLE_PATTERN.test(handle.trim());
}

/** Parse and validate a positive Codeforces contest id. Returns null when invalid. */
export function parseContestId(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) && value > 0 && value <= POSTMORTEM_MAX_CONTEST_ID
      ? value
      : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^[1-9]\d{0,9}$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= POSTMORTEM_MAX_CONTEST_ID
    ? parsed
    : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function positiveInt(value: unknown): number | null {
  const parsed = finiteNumber(value);
  if (parsed === null || !Number.isInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function trimmedText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength).trim() : trimmed;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.floor(value), min), max);
}

function normalizeNow(value?: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : Date.now();
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

/** Format seconds as a compact human duration, e.g. `42s`, `12m 5s`, `2h 10m`. */
export function formatSolveTime(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  if (total < 3600) {
    const minutes = Math.floor(total / 60);
    const remainder = total % 60;
    return remainder === 0 ? `${minutes}m` : `${minutes}m ${remainder}s`;
  }
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

/** Format a signed integer rating delta, e.g. `+27`, `-15`, `0`. */
export function formatRatingDelta(delta: number | null | undefined): string {
  if (typeof delta !== "number" || !Number.isFinite(delta)) return "—";
  const rounded = Math.round(delta);
  if (rounded === 0) return "0";
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

/** Format an epoch-seconds timestamp as `Dec 16, 2026` (UTC). */
export function formatContestDate(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return "—";
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return "—";
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** Format an epoch-milliseconds timestamp as `Dec 20` (UTC). */
export function formatDueDate(timestampMs: number | null | undefined): string {
  if (typeof timestampMs !== "number" || !Number.isFinite(timestampMs)) return "—";
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return "—";
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export function codeforcesContestUrl(contestId: number): string {
  return `https://codeforces.com/contest/${contestId}`;
}

export function codeforcesProblemUrl(contestId: number, index: string): string {
  return `https://codeforces.com/contest/${contestId}/problem/${encodeURIComponent(index)}`;
}

/* -------------------------------------------------------------------------- */
/* Codeforces payload normalization                                           */
/* -------------------------------------------------------------------------- */

function extractCfResult(payload: unknown): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  const record = asRecord(payload);
  if (!record) return null;
  if (record.status === "OK" && Array.isArray(record.result)) return record.result;
  return null;
}

export interface PostmortemContestSummary {
  contestId: number;
  contestName: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
  delta: number;
}

/**
 * Normalize Codeforces `user.rating` payloads into the latest rated contests.
 * Accepts either the full `{ status, result }` envelope or the result array.
 * Sorted newest first, duplicate contest ids removed, malformed rows skipped.
 */
export function normalizeRatingHistory(
  payload: unknown,
  limit: number = POSTMORTEM_RECENT_CONTEST_LIMIT,
): PostmortemContestSummary[] {
  const result = extractCfResult(payload);
  if (!result) return [];

  const bounded = result.slice(0, POSTMORTEM_MAX_RATED_HISTORY * 4);
  const entries: PostmortemContestSummary[] = [];
  for (const raw of bounded) {
    const record = asRecord(raw);
    if (!record) continue;
    const contestId = positiveInt(record.contestId);
    const rank = positiveInt(record.rank);
    const timestamp = finiteNumber(record.ratingUpdateTimeSeconds);
    const oldRating = finiteNumber(record.oldRating);
    const newRating = finiteNumber(record.newRating);
    if (
      contestId === null ||
      rank === null ||
      timestamp === null ||
      !Number.isInteger(timestamp) ||
      timestamp < 0 ||
      oldRating === null ||
      newRating === null ||
      oldRating < 0 ||
      newRating < 0
    ) {
      continue;
    }
    const contestName = trimmedText(record.contestName, 200) || `Contest ${contestId}`;
    entries.push({
      contestId,
      contestName,
      rank,
      ratingUpdateTimeSeconds: timestamp,
      oldRating,
      newRating,
      delta: newRating - oldRating,
    });
  }

  entries.sort(
    (a, b) =>
      b.ratingUpdateTimeSeconds - a.ratingUpdateTimeSeconds || b.contestId - a.contestId,
  );

  const seen = new Set<number>();
  const unique: PostmortemContestSummary[] = [];
  for (const entry of entries) {
    if (seen.has(entry.contestId)) continue;
    seen.add(entry.contestId);
    unique.push(entry);
  }

  let resolvedLimit: number;
  if (limit === Number.POSITIVE_INFINITY) {
    resolvedLimit = POSTMORTEM_MAX_RATED_HISTORY;
  } else if (typeof limit !== "number" || !Number.isFinite(limit) || limit <= 0) {
    resolvedLimit = POSTMORTEM_RECENT_CONTEST_LIMIT;
  } else {
    resolvedLimit = Math.min(Math.max(Math.floor(limit), 1), POSTMORTEM_MAX_RATED_HISTORY);
  }
  return unique.slice(0, resolvedLimit);
}

export function normalizeProblemIndex(value: unknown): string {
  if (typeof value !== "string") return "";
  const index = value.trim().toUpperCase();
  return /^[A-Z0-9]{1,6}$/.test(index) ? index : "";
}

export function normalizeTags(raw: unknown, maxTags = 12): string[] {
  if (!Array.isArray(raw)) return [];
  const limit = clampInteger(maxTags, 12, 1, 24);
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const normalized = item.trim().toLowerCase().replace(/\s+/g, " ");
    if (!normalized) continue;
    const bounded = normalized.length > 40 ? normalized.slice(0, 40).trim() : normalized;
    if (!bounded || seen.has(bounded)) continue;
    seen.add(bounded);
    tags.push(bounded);
    if (tags.length >= limit) break;
  }
  return tags;
}

export interface NormalizedSubmission {
  id: number | null;
  contestId: number;
  index: string;
  name: string;
  verdict: string;
  creationTimeSeconds: number;
  rating: number | null;
  tags: string[];
  programmingLanguage: string | null;
}

/**
 * Normalize Codeforces `user.status` entries for one contest.
 * Keeps every attempt (multiple submissions per problem) in chronological order.
 */
export function normalizeContestSubmissions(
  payload: unknown,
  contestId: number,
): NormalizedSubmission[] {
  const result = extractCfResult(payload);
  const targetContestId = positiveInt(contestId);
  if (!result || targetContestId === null) return [];

  const bounded = result.slice(0, POSTMORTEM_STATUS_MAX_ENTRIES);
  const submissions: NormalizedSubmission[] = [];
  for (const raw of bounded) {
    const record = asRecord(raw);
    if (!record) continue;
    const problem = asRecord(record.problem);
    if (!problem) continue;
    const itemContestId =
      positiveInt(record.contestId) ?? positiveInt(problem.contestId);
    if (itemContestId !== targetContestId) continue;

    const index = normalizeProblemIndex(problem.index);
    if (!index) continue;
    const verdict = trimmedText(record.verdict, 40).toUpperCase();
    if (!verdict) continue;
    const creation = finiteNumber(record.creationTimeSeconds);
    if (creation === null || creation < 0) continue;

    const ratingRaw = finiteNumber(problem.rating);
    const rating = ratingRaw !== null && ratingRaw > 0 ? Math.round(ratingRaw) : null;
    const language = trimmedText(record.programmingLanguage, 64);

    submissions.push({
      id: positiveInt(record.id),
      contestId: itemContestId,
      index,
      name: trimmedText(problem.name, 200),
      verdict,
      creationTimeSeconds: Math.floor(creation),
      rating,
      tags: normalizeTags(problem.tags),
      programmingLanguage: language || null,
    });
  }

  submissions.sort(
    (a, b) =>
      a.creationTimeSeconds - b.creationTimeSeconds ||
      (a.id ?? 55_555) - (b.id ?? 55_555) ||
      compareText(a.index, b.index) ||
      compareText(a.verdict, b.verdict),
  );
  return submissions;
}

export interface NormalizedStandingsProblem {
  index: string;
  name: string;
  rating: number | null;
  tags: string[];
}

export interface NormalizedStandingProblemResult {
  index: string;
  points: number | null;
  rejectedAttemptCount: number | null;
  bestSubmissionTimeSeconds: number | null;
  type: string | null;
}

export interface NormalizedStandingRow {
  rank: number | null;
  points: number | null;
  partyMembers: string[];
  problemResults: NormalizedStandingProblemResult[];
}

export interface NormalizedStandings {
  contest: {
    contestId: number | null;
    name: string | null;
    startTimeSeconds: number | null;
    durationSeconds: number | null;
    endTimeSeconds: number | null;
  };
  problems: NormalizedStandingsProblem[];
  rows: NormalizedStandingRow[];
}

/**
 * Normalize `contest.standings` payloads (problem metadata, contest timing and a
 * bounded row sample). Accepts the full envelope or its `result` object.
 */
export function normalizeContestStandings(payload: unknown): NormalizedStandings | null {
  let result: unknown = payload;
  const envelope = asRecord(payload);
  if (envelope && (envelope.status === "OK" || envelope.status === "FAILED")) {
    if (envelope.status !== "OK") return null;
    result = envelope.result;
  }
  const root = asRecord(result);
  if (!root) return null;
  if (!Array.isArray(root.problems)) return null;

  const contestRecord = asRecord(root.contest);
  const contestId = contestRecord ? positiveInt(contestRecord.contestId) : null;
  const contestName = contestRecord ? trimmedText(contestRecord.name, 200) || null : null;
  const startRaw = contestRecord ? finiteNumber(contestRecord.startTimeSeconds) : null;
  const startTimeSeconds = startRaw !== null && startRaw > 0 ? Math.floor(startRaw) : null;
  const durationRaw = contestRecord ? finiteNumber(contestRecord.durationSeconds) : null;
  const durationSeconds = durationRaw !== null && durationRaw > 0 ? Math.floor(durationRaw) : null;
  const endTimeSeconds =
    startTimeSeconds !== null && durationSeconds !== null
      ? startTimeSeconds + durationSeconds
      : null;

  const problems: NormalizedStandingsProblem[] = [];
  const seenProblems = new Set<string>();
  for (const raw of root.problems.slice(0, POSTMORTEM_STANDINGS_MAX_PROBLEMS)) {
    const record = asRecord(raw);
    if (!record) continue;
    const index = normalizeProblemIndex(record.index);
    if (!index || seenProblems.has(index)) continue;
    seenProblems.add(index);
    const ratingRaw = finiteNumber(record.rating);
    const rating = ratingRaw !== null && ratingRaw > 0 ? Math.round(ratingRaw) : null;
    problems.push({
      index,
      name: trimmedText(record.name, 200) || `Problem ${index}`,
      rating,
      tags: normalizeTags(record.tags),
    });
  }

  const rows: NormalizedStandingRow[] = [];
  if (Array.isArray(root.rows)) {
    for (const rawRow of root.rows.slice(0, POSTMORTEM_STANDINGS_MAX_ROWS)) {
      const row = asRecord(rawRow);
      if (!row) continue;
      const rank = positiveInt(row.rank);
      const points = finiteNumber(row.points);
      const party = asRecord(row.party);
      const partyMembers: string[] = [];
      if (party && Array.isArray(party.members)) {
        for (const member of party.members.slice(0, 6)) {
          const memberRecord = asRecord(member);
          const handle = memberRecord ? trimmedText(memberRecord.handle, 64) : "";
          if (handle) partyMembers.push(handle);
        }
      }
      const problemResults: NormalizedStandingProblemResult[] = [];
      if (Array.isArray(row.problemResults)) {
        for (const rawResult of row.problemResults.slice(0, POSTMORTEM_STANDINGS_MAX_PROBLEMS)) {
          const resultRecord = asRecord(rawResult);
          if (!resultRecord) continue;
          const resultIndex = normalizeProblemIndex(resultRecord.index);
          if (!resultIndex) continue;
          const rejected = finiteNumber(resultRecord.rejectedAttemptCount);
          const bestTime = finiteNumber(resultRecord.bestSubmissionTimeSeconds);
          const resultType = trimmedText(resultRecord.type, 24);
          problemResults.push({
            index: resultIndex,
            points: finiteNumber(resultRecord.points),
            rejectedAttemptCount:
              rejected !== null && rejected >= 0 ? Math.floor(rejected) : null,
            bestSubmissionTimeSeconds:
              bestTime !== null && bestTime >= 0 ? Math.floor(bestTime) : null,
            type: resultType || null,
          });
        }
      }
      rows.push({
        rank,
        points,
        partyMembers,
        problemResults,
      });
    }
  }

  return {
    contest: {
      contestId,
      name: contestName,
      startTimeSeconds,
      durationSeconds,
      endTimeSeconds,
    },
    problems,
    rows,
  };
}

/* -------------------------------------------------------------------------- */
/* CSCosmos tag practice mapping                                              */
/* -------------------------------------------------------------------------- */

/**
 * Deterministic mapping from Codeforces problem tags to verified CSCosmos topic
 * pages (mirrored from the verified URLs used in ContestRadar's Copilot and
 * profile lookup). Unknown tags fall back to the CSCosmos topics index.
 */
const CSCOSMOS_TAG_PRACTICE: Record<string, { label: string; path: string }> = {
  implementation: { label: "CSCosmos: Array Visualizer", path: "/dsa/arrayviz" },
  sortings: {
    label: "CSCosmos: Sorting & complexity",
    path: "/dsa/sorting-algorithms-stability-complexity",
  },
  sorting: {
    label: "CSCosmos: Sorting & complexity",
    path: "/dsa/sorting-algorithms-stability-complexity",
  },
  "binary search": { label: "CSCosmos: Binary Search", path: "/dsa/binary-search-monotonic-search" },
  hashing: { label: "CSCosmos: Hash Tables", path: "/dsa/hash-table-hashing-collisions" },
  strings: { label: "CSCosmos: String Algorithms", path: "/dsa/stringalgoviz" },
  "string suffix structures": {
    label: "CSCosmos: String Algorithms",
    path: "/dsa/stringalgoviz",
  },
  tries: { label: "CSCosmos: Trie", path: "/dsa/trie-prefix-tree" },
  "number theory": { label: "CSCosmos: Number Theory", path: "/dsa/number-theory-gcd-modulo" },
  math: { label: "CSCosmos: Number Theory", path: "/dsa/number-theory-gcd-modulo" },
  "chinese remainder theorem": {
    label: "CSCosmos: Number Theory",
    path: "/dsa/number-theory-gcd-modulo",
  },
  matrices: {
    label: "CSCosmos: Matrix Exponentiation",
    path: "/dsa/matrix-exponentiation-fast-power",
  },
  dp: {
    label: "CSCosmos: Dynamic Programming",
    path: "/dsa/dynamic-programming-state-transitions",
  },
  dsu: { label: "CSCosmos: Union-Find", path: "/dsa/disjoint-set-union-union-find" },
  "shortest paths": {
    label: "CSCosmos: Shortest Paths",
    path: "/dsa/shortest-path-algorithms-relaxation",
  },
  graphs: { label: "CSCosmos: BFS Traversal", path: "/dsa/graph-traversal-bfs-level-order" },
  "dfs and similar": {
    label: "CSCosmos: BFS Traversal",
    path: "/dsa/graph-traversal-bfs-level-order",
  },
  "segment tree": {
    label: "CSCosmos: Segment Tree",
    path: "/dsa/segment-tree-range-queries",
  },
  fenwick: { label: "CSCosmos: Fenwick Tree", path: "/dsa/fenwick-tree-bit-prefix-sums" },
  geometry: {
    label: "CSCosmos: Computational Geometry",
    path: "/dsa/computational-geometry-points-lines",
  },
  recursion: {
    label: "CSCosmos: Recursion Visualizer",
    path: "/dsa/recursion-visualizer-call-stack",
  },
};

export interface TagPracticeLink {
  label: string;
  href: string;
}

export function getTagPracticeLink(tag: string): TagPracticeLink {
  const key =
    typeof tag === "string" ? tag.trim().toLowerCase().replace(/\s+/g, " ") : "";
  const mapped = Object.prototype.hasOwnProperty.call(CSCOSMOS_TAG_PRACTICE, key)
    ? CSCOSMOS_TAG_PRACTICE[key]
    : null;
  if (mapped) {
    return {
      label: mapped.label,
      href: `https://cscosmos.vercel.app${mapped.path}`,
    };
  }
  return {
    label: "CSCosmos: Browse topics",
    href: CSCOSMOS_TOPICS_URL,
  };
}

/* -------------------------------------------------------------------------- */
/* Per-contest analytics                                                      */
/* -------------------------------------------------------------------------- */

export type ProblemStatus = "solved" | "attempted-unsolved" | "unattempted";

export interface ProblemResult {
  contestId: number;
  index: string;
  name: string;
  rating: number | null;
  tags: string[];
  problemUrl: string;
  solved: boolean;
  status: ProblemStatus;
  /** Total submissions for this problem, including submissions after the first OK. */
  attempts: number;
  /**
   * Non-OK submissions before the first OK. Compilation errors are excluded.
   * When a problem is never solved, all non-OK, non-CE submissions count.
   */
  wrongAttempts: number;
  /** True when the very first submission for this problem was accepted. */
  cleanFirstSolve: boolean;
  firstOkTimeSeconds: number | null;
  /** Seconds from contest start (when known) to the first accepted submission. */
  solveTimeSeconds: number | null;
  /** Absolute epoch seconds of the latest submission for this problem. */
  lastSubmissionTimeSeconds: number | null;
}

export interface TimingBuckets {
  under15: number;
  from15To30: number;
  from30To60: number;
  from60To120: number;
  over120: number;
}

export interface ContestAnalyticsStats {
  solvedCount: number;
  attemptedCount: number;
  unsolvedAttemptedCount: number;
  unattemptedCount: number;
  totalProblems: number;
  totalSubmissions: number;
  wrongSubmissions: number;
  cleanFirstSolveCount: number;
  averageSolvedRating: number | null;
  maxSolvedRating: number | null;
  /** `averageSolvedRating - pre-contest oldRating`, rounded integer when known. */
  ratingGap: number | null;
  fastestSolve: number | null;
  medianSolveTime: number | null;
  /**
   * Heuristic practice attempt load in minutes: known accepted solve minutes
   * plus 10 minutes per wrong attempt. Not an official Codeforces penalty.
   */
  attemptLoadMinutes: number;
  /** Percent (0-100) of attempted problems accepted on the first submission. */
  firstSolveRate: number | null;
  timingBuckets: TimingBuckets;
}

export interface TagInsight {
  tag: string;
  solvedCount: number;
  unsolvedCount: number;
  attemptedCount: number;
  cleanSolvedCount: number;
  /** Wrong attempts on unsolved problems carrying this tag. */
  wrongAttempts: number;
  /** Percent (0-100) of attempted tagged problems solved, or null when unattempted. */
  accuracy: number | null;
  practice: TagPracticeLink;
}

export interface TagInsights {
  strengths: TagInsight[];
  focusTags: TagInsight[];
}

export interface ContestAnalyticsContest {
  contestId: number;
  contestName: string;
  rank: number | null;
  oldRating: number | null;
  newRating: number | null;
  delta: number | null;
  startTimeSeconds: number | null;
  durationSeconds: number | null;
  hasStandings: boolean;
}

export interface ContestAnalytics {
  contest: ContestAnalyticsContest;
  problems: ProblemResult[];
  solvedProblems: ProblemResult[];
  attemptedUnsolvedProblems: ProblemResult[];
  unattemptedProblems: ProblemResult[];
  stats: ContestAnalyticsStats;
  tagInsights: TagInsights;
}

export interface BuildContestAnalyticsInput {
  contest: {
    contestId: number;
    contestName: string;
    rank?: number | null;
    oldRating?: number | null;
    newRating?: number | null;
    startTimeSeconds?: number | null;
    durationSeconds?: number | null;
  };
  submissions: readonly NormalizedSubmission[];
  standings?: NormalizedStandings | null;
}

function isOkVerdict(verdict: string): boolean {
  return verdict.trim().toUpperCase() === "OK";
}

function firstSubmissionTags(submissions: readonly NormalizedSubmission[]): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const sub of submissions) {
    for (const tag of sub.tags) {
      if (seen.has(tag)) continue;
      seen.add(tag);
      tags.push(tag);
      if (tags.length >= 12) return tags;
    }
  }
  return tags;
}

function firstSubmissionName(submissions: readonly NormalizedSubmission[]): string {
  for (const sub of submissions) {
    if (sub.name) return sub.name;
  }
  return "";
}

function firstSubmissionRating(submissions: readonly NormalizedSubmission[]): number | null {
  for (const sub of submissions) {
    if (sub.rating !== null && Number.isFinite(sub.rating)) return sub.rating;
  }
  return null;
}

function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const middle = Math.floor(values.length / 2);
  if (values.length % 2 === 1) return values[middle];
  return Math.round((values[middle - 1] + values[middle]) / 2);
}

export function buildContestAnalytics(input: BuildContestAnalyticsInput): ContestAnalytics {
  const contestId = positiveInt(input.contest.contestId) ?? 0;
  const contestName =
    trimmedText(input.contest.contestName, 200) || `Contest ${contestId || "unknown"}`;
  const standings = input.standings ?? null;
  const standingProblems = standings?.problems ?? [];
  const hasStandings = Boolean(standings && standingProblems.length > 0);

  const requestedStart = finiteNumber(input.contest.startTimeSeconds);
  const startTimeSeconds =
    standings?.contest.startTimeSeconds ??
    (requestedStart !== null && requestedStart > 0 ? Math.floor(requestedStart) : null);
  const requestedDuration = finiteNumber(input.contest.durationSeconds);
  const durationSeconds =
    standings?.contest.durationSeconds ??
    (requestedDuration !== null && requestedDuration > 0
      ? Math.floor(requestedDuration)
      : null);

  const requestedOld = finiteNumber(input.contest.oldRating);
  const oldRating = requestedOld !== null && requestedOld >= 0 ? requestedOld : null;
  const requestedNew = finiteNumber(input.contest.newRating);
  const newRating = requestedNew !== null && requestedNew >= 0 ? requestedNew : null;
  const delta = oldRating !== null && newRating !== null ? newRating - oldRating : null;
  const rank = positiveInt(input.contest.rank);

  const grouped = new Map<string, NormalizedSubmission[]>();
  for (const submission of input.submissions) {
    if (submission.contestId !== contestId) continue;
    const index = normalizeProblemIndex(submission.index);
    if (!index) continue;
    const list = grouped.get(index) ?? [];
    list.push({ ...submission, index });
    grouped.set(index, list);
  }
  for (const list of grouped.values()) {
    list.sort(
      (a, b) =>
        a.creationTimeSeconds - b.creationTimeSeconds ||
        (a.id ?? 55_555) - (b.id ?? 55_555) ||
        compareText(a.verdict, b.verdict),
    );
  }

  const standingByIndex = new Map<string, NormalizedStandingsProblem>();
  const orderedIndices: string[] = [];
  if (hasStandings) {
    for (const problem of standingProblems) {
      if (standingByIndex.has(problem.index)) continue;
      standingByIndex.set(problem.index, problem);
      orderedIndices.push(problem.index);
    }
  }
  const extraIndices = [...grouped.keys()]
    .filter((index) => !standingByIndex.has(index))
    .sort(compareText);
  orderedIndices.push(...extraIndices);

  const problems: ProblemResult[] = orderedIndices.map((index) => {
    const subs = grouped.get(index) ?? [];
    const standing = standingByIndex.get(index);
    const metaName = firstSubmissionName(subs);
    const name = standing?.name || metaName || `Problem ${index}`;
    const rating = standing?.rating ?? firstSubmissionRating(subs);
    const tags =
      standing && standing.tags.length > 0 ? standing.tags : firstSubmissionTags(subs);

    let firstOk: NormalizedSubmission | null = null;
    let wrongAttempts = 0;
    for (const sub of subs) {
      const verdict = sub.verdict.trim().toUpperCase();
      if (verdict === "OK") {
        firstOk = sub;
        break;
      }
      if (verdict !== "COMPILATION_ERROR") wrongAttempts += 1;
    }

    const solved = firstOk !== null;
    const attempts = subs.length;
    const status: ProblemStatus = solved
      ? "solved"
      : attempts > 0
        ? "attempted-unsolved"
        : "unattempted";
    const cleanFirstSolve = attempts > 0 && subs[0] !== undefined && isOkVerdict(subs[0].verdict);
    const firstOkTimeSeconds = firstOk ? firstOk.creationTimeSeconds : null;
    const solveTimeSeconds =
      firstOk && startTimeSeconds !== null
        ? Math.max(0, Math.round(firstOk.creationTimeSeconds - startTimeSeconds))
        : null;
    const lastSubmissionTimeSeconds =
      attempts > 0 ? subs[subs.length - 1].creationTimeSeconds : null;

    return {
      contestId,
      index,
      name,
      rating,
      tags,
      problemUrl: codeforcesProblemUrl(contestId, index),
      solved,
      status,
      attempts,
      wrongAttempts,
      cleanFirstSolve,
      firstOkTimeSeconds,
      solveTimeSeconds,
      lastSubmissionTimeSeconds,
    };
  });

  const solvedProblems = problems.filter((problem) => problem.status === "solved");
  const attemptedUnsolvedProblems = problems.filter(
    (problem) => problem.status === "attempted-unsolved",
  );
  const unattemptedProblems = problems.filter(
    (problem) => problem.status === "unattempted",
  );

  const solvedRatings = solvedProblems
    .map((problem) => problem.rating)
    .filter((rating): rating is number => rating !== null && Number.isFinite(rating));
  const averageSolvedRating =
    solvedRatings.length > 0
      ? Math.round(solvedRatings.reduce((sum, rating) => sum + rating, 0) / solvedRatings.length)
      : null;
  const maxSolvedRating = solvedRatings.length > 0 ? Math.max(...solvedRatings) : null;
  const ratingGap =
    averageSolvedRating !== null && oldRating !== null
      ? averageSolvedRating - oldRating
      : null;

  const solveTimes = solvedProblems
    .map((problem) => problem.solveTimeSeconds)
    .filter((value): value is number => value !== null && Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  const fastestSolve = solveTimes.length > 0 ? solveTimes[0] : null;
  const medianSolveTime = medianOf(solveTimes);

  const timingBuckets: TimingBuckets = {
    under15: 0,
    from15To30: 0,
    from30To60: 0,
    from60To120: 0,
    over120: 0,
  };
  for (const seconds of solveTimes) {
    if (seconds < 15 * 60) timingBuckets.under15 += 1;
    else if (seconds < 30 * 60) timingBuckets.from15To30 += 1;
    else if (seconds < 60 * 60) timingBuckets.from30To60 += 1;
    else if (seconds < 120 * 60) timingBuckets.from60To120 += 1;
    else timingBuckets.over120 += 1;
  }

  const wrongSubmissions = problems.reduce(
    (sum, problem) => sum + problem.wrongAttempts,
    0,
  );
  const totalSubmissions = problems.reduce((sum, problem) => sum + problem.attempts, 0);
  const cleanFirstSolveCount = problems.filter((problem) => problem.cleanFirstSolve).length;
  const solvedCount = solvedProblems.length;
  const attemptedCount = solvedCount + attemptedUnsolvedProblems.length;
  const attemptLoadMinutes = Math.round(
    solveTimes.reduce((sum, seconds) => sum + seconds, 0) / 60 + wrongSubmissions * 10,
  );
  const firstSolveRate =
    attemptedCount > 0 ? Math.round((cleanFirstSolveCount / attemptedCount) * 100) : null;

  const stats: ContestAnalyticsStats = {
    solvedCount,
    attemptedCount,
    unsolvedAttemptedCount: attemptedUnsolvedProblems.length,
    unattemptedCount: unattemptedProblems.length,
    totalProblems: problems.length,
    totalSubmissions,
    wrongSubmissions,
    cleanFirstSolveCount,
    averageSolvedRating,
    maxSolvedRating,
    ratingGap,
    fastestSolve,
    medianSolveTime,
    attemptLoadMinutes,
    firstSolveRate,
    timingBuckets,
  };

  return {
    contest: {
      contestId,
      contestName,
      rank,
      oldRating,
      newRating,
      delta,
      startTimeSeconds,
      durationSeconds,
      hasStandings,
    },
    problems,
    solvedProblems,
    attemptedUnsolvedProblems,
    unattemptedProblems,
    stats,
    tagInsights: buildTagInsights(problems),
  };
}

/* -------------------------------------------------------------------------- */
/* Tag insights                                                               */
/* -------------------------------------------------------------------------- */

export const POSTMORTEM_TAG_INSIGHT_LIMIT = 4;

/** Common Codeforces tags used to suggest focus areas when nothing was missed. */
export const CORE_PRACTICE_TAGS: readonly string[] = [
  "implementation",
  "greedy",
  "math",
  "dp",
  "binary search",
  "sortings",
  "data structures",
  "graphs",
  "two pointers",
  "strings",
  "brute force",
  "constructive algorithms",
];

export function buildTagInsights(
  problems: readonly ProblemResult[],
  limit: number = POSTMORTEM_TAG_INSIGHT_LIMIT,
): TagInsights {
  const resolvedLimit = clampInteger(limit, POSTMORTEM_TAG_INSIGHT_LIMIT, 1, 12);
  interface TagAggregate {
    tag: string;
    solvedCount: number;
    unsolvedCount: number;
    cleanSolvedCount: number;
    wrongAttempts: number;
  }
  const aggregates = new Map<string, TagAggregate>();

  for (const problem of problems) {
    if (problem.status === "unattempted") continue;
    const tags = normalizeTags(problem.tags);
    for (const tag of tags) {
      let aggregate = aggregates.get(tag);
      if (!aggregate) {
        aggregate = {
          tag,
          solvedCount: 0,
          unsolvedCount: 0,
          cleanSolvedCount: 0,
          wrongAttempts: 0,
        };
        aggregates.set(tag, aggregate);
      }
      if (problem.solved) {
        aggregate.solvedCount += 1;
        if (problem.cleanFirstSolve) aggregate.cleanSolvedCount += 1;
      } else {
        aggregate.unsolvedCount += 1;
        aggregate.wrongAttempts += problem.wrongAttempts;
      }
    }
  }

  const toInsight = (aggregate: TagAggregate): TagInsight => {
    const attemptedCount = aggregate.solvedCount + aggregate.unsolvedCount;
    return {
      tag: aggregate.tag,
      solvedCount: aggregate.solvedCount,
      unsolvedCount: aggregate.unsolvedCount,
      attemptedCount,
      cleanSolvedCount: aggregate.cleanSolvedCount,
      wrongAttempts: aggregate.wrongAttempts,
      accuracy:
        attemptedCount > 0
          ? Math.round((aggregate.solvedCount / attemptedCount) * 100)
          : null,
      practice: getTagPracticeLink(aggregate.tag),
    };
  };

  const all = [...aggregates.values()].map(toInsight);

  const strengths = all
    .filter((item) => item.solvedCount > 0)
    .sort(
      (a, b) =>
        Number(a.unsolvedCount > 0) - Number(b.unsolvedCount > 0) ||
        b.cleanSolvedCount - a.cleanSolvedCount ||
        b.solvedCount - a.solvedCount ||
        a.wrongAttempts - b.wrongAttempts ||
        compareText(a.tag, b.tag),
    )
    .slice(0, resolvedLimit);

  const missFocus = all
    .filter((item) => item.unsolvedCount > 0)
    .sort(
      (a, b) =>
        b.unsolvedCount - a.unsolvedCount ||
        b.wrongAttempts - a.wrongAttempts ||
        a.solvedCount - b.solvedCount ||
        compareText(a.tag, b.tag),
    )
    .slice(0, resolvedLimit);

  let focusTags = missFocus;
  if (focusTags.length === 0) {
    focusTags = CORE_PRACTICE_TAGS.map((tag, order) => {
      const aggregate = aggregates.get(tag);
      const insight: TagInsight = aggregate
        ? toInsight(aggregate)
        : {
            tag,
            solvedCount: 0,
            unsolvedCount: 0,
            attemptedCount: 0,
            cleanSolvedCount: 0,
            wrongAttempts: 0,
            accuracy: null,
            practice: getTagPracticeLink(tag),
          };
      return { insight, order };
    })
      .sort(
        (a, b) =>
          a.insight.attemptedCount - b.insight.attemptedCount || a.order - b.order,
      )
      .slice(0, resolvedLimit)
      .map((entry) => entry.insight);
  }

  return { strengths, focusTags };
}

/* -------------------------------------------------------------------------- */
/* Upsolve queue                                                              */
/* -------------------------------------------------------------------------- */

export interface UpsolveQueueAction {
  id: "open" | "practice";
  label: string;
  href: string;
}

export interface UpsolveQueueItem {
  contestId: number;
  index: string;
  name: string;
  rating: number | null;
  tags: string[];
  attempts: number;
  wrongAttempts: number;
  problemUrl: string;
  unattempted: boolean;
  actions: UpsolveQueueAction[];
}

function toUpsolveQueueItem(
  problem: ProblemResult,
  unattempted: boolean,
): UpsolveQueueItem {
  const actions: UpsolveQueueAction[] = [
    { id: "open", label: "Open on Codeforces", href: problem.problemUrl },
  ];
  if (problem.tags.length > 0) {
    const practice = getTagPracticeLink(problem.tags[0]);
    actions.push({ id: "practice", label: practice.label, href: practice.href });
  }
  return {
    contestId: problem.contestId,
    index: problem.index,
    name: problem.name,
    rating: problem.rating,
    tags: problem.tags,
    attempts: problem.attempts,
    wrongAttempts: problem.wrongAttempts,
    problemUrl: problem.problemUrl,
    unattempted,
    actions,
  };
}

function ratingDistance(rating: number | null, target: number | null): number {
  if (rating === null || target === null) return Number.POSITIVE_INFINITY;
  return Math.abs(rating - target);
}

/**
 * Build the upsolve recommendations:
 * 1. every attempted-unsolved problem first, nearest to pre-contest rating first
 *    (ties: more wrong attempts, more attempts, index);
 * 2. up to 2 nearby unattempted problems from standings metadata, while the
 *    total stays within 6 items.
 */
export function buildUpsolveQueue(analytics: ContestAnalytics): UpsolveQueueItem[] {
  const oldRating = analytics.contest.oldRating;
  const attemptedSorted = [...analytics.attemptedUnsolvedProblems].sort((a, b) => {
    const distanceA = ratingDistance(a.rating, oldRating);
    const distanceB = ratingDistance(b.rating, oldRating);
    if (distanceA !== distanceB) return distanceA - distanceB;
    if (b.wrongAttempts !== a.wrongAttempts) return b.wrongAttempts - a.wrongAttempts;
    if (b.attempts !== a.attempts) return b.attempts - a.attempts;
    return compareText(a.index, b.index);
  });

  const unattemptedSorted = [...analytics.unattemptedProblems].sort((a, b) => {
    const distanceA = ratingDistance(a.rating, oldRating);
    const distanceB = ratingDistance(b.rating, oldRating);
    if (distanceA !== distanceB) return distanceA - distanceB;
    const ratingA = a.rating ?? Number.POSITIVE_INFINITY;
    const ratingB = b.rating ?? Number.POSITIVE_INFINITY;
    if (ratingA !== ratingB) return ratingA - ratingB;
    return compareText(a.index, b.index);
  });

  const queue: UpsolveQueueItem[] = attemptedSorted
    .slice(0, POSTMORTEM_MAX_UPSOLVE_ITEMS)
    .map((problem) => toUpsolveQueueItem(problem, false));

  const remaining = POSTMORTEM_MAX_UPSOLVE_ITEMS - queue.length;
  if (remaining > 0 && unattemptedSorted.length > 0) {
    const take = Math.min(POSTMORTEM_MAX_UNATTEMPTED_RECOMMENDATIONS, remaining);
    for (const problem of unattemptedSorted.slice(0, take)) {
      queue.push(toUpsolveQueueItem(problem, true));
    }
  }
  return queue;
}

/* -------------------------------------------------------------------------- */
/* Deterministic narrative                                                    */
/* -------------------------------------------------------------------------- */

export interface PostmortemNarrative {
  wentWell: string[];
  timeLeaks: string[];
  patterns: string[];
  nextSteps: string[];
}

const SLOW_FIRST_SOLVE_SECONDS = 30 * 60;
const SLOW_MEDIAN_SOLVE_SECONDS = 60 * 60;
const HARD_PROBLEM_OFFSET = 200;
const RATING_GAP_THRESHOLD = 100;
const REPEAT_WRONG_ATTEMPTS = 2;
const NARRATIVE_SECTION_LIMIT = 5;

export function buildPostMortemNarrative(analytics: ContestAnalytics): PostmortemNarrative {
  const { contest, stats, problems, solvedProblems, attemptedUnsolvedProblems } = analytics;
  const wentWell: string[] = [];
  const timeLeaks: string[] = [];
  const patterns: string[] = [];
  const nextSteps: string[] = [];

  const hasData = problems.length > 0;
  const oldRating = contest.oldRating;
  const averageSolvedRating = stats.averageSolvedRating;
  const ratingGap = stats.ratingGap;
  const total = stats.totalProblems;
  const knownFullClear = contest.hasStandings && total > 0 && stats.solvedCount === total;
  const missTags = analytics.tagInsights.focusTags.filter((item) => item.unsolvedCount > 0);
  const hardThreshold = oldRating !== null ? oldRating + HARD_PROBLEM_OFFSET : null;
  const hardProblems =
    hardThreshold !== null
      ? problems.filter((problem) => problem.rating !== null && problem.rating >= hardThreshold)
      : [];
  const hardProblemAttempted = hardProblems.some((problem) => problem.attempts > 0);

  /* What went well ------------------------------------------------------- */
  if (!hasData) {
    wentWell.push(
      "No problems or submissions were recorded for this contest yet — there is nothing to undo, only a clean starting point.",
    );
  } else if (stats.solvedCount > 0) {
    const solvedWord = total === 1 ? "problem" : "problems";
    const ofTotal = total > 0 ? ` of ${total}` : "";
    const clearSuffix = knownFullClear ? " — a full clear" : "";
    wentWell.push(`Solved ${stats.solvedCount}${ofTotal} ${solvedWord}${clearSuffix}.`);
    if (averageSolvedRating !== null && oldRating !== null && ratingGap !== null) {
      if (ratingGap >= 0) {
        wentWell.push(
          `Average solved rating (${averageSolvedRating}) matched or exceeded your pre-contest rating (${oldRating}).`,
        );
      }
    }
    if (stats.fastestSolve !== null) {
      wentWell.push(
        `Fastest accepted solve landed in ${formatSolveTime(stats.fastestSolve)}.`,
      );
    }
    if (
      stats.cleanFirstSolveCount > 0 &&
      stats.firstSolveRate !== null &&
      stats.firstSolveRate >= 50
    ) {
      wentWell.push(
        `Clean starts: ${stats.cleanFirstSolveCount} of ${stats.attemptedCount} attempted problem${
          stats.attemptedCount === 1 ? "" : "s"
        } were accepted on the first submission (${stats.firstSolveRate}%).`,
      );
    }
    if (stats.wrongSubmissions === 0) {
      wentWell.push(
        "Zero wrong submissions — every non-compilation attempt moved a problem forward.",
      );
    }
    const strongest = analytics.tagInsights.strengths[0];
    if (strongest) {
      const firstTry =
        strongest.cleanSolvedCount > 0 ? `, ${strongest.cleanSolvedCount} first try` : "";
      wentWell.push(
        `Strongest solved tag: ${strongest.tag} (${strongest.solvedCount} solved${firstTry}).`,
      );
    }
  } else if (stats.attemptedCount > 0) {
    wentWell.push(
      `Submitted attempts on ${stats.attemptedCount} problem${
        stats.attemptedCount === 1 ? "" : "s"
      } — you engaged with the round and produced concrete data to work from.`,
    );
  } else {
    wentWell.push(
      "No submissions were recorded for this contest yet — the problem set is ready whenever you are.",
    );
  }
  if (wentWell.length === 0) {
    wentWell.push("You showed up for the round — the rest of this report turns it into a practice plan.");
  }

  /* Where time leaked ---------------------------------------------------- */
  if (!hasData) {
    timeLeaks.push("No submission timings are available for this contest yet.");
  } else {
    if (stats.unsolvedAttemptedCount > 0) {
      const attemptsOnUnsolved = attemptedUnsolvedProblems.reduce(
        (sum, problem) => sum + problem.attempts,
        0,
      );
      timeLeaks.push(
        `${stats.unsolvedAttemptedCount} attempted problem${
          stats.unsolvedAttemptedCount === 1 ? "" : "s"
        } stayed unsolved across ${attemptsOnUnsolved} submission${
          attemptsOnUnsolved === 1 ? "" : "s"
        }.`,
      );
    }
    const repeatWrong = problems.filter(
      (problem) => problem.wrongAttempts > REPEAT_WRONG_ATTEMPTS,
    );
    if (repeatWrong.length > 0) {
      const first = repeatWrong[0];
      const more =
        repeatWrong.length > 1
          ? ` (+${repeatWrong.length - 1} more problem${
              repeatWrong.length - 1 === 1 ? "" : "s"
            })`
          : "";
      timeLeaks.push(
        `${first.index} ${first.name} took ${first.wrongAttempts} wrong attempts${
          first.solved ? " before the accepted solve" : " without a solve"
        }${more}.`,
      );
    }
    if (
      stats.solvedCount > 0 &&
      stats.fastestSolve !== null &&
      stats.fastestSolve > SLOW_FIRST_SOLVE_SECONDS
    ) {
      timeLeaks.push(
        `Your first accepted solve came after ${formatSolveTime(
          stats.fastestSolve,
        )} — the opening 30 minutes produced no accepted submission.`,
      );
    }
    if (
      stats.medianSolveTime !== null &&
      stats.medianSolveTime > SLOW_MEDIAN_SOLVE_SECONDS
    ) {
      timeLeaks.push(
        `Median accepted solve time was ${formatSolveTime(
          stats.medianSolveTime,
        )}, leaving little room for later problems.`,
      );
    }
    if (timeLeaks.length === 0) {
      timeLeaks.push(
        stats.solvedCount > 0
          ? "No major time leaks crossed the thresholds — solve times and wrong-attempt counts stayed controlled."
          : "No repeated wrong-answer spirals or slow accepted solves crossed the thresholds.",
      );
    }
  }

  /* Patterns to fix ------------------------------------------------------ */
  if (!hasData) {
    patterns.push("Not enough problem data to detect tag patterns yet.");
  } else {
    if (missTags.length > 0) {
      const listed = missTags
        .slice(0, 2)
        .map((item) => `${item.tag} (${item.unsolvedCount} unsolved)`)
        .join(", ");
      patterns.push(`Unsolved attempts cluster in ${listed}.`);
    }
    const strongTags = analytics.tagInsights.strengths.slice(0, 2);
    if (strongTags.length > 0) {
      patterns.push(
        `Solved problems lean on ${strongTags.map((item) => item.tag).join(" and ")}.`,
      );
    }
    if (stats.solvedCount === 0 && stats.attemptedCount > 0) {
      patterns.push(
        `No accepted solves this round: ${stats.attemptedCount} attempted problem${
          stats.attemptedCount === 1 ? "" : "s"
        } ended without an OK verdict.`,
      );
    }
    if (ratingGap !== null && ratingGap <= -RATING_GAP_THRESHOLD) {
      patterns.push(
        `Average solved rating (${averageSolvedRating}) sits ${Math.abs(
          ratingGap,
        )} points below your pre-contest rating (${oldRating}) — solves came from below your band.`,
      );
    } else if (ratingGap !== null && ratingGap >= RATING_GAP_THRESHOLD) {
      patterns.push(
        `Average solved rating (${averageSolvedRating}) is ${ratingGap} points above your pre-contest rating (${oldRating}) — you are solving above your band.`,
      );
    }
    if (hardThreshold !== null && hardProblems.length > 0 && !hardProblemAttempted) {
      patterns.push(
        `No attempts on problems rated ${hardThreshold}+ — every submission stayed below that stretch band.`,
      );
    }
    if (stats.wrongSubmissions >= 3) {
      patterns.push(
        `${stats.wrongSubmissions} wrong submissions across the round — verification before submitting is the cheapest fix.`,
      );
    }
    if (
      stats.firstSolveRate !== null &&
      stats.firstSolveRate < 34 &&
      stats.attemptedCount >= 2
    ) {
      patterns.push(
        "Fewer than a third of attempted problems were accepted on the first submission — debugging cycles are eating contest time.",
      );
    }
    if (contest.durationSeconds !== null) {
      const lateSolves = solvedProblems.filter(
        (problem) =>
          problem.solveTimeSeconds !== null &&
          contest.durationSeconds !== null &&
          problem.solveTimeSeconds > contest.durationSeconds,
      ).length;
      if (lateSolves > 0) {
        patterns.push(
          `${lateSolves} accepted solve${
            lateSolves === 1 ? "" : "s"
          } landed after the contest window ended — treat ${
            lateSolves === 1 ? "it" : "them"
          } as ${lateSolves === 1 ? "a practice upsolve" : "practice upsolves"}, not ${
            lateSolves === 1 ? "a live solve" : "live solves"
          }.`,
        );
      }
    }
    if (knownFullClear) {
      patterns.push(
        `Full clear of all ${total} known problems — this contest no longer stretches your range.`,
      );
    }
    if (patterns.length === 0) {
      patterns.push(
        "No strong tag, rating-gap, or submission pattern crossed the thresholds for this contest.",
      );
    }
  }

  /* Next steps ----------------------------------------------------------- */
  if (!hasData) {
    nextSteps.push(
      "Open the contest problem set and submit one attempt, then rebuild this post-mortem for specific next steps.",
    );
    nextSteps.push(
      "If this was a live round with no submissions, read every problem before coding next time and start with the easiest entry point.",
    );
  } else {
    if (attemptedUnsolvedProblems.length > 0) {
      const first = attemptedUnsolvedProblems[0];
      const ratingText = first.rating !== null ? ` (${first.rating})` : "";
      nextSteps.push(
        `Upsolve ${first.index} ${first.name}${ratingText} first: give it 25 focused minutes without the editorial, then re-solve it cleanly from scratch.`,
      );
    } else if (stats.unattemptedCount > 0) {
      const nearest = problems.find((problem) => problem.status === "unattempted");
      if (nearest) {
        const ratingText = nearest.rating !== null ? ` (${nearest.rating})` : "";
        nextSteps.push(
          `Try unattempted problem ${nearest.index} ${nearest.name}${ratingText} next — it is the closest stretch in this set.`,
        );
      }
    }
    const focusTag = missTags[0] ?? analytics.tagInsights.focusTags[0];
    if (focusTag) {
      if (focusTag.unsolvedCount > 0) {
        nextSteps.push(
          `Run one ${focusTag.tag} drill: two problems tagged ${focusTag.tag}, 25 minutes each before checking any editorial.`,
        );
      } else {
        nextSteps.push(
          `Add a first ${focusTag.tag} rep this week — it is one of the least practiced core tags for this contest.`,
        );
      }
    }
    if (hardThreshold !== null && hardProblems.length > 0 && !hardProblemAttempted) {
      nextSteps.push(
        `Spend 30 minutes on one problem rated ${hardThreshold}+ before reading the editorial; write down the first observation you miss.`,
      );
    }
    if (stats.wrongSubmissions >= 3) {
      nextSteps.push(
        "Before every submit, run the sample plus one hand-made edge case; aim for zero wrong submissions next round.",
      );
    } else if (
      stats.solvedCount > 0 &&
      stats.fastestSolve !== null &&
      stats.fastestSolve > SLOW_FIRST_SOLVE_SECONDS
    ) {
      nextSteps.push(
        "In the next round, spend the first 10 minutes scanning every problem and start with the one matching your strongest tag.",
      );
    }
    if (knownFullClear) {
      nextSteps.push(
        "Step up to a harder division or a harder problem band next round — this set is fully cleared.",
      );
    }
    if (nextSteps.length === 0) {
      nextSteps.push(
        "Keep the same routine and review your accepted solutions for clarity before the next round.",
      );
    }
  }

  return {
    wentWell: wentWell.slice(0, NARRATIVE_SECTION_LIMIT),
    timeLeaks: timeLeaks.slice(0, NARRATIVE_SECTION_LIMIT),
    patterns: patterns.slice(0, NARRATIVE_SECTION_LIMIT),
    nextSteps: nextSteps.slice(0, NARRATIVE_SECTION_LIMIT),
  };
}

/* -------------------------------------------------------------------------- */
/* Selection builder                                                          */
/* -------------------------------------------------------------------------- */

export interface PostmortemSelection {
  contest: PostmortemContestSummary;
  analytics: ContestAnalytics;
  upsolveQueue: UpsolveQueueItem[];
  narrative: PostmortemNarrative;
}

export interface BuildPostmortemSelectionInput {
  contest: PostmortemContestSummary;
  submissions: readonly NormalizedSubmission[];
  standings?: NormalizedStandings | null;
}

export function buildPostmortemSelection(
  input: BuildPostmortemSelectionInput,
): PostmortemSelection {
  const analytics = buildContestAnalytics({
    contest: {
      contestId: input.contest.contestId,
      contestName: input.contest.contestName,
      rank: input.contest.rank,
      oldRating: input.contest.oldRating,
      newRating: input.contest.newRating,
    },
    submissions: input.submissions,
    standings: input.standings ?? null,
  });
  return {
    contest: input.contest,
    analytics,
    upsolveQueue: buildUpsolveQueue(analytics),
    narrative: buildPostMortemNarrative(analytics),
  };
}

/* -------------------------------------------------------------------------- */
/* Spaced upsolve state (localStorage, pure helpers)                          */
/* -------------------------------------------------------------------------- */

export const UPSOLVE_MAX_RAW_CHARS = 200_000;
export const UPSOLVE_MAX_SCOPES = 50;
export const UPSOLVE_MAX_ITEMS_PER_SCOPE = 50;
export const UPSOLVE_STALE_DAYS = 180;
/** Days until the next review after the 1st and 2nd completion; 3rd archives. */
export const UPSOLVE_REVIEW_LADDER_DAYS = [3, 7] as const;

export type UpsolveItemStatus = "queued" | "done";

export interface UpsolveItemState {
  status: UpsolveItemStatus;
  addedAt: number;
  dueAt: number;
  /** Completed spaced reviews so far (0-2). Persisted alongside the base shape. */
  reviews: number;
}

export type UpsolveStore = Record<string, Record<string, UpsolveItemState>>;

export type UpsolveDueState = "not-added" | "due" | "scheduled" | "review-due";

const SCOPE_KEY_PATTERN = /^[a-z0-9_.-]{1,32}:[1-9]\d{0,9}$/;
const PROBLEM_KEY_PATTERN = /^[A-Za-z0-9_:.#-]{1,64}$/;

export function getUpsolveScopeKey(handle: string, contestId: number): string {
  const cleaned = typeof handle === "string" ? handle.trim().toLowerCase() : "";
  return `${cleaned}:${contestId}`;
}

export function getUpsolveProblemKey(contestId: number, index: string): string {
  return `${contestId}:${String(index).trim().toUpperCase()}`;
}

function isValidProblemKey(value: unknown): value is string {
  return typeof value === "string" && PROBLEM_KEY_PATTERN.test(value);
}

function isValidScopeKey(value: string): boolean {
  if (!SCOPE_KEY_PATTERN.test(value)) return false;
  const contestPart = value.slice(value.indexOf(":") + 1);
  const parsed = Number(contestPart);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= POSTMORTEM_MAX_CONTEST_ID;
}

function sanitizeScope(handle: string, contestId: number): string | null {
  const cleaned = typeof handle === "string" ? handle.trim().toLowerCase() : "";
  if (!isValidPostmortemHandle(cleaned)) return null;
  if (
    typeof contestId !== "number" ||
    !Number.isInteger(contestId) ||
    contestId <= 0 ||
    contestId > POSTMORTEM_MAX_CONTEST_ID
  ) {
    return null;
  }
  return `${cleaned}:${contestId}`;
}

function parseUpsolveItem(raw: unknown): UpsolveItemState | null {
  const record = asRecord(raw);
  if (!record) return null;
  if (record.status !== "queued" && record.status !== "done") return null;
  const addedAt = finiteNumber(record.addedAt);
  const dueAt = finiteNumber(record.dueAt);
  if (
    addedAt === null ||
    dueAt === null ||
    addedAt <= 0 ||
    dueAt <= 0 ||
    addedAt > 8.64e15 ||
    dueAt > 8.64e15
  ) {
    return null;
  }
  const rawReviews = finiteNumber(record.reviews);
  let reviews: number;
  if (record.status === "done") {
    reviews = rawReviews === null ? 1 : clampInteger(rawReviews, 1, 1, 2);
  } else {
    reviews = rawReviews === null ? 0 : clampInteger(rawReviews, 0, 0, 2);
  }
  return {
    status: record.status,
    addedAt: Math.floor(addedAt),
    dueAt: Math.floor(dueAt),
    reviews,
  };
}

/** Safely parse the upsolve store JSON, dropping malformed entries and enforcing caps. */
export function parseUpsolveStore(raw: string | null | undefined): UpsolveStore {
  if (typeof raw !== "string" || !raw || raw.length > UPSOLVE_MAX_RAW_CHARS) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  const root = asRecord(parsed);
  if (!root) return {};

  const store: UpsolveStore = {};
  let scopeCount = 0;
  for (const [scope, value] of Object.entries(root)) {
    if (scopeCount >= UPSOLVE_MAX_SCOPES) break;
    if (!isValidScopeKey(scope)) continue;
    const itemRecord = asRecord(value);
    if (!itemRecord) continue;
    const items: Record<string, UpsolveItemState> = {};
    let itemCount = 0;
    for (const [key, itemValue] of Object.entries(itemRecord)) {
      if (itemCount >= UPSOLVE_MAX_ITEMS_PER_SCOPE) break;
      if (!isValidProblemKey(key)) continue;
      const item = parseUpsolveItem(itemValue);
      if (!item) continue;
      items[key] = item;
      itemCount += 1;
    }
    if (itemCount === 0) continue;
    store[scope] = items;
    scopeCount += 1;
  }
  return store;
}

function serializeUpsolveStore(store: UpsolveStore): string {
  return JSON.stringify(store);
}

function latestAddedAt(items: Record<string, UpsolveItemState>): number {
  let latest = 0;
  for (const item of Object.values(items)) {
    if (item.addedAt > latest) latest = item.addedAt;
  }
  return latest;
}

function enforceUpsolveCaps(
  store: UpsolveStore,
  maxScopes = UPSOLVE_MAX_SCOPES,
  maxItemsPerScope = UPSOLVE_MAX_ITEMS_PER_SCOPE,
): UpsolveStore {
  const scopeEntries = Object.entries(store).map(([scope, items]) => {
    const sortedItems = Object.entries(items)
      .sort((a, b) => b[1].addedAt - a[1].addedAt || compareText(a[0], b[0]))
      .slice(0, maxItemsPerScope);
    const trimmedItems: Record<string, UpsolveItemState> = {};
    for (const [key, item] of sortedItems) trimmedItems[key] = item;
    return { scope, items: trimmedItems, latest: latestAddedAt(trimmedItems) };
  });
  scopeEntries.sort(
    (a, b) => b.latest - a.latest || compareText(a.scope, b.scope),
  );
  const result: UpsolveStore = {};
  for (const entry of scopeEntries.slice(0, maxScopes)) {
    result[entry.scope] = entry.items;
  }
  return result;
}

export function getUpsolveItem(
  raw: string | null | undefined,
  handle: string,
  contestId: number,
  problemKey: string,
): UpsolveItemState | null {
  const scope = sanitizeScope(handle, contestId);
  if (!scope || !isValidProblemKey(problemKey)) return null;
  const store = parseUpsolveStore(raw);
  return store[scope]?.[problemKey] ?? null;
}

function withUpsolveScope(
  raw: string | null | undefined,
  handle: string,
  contestId: number,
  problemKey: string,
  mutate: (
    scope: string,
    store: UpsolveStore,
    items: Record<string, UpsolveItemState>,
    now: number,
  ) => void,
  nowMs?: number,
): string {
  const scope = sanitizeScope(handle, contestId);
  const store = parseUpsolveStore(raw);
  if (!scope || !isValidProblemKey(problemKey)) return serializeUpsolveStore(store);
  const now = normalizeNow(nowMs);
  const items = store[scope] ?? {};
  mutate(scope, store, items, now);
  if (Object.keys(items).length === 0) delete store[scope];
  else store[scope] = items;

  const needsCap =
    Object.keys(store).length > UPSOLVE_MAX_SCOPES ||
    Object.values(store).some(
      (scopeItems) => Object.keys(scopeItems).length > UPSOLVE_MAX_ITEMS_PER_SCOPE,
    );
  return serializeUpsolveStore(needsCap ? enforceUpsolveCaps(store) : store);
}

/**
 * Add a problem to the upsolve store (queued, due today) or remove it when it
 * is already present. Returns the next serialized store.
 */
export function toggleUpsolve(
  raw: string | null | undefined,
  handle: string,
  contestId: number,
  problemKey: string,
  nowMs?: number,
): string {
  return withUpsolveScope(
    raw,
    handle,
    contestId,
    problemKey,
    (scope, store, items, now) => {
      if (Object.prototype.hasOwnProperty.call(items, problemKey)) {
        delete items[problemKey];
        return;
      }
      items[problemKey] = {
        status: "queued",
        addedAt: now,
        dueAt: now,
        reviews: 0,
      };
      store[scope] = items;
    },
    nowMs,
  );
}

/**
 * Mark a problem solved/reviewed. First completion schedules +3 days, second +7
 * days, third completion archives the item (removes it from the active store).
 */
export function markUpsolved(
  raw: string | null | undefined,
  handle: string,
  contestId: number,
  problemKey: string,
  nowMs?: number,
): string {
  return withUpsolveScope(
    raw,
    handle,
    contestId,
    problemKey,
    (scope, store, items, now) => {
      const existing = items[problemKey];
      const nextReviews = (existing?.reviews ?? 0) + 1;
      if (nextReviews > UPSOLVE_REVIEW_LADDER_DAYS.length) {
        delete items[problemKey];
        return;
      }
      const intervalDays = UPSOLVE_REVIEW_LADDER_DAYS[nextReviews - 1];
      items[problemKey] = {
        status: "done",
        addedAt: existing?.addedAt ?? now,
        dueAt: now + intervalDays * DAY_MS,
        reviews: nextReviews,
      };
      store[scope] = items;
    },
    nowMs,
  );
}

/** Move a done (or missing) item back to queued, due today, preserving review progress. */
export function practiceAgain(
  raw: string | null | undefined,
  handle: string,
  contestId: number,
  problemKey: string,
  nowMs?: number,
): string {
  return withUpsolveScope(
    raw,
    handle,
    contestId,
    problemKey,
    (scope, store, items, now) => {
      const existing = items[problemKey];
      items[problemKey] = {
        status: "queued",
        addedAt: existing?.addedAt ?? now,
        dueAt: now,
        reviews: existing?.reviews ?? 0,
      };
      store[scope] = items;
    },
    nowMs,
  );
}

export function dueState(
  item: UpsolveItemState | null | undefined,
  nowMs?: number,
): UpsolveDueState {
  if (!item) return "not-added";
  const now = normalizeNow(nowMs);
  if (item.status === "queued") {
    return now >= item.dueAt ? "due" : "scheduled";
  }
  return now >= item.dueAt ? "review-due" : "scheduled";
}

export function describeUpsolveDue(
  item: UpsolveItemState | null | undefined,
  nowMs?: number,
): string {
  const state = dueState(item, nowMs);
  if (state === "not-added" || !item) return "Not in upsolve";
  const now = normalizeNow(nowMs);
  if (state === "due") {
    const overdueDays = Math.floor((now - item.dueAt) / DAY_MS);
    return overdueDays >= 1 ? "Overdue" : "Due today";
  }
  if (state === "review-due") return "Review due — practice again";
  const days = Math.max(1, Math.ceil((item.dueAt - now) / DAY_MS));
  const unit = days === 1 ? "day" : "days";
  if (item.status === "done") return `Next review in ${days} ${unit}`;
  return `Due in ${days} ${unit}`;
}

export interface PruneUpsolveOptions {
  maxAgeDays?: number;
  maxScopes?: number;
  maxItemsPerScope?: number;
}

/**
 * Drop stale items (older than `maxAgeDays`, default 180), enforce caps, and
 * serialize in deterministic newest-first order. Safe on malformed input.
 */
export function pruneStore(
  raw: string | null | undefined,
  nowMs?: number,
  options: PruneUpsolveOptions = {},
): string {
  const now = normalizeNow(nowMs);
  const maxAgeDays = clampInteger(options.maxAgeDays, UPSOLVE_STALE_DAYS, 1, 3650);
  const maxScopes = clampInteger(options.maxScopes, UPSOLVE_MAX_SCOPES, 1, 200);
  const maxItemsPerScope = clampInteger(
    options.maxItemsPerScope,
    UPSOLVE_MAX_ITEMS_PER_SCOPE,
    1,
    200,
  );
  const store = parseUpsolveStore(raw);
  const cutoff = now - maxAgeDays * DAY_MS;
  const fresh: UpsolveStore = {};
  for (const [scope, items] of Object.entries(store)) {
    const kept: Record<string, UpsolveItemState> = {};
    for (const [key, item] of Object.entries(items)) {
      if (item.addedAt >= cutoff) kept[key] = item;
    }
    if (Object.keys(kept).length > 0) fresh[scope] = kept;
  }
  return serializeUpsolveStore(enforceUpsolveCaps(fresh, maxScopes, maxItemsPerScope));
}

/* -------------------------------------------------------------------------- */
/* Markdown report export                                                     */
/* -------------------------------------------------------------------------- */

function escapeMarkdownInline(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/([\\`*_{}[\]<>|])/g, "\\$1")
    .trim();
}

export interface PostmortemAnalysisInput {
  handle: string;
  contest: PostmortemContestSummary;
  analytics: ContestAnalytics;
  upsolveQueue: UpsolveQueueItem[];
  narrative: PostmortemNarrative;
}

/** Render a deterministic, shareable Markdown report for one post-mortem. */
export function toPostMortemMarkdown(analysis: PostmortemAnalysisInput): string {
  const { handle, contest, analytics, upsolveQueue, narrative } = analysis;
  const { stats } = analytics;
  const lines: string[] = [];

  lines.push(`# Contest Post-Mortem — ${escapeMarkdownInline(handle)}`, "");
  lines.push(
    `**Contest:** [${escapeMarkdownInline(contest.contestName)}](${codeforcesContestUrl(
      contest.contestId,
    )})`,
    "",
  );

  const meta: string[] = [];
  const dateSource = analytics.contest.startTimeSeconds ?? contest.ratingUpdateTimeSeconds;
  const dateLabel = formatContestDate(dateSource);
  if (dateLabel !== "—") meta.push(dateLabel);
  if (typeof contest.rank === "number" && contest.rank > 0) meta.push(`Rank #${contest.rank}`);
  if (
    typeof contest.oldRating === "number" &&
    typeof contest.newRating === "number" &&
    Number.isFinite(contest.oldRating) &&
    Number.isFinite(contest.newRating)
  ) {
    meta.push(
      `Rating ${contest.oldRating} → ${contest.newRating} (${formatRatingDelta(
        contest.newRating - contest.oldRating,
      )})`,
    );
  }
  if (meta.length > 0) lines.push(meta.join(" · "), "");

  lines.push("## Summary", "");
  const totalKnown = stats.totalProblems > 0 ? ` of ${stats.totalProblems}` : "";
  lines.push(
    `- **Solved:** ${stats.solvedCount}${totalKnown} problem${
      stats.totalProblems === 1 ? "" : "s"
    } (${stats.attemptedCount} attempted, ${stats.unsolvedAttemptedCount} unsolved attempted)`,
    `- **Average solved rating:** ${
      stats.averageSolvedRating !== null ? stats.averageSolvedRating : "—"
    }${stats.ratingGap !== null ? ` (${formatRatingDelta(stats.ratingGap)} vs pre-contest rating)` : ""}`,
    `- **Wrong submissions:** ${stats.wrongSubmissions}`,
    `- **Fastest solve:** ${formatSolveTime(stats.fastestSolve)} · **Median solve:** ${formatSolveTime(
      stats.medianSolveTime,
    )}`,
    `- **Clean first-solve rate:** ${
      stats.firstSolveRate !== null ? `${stats.firstSolveRate}%` : "—"
    }`,
    `- **Practice attempt load:** ~${stats.attemptLoadMinutes} min (known solve minutes + 10 min per wrong attempt; not an official Codeforces penalty)`,
    "",
  );

  const narrativeSections: Array<{ title: string; items: string[] }> = [
    { title: "What went well", items: narrative.wentWell },
    { title: "Where time leaked", items: narrative.timeLeaks },
    { title: "Patterns to fix", items: narrative.patterns },
    { title: "Next steps", items: narrative.nextSteps },
  ];
  for (const section of narrativeSections) {
    lines.push(`## ${section.title}`, "");
    if (section.items.length === 0) {
      lines.push("_Nothing to report for this section._");
    } else {
      for (const item of section.items) lines.push(`- ${escapeMarkdownInline(item)}`);
    }
    lines.push("");
  }

  lines.push("## Solved problems", "");
  if (analytics.solvedProblems.length === 0) {
    lines.push("_No solved problems recorded for this contest._", "");
  } else {
    lines.push(
      "| Problem | Rating | Tags | Attempts | Solve time |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const problem of analytics.solvedProblems) {
      const link = `[${escapeMarkdownInline(
        `${problem.index} — ${problem.name}`,
      )}](${codeforcesProblemUrl(contest.contestId, problem.index)})`;
      const tags = problem.tags.length
        ? problem.tags.map((tag) => escapeMarkdownInline(tag)).join(", ")
        : "—";
      const attempts = `${problem.attempts}${
        problem.wrongAttempts > 0 ? ` (${problem.wrongAttempts} wrong)` : ""
      }`;
      lines.push(
        `| ${link} | ${problem.rating ?? "—"} | ${tags} | ${attempts} | ${formatSolveTime(
          problem.solveTimeSeconds,
        )} |`,
      );
    }
    lines.push("");
  }

  lines.push("## Upsolve queue", "");
  if (upsolveQueue.length === 0) {
    lines.push("_No upsolve recommendations for this contest._", "");
  } else {
    lines.push(
      "| Problem | Rating | Tags | Attempts | Wrong | Type |",
      "| --- | --- | --- | --- | --- | --- |",
    );
    for (const item of upsolveQueue) {
      const link = `[${escapeMarkdownInline(
        `${item.index} — ${item.name}`,
      )}](${codeforcesProblemUrl(item.contestId, item.index)})`;
      const tags = item.tags.length
        ? item.tags.map((tag) => escapeMarkdownInline(tag)).join(", ")
        : "—";
      lines.push(
        `| ${link} | ${item.rating ?? "—"} | ${tags} | ${item.attempts} | ${
          item.wrongAttempts
        } | ${item.unattempted ? "Unattempted" : "Attempted, unsolved"} |`,
      );
    }
    lines.push("");
  }

  lines.push("## Tag insights", "");
  const renderTagLine = (tag: TagInsight): string => {
    const counts =
      tag.unsolvedCount > 0
        ? `${tag.solvedCount} solved, ${tag.unsolvedCount} unsolved (${tag.wrongAttempts} wrong)`
        : tag.attemptedCount > 0
          ? `${tag.solvedCount} solved, ${tag.cleanSolvedCount} first try`
          : "least practiced core tag";
    const label = escapeMarkdownInline(tag.practice.label);
    return `- **${escapeMarkdownInline(tag.tag)}** — ${counts} · Practice: [${label}](${
      tag.practice.href
    })`;
  };
  lines.push("### Strengths", "");
  if (analytics.tagInsights.strengths.length === 0) {
    lines.push("_No solved-problem tag strengths yet._");
  } else {
    for (const tag of analytics.tagInsights.strengths) lines.push(renderTagLine(tag));
  }
  lines.push("", "### Focus tags", "");
  if (analytics.tagInsights.focusTags.length === 0) {
    lines.push("_No focus tags suggested yet._");
  } else {
    for (const tag of analytics.tagInsights.focusTags) lines.push(renderTagLine(tag));
  }
  lines.push("");

  lines.push(
    "_Generated locally by ContestRadar from public Codeforces data. Practice attempt load is a heuristic and not an official Codeforces penalty._",
    "",
  );

  return lines.join("\n");
}

/* -------------------------------------------------------------------------- */
/* Share query helpers                                                        */
/* -------------------------------------------------------------------------- */

export interface PostmortemQuery {
  handle: string;
  contestId: number | null;
}

type QuerySource =
  | string
  | URLSearchParams
  | Record<string, string | string[] | undefined>
  | null
  | undefined;

/** Parse `?handle=...&contestId=...` values, validating both fields. */
export function parsePostmortemQuery(input: QuerySource): PostmortemQuery {
  let handleRaw: string | null = null;
  let contestRaw: string | null = null;

  if (typeof input === "string") {
    const params = new URLSearchParams(input.replace(/^\?/, ""));
    handleRaw = params.get("handle");
    contestRaw = params.get("contestId");
  } else if (input instanceof URLSearchParams) {
    handleRaw = input.get("handle");
    contestRaw = input.get("contestId");
  } else if (input && typeof input === "object") {
    const handleValue = input.handle;
    const contestValue = input.contestId;
    handleRaw = Array.isArray(handleValue) ? handleValue[0] ?? null : handleValue ?? null;
    contestRaw = Array.isArray(contestValue) ? contestValue[0] ?? null : contestValue ?? null;
  }

  const handleTrimmed = typeof handleRaw === "string" ? handleRaw.trim() : "";
  const handle = isValidPostmortemHandle(handleTrimmed) ? handleTrimmed : "";
  const contestId =
    typeof contestRaw === "string" ? parseContestId(contestRaw) : null;
  return { handle, contestId };
}

/** Build a shareable query string (without leading `?`), omitting invalid fields. */
export function buildPostmortemQuery(input: {
  handle?: string | null;
  contestId?: number | string | null;
}): string {
  const parts: string[] = [];
  if (typeof input.handle === "string" && isValidPostmortemHandle(input.handle)) {
    parts.push(`handle=${encodeURIComponent(input.handle.trim())}`);
  }
  const contestId = parseContestId(input.contestId);
  if (contestId !== null) parts.push(`contestId=${contestId}`);
  return parts.join("&");
}

/* -------------------------------------------------------------------------- */
/* Codeforces fetching, error mapping, TTL cache, orchestration               */
/* -------------------------------------------------------------------------- */

export const CF_FETCH_TIMEOUT_MS = 10_000;
export const CF_MAX_RESPONSE_CHARS = 8_000_000;
export const POSTMORTEM_RATING_CACHE_TTL_MS = 60_000;
export const POSTMORTEM_STATUS_CACHE_TTL_MS = 60_000;
export const POSTMORTEM_STANDINGS_CACHE_TTL_MS = 300_000;

export type PostmortemFetch = (input: string, init?: RequestInit) => Promise<Response>;

export type PostmortemErrorCode =
  | "invalid_handle"
  | "invalid_contest"
  | "handle_not_found"
  | "contest_not_found"
  | "rate_limited"
  | "upstream_unavailable";

const ERROR_MESSAGES: Record<PostmortemErrorCode, string> = {
  invalid_handle: "Enter a valid Codeforces handle.",
  invalid_contest: "Enter a valid contest id.",
  handle_not_found: "Codeforces handle not found. Check the spelling and try again.",
  contest_not_found: "That contest was not found in this handle's rated history.",
  rate_limited: "Codeforces is rate-limiting requests right now. Try again in a minute.",
  upstream_unavailable: "Could not reach Codeforces right now. Try again shortly.",
};

export class PostmortemFetchError extends Error {
  readonly code: PostmortemErrorCode;

  constructor(code: PostmortemErrorCode, message: string = ERROR_MESSAGES[code]) {
    super(message);
    this.name = "PostmortemFetchError";
    this.code = code;
  }
}

export function postmortemErrorStatus(code: PostmortemErrorCode): number {
  switch (code) {
    case "invalid_handle":
    case "invalid_contest":
      return 400;
    case "handle_not_found":
    case "contest_not_found":
      return 404;
    case "rate_limited":
      return 429;
    case "upstream_unavailable":
    default:
      return 502;
  }
}

export function codeforcesRatingApiUrl(handle: string): string {
  return `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(handle)}`;
}

export function codeforcesStatusApiUrl(handle: string): string {
  return `https://codeforces.com/api/user.status?handle=${encodeURIComponent(
    handle,
  )}&from=1&count=10000`;
}

export function codeforcesStandingsApiUrl(contestId: number): string {
  return `https://codeforces.com/api/contest.standings?contestId=${encodeURIComponent(
    String(contestId),
  )}&from=1&count=1`;
}

function cfErrorFromComment(comment: unknown): PostmortemFetchError {
  const text = typeof comment === "string" ? comment.toLowerCase() : "";
  if (/limit|too many|call.*exceeded/.test(text)) {
    return new PostmortemFetchError("rate_limited");
  }
  if (/not found|no such user|invalid handle|unknown handle|does not exist|doesn't exist/.test(text)) {
    return new PostmortemFetchError("handle_not_found");
  }
  return new PostmortemFetchError("upstream_unavailable");
}

function unwrapCfEnvelope(payload: unknown): unknown {
  const record = asRecord(payload);
  if (!record) throw new PostmortemFetchError("upstream_unavailable");
  if (record.status === "FAILED") throw cfErrorFromComment(record.comment);
  if (record.status !== "OK" || !Object.prototype.hasOwnProperty.call(record, "result")) {
    throw new PostmortemFetchError("upstream_unavailable");
  }
  return record.result;
}

async function readResponseText(response: Response): Promise<string> {
  if (typeof response.text === "function") return response.text();
  if (typeof response.json === "function") return JSON.stringify(await response.json());
  throw new PostmortemFetchError("upstream_unavailable");
}

export interface CfFetchOptions {
  fetchImpl?: PostmortemFetch;
  timeoutMs?: number;
}

async function fetchCfResult(
  url: string,
  options: CfFetchOptions = {},
): Promise<unknown> {
  const timeoutMs =
    typeof options.timeoutMs === "number" &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? options.timeoutMs
      : CF_FETCH_TIMEOUT_MS;
  const fetchImpl =
    options.fetchImpl ??
    (typeof fetch === "function" ? (fetch as PostmortemFetch) : null);
  if (!fetchImpl) throw new PostmortemFetchError("upstream_unavailable");

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new PostmortemFetchError("upstream_unavailable"));
    }, timeoutMs);
  });

  const run = async (): Promise<unknown> => {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "ContestRadar/1.0",
      },
      redirect: "error",
      signal: controller.signal,
    });
    if (!response || typeof response !== "object") {
      throw new PostmortemFetchError("upstream_unavailable");
    }
    if (response.status === 429) throw new PostmortemFetchError("rate_limited");
    if (!response.ok) {
      if (response.status === 400 || response.status === 404) {
        throw new PostmortemFetchError("handle_not_found");
      }
      throw new PostmortemFetchError("upstream_unavailable");
    }
    const text = await readResponseText(response);
    if (typeof text !== "string" || text.length > CF_MAX_RESPONSE_CHARS) {
      throw new PostmortemFetchError("upstream_unavailable");
    }
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new PostmortemFetchError("upstream_unavailable");
    }
    return unwrapCfEnvelope(payload);
  };

  try {
    return await Promise.race([run(), timeoutPromise]);
  } catch (error) {
    if (error instanceof PostmortemFetchError) throw error;
    throw new PostmortemFetchError("upstream_unavailable");
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function fetchCodeforcesRatingResult(
  handle: string,
  options: CfFetchOptions = {},
): Promise<unknown[]> {
  const trimmed = typeof handle === "string" ? handle.trim() : "";
  if (!isValidPostmortemHandle(trimmed)) {
    throw new PostmortemFetchError("invalid_handle");
  }
  const result = await fetchCfResult(codeforcesRatingApiUrl(trimmed), options);
  if (!Array.isArray(result)) throw new PostmortemFetchError("upstream_unavailable");
  return result;
}

export async function fetchCodeforcesStatusResult(
  handle: string,
  options: CfFetchOptions = {},
): Promise<unknown[]> {
  const trimmed = typeof handle === "string" ? handle.trim() : "";
  if (!isValidPostmortemHandle(trimmed)) {
    throw new PostmortemFetchError("invalid_handle");
  }
  const result = await fetchCfResult(codeforcesStatusApiUrl(trimmed), options);
  if (!Array.isArray(result)) throw new PostmortemFetchError("upstream_unavailable");
  return result.slice(0, POSTMORTEM_STATUS_MAX_ENTRIES);
}

export async function fetchCodeforcesStandings(
  contestId: number,
  options: CfFetchOptions = {},
): Promise<NormalizedStandings | null> {
  const parsedId = parseContestId(contestId);
  if (parsedId === null) throw new PostmortemFetchError("invalid_contest");
  const result = await fetchCfResult(codeforcesStandingsApiUrl(parsedId), options);
  return normalizeContestStandings(result);
}

/* ------------------------------- TTL cache -------------------------------- */

export interface TtlCache<T> {
  get(key: string, nowMs?: number): T | undefined;
  set(key: string, value: T, nowMs?: number): void;
  delete(key: string): void;
  clear(): void;
  size(): number;
}

export function createTtlCache<T>(ttlMs: number, maxEntries = 200): TtlCache<T> {
  const ttl = typeof ttlMs === "number" && Number.isFinite(ttlMs) ? Math.max(0, ttlMs) : 0;
  const max = clampInteger(maxEntries, 200, 1, 10_000);
  const entries = new Map<string, { value: T; expiresAt: number }>();
  const nowOf = (value?: number) =>
    typeof value === "number" && Number.isFinite(value) ? value : Date.now();

  const pruneExpired = (now: number) => {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= now) entries.delete(key);
    }
  };

  return {
    get(key: string, nowMs?: number): T | undefined {
      const entry = entries.get(key);
      if (!entry) return undefined;
      const now = nowOf(nowMs);
      if (entry.expiresAt <= now) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key: string, value: T, nowMs?: number): void {
      const now = nowOf(nowMs);
      if (entries.has(key)) entries.delete(key);
      if (entries.size >= max) {
        pruneExpired(now);
        while (entries.size >= max) {
          const oldest = entries.keys().next().value;
          if (oldest === undefined) break;
          entries.delete(oldest);
        }
      }
      entries.set(key, { value, expiresAt: now + ttl });
    },
    delete(key: string): void {
      entries.delete(key);
    },
    clear(): void {
      entries.clear();
    },
    size(): number {
      return entries.size;
    },
  };
}

/* --------------------------- Orchestration layer -------------------------- */

export interface PostmortemCaches {
  rating: TtlCache<PostmortemContestSummary[]>;
  status: TtlCache<NormalizedSubmission[]>;
  standings: TtlCache<NormalizedStandings | null>;
}

export interface PostmortemCacheOptions {
  ratingTtlMs?: number;
  statusTtlMs?: number;
  standingsTtlMs?: number;
  maxEntries?: number;
}

export function createPostmortemCaches(
  options: PostmortemCacheOptions = {},
): PostmortemCaches {
  return {
    rating: createTtlCache<PostmortemContestSummary[]>(
      options.ratingTtlMs ?? POSTMORTEM_RATING_CACHE_TTL_MS,
      options.maxEntries ?? 200,
    ),
    status: createTtlCache<NormalizedSubmission[]>(
      options.statusTtlMs ?? POSTMORTEM_STATUS_CACHE_TTL_MS,
      options.maxEntries ?? 200,
    ),
    standings: createTtlCache<NormalizedStandings | null>(
      options.standingsTtlMs ?? POSTMORTEM_STANDINGS_CACHE_TTL_MS,
      options.maxEntries ?? 200,
    ),
  };
}

export interface PostmortemResponseData {
  ok: true;
  profile: { handle: string };
  contests: PostmortemContestSummary[];
  selected: PostmortemSelection | null;
  fetchedAt: string;
}

export interface LoadPostmortemInput {
  handle: string;
  contestId?: number | null;
}

export interface LoadPostmortemDeps {
  fetchImpl?: PostmortemFetch;
  caches?: PostmortemCaches;
  now?: () => number;
  timeoutMs?: number;
}

/**
 * Fetch public Codeforces data for a handle (rating history, one contest's
 * submissions, optional standings) and assemble the deterministic post-mortem.
 * Rating/status responses are cached for 60s and contest standings for 5min by
 * default when caches are supplied. Standings failures degrade gracefully.
 */
export async function loadPostmortem(
  input: LoadPostmortemInput,
  deps: LoadPostmortemDeps = {},
): Promise<PostmortemResponseData> {
  const handle = typeof input.handle === "string" ? input.handle.trim() : "";
  if (!isValidPostmortemHandle(handle)) {
    throw new PostmortemFetchError("invalid_handle");
  }
  let requestedContestId: number | null = null;
  if (input.contestId !== undefined && input.contestId !== null) {
    requestedContestId = parseContestId(input.contestId);
    if (requestedContestId === null) throw new PostmortemFetchError("invalid_contest");
  }

  const now = deps.now ?? Date.now;
  const currentMs = () => {
    const value = now();
    return typeof value === "number" && Number.isFinite(value) ? value : Date.now();
  };
  const caches = deps.caches ?? createPostmortemCaches();
  const fetchOptions: CfFetchOptions = {
    fetchImpl: deps.fetchImpl,
    timeoutMs: deps.timeoutMs,
  };
  const handleKey = handle.toLowerCase();

  let history = caches.rating.get(handleKey, currentMs());
  if (history === undefined) {
    const rawRating = await fetchCodeforcesRatingResult(handle, fetchOptions);
    history = normalizeRatingHistory(rawRating, Number.POSITIVE_INFINITY);
    caches.rating.set(handleKey, history, currentMs());
  }

  const contests = history.slice(0, POSTMORTEM_RECENT_CONTEST_LIMIT);
  if (contests.length === 0) {
    return {
      ok: true,
      profile: { handle },
      contests: [],
      selected: null,
      fetchedAt: new Date(currentMs()).toISOString(),
    };
  }

  let target: PostmortemContestSummary | undefined;
  if (requestedContestId !== null) {
    target = history.find((entry) => entry.contestId === requestedContestId);
    if (!target) throw new PostmortemFetchError("contest_not_found");
  } else {
    target = contests[0];
  }

  const statusKey = `${handleKey}:${target.contestId}`;
  let submissions = caches.status.get(statusKey, currentMs());
  if (submissions === undefined) {
    const rawStatus = await fetchCodeforcesStatusResult(handle, fetchOptions);
    submissions = normalizeContestSubmissions(rawStatus, target.contestId);
    caches.status.set(statusKey, submissions, currentMs());
  }

  const standingsKey = String(target.contestId);
  let standings = caches.standings.get(standingsKey, currentMs());
  if (standings === undefined) {
    try {
      standings = await fetchCodeforcesStandings(target.contestId, fetchOptions);
    } catch {
      standings = null;
    }
    caches.standings.set(standingsKey, standings, currentMs());
  }

  const selected = buildPostmortemSelection({
    contest: target,
    submissions,
    standings,
  });

  return {
    ok: true,
    profile: { handle },
    contests,
    selected,
    fetchedAt: new Date(currentMs()).toISOString(),
  };
}
