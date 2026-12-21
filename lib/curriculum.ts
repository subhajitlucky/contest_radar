import { PRACTICE_SETS, type PracticeProblem, type PracticeSet, type PracticeTier } from "./practiceSets";

export const CURRICULUM_TAG_HINTS: Record<string, string[]> = {
  dp: [
    "dp-1d-knapsack",
    "dp-sequences-intervals",
    "advanced-dp",
    "combinatorics-games",
  ],
  "dynamic programming": ["dp-1d-knapsack", "dp-sequences-intervals", "advanced-dp"],
  graphs: ["graphs-traversal-connectivity", "graphs-shortest-paths", "scc-bridges-2sat"],
  trees: ["trees-bst", "binary-lifting-lca", "offline-meet-middle"],
  "binary search": ["binary-search-answer"],
  "two pointers": ["two-pointers-sliding-window"],
  greedy: ["greedy"],
  sortings: ["sorting-sweeps"],
  sorting: ["sorting-sweeps"],
  bitmasks: ["bit-manipulation-bitmask-dp"],
  "bit manipulation": ["bit-manipulation-bitmask-dp"],
  dsu: ["dsu-mst"],
  "shortest paths": ["graphs-shortest-paths"],
  strings: ["strings-matching", "advanced-strings"],
  hashing: ["hashing-maps", "strings-matching"],
  "number theory": ["number-theory-combinatorics"],
  math: ["number-theory-combinatorics", "combinatorics-games"],
  combinatorics: ["combinatorics-games"],
  games: ["combinatorics-games"],
  geometry: ["geometry"],
  flows: ["flows-matching"],
  "graph matchings": ["flows-matching"],
  "divide and conquer": ["offline-meet-middle", "advanced-dp"],
  "data structures": ["fenwick-segment-tree", "heaps-priority-queues"],
  implementation: ["arrays-prefix-sums"],
  "brute force": ["recursion-backtracking"],
  "dfs and similar": ["graphs-traversal-connectivity"],
};

function normalizeTag(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseRatingRange(target: string): [number, number] | null {
  const numbers = target.match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length === 0) return null;
  if (numbers.length === 1) return [numbers[0], numbers[0]];
  return [numbers[0], numbers[1]];
}

export function ratingBandFor(rating: number | null | undefined): {
  band: "foundation" | "intermediate" | "advanced" | "elite";
  label: string;
  suggestedTier: PracticeTier;
} {
  const value = typeof rating === "number" && Number.isFinite(rating) ? rating : 0;
  if (value >= 1900) {
    return { band: "elite", label: "Div. 1 / ICPC range", suggestedTier: "advanced" };
  }
  if (value >= 1500) {
    return { band: "advanced", label: "Div. 2–Div. 1 range", suggestedTier: "advanced" };
  }
  if (value >= 1000) {
    return { band: "intermediate", label: "Div. 3–Div. 2 range", suggestedTier: "core" };
  }
  return { band: "foundation", label: "Building fundamentals", suggestedTier: "core" };
}

function matchedSetIdsForTag(tag: string): string[] {
  const normalized = normalizeTag(tag);
  if (CURRICULUM_TAG_HINTS[normalized]) return CURRICULUM_TAG_HINTS[normalized];
  // Fall back to direct token matching against the catalog text.
  const matches: string[] = [];
  for (const set of PRACTICE_SETS) {
    const haystack = `${set.id} ${set.title} ${set.topics.join(" ")}`.toLowerCase().replace(/[-_]+/g, " ");
    if (normalized.length >= 3 && haystack.includes(normalized)) matches.push(set.id);
  }
  return matches;
}

export interface PracticeRecommendation {
  set: PracticeSet;
  reason: string;
  nextProblems: PracticeProblem[];
  completedCount: number;
  totalCount: number;
  score: number;
}

export function recommendPracticeSet(input: {
  rating?: number | null;
  focusTags?: readonly string[];
  completedProblemIds?: ReadonlySet<string>;
  preferredTier?: PracticeTier | null;
}): PracticeRecommendation | null {
  const rating = typeof input.rating === "number" && Number.isFinite(input.rating) ? input.rating : null;
  const completed = input.completedProblemIds ?? new Set<string>();
  const focusTags = (input.focusTags ?? []).map(normalizeTag).filter(Boolean);
  const band = ratingBandFor(rating);
  const tierPreference = input.preferredTier ?? band.suggestedTier;

  const scored: Array<PracticeRecommendation> = [];
  for (const set of PRACTICE_SETS) {
    const completedCount = set.problems.filter((problem) => completed.has(problem.id)).length;
    const totalCount = set.problems.length;
    if (completedCount >= totalCount) continue;
    let score = 0;
    const reasons: string[] = [];

    if (set.tier === tierPreference) {
      score += 18;
    } else {
      score += 4;
    }

    const range = parseRatingRange(set.targetRating);
    if (range && rating !== null) {
      const [low, high] = range;
      if (rating >= low && rating <= high) {
        score += 28;
        reasons.push(`target rating ${set.targetRating} matches your current rating`);
      } else if (rating < low) {
        score += Math.max(0, 14 - Math.round((low - rating) / 100));
      } else {
        score += Math.max(0, 10 - Math.round((rating - high) / 150));
      }
    } else if (rating === null && set.tier === "core" && set.order <= 4) {
      score += 14;
      reasons.push("starts with fundamentals before rating data is linked");
    }

    let tagMatches = 0;
    for (const tag of focusTags) {
      const matches = matchedSetIdsForTag(tag);
      if (matches.includes(set.id)) {
        tagMatches += 1;
      } else if (MATCH_FALLBACKS[tag]?.includes(set.id)) {
        tagMatches += 1;
      }
    }
    if (tagMatches > 0) {
      score += Math.min(36, tagMatches * 18);
      reasons.push(`covers your focus tags (${focusTags.join(", ")})`);
    }

    // Prefer earlier sets in a tier when scores are close, and avoid sending
    // beginners straight into advanced sets.
    if (set.tier === "advanced" && (rating ?? 0) < 1500) score -= 25;
    if (completedCount > 0) {
      score += 8;
      reasons.push("you already started this set");
    }
    score += Math.max(0, 8 - set.order * 0.2);

    const nextProblems = set.problems.filter((problem) => !completed.has(problem.id)).slice(0, 2);
    scored.push({
      set,
      reason:
        reasons.length > 0
          ? `${reasons.join("; ")}.`
          : set.tier === "advanced"
            ? "next advanced sequence after your current foundation."
            : "next core sequence in the recommended path.",
      nextProblems,
      completedCount,
      totalCount,
      score,
    });
  }

  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score || a.set.order - b.set.order);
  return scored[0];
}

// A few Codeforces tag names that don't literally appear in set IDs/topics.
const MATCH_FALLBACKS: Record<string, string[]> = {
  dp: ["bit-manipulation-bitmask-dp"],
  graphs: ["dsu-mst"],
  trees: ["binary-lifting-lca"],
  strings: ["hashing-maps"],
  hashing: ["strings-matching"],
  math: ["number-theory-combinatorics"],
  games: ["combinatorics-games"],
  flows: ["flows-matching"],
  "graph matchings": ["flows-matching"],
  "shortest paths": ["dsu-mst"],
  "divide and conquer": ["fenwick-segment-tree"],
};

export interface ReadinessInput {
  rating?: number | null;
  linkedHandles?: number;
  verifiedHandles?: number;
  contestsCount?: number;
  practiceSolved?: number;
  upsolveDone?: number;
  integrityAttestations?: number;
}

export interface ReadinessScore {
  score: number;
  label: "Foundation" | "Contest-ready" | "Advanced" | "Elite";
  band: "foundation" | "intermediate" | "advanced" | "elite";
  inputs: Required<ReadinessInput>;
  note: string;
}

export function buildReadinessScore(input: ReadinessInput = {}): ReadinessScore {
  const rating = typeof input.rating === "number" && Number.isFinite(input.rating) ? Math.max(0, input.rating) : 0;
  const linkedHandles = Math.max(0, Math.floor(input.linkedHandles ?? 0));
  const verifiedHandles = Math.max(0, Math.floor(input.verifiedHandles ?? 0));
  const contestsCount = Math.max(0, Math.floor(input.contestsCount ?? 0));
  const practiceSolved = Math.max(0, Math.floor(input.practiceSolved ?? 0));
  const upsolveDone = Math.max(0, Math.floor(input.upsolveDone ?? 0));
  const integrityAttestations = Math.max(0, Math.floor(input.integrityAttestations ?? 0));

  const ratingPoints = Math.min(45, Math.round((Math.min(rating, 2600) / 2600) * 45));
  const handlePoints = Math.min(10, linkedHandles * 3) + Math.min(8, verifiedHandles * 4);
  const contestPoints = Math.min(10, Math.round(Math.sqrt(contestsCount) * 2));
  const practicePoints = Math.min(15, Math.round(Math.sqrt(practiceSolved) * 2));
  const upsolvePoints = Math.min(7, Math.round(Math.sqrt(upsolveDone) * 2));
  const integrityPoints = Math.min(5, integrityAttestations);
  const score = Math.max(0, Math.min(100, ratingPoints + handlePoints + contestPoints + practicePoints + upsolvePoints + integrityPoints));

  const band = ratingBandFor(rating).band;
  let label: ReadinessScore["label"] = "Foundation";
  if (score >= 85) label = "Elite";
  else if (score >= 65) label = "Advanced";
  else if (score >= 40) label = "Contest-ready";

  return {
    score,
    label,
    band,
    inputs: {
      rating,
      linkedHandles,
      verifiedHandles,
      contestsCount,
      practiceSolved,
      upsolveDone,
      integrityAttestations,
    },
    note: "Heuristic readiness signal from linked rating, handles, contest history, practice checkpoints, upsolve completions, and integrity attestations — not an official rating prediction.",
  };
}
