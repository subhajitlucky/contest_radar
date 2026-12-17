import type { Contest } from "@/lib/contestTypes";

export const CODEFORCES_HANDLE_PATTERN = /^[A-Za-z0-9_.-]{1,32}$/;
export const COPILOT_WINDOW_DAYS = 10;
export const COPILOT_CHECKLIST_STORAGE_KEY = "contestradar:copilot:checklist:v1";
export const COPILOT_UPSOLVE_STORAGE_KEY = "contestradar:copilot:upsolve:v1";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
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

export function isValidCodeforcesHandle(handle: string): boolean {
  return CODEFORCES_HANDLE_PATTERN.test(handle.trim());
}

function toDateMs(value: Date | number | undefined): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.getTime();
  return Date.now();
}

function clampWindowDays(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return COPILOT_WINDOW_DAYS;
  return Math.min(Math.max(Math.round(value), 1), 30);
}

function roundTo(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function formatDelta(delta: number): string {
  const rounded = normalizeZero(Math.round(delta));
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

/* -------------------------------------------------------------------------- */
/* Rating tiers                                                               */
/* -------------------------------------------------------------------------- */

export type TierId =
  | "newcomer"
  | "pupil"
  | "specialist"
  | "expert"
  | "candidate-master"
  | "master"
  | "grandmaster";

export interface RatingTier {
  id: TierId;
  label: string;
  /** 0 (Newcomer) through 6 (Grandmaster). */
  level: number;
  minRating: number;
  maxRating: number | null;
  rangeLabel: string;
  nextTier: { label: string; minRating: number } | null;
  pointsToNext: number | null;
}

interface TierDefinition {
  id: TierId;
  label: string;
  level: number;
  minRating: number;
  maxRating: number | null;
  rangeLabel: string;
}

const TIER_DEFINITIONS: readonly TierDefinition[] = [
  { id: "newcomer", label: "Newcomer", level: 0, minRating: 0, maxRating: 1199, rangeLabel: "Under 1200" },
  { id: "pupil", label: "Pupil", level: 1, minRating: 1200, maxRating: 1399, rangeLabel: "1200–1399" },
  { id: "specialist", label: "Specialist", level: 2, minRating: 1400, maxRating: 1599, rangeLabel: "1400–1599" },
  { id: "expert", label: "Expert", level: 3, minRating: 1600, maxRating: 1899, rangeLabel: "1600–1899" },
  {
    id: "candidate-master",
    label: "Candidate Master",
    level: 4,
    minRating: 1900,
    maxRating: 2099,
    rangeLabel: "1900–2099",
  },
  { id: "master", label: "Master", level: 5, minRating: 2100, maxRating: 2399, rangeLabel: "2100–2399" },
  { id: "grandmaster", label: "Grandmaster", level: 6, minRating: 2400, maxRating: null, rangeLabel: "2400+" },
];

/**
 * Classify a Codeforces rating into a Codeforces-style band.
 * An unrated (null/undefined) profile is treated as a Newcomer.
 */
export function classifyTier(rating: number | null | undefined): RatingTier {
  const effective =
    typeof rating === "number" && Number.isFinite(rating) ? Math.max(0, rating) : 0;

  let index = 0;
  for (let i = 0; i < TIER_DEFINITIONS.length; i += 1) {
    if (effective >= TIER_DEFINITIONS[i].minRating) index = i;
  }

  const def = TIER_DEFINITIONS[index];
  const next = TIER_DEFINITIONS[index + 1] ?? null;

  return {
    id: def.id,
    label: def.label,
    level: def.level,
    minRating: def.minRating,
    maxRating: def.maxRating,
    rangeLabel: def.rangeLabel,
    nextTier: next ? { label: next.label, minRating: next.minRating } : null,
    pointsToNext: next ? Math.max(0, next.minRating - effective) : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Contest fit heuristics                                                     */
/* -------------------------------------------------------------------------- */

export interface ContestFit {
  /** Short format label such as "Div. 3" or "AtCoder ABC". */
  formatLabel: string;
  /** Rough audience hint derived from the contest name/type — not official. */
  audienceLabel: string;
  minLevel: number;
  maxLevel: number;
  targetLevel: number;
}

/**
 * Estimate the difficulty band of a contest from its platform, name, and type.
 * This is a name-based heuristic only; it is not official difficulty data.
 */
export function classifyContest(
  contest: Pick<Contest, "name" | "platformKey" | "type">,
): ContestFit {
  const name = (contest.name ?? "").toLowerCase();
  const type = (contest.type ?? "").toLowerCase();
  const haystack = `${name} ${type}`;

  switch (contest.platformKey) {
    case "codeforces": {
      if (/div\.?\s*1\s*(\+|&|and)\s*(?:div\.?\s*)?2/.test(haystack)) {
        return {
          formatLabel: "Div. 1 + Div. 2",
          audienceLabel: "1600–2399",
          minLevel: 3,
          maxLevel: 6,
          targetLevel: 4,
        };
      }
      if (/educational/.test(haystack)) {
        return {
          formatLabel: "Educational",
          audienceLabel: "1400–2099",
          minLevel: 2,
          maxLevel: 4,
          targetLevel: 3,
        };
      }
      if (/global/.test(haystack)) {
        return {
          formatLabel: "Global",
          audienceLabel: "1600–2399",
          minLevel: 3,
          maxLevel: 5,
          targetLevel: 4,
        };
      }
      if (/good\s*bye|goodbye|\bhello\b/.test(haystack)) {
        return {
          formatLabel: "Special Round",
          audienceLabel: "1400–2399",
          minLevel: 2,
          maxLevel: 5,
          targetLevel: 3,
        };
      }
      if (/pinround|\bpin\b/.test(haystack)) {
        return {
          formatLabel: "Pin Round",
          audienceLabel: "1400–2099",
          minLevel: 2,
          maxLevel: 4,
          targetLevel: 3,
        };
      }
      if (/kotlin|typescript/.test(haystack)) {
        return {
          formatLabel: /kotlin/.test(haystack) ? "Kotlin Round" : "TypeScript Round",
          audienceLabel: "Under 1600",
          minLevel: 0,
          maxLevel: 2,
          targetLevel: 1,
        };
      }
      if (/\bdiv\.?\s*4\b/.test(haystack)) {
        return {
          formatLabel: "Div. 4",
          audienceLabel: "Under 1400",
          minLevel: 0,
          maxLevel: 1,
          targetLevel: 0,
        };
      }
      if (/\bdiv\.?\s*3\b/.test(haystack)) {
        return {
          formatLabel: "Div. 3",
          audienceLabel: "1200–1599",
          minLevel: 1,
          maxLevel: 2,
          targetLevel: 2,
        };
      }
      if (/\bdiv\.?\s*2\b/.test(haystack)) {
        return {
          formatLabel: "Div. 2",
          audienceLabel: "1400–2099",
          minLevel: 2,
          maxLevel: 4,
          targetLevel: 3,
        };
      }
      if (/\bdiv\.?\s*1\b/.test(haystack)) {
        return {
          formatLabel: "Div. 1",
          audienceLabel: "2100+",
          minLevel: 5,
          maxLevel: 6,
          targetLevel: 6,
        };
      }
      return {
        formatLabel: contest.type || "Codeforces",
        audienceLabel: "1200–1900",
        minLevel: 1,
        maxLevel: 4,
        targetLevel: 2,
      };
    }
    case "atcoder": {
      if (/beginner|\babc\b/.test(haystack)) {
        return {
          formatLabel: "AtCoder ABC",
          audienceLabel: "Under 1600",
          minLevel: 0,
          maxLevel: 2,
          targetLevel: 1,
        };
      }
      if (/regular|\barc\b/.test(haystack)) {
        return {
          formatLabel: "AtCoder ARC",
          audienceLabel: "1600–2399",
          minLevel: 3,
          maxLevel: 5,
          targetLevel: 4,
        };
      }
      if (/grand|\bagc\b/.test(haystack)) {
        return {
          formatLabel: "AtCoder AGC",
          audienceLabel: "2100+",
          minLevel: 5,
          maxLevel: 6,
          targetLevel: 6,
        };
      }
      return {
        formatLabel: contest.type || "AtCoder",
        audienceLabel: "1200–1900",
        minLevel: 1,
        maxLevel: 3,
        targetLevel: 2,
      };
    }
    case "leetcode": {
      const formatLabel = /biweekly/.test(haystack)
        ? "LeetCode Biweekly"
        : /weekly/.test(haystack)
          ? "LeetCode Weekly"
          : contest.type || "LeetCode";
      return {
        formatLabel,
        audienceLabel: "All levels",
        minLevel: 0,
        maxLevel: 3,
        targetLevel: 1,
      };
    }
    case "codechef": {
      const formatLabel = /starters?/.test(haystack)
        ? "CodeChef Starters"
        : contest.type || "CodeChef";
      return {
        formatLabel,
        audienceLabel: "Under 1600",
        minLevel: 0,
        maxLevel: 2,
        targetLevel: 1,
      };
    }
    case "hackerrank": {
      return {
        formatLabel: contest.type || "HackerRank",
        audienceLabel: "Newcomer friendly",
        minLevel: 0,
        maxLevel: 1,
        targetLevel: 0,
      };
    }
    default: {
      return {
        formatLabel: contest.type || "Contest",
        audienceLabel: "Mixed",
        minLevel: 1,
        maxLevel: 4,
        targetLevel: 2,
      };
    }
  }
}

export type FitKind = "strong" | "good" | "stretch" | "too-easy" | "too-advanced";

export interface FitEvaluation {
  kind: FitKind;
  label: string;
  fitScore: number;
  /** 0 when the tier sits inside the estimated band, otherwise distance in levels. */
  gap: number;
  reason: string;
  skipAdvice: string;
}

export function evaluateFit(fit: ContestFit, tier: RatingTier): FitEvaluation {
  const level = tier.level;
  let kind: FitKind;
  let gap = 0;

  if (level < fit.minLevel) {
    gap = fit.minLevel - level;
    kind = gap >= 2 ? "too-advanced" : "stretch";
  } else if (level > fit.maxLevel) {
    gap = level - fit.maxLevel;
    kind = "too-easy";
  } else {
    gap = 0;
    kind = Math.abs(level - fit.targetLevel) <= 1 ? "strong" : "good";
  }

  const insidePenalty = gap === 0 ? Math.abs(level - fit.targetLevel) * 3 : 0;
  const fitScore = 46 - insidePenalty - gap * 16;

  let label: string;
  let reason: string;
  let skipAdvice: string;

  switch (kind) {
    case "strong":
      label = "Strong fit";
      reason = `${fit.formatLabel} usually suits ${fit.audienceLabel} coders — right inside your ${tier.label} band (${tier.rangeLabel}).`;
      skipAdvice =
        "Skip if you cannot commit to the full round or want a tougher challenge — a focused attempt beats a rushed one.";
      break;
    case "good":
      label = "Good fit";
      reason = `${fit.formatLabel} overlaps your ${tier.label} band (${tier.rangeLabel}) but is not the closest match — good for variety, not your main rating push.`;
      skipAdvice =
        "Skip if you only have time for one round and want a closer band match instead.";
      break;
    case "stretch":
      label = "Stretch pick";
      reason = `${fit.formatLabel} leans toward ${fit.audienceLabel} coders — one step above your ${tier.label} band. Treat it as a stretch and aim to solve the early problems cleanly.`;
      skipAdvice =
        "Skip for now if you are protecting rating; difficulty is estimated from the contest name, not official.";
      break;
    case "too-easy":
      label = gap >= 2 ? "Too easy" : "Easier warm-up";
      reason = `${fit.formatLabel} is aimed at ${fit.audienceLabel} coders, ${
        gap >= 2 ? "well below" : "below"
      } your ${tier.label} band — use it as a timed warm-up or skip it if you need rating pressure.`;
      skipAdvice = "Skip if you need rating pressure; keep it only as a low-stakes warm-up.";
      break;
    case "too-advanced":
    default:
      label = "Too advanced";
      reason = `${fit.formatLabel} is aimed at ${fit.audienceLabel} coders, above your ${tier.label} band. Skip it for now unless you want a humbling stretch.`;
      skipAdvice =
        "Skip it for now — difficulty is estimated from the contest name, not official, so protect your rating and pick a closer-fit round.";
      break;
  }

  return { kind, label, fitScore, gap, reason, skipAdvice };
}

/* -------------------------------------------------------------------------- */
/* Contest recommendations                                                    */
/* -------------------------------------------------------------------------- */

export interface ScoreContestOptions {
  favorites?: readonly string[];
  now?: Date | number;
  windowDays?: number;
}

export interface ScoredContest {
  contest: Contest;
  key: string;
  fit: ContestFit;
  evaluation: FitEvaluation;
  score: number;
  hoursUntil: number;
  isFavorite: boolean;
  isFavoritePlatform: boolean;
}

export function scoreContest(
  contest: Contest,
  tier: RatingTier,
  options: ScoreContestOptions = {},
): ScoredContest | null {
  const nowMs = toDateMs(options.now);
  const windowDays = clampWindowDays(options.windowDays);
  const startMs = new Date(contest.startTime).getTime();
  if (!Number.isFinite(startMs)) return null;

  const hoursUntil = (startMs - nowMs) / (60 * 60 * 1000);
  if (hoursUntil <= 0 || hoursUntil > windowDays * 24) return null;

  const fit = classifyContest(contest);
  const evaluation = evaluateFit(fit, tier);
  const favorites = options.favorites ?? [];
  const key = `${contest.platformKey}:${contest.id}`;
  const isFavorite = favorites.includes(key);
  const isFavoritePlatform = favorites.some((item) =>
    item.startsWith(`${contest.platformKey}:`),
  );

  const favoriteBonus = (isFavorite ? 18 : 0) + (!isFavorite && isFavoritePlatform ? 4 : 0);
  const soonness = Math.max(0, 1 - hoursUntil / (windowDays * 24)) * 12;
  const score = roundTo(evaluation.fitScore + favoriteBonus + soonness, 1);

  return {
    contest,
    key,
    fit,
    evaluation,
    score,
    hoursUntil,
    isFavorite,
    isFavoritePlatform,
  };
}

export interface ContestRecommendation {
  contest: Contest;
  key: string;
  /** Ranked match score after diversity adjustment (internal ordering signal). */
  score: number;
  fitKind: FitKind;
  fitLabel: string;
  formatLabel: string;
  audienceLabel: string;
  reason: string;
  skipAdvice: string;
  hoursUntil: number;
  isFavorite: boolean;
}

export interface ContestRecommendationPlan {
  windowDays: number;
  windowContestCount: number;
  recommendations: ContestRecommendation[];
  /** In-window contests estimated to be above the current rating band. */
  skip: ContestRecommendation[];
}

export interface ContestRecommendationOptions extends ScoreContestOptions {
  limit?: number;
  diversityPenalty?: number;
}

function toRecommendation(
  scored: ScoredContest,
  score: number = scored.score,
): ContestRecommendation {
  return {
    contest: scored.contest,
    key: scored.key,
    score,
    fitKind: scored.evaluation.kind,
    fitLabel: scored.evaluation.label,
    formatLabel: scored.fit.formatLabel,
    audienceLabel: scored.fit.audienceLabel,
    reason: scored.evaluation.reason,
    skipAdvice: scored.evaluation.skipAdvice,
    hoursUntil: scored.hoursUntil,
    isFavorite: scored.isFavorite,
  };
}

function compareScored(a: ScoredContest, b: ScoredContest): number {
  if (b.score !== a.score) return b.score - a.score;
  const aStart = new Date(a.contest.startTime).getTime();
  const bStart = new Date(b.contest.startTime).getTime();
  if (aStart !== bStart) return aStart - bStart;
  return a.key.localeCompare(b.key);
}

/**
 * Score upcoming contests for a rating band and return the top three
 * recommendations within the next `windowDays` (default 10) days.
 */
export function recommendContests(
  contests: readonly Contest[],
  rating: number | null | undefined,
  options: ContestRecommendationOptions = {},
): ContestRecommendationPlan {
  const tier = classifyTier(rating);
  const windowDays = clampWindowDays(options.windowDays);
  const limit = Math.min(Math.max(Math.round(options.limit ?? 3), 1), 5);
  const diversityPenalty =
    typeof options.diversityPenalty === "number" && Number.isFinite(options.diversityPenalty)
      ? Math.max(0, options.diversityPenalty)
      : 10;

  const seen = new Set<string>();
  const scored: ScoredContest[] = [];
  for (const contest of contests ?? []) {
    const candidate = scoreContest(contest, tier, { ...options, windowDays });
    if (!candidate || seen.has(candidate.key)) continue;
    seen.add(candidate.key);
    scored.push(candidate);
  }

  const eligible = scored
    .filter(
      (item) =>
        item.evaluation.kind !== "too-advanced" &&
        !(item.evaluation.kind === "too-easy" && item.evaluation.gap >= 2),
    )
    .sort(compareScored);
  const pool = [...eligible];
  const selected: ContestRecommendation[] = [];

  while (selected.length < limit && pool.length > 0) {
    let bestIndex = -1;
    let bestAdjusted = -Infinity;

    for (let i = 0; i < pool.length; i += 1) {
      const candidate = pool[i];
      const samePlatform = selected.filter(
        (pick) => pick.contest.platformKey === candidate.contest.platformKey,
      ).length;
      const adjusted = roundTo(candidate.score - samePlatform * diversityPenalty, 1);

      if (
        bestIndex === -1 ||
        adjusted > bestAdjusted ||
        (adjusted === bestAdjusted && compareScored(candidate, pool[bestIndex]) < 0)
      ) {
        bestIndex = i;
        bestAdjusted = adjusted;
      }
    }

    if (bestIndex === -1) break;
    const [pick] = pool.splice(bestIndex, 1);
    selected.push(toRecommendation(pick, bestAdjusted));
  }

  const skip = scored
    .filter((item) => item.evaluation.kind === "too-advanced")
    .sort((a, b) => {
      const aStart = new Date(a.contest.startTime).getTime();
      const bStart = new Date(b.contest.startTime).getTime();
      if (aStart !== bStart) return aStart - bStart;
      return a.key.localeCompare(b.key);
    })
    .slice(0, 3)
    .map((item) => toRecommendation(item));

  return {
    windowDays,
    windowContestCount: scored.length,
    recommendations: selected,
    skip,
  };
}

/* -------------------------------------------------------------------------- */
/* Weekly prep plan                                                           */
/* -------------------------------------------------------------------------- */

export interface CopilotProfile {
  handle: string;
  rating: number | null;
  maxRating: number | null;
  rank: string;
  maxRank?: string;
  avatar?: string | null;
  country?: string | null;
  organization?: string | null;
  contribution?: number;
  friends?: number;
}

export interface CopilotStats {
  contests: number;
  bestRank: number | null;
  maxDelta: number | null;
}

export interface CopilotHistoryEntry {
  contestId: number;
  contestName: string;
  rank: number;
  timestamp: number;
  oldRating: number;
  newRating: number;
  delta: number;
}

export type PrepTaskCategory = "upsolve" | "contest" | "topic" | "review";

export interface PrepTaskLink {
  label: string;
  href: string;
}

export interface PrepTask {
  id: string;
  title: string;
  detail: string;
  reason: string;
  category: PrepTaskCategory;
  minutes: number;
  link?: PrepTaskLink;
}

export interface WeeklyPlanInsights {
  recentCount: number;
  recentAverageDelta: number | null;
  last3DeltaSum: number | null;
  lowVolume: boolean;
  negativeRecent: boolean;
  streakUp: number;
  volatility: number | null;
  summary: string;
}

export interface WeeklyPrepPlan {
  handle: string;
  weekStart: string;
  weekLabel: string;
  tier: RatingTier;
  focusLabel: string;
  tasks: PrepTask[];
  insights: WeeklyPlanInsights;
}

interface FocusTopic {
  id: string;
  short: string;
  title: string;
  detail: string;
  href: string;
  linkLabel: string;
  minutes: number;
}

const CF_PRACTICE_IMPLEMENTATION =
  "https://codeforces.com/problemset?order=BY_RATING_ASC&tags=implementation";
const CF_PROBLEMSET_ASC = "https://codeforces.com/problemset?order=BY_RATING_ASC";

function cscosmos(path: string): string {
  return `https://cscosmos.vercel.app${path}`;
}

/**
 * Canonical CSCosmos topic paths verified against the CSCosmos sitemap.
 * Kept per tier so every focus task links to a real visualizer/topic page.
 */
const FOCUS_BY_TIER: Record<TierId, readonly FocusTopic[]> = {
  newcomer: [
    {
      id: "arrays-sliding",
      short: "Arrays & sliding window",
      title: "Practice arrays: prefix sums & sliding window",
      detail:
        "Start with contiguous memory indexing, then solve three problems using prefix sums or a sliding window. Say the invariant out loud before coding.",
      href: cscosmos("/dsa/arrayviz"),
      linkLabel: "CSCosmos: Array Visualizer",
      minutes: 60,
    },
    {
      id: "sorting-complexity",
      short: "Sorting & complexity",
      title: "Drill sorting & Big-O reasoning",
      detail:
        "Trace how sorting and frequency counting change the complexity of a brute-force loop, then solve two sorting or counting problems.",
      href: cscosmos("/dsa/sorting-algorithms-stability-complexity"),
      linkLabel: "CSCosmos: Sorting & complexity",
      minutes: 45,
    },
    {
      id: "hashmap-two-sum",
      short: "Hashing & frequency maps",
      title: "Practice hashing with two-sum & frequency maps",
      detail:
        "Turn an O(n²) pair search into an O(n) hash-map lookup, then solve two counting problems without nested loops.",
      href: cscosmos("/interview/dsa/two-sum-brute-force-to-hashmap"),
      linkLabel: "CSCosmos: Two Sum to hash map",
      minutes: 50,
    },
    {
      id: "recursion-stack",
      short: "Recursion & call stack",
      title: "Trace recursion with the call stack",
      detail:
        "Draw the call stack for one recursive function, then solve two simple recursion or backtracking problems cleanly.",
      href: cscosmos("/dsa/recursion-visualizer-call-stack"),
      linkLabel: "CSCosmos: Recursion Visualizer",
      minutes: 45,
    },
  ],
  pupil: [
    {
      id: "binary-search",
      short: "Binary search & two pointers",
      title: "Sharpen binary search & two pointers",
      detail:
        "Implement binary search once from memory, then solve three problems where a monotonic predicate or two-pointer sweep removes a loop.",
      href: cscosmos("/dsa/binary-search-monotonic-search"),
      linkLabel: "CSCosmos: Binary Search",
      minutes: 60,
    },
    {
      id: "hash-tables",
      short: "Hash tables & collisions",
      title: "Drill hash tables & frequency counts",
      detail:
        "Review collision handling and resizing, then solve two problems where a count map or set is the intended O(n) solution.",
      href: cscosmos("/dsa/hash-table-hashing-collisions"),
      linkLabel: "CSCosmos: Hash Tables",
      minutes: 50,
    },
    {
      id: "strings-kmp",
      short: "Strings, KMP & rolling hashes",
      title: "Practice string matching with KMP & hashing",
      detail:
        "Walk through prefix functions and rolling hashes, then solve two string-search or anagram problems with a clear complexity budget.",
      href: cscosmos("/dsa/stringalgoviz"),
      linkLabel: "CSCosmos: String Algorithms",
      minutes: 60,
    },
    {
      id: "recursion-backtracking",
      short: "Recursion & backtracking",
      title: "Build recursion & backtracking fluency",
      detail:
        "Solve two permutation or subset problems. Sketch the recursion tree before writing code and prune branches where possible.",
      href: cscosmos("/dsa/recursion-visualizer-call-stack"),
      linkLabel: "CSCosmos: Recursion Visualizer",
      minutes: 50,
    },
  ],
  specialist: [
    {
      id: "graphs-bfs-dfs",
      short: "Graph traversals: BFS & DFS",
      title: "Practice BFS & DFS on grids and graphs",
      detail:
        "Implement iterative BFS and DFS from memory, then solve three connectivity, shortest-unweighted-path, or cycle-detection problems.",
      href: cscosmos("/dsa/graph-traversal-bfs-level-order"),
      linkLabel: "CSCosmos: BFS Traversal",
      minutes: 75,
    },
    {
      id: "binary-search-answer",
      short: "Binary search on the answer",
      title: "Binary search on the answer",
      detail:
        "Identify a monotonic check, write the predicate separately from the search, and solve two 'minimise the maximum' problems.",
      href: cscosmos("/dsa/binary-search-monotonic-search"),
      linkLabel: "CSCosmos: Binary Search",
      minutes: 60,
    },
    {
      id: "tries-prefix",
      short: "Tries & prefix trees",
      title: "Practice tries & prefix queries",
      detail:
        "Build a trie node-by-node, then solve two prefix-search or maximum-XOR-style trie problems.",
      href: cscosmos("/dsa/trie-prefix-tree"),
      linkLabel: "CSCosmos: Trie",
      minutes: 60,
    },
    {
      id: "number-theory",
      short: "Number theory & modular arithmetic",
      title: "Review GCD, primes & modular arithmetic",
      detail:
        "Refresh sieve, GCD, and modular inverse patterns, then solve two number-theory problems with clean integer bounds.",
      href: cscosmos("/dsa/number-theory-gcd-modulo"),
      linkLabel: "CSCosmos: Number Theory",
      minutes: 55,
    },
  ],
  expert: [
    {
      id: "dp-states",
      short: "DP states & transitions",
      title: "Practice DP states & transitions",
      detail:
        "Write the state, transition, and base case in comments before coding. Solve two 1D or grid DP problems without peeking at editorials.",
      href: cscosmos("/dsa/dynamic-programming-state-transitions"),
      linkLabel: "CSCosmos: Dynamic Programming",
      minutes: 75,
    },
    {
      id: "dsu",
      short: "Disjoint set union (DSU)",
      title: "Implement DSU with path compression & union by size",
      detail:
        "Code DSU from memory, then solve two connectivity or offline-query problems where merging components is the key step.",
      href: cscosmos("/dsa/disjoint-set-union-union-find"),
      linkLabel: "CSCosmos: Union-Find",
      minutes: 60,
    },
    {
      id: "shortest-paths",
      short: "Dijkstra & shortest paths",
      title: "Practice Dijkstra & shortest-path relaxation",
      detail:
        "Review why Dijkstra needs a priority queue and non-negative edges, then solve two shortest-path problems with explicit complexity.",
      href: cscosmos("/dsa/shortest-path-algorithms-relaxation"),
      linkLabel: "CSCosmos: Shortest Paths",
      minutes: 70,
    },
    {
      id: "binary-search-answer-expert",
      short: "Binary search on the answer",
      title: "Binary search on the answer under constraints",
      detail:
        "Derive a monotone feasibility check for two optimisation problems, then prove your bounds on a small brute-force test.",
      href: cscosmos("/dsa/binary-search-monotonic-search"),
      linkLabel: "CSCosmos: Binary Search",
      minutes: 60,
    },
  ],
  "candidate-master": [
    {
      id: "segment-tree",
      short: "Segment trees & range queries",
      title: "Implement a segment tree for range queries",
      detail:
        "Build iterative and recursive segment trees, then solve two range-sum/min/max or point-update problems and check edge cases.",
      href: cscosmos("/dsa/segment-tree-range-queries"),
      linkLabel: "CSCosmos: Segment Tree",
      minutes: 75,
    },
    {
      id: "fenwick",
      short: "Fenwick trees (BIT)",
      title: "Practice Fenwick trees & prefix sums",
      detail:
        "Implement a BIT from memory and solve two dynamic prefix-sum or inversion-counting problems.",
      href: cscosmos("/dsa/fenwick-tree-bit-prefix-sums"),
      linkLabel: "CSCosmos: Fenwick Tree",
      minutes: 60,
    },
    {
      id: "dp-optimization",
      short: "DP optimisation & state compression",
      title: "Push DP: compression & transition cleanup",
      detail:
        "Take two slower DP solutions and reduce state or transitions, verifying each optimisation against the brute-force version.",
      href: cscosmos("/dsa/dynamic-programming-state-transitions"),
      linkLabel: "CSCosmos: Dynamic Programming",
      minutes: 80,
    },
    {
      id: "scc",
      short: "Strongly connected components",
      title: "Review SCCs: Tarjan & Kosaraju",
      detail:
        "Implement one SCC algorithm from memory, then solve two problems on condensation graphs and cycle structure.",
      href: cscosmos("/dsa/strongly-connected-components-graph-cycles"),
      linkLabel: "CSCosmos: SCCs & graph cycles",
      minutes: 75,
    },
  ],
  master: [
    {
      id: "scc-master",
      short: "SCCs & condensation graphs",
      title: "Solve two SCC / condensation-graph problems",
      detail:
        "Tarjan or Kosaraju should be automatic at this band. Focus on the condensation DAG step and prove your reduction on samples.",
      href: cscosmos("/dsa/strongly-connected-components-graph-cycles"),
      linkLabel: "CSCosmos: SCCs & graph cycles",
      minutes: 75,
    },
    {
      id: "matrix-exp",
      short: "Matrix exponentiation",
      title: "Practice matrix exponentiation & fast power",
      detail:
        "Derive the transition matrix for a linear recurrence, then solve one matrix-exponentiation and one fast-power counting problem.",
      href: cscosmos("/dsa/matrix-exponentiation-fast-power"),
      linkLabel: "CSCosmos: Matrix Exponentiation",
      minutes: 70,
    },
    {
      id: "string-dp",
      short: "String DP patterns",
      title: "Drill string DP: LCS, edit distance & palindromes",
      detail:
        "Solve two string DP problems, writing the state table dimensions and transition on paper before touching the keyboard.",
      href: cscosmos("/dsa/string-dynamic-programming-patterns"),
      linkLabel: "CSCosmos: String DP",
      minutes: 80,
    },
    {
      id: "knapsack",
      short: "Knapsack & constrained DP",
      title: "Review knapsack variants & constraint tricks",
      detail:
        "Work through one knapsack variant with non-obvious state, then solve two problems where constraints dictate the DP dimension.",
      href: cscosmos("/dsa/knapsack-problem-constraints"),
      linkLabel: "CSCosmos: Knapsack",
      minutes: 75,
    },
  ],
  grandmaster: [
    {
      id: "matrix-exp-gm",
      short: "Matrix exponentiation & recurrences",
      title: "Matrix exponentiation under tight constraints",
      detail:
        "Solve two hard recurrence/exponentiation problems; verify the matrix composition and overflow handling carefully.",
      href: cscosmos("/dsa/matrix-exponentiation-fast-power"),
      linkLabel: "CSCosmos: Matrix Exponentiation",
      minutes: 80,
    },
    {
      id: "string-dp-gm",
      short: "Advanced string DP",
      title: "Advanced string DP: palindromes & automata",
      detail:
        "Solve two hard string DP problems, aiming for an O(n²) or O(n·alphabet) state formulation before coding.",
      href: cscosmos("/dsa/string-dynamic-programming-patterns"),
      linkLabel: "CSCosmos: String DP",
      minutes: 90,
    },
    {
      id: "geometry",
      short: "Computational geometry",
      title: "Practice computational geometry primitives",
      detail:
        "Write robust orientation, segment intersection, and convex-hull primitives, then solve two geometry problems with integer-safe comparisons.",
      href: cscosmos("/dsa/computational-geometry-points-lines"),
      linkLabel: "CSCosmos: Computational Geometry",
      minutes: 90,
    },
    {
      id: "mst",
      short: "MST & greedy graph cuts",
      title: "Review MST & greedy graph arguments",
      detail:
        "Implement Kruskal and Prim cleanly, then solve two problems that require exchange-argument reasoning about edge choices.",
      href: cscosmos("/dsa/minimum-spanning-tree-greedy-cuts"),
      linkLabel: "CSCosmos: MST & greedy cuts",
      minutes: 75,
    },
  ],
};

export function getWeekStartKey(input: Date | number = new Date()): string {
  const ms = input instanceof Date ? input.getTime() : input;
  const date = new Date(Number.isFinite(ms) ? ms : Date.now());
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  const monday = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() - daysSinceMonday,
  );
  return new Date(monday).toISOString().slice(0, 10);
}

export function getWeekRangeLabel(weekStart: string): string {
  const startMs = Date.parse(`${weekStart}T00:00:00.000Z`);
  if (!Number.isFinite(startMs)) return weekStart;
  const start = new Date(startMs);
  const end = new Date(startMs + 6 * DAY_MS);
  return `${MONTHS[start.getUTCMonth()]} ${start.getUTCDate()} – ${
    MONTHS[end.getUTCMonth()]
  } ${end.getUTCDate()}, ${end.getUTCFullYear()}`;
}

function normalizeHistoryDelta(entry: CopilotHistoryEntry): number {
  const computed = entry.newRating - entry.oldRating;
  if (Number.isFinite(computed)) return computed;
  return Number.isFinite(entry.delta) ? entry.delta : 0;
}

function sortHistoryDesc(history: readonly CopilotHistoryEntry[]): CopilotHistoryEntry[] {
  return [...history].sort((a, b) => {
    if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
    return b.contestId - a.contestId;
  });
}

function calculateStdDev(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.round(Math.sqrt(variance));
}

function codeforcesContestUrl(contestId: number): string {
  return Number.isFinite(contestId) && contestId > 0
    ? `https://codeforces.com/contest/${contestId}`
    : "https://codeforces.com/contests";
}

export interface WeeklyPlanInput {
  handle: string;
  rating: number | null;
  stats?: Partial<CopilotStats> | null;
  history?: readonly CopilotHistoryEntry[];
  now?: Date | number;
  /** Monday of the target week in YYYY-MM-DD (UTC). Defaults to the week of `now`. */
  weekStart?: string;
}

export function buildWeeklyPlan(input: WeeklyPlanInput): WeeklyPrepPlan {
  const nowMs = toDateMs(input.now);
  const tier = classifyTier(input.rating);
  const history = sortHistoryDesc(input.history ?? []);
  const recent = history.slice(0, 5);
  const recentDeltas = recent.map(normalizeHistoryDelta);
  const recent3Deltas = history.slice(0, 3).map(normalizeHistoryDelta);

  const parsedWeekStart =
    typeof input.weekStart === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.weekStart) &&
    Number.isFinite(Date.parse(`${input.weekStart}T00:00:00.000Z`))
      ? input.weekStart
      : getWeekStartKey(nowMs);
  const weekStartMs = Date.parse(`${parsedWeekStart}T00:00:00.000Z`);
  const weekIndex = Math.floor(weekStartMs / WEEK_MS);

  const last = history[0] ?? null;
  const lastDelta = last ? normalizeHistoryDelta(last) : null;
  const last3Sum =
    recent3Deltas.length > 0
      ? recent3Deltas.reduce((sum, value) => sum + value, 0)
      : null;
  const avgRecent =
    recentDeltas.length > 0
      ? normalizeZero(Math.round(recentDeltas.reduce((sum, value) => sum + value, 0) / recentDeltas.length))
      : null;
  const volatility = recentDeltas.length >= 2 ? calculateStdDev(recentDeltas) : null;

  let streakUp = 0;
  for (const entry of history) {
    if (normalizeHistoryDelta(entry) > 0) streakUp += 1;
    else break;
  }

  const negativeRecent =
    lastDelta !== null && ((last3Sum !== null && last3Sum < 0) || lastDelta < 0);

  const totalContests = Math.max(input.stats?.contests ?? 0, history.length);
  const cutoff = Math.floor(nowMs / 1000) - 90 * 24 * 60 * 60;
  const recent90 = history.filter((entry) => entry.timestamp >= cutoff).length;
  const lowVolume = totalContests < 3 || recent90 < 2;
  const highVariance = recentDeltas.length >= 3 && (volatility ?? 0) >= 80;

  const focusTopics = FOCUS_BY_TIER[tier.id];
  const topicCount = focusTopics.length;
  const firstTopicIndex = ((weekIndex % topicCount) + topicCount) % topicCount;
  const secondTopicIndex = (firstTopicIndex + 1) % topicCount;
  const topicA = focusTopics[firstTopicIndex];
  const topicB = focusTopics[secondTopicIndex];

  const tasks: PrepTask[] = [];

  if (last) {
    tasks.push({
      id: "upsolve",
      title: "Upsolve 2 problems from your last rated round",
      detail: `Your last round was ${last.contestName} (rank ${last.rank}, ${formatDelta(
        lastDelta ?? 0,
      )} rating). Give the first problem you could not solve 25 focused minutes, then read the editorial and re-implement it cleanly.`,
      minutes: 60,
      category: "upsolve",
      reason:
        lastDelta !== null && lastDelta < 0
          ? `Your last round dropped ${Math.abs(lastDelta)} points — repairing gaps from it is the fastest correction.`
          : "Upsolving the next unsolved problem turns contest time into rating skill.",
      link: { label: "Open contest problems", href: codeforcesContestUrl(last.contestId) },
    });
  } else {
    tasks.push({
      id: "upsolve",
      title: "Solve 3 starter problems at your band",
      detail: `No rated rounds on record yet. Build rhythm with three problems around the ${tier.label} band (${tier.rangeLabel}) before your first rated round.`,
      minutes: 60,
      category: "upsolve",
      reason: `${tier.label} plan (${tier.rangeLabel}): fundamentals first, rated rounds next.`,
      link: { label: "Codeforces problem set", href: CF_PRACTICE_IMPLEMENTATION },
    });
  }

  const virtualMinutes = tier.level <= 1 ? 60 : tier.level <= 3 ? 90 : 120;
  const roundHint =
    tier.level <= 1
      ? "Div. 4/3 or AtCoder ABC"
      : tier.level <= 3
        ? "Div. 2, Educational or AtCoder ARC"
        : "Div. 1/2, Global or AtCoder ARC";
  tasks.push({
    id: "virtual",
    title: `Timed ${virtualMinutes}-min virtual contest`,
    detail: `Pick a past ${roundHint} round and run it under real contest conditions: read every problem first, then solve in order of confidence. Review the editorial only after the timer ends.`,
    minutes: virtualMinutes,
    category: "contest",
    reason: `Pacing practice sized for the ${tier.label} band (${tier.rangeLabel}).`,
    link: { label: "Find a past round", href: "https://codeforces.com/contests" },
  });

  const focusEntries: Array<{ id: string; topic: FocusTopic }> = [
    { id: "focus-a", topic: topicA },
    { id: "focus-b", topic: topicB },
  ];
  for (const entry of focusEntries) {
    tasks.push({
      id: entry.id,
      title: entry.topic.title,
      detail: entry.topic.detail,
      minutes: entry.topic.minutes,
      category: "topic",
      reason: `Matched to your ${tier.label} band (${tier.rangeLabel}).`,
      link: { label: entry.topic.linkLabel, href: entry.topic.href },
    });
  }

  tasks.push({
    id: "review",
    title: "Spaced review: re-solve one old problem",
    detail:
      "Pick a problem you solved two to four weeks ago and re-solve it from a blank file. If you cannot explain the key idea in two sentences, add it to your revision list.",
    minutes: 45,
    category: "review",
    reason: "Retention check — keeps earlier patterns warm while you learn new ones.",
    link: {
      label: "Codeforces problem set",
      href: "https://codeforces.com/problemset?order=BY_SOLVED_DESC",
    },
  });

  const optional: PrepTask[] = [];

  if (negativeRecent && last) {
    optional.push({
      id: "rebuild",
      title: "Slow re-solve: rebuild the problem that cost you rating",
      detail:
        lastDelta !== null && lastDelta < 0
          ? `Your last round lost ${Math.abs(lastDelta)} rating at ${last.contestName}. Re-solve the first problem you missed without a timer, then write down the one observation you overlooked.`
          : `Your last ${recent3Deltas.length} rounds net ${formatDelta(
              last3Sum ?? 0,
            )} rating, including ${formatDelta(lastDelta ?? 0)} at ${last.contestName}. Re-solve one missed problem without a timer and write down the key observation.`,
      minutes: 45,
      category: "review",
      reason: "Recent deltas are negative — repair beats grinding new topics.",
      link: { label: "Open contest problems", href: codeforcesContestUrl(last.contestId) },
    });
  }

  if (lowVolume) {
    optional.push({
      id: "volume",
      title: "Enter one live rated round this week",
      detail: `You have ${totalContests} rated round${
        totalContests === 1 ? "" : "s"
      } on record and ${recent90} in the last 90 days. Volume builds rating: pick one suitable round in the next 10 days and treat it as a scored practice rep.`,
      minutes: 120,
      category: "contest",
      reason: "Low recent volume — one more rated round is the simplest rating lever.",
      link: { label: "Find a round", href: "/contests" },
    });
  }

  if (!negativeRecent && streakUp >= 2) {
    const anchorRating = input.rating ?? 1200;
    optional.push({
      id: "stretch",
      title: "Stretch rep: one problem 200 points above your band",
      detail: `You are on a ${streakUp}-round up streak averaging ${formatDelta(
        avgRecent ?? 0,
      )} across your last ${recent.length} round${
        recent.length === 1 ? "" : "s"
      }. Protect confidence while extending range: spend 40 minutes on a problem rated around ${
        anchorRating + 200
      }, then read the editorial if stuck.`,
      minutes: 40,
      category: "topic",
      reason: "Positive streak — a controlled stretch problem extends your range safely.",
      link: { label: "Codeforces problem set", href: CF_PROBLEMSET_ASC },
    });
  }

  if (highVariance) {
    optional.push({
      id: "stabilize",
      title: "Stabilize: 3 problems at your exact band in 90 minutes",
      detail: `Your recent rating swings have a standard deviation of about ${
        volatility ?? 0
      } points. Trade variance for consistency: solve three problems in the ${
        tier.rangeLabel
      } band in 90 minutes, prioritising clean implementation and edge-case checks over speed.`,
      minutes: 90,
      category: "topic",
      reason: "High delta variance — consistency is the lever this week.",
      link: { label: "Codeforces problem set", href: CF_PRACTICE_IMPLEMENTATION },
    });
  }

  if (optional.length === 0) {
    optional.push({
      id: "precision",
      title: "Precision sprint: 2 clean solves in 35 minutes",
      detail: `Sharp implementation protects rating in ${tier.label} rounds. Solve two problems at or just below your band and submit only after checking edge cases and integer bounds.`,
      minutes: 35,
      category: "topic",
      reason: "No red flags in recent form — sharpen execution speed.",
      link: { label: "Codeforces problem set", href: CF_PRACTICE_IMPLEMENTATION },
    });
  }

  tasks.push(...optional.slice(0, 2));

  const summaryParts: string[] = [];
  if (recent.length === 0) {
    summaryParts.push(
      "No rated rounds in your recent history yet — this week builds fundamentals and gets you ready for a first timed round.",
    );
  } else if (negativeRecent) {
    summaryParts.push(
      `Recent form is negative (${
        last3Sum !== null ? `${formatDelta(last3Sum)} across your last ${recent3Deltas.length} round${recent3Deltas.length === 1 ? "" : "s"}` : "last round dipped"
      }) — this week emphasizes repair and clean re-solves.`,
    );
  } else if (streakUp >= 2) {
    summaryParts.push(
      `You are on a ${streakUp}-round up streak, averaging ${formatDelta(
        avgRecent ?? 0,
      )} over your last ${recent.length} rounds — keep the routine steady.`,
    );
  } else {
    summaryParts.push(
      `Your last ${recent.length} rated round${
        recent.length === 1 ? "" : "s"
      } averaged ${formatDelta(avgRecent ?? 0)} rating with ${
        volatility === null
          ? "limited"
          : volatility < 35
            ? "low"
            : volatility < 80
              ? "moderate"
              : "high"
      } volatility.`,
    );
  }
  if (lowVolume && recent.length > 0) {
    summaryParts.push(
      `Only ${recent90} rated round${recent90 === 1 ? "" : "s"} in the last 90 days — add one live round.`,
    );
  } else if (highVariance && recent.length > 0) {
    summaryParts.push(
      `Delta standard deviation is about ${volatility ?? 0} points — consistency is the lever this week.`,
    );
  }

  return {
    handle: input.handle,
    weekStart: parsedWeekStart,
    weekLabel: getWeekRangeLabel(parsedWeekStart),
    tier,
    focusLabel: `${topicA.short} + ${topicB.short}`,
    tasks,
    insights: {
      recentCount: recent.length,
      recentAverageDelta: avgRecent,
      last3DeltaSum: last3Sum,
      lowVolume,
      negativeRecent,
      streakUp,
      volatility,
      summary: summaryParts.slice(0, 2).join(" "),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Post-contest recap                                                         */
/* -------------------------------------------------------------------------- */

export type DeltaDirection = "positive" | "negative" | "neutral";

export function deltaDirectionOf(delta: number): DeltaDirection {
  if (delta > 0) return "positive";
  if (delta < 0) return "negative";
  return "neutral";
}

export interface UpsolveItem {
  id: string;
  label: string;
}

export const UPSOLVE_ITEMS: readonly UpsolveItem[] = [
  { id: "upsolve-unsolved", label: "Upsolve at least one problem I couldn't finish" },
  { id: "read-editorial", label: "Read the editorial for the problem that stalled me" },
  { id: "write-takeaway", label: "Write a 2-line takeaway for the next round" },
];

export interface RecapContest {
  contestId: number;
  contestName: string;
  date: string;
  timestamp: number;
  rank: number;
  oldRating: number;
  newRating: number;
  delta: number;
  deltaDirection: DeltaDirection;
  url: string;
  upsolve: UpsolveItem[];
}

export interface RecapSummary {
  count: number;
  bestRank: { rank: number; contestName: string; contestId: number } | null;
  avgDelta: number;
  totalDelta: number;
  streak: { direction: "up" | "down" | "none"; count: number; label: string };
  volatility: {
    stdDev: number;
    label: "insufficient" | "steady" | "moderate" | "volatile";
  };
  form: "climbing" | "cooling" | "steady" | "swingy" | "mixed";
  formLabel: string;
  insight: string;
}

export interface RecapResult {
  contests: RecapContest[];
  summary: RecapSummary;
  empty: boolean;
}

const FORM_LABELS: Record<RecapSummary["form"], string> = {
  climbing: "Climbing",
  cooling: "Cooling off",
  steady: "Steady",
  swingy: "High variance",
  mixed: "Mixed form",
};

export interface BuildRecapOptions {
  limit?: number;
}

export function buildRecap(
  history: readonly CopilotHistoryEntry[],
  options: BuildRecapOptions = {},
): RecapResult {
  const limit = Math.min(Math.max(Math.round(options.limit ?? 5), 1), 5);
  const recent = sortHistoryDesc(history ?? []).slice(0, limit);

  const contests: RecapContest[] = recent.map((entry) => {
    const delta = normalizeHistoryDelta(entry);
    return {
      contestId: entry.contestId,
      contestName: entry.contestName,
      date: new Date(entry.timestamp * 1000).toISOString(),
      timestamp: entry.timestamp,
      rank: entry.rank,
      oldRating: entry.oldRating,
      newRating: entry.newRating,
      delta,
      deltaDirection: deltaDirectionOf(delta),
      url: codeforcesContestUrl(entry.contestId),
      upsolve: UPSOLVE_ITEMS.map((item) => ({ ...item })),
    };
  });

  const count = contests.length;
  const deltas = contests.map((contest) => contest.delta);
  const totalDelta = deltas.reduce((sum, value) => sum + value, 0);
  const avgDelta = count > 0 ? normalizeZero(Math.round(totalDelta / count)) : 0;

  let bestRank: RecapSummary["bestRank"] = null;
  for (const contest of contests) {
    if (bestRank === null || contest.rank < bestRank.rank) {
      bestRank = {
        rank: contest.rank,
        contestName: contest.contestName,
        contestId: contest.contestId,
      };
    }
  }

  let streakDirection: "up" | "down" | "none" = "none";
  let streakCount = 0;
  if (count > 0) {
    if (contests[0].delta > 0) {
      streakDirection = "up";
      for (const contest of contests) {
        if (contest.delta > 0) streakCount += 1;
        else break;
      }
    } else if (contests[0].delta < 0) {
      streakDirection = "down";
      for (const contest of contests) {
        if (contest.delta < 0) streakCount += 1;
        else break;
      }
    }
  }
  const streakLabel =
    streakDirection === "up"
      ? `${streakCount}-contest up streak`
      : streakDirection === "down"
        ? `${streakCount}-contest down streak`
        : "No active streak";

  const stdDev = count >= 2 ? calculateStdDev(deltas) : 0;
  const volatilityLabel: RecapSummary["volatility"]["label"] =
    count < 2
      ? "insufficient"
      : stdDev < 35
        ? "steady"
        : stdDev < 90
          ? "moderate"
          : "volatile";

  let form: RecapSummary["form"] = "mixed";
  if (streakDirection === "up" && streakCount >= 2) form = "climbing";
  else if (streakDirection === "down" && streakCount >= 2) form = "cooling";
  else if (volatilityLabel === "volatile") form = "swingy";
  else if (volatilityLabel === "steady") form = "steady";

  const formLabel = FORM_LABELS[form];

  let insight: string;
  if (count === 0) {
    insight =
      "No rated contests yet. Once you complete a rated Codeforces round, your recap and upsolve plan will appear here.";
  } else if (count === 1) {
    insight = `Your latest rated round, ${bestRank?.contestName ?? contests[0].contestName}, finished at rank ${
      bestRank?.rank ?? contests[0].rank
    } with a ${formatDelta(avgDelta)} rating change. Upsolve one problem you could not finish before the next round.`;
  } else {
    insight = `Across your last ${count} rated rounds you averaged ${formatDelta(
      avgDelta,
    )} per contest (${formatDelta(totalDelta)} total), with a best finish of rank ${
      bestRank?.rank ?? contests[0].rank
    } at ${bestRank?.contestName ?? contests[0].contestName}. Form reads as ${formLabel.toLowerCase()}.`;
  }

  return {
    contests,
    summary: {
      count,
      bestRank,
      avgDelta,
      totalDelta,
      streak: { direction: streakDirection, count: streakCount, label: streakLabel },
      volatility: { stdDev, label: volatilityLabel },
      form,
      formLabel,
      insight,
    },
    empty: count === 0,
  };
}

/* -------------------------------------------------------------------------- */
/* LocalStorage persistence helpers                                           */
/* -------------------------------------------------------------------------- */

export function parseCopilotStorage(
  raw: string | null | undefined,
): Record<string, string[]> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue;
      result[key] = value.filter((item): item is string => typeof item === "string");
    }
    return result;
  } catch {
    return {};
  }
}

export function checklistScopeKey(handle: string, weekStart: string): string {
  return `${handle.trim().toLowerCase()}:${weekStart}`;
}

function toggleStoredId(
  raw: string | null | undefined,
  scope: string,
  itemId: string,
): string {
  const state = parseCopilotStorage(raw);
  const next = new Set(state[scope] ?? []);
  if (next.has(itemId)) next.delete(itemId);
  else next.add(itemId);
  if (next.size === 0) delete state[scope];
  else state[scope] = [...next].sort();
  return JSON.stringify(state);
}

export function getCheckedTaskIds(
  raw: string | null | undefined,
  handle: string,
  weekStart: string,
): string[] {
  return parseCopilotStorage(raw)[checklistScopeKey(handle, weekStart)] ?? [];
}

export function toggleChecklistItem(
  raw: string | null | undefined,
  handle: string,
  weekStart: string,
  taskId: string,
): string {
  return toggleStoredId(raw, checklistScopeKey(handle, weekStart), taskId);
}

export function getCheckedUpsolveIds(
  raw: string | null | undefined,
  contestId: number | string,
): string[] {
  return parseCopilotStorage(raw)[String(contestId)] ?? [];
}

export function toggleUpsolveItem(
  raw: string | null | undefined,
  contestId: number | string,
  itemId: string,
): string {
  return toggleStoredId(raw, String(contestId), itemId);
}

/* -------------------------------------------------------------------------- */
/* Top-level plan                                                             */
/* -------------------------------------------------------------------------- */

export interface CopilotPlanInput {
  handle: string;
  rating: number | null;
  stats?: Partial<CopilotStats> | null;
  history?: readonly CopilotHistoryEntry[];
  contests?: readonly Contest[];
  favorites?: readonly string[];
  now?: Date | number;
  weekStart?: string;
  windowDays?: number;
}

export interface CopilotPlan {
  tier: RatingTier;
  recommendations: ContestRecommendationPlan;
  weekly: WeeklyPrepPlan;
  recap: RecapResult;
}

export function buildCopilotPlan(input: CopilotPlanInput): CopilotPlan {
  return {
    tier: classifyTier(input.rating),
    recommendations: recommendContests(input.contests ?? [], input.rating, {
      favorites: input.favorites,
      now: input.now,
      windowDays: input.windowDays,
    }),
    weekly: buildWeeklyPlan({
      handle: input.handle,
      rating: input.rating,
      stats: input.stats,
      history: input.history,
      now: input.now,
      weekStart: input.weekStart,
    }),
    recap: buildRecap(input.history ?? []),
  };
}
