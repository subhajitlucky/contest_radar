import {
  PRACTICE_SETS,
  practiceSetProgress,
  type PracticeSet,
} from "./practiceSets";
import {
  buildReadinessScore,
  ratingBandFor,
  recommendPracticeSet,
  type PracticeRecommendation,
  type ReadinessScore,
} from "./curriculum";

export interface CurriculumContest {
  key: string;
  name: string;
  platform: string;
  startTime: string;
  url: string;
}

export interface CurriculumTask {
  kind: "practice" | "review" | "contest" | "upsolve";
  title: string;
  detail: string;
  minutes: number;
  url?: string;
  setId?: string;
  tags?: string[];
}

export interface CurriculumDay {
  day: number;
  title: string;
  focus: string;
  minutes: number;
  tasks: CurriculumTask[];
}

export interface CurriculumPlan {
  generatedAt: string;
  band: { band: string; label: string; suggestedTier: string };
  readiness: ReadinessScore;
  focusTags: string[];
  focusTag: string | null;
  recommendedSet: {
    id: string;
    title: string;
    tier: string;
    targetRating: string;
    summary: string;
    estimatedHours: string;
    reason: string;
    completedCount: number;
    totalCount: number;
    nextProblems: Array<{ id: string; title: string; url: string; platform: string; meta?: string }>;
  } | null;
  alternatives: Array<{
    id: string;
    title: string;
    tier: string;
    targetRating: string;
    completedCount: number;
    totalCount: number;
    reason: string;
  }>;
  spacedReview: Array<{
    setId: string;
    title: string;
    completedCount: number;
    totalCount: number;
    note: string;
  }>;
  days: CurriculumDay[];
  rationale: string[];
  nextContests: CurriculumContest[];
}

const DEFAULT_FOCUS: Record<string, string[]> = {
  foundation: ["implementation", "greedy", "math"],
  intermediate: ["binary search", "two pointers", "graphs"],
  advanced: ["dp", "trees", "data structures"],
  elite: ["dp", "flows", "number theory"],
};

const DAY_THEMES = [
  { title: "Warm-up & fundamentals", kind: "warmup" as const },
  { title: "Primary practice set", kind: "primary" as const },
  { title: "Spaced review", kind: "review" as const },
  { title: "Timed implementation", kind: "timed" as const },
  { title: "Second focus block", kind: "secondary" as const },
  { title: "Contest simulation", kind: "contest" as const },
  { title: "Reflection & upsolve", kind: "reflect" as const },
];

function problemTask(problem: {
  id: string;
  title: string;
  url: string;
  platform: string;
  meta?: string;
}, kind: CurriculumTask["kind"], reason: string, minutes: number): CurriculumTask {
  return {
    kind,
    title: problem.title,
    detail: `${problem.platform}${problem.meta ? ` · ${problem.meta}` : ""} — ${reason}`,
    minutes,
    url: problem.url,
    tags: [problem.id],
  };
}

function setById(id: string): PracticeSet | undefined {
  return PRACTICE_SETS.find((set) => set.id === id);
}

export function buildCurriculumPlan(input: {
  rating?: number | null;
  linkedHandles?: number;
  verifiedHandles?: number;
  contestsCount?: number;
  practiceSolved?: number;
  upsolveDone?: number;
  integrityAttestations?: number;
  focusTags?: readonly string[];
  completedProblemIds?: ReadonlySet<string>;
  nextContests?: readonly CurriculumContest[];
  dailyMinutes?: number;
  now?: number;
}): CurriculumPlan {
  const now = input.now ?? Date.now();
  const completed = input.completedProblemIds ?? new Set<string>();
  const rating =
    typeof input.rating === "number" && Number.isFinite(input.rating) ? input.rating : null;
  const band = ratingBandFor(rating);
  const readiness = buildReadinessScore({
    rating,
    linkedHandles: input.linkedHandles,
    verifiedHandles: input.verifiedHandles,
    contestsCount: input.contestsCount,
    practiceSolved: input.practiceSolved,
    upsolveDone: input.upsolveDone,
    integrityAttestations: input.integrityAttestations,
  });

  const providedFocus = Array.from(
    new Set(
      (input.focusTags ?? [])
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  const focusTags = (providedFocus.length > 0 ? providedFocus : DEFAULT_FOCUS[band.band] ?? DEFAULT_FOCUS.foundation).slice(0, 5);

  const primary = recommendPracticeSet({
    rating,
    focusTags,
    completedProblemIds: completed,
    preferredTier: band.suggestedTier as "core" | "advanced",
  });

  const alternatives: CurriculumPlan["alternatives"] = [];
  for (const tag of focusTags) {
    const rec = recommendPracticeSet({
      rating,
      focusTags: [tag],
      completedProblemIds: completed,
      preferredTier: band.suggestedTier as "core" | "advanced",
    });
    if (!rec) continue;
    if (primary && rec.set.id === primary.set.id) continue;
    if (alternatives.some((item) => item.id === rec.set.id)) continue;
    alternatives.push({
      id: rec.set.id,
      title: rec.set.title,
      tier: rec.set.tier,
      targetRating: rec.set.targetRating,
      completedCount: rec.completedCount,
      totalCount: rec.totalCount,
      reason: rec.reason,
    });
    if (alternatives.length >= 3) break;
  }
  if (alternatives.length === 0) {
    for (const set of PRACTICE_SETS) {
      if (primary && set.id === primary.set.id) continue;
      if (set.tier !== band.suggestedTier) continue;
      const completedCount = practiceSetProgress(set, completed);
      const totalCount = set.problems.length;
      if (completedCount >= totalCount) continue;
      alternatives.push({
        id: set.id,
        title: set.title,
        tier: set.tier,
        targetRating: set.targetRating,
        completedCount,
        totalCount,
        reason: `Next ${set.tier} sequence after ${primary?.set.title ?? "your foundation"}.`,
      });
      if (alternatives.length >= 3) break;
    }
  }

  const spacedReview: CurriculumPlan["spacedReview"] = [];
  for (const set of PRACTICE_SETS) {
    const completedCount = practiceSetProgress(set, completed);
    const totalCount = set.problems.length;
    if (completedCount === 0) continue;
    spacedReview.push({
      setId: set.id,
      title: set.title,
      completedCount,
      totalCount,
      note:
        completedCount >= totalCount
          ? "Set completed — revisit the checkpoint and one hard problem from memory."
          : "Partially done — re-solve one completed problem from scratch before continuing.",
    });
    if (spacedReview.length >= 4) break;
  }

  const nextContests = [...(input.nextContests ?? [])].slice(0, 5);
  const dailyMinutes = Math.max(30, Math.min(240, Math.round(input.dailyMinutes ?? 60)));
  const primaryProblems = primary?.set.problems.filter((problem) => !completed.has(problem.id)) ?? [];
  const secondarySet = alternatives[0] ? setById(alternatives[0].id) : undefined;
  const secondaryProblems = secondarySet
    ? secondarySet.problems.filter((problem) => !completed.has(problem.id))
    : [];
  const focusTag = focusTags[0] ?? null;

  const days: CurriculumDay[] = DAY_THEMES.map((theme, index) => {
    const day = index + 1;
    const tasks: CurriculumTask[] = [];
    let focus = focusTag ?? "fundamentals";

    if (theme.kind === "warmup") {
      if (primaryProblems[0]) {
        tasks.push(
          problemTask(
            primaryProblems[0],
            "practice",
            `warm up on ${focus} before harder work`,
            Math.min(40, dailyMinutes)
          )
        );
        focus = focusTags[0] ?? focus;
      } else if (secondaryProblems[0]) {
        tasks.push(
          problemTask(secondaryProblems[0], "practice", "start a fresh set", Math.min(40, dailyMinutes))
        );
      } else {
        tasks.push({
          kind: "practice",
          title: "Account & handle check",
          detail: "Link or verify a platform handle and pick one upcoming round so recommendations become rating-aware.",
          minutes: Math.min(20, dailyMinutes),
          url: "/profile",
        });
      }
    } else if (theme.kind === "primary") {
      focus = focusTags[0] ?? focus;
      const slice = primaryProblems.slice(0, 2);
      if (slice.length > 0) {
        const per = Math.max(20, Math.floor(dailyMinutes / slice.length));
        for (const problem of slice) {
          tasks.push(problemTask(problem, "practice", `targets ${focus}`, per));
        }
      } else if (primary) {
        tasks.push({
          kind: "review",
          title: `Re-solve checkpoint from ${primary.set.title}`,
          detail: "The set is complete — rebuild the checkpoint solution from memory to keep the pattern warm.",
          minutes: dailyMinutes,
          setId: primary.set.id,
        });
      }
    } else if (theme.kind === "review") {
      const review = spacedReview[0];
      if (review) {
        focus = "spaced review";
        tasks.push({
          kind: "review",
          title: `Review ${review.title}`,
          detail: review.note,
          minutes: Math.min(45, dailyMinutes),
          setId: review.setId,
        });
      }
      tasks.push({
        kind: "upsolve",
        title: "Clear one upsolve item or log a post-mortem lesson",
        detail: "Short retrieval practice beats re-reading editorials.",
        minutes: Math.max(15, Math.floor(dailyMinutes / 2)),
        url: "/upsolve",
      });
    } else if (theme.kind === "timed") {
      focus = focusTags[1] ?? focusTags[0] ?? "implementation";
      const slice = (primaryProblems.length > 2 ? primaryProblems.slice(2) : secondaryProblems).slice(0, 2);
      for (const problem of slice) {
        tasks.push({
          ...problemTask(problem, "practice", `timed solve for ${focus}`, Math.max(20, Math.floor(dailyMinutes / slice.length))),
        });
      }
      if (tasks.length === 0) {
        tasks.push({
          kind: "practice",
          title: "Timed virtual round",
          detail: "Run a 60–90 minute virtual contest and review the first wrong submission.",
          minutes: Math.min(60, dailyMinutes),
          url: "/virtual",
        });
      }
    } else if (theme.kind === "secondary") {
      const alt = alternatives[0];
      focus = focusTags[1] ?? focusTags[0] ?? "mixed practice";
      if (secondaryProblems.length > 0 && alt) {
        const per = Math.max(20, Math.floor(dailyMinutes / Math.min(2, secondaryProblems.length)));
        for (const problem of secondaryProblems.slice(0, 2)) {
          tasks.push(problemTask(problem, "practice", `from ${alt.title} (${alt.reason})`, per));
        }
      } else {
        tasks.push({
          kind: "practice",
          title: "Mixed tag drill",
          detail: `Open Practice and filter by ${focus}.`,
          minutes: dailyMinutes,
          url: "/practice",
          tags: focusTags,
        });
      }
    } else if (theme.kind === "contest") {
      const contest = nextContests[0];
      focus = "contest execution";
      if (contest) {
        tasks.push({
          kind: "contest",
          title: contest.name,
          detail: `${contest.platform} · scheduled round — use the scoped Copilot guardrails for this contest.`,
          minutes: Math.min(120, dailyMinutes),
          url: contest.url,
        });
      } else {
        tasks.push({
          kind: "contest",
          title: "Self-timed virtual round",
          detail: "Pick a past round from your platform and simulate contest conditions.",
          minutes: Math.min(120, dailyMinutes),
          url: "/virtual",
        });
      }
    } else {
      focus = "reflection";
      tasks.push({
        kind: "review",
        title: "Write down one lesson from this week",
        detail: "Summarize the mistake pattern you want the Ghost Coach to flag in your next replay.",
        minutes: Math.min(20, dailyMinutes),
        url: "/postmortem",
      });
      tasks.push({
        kind: "upsolve",
        title: "Queue next week's first upsolve",
        detail: "Keep the upsolve queue to 1–2 active items so it stays actionable.",
        minutes: Math.max(15, dailyMinutes - 20),
        url: "/upsolve",
      });
    }

    return {
      day,
      title: `Day ${day} · ${theme.title}`,
      focus,
      minutes: tasks.reduce((sum, task) => sum + task.minutes, 0),
      tasks,
    };
  });

  const rationale: string[] = [
    `Rating band: ${band.label}; daily budget ${dailyMinutes} minutes.`,
    providedFocus.length > 0
      ? `Weak tags pulled from your upsolve queue: ${focusTags.join(", ")}.`
      : `Using ${band.band} default focus tags: ${focusTags.join(", ")}.`,
    primary
      ? `Primary set "${primary.set.title}" — ${primary.reason} (${primary.completedCount}/${primary.totalCount} done).`
      : "All practice sets are complete — switch to mixed drills and virtual rounds.",
    nextContests[0]
      ? `Day 6 aligns with ${nextContests[0].name} (${nextContests[0].platform}).`
      : "No selected contest in the next 7 days, so Day 6 becomes a self-timed virtual round.",
  ];

  return {
    generatedAt: new Date(now).toISOString(),
    band: { band: band.band, label: band.label, suggestedTier: band.suggestedTier },
    readiness,
    focusTags,
    focusTag,
    recommendedSet: primary
      ? {
          id: primary.set.id,
          title: primary.set.title,
          tier: primary.set.tier,
          targetRating: primary.set.targetRating,
          summary: primary.set.summary,
          estimatedHours: primary.set.estimatedHours,
          reason: primary.reason,
          completedCount: primary.completedCount,
          totalCount: primary.totalCount,
          nextProblems: primary.nextProblems.map((problem) => ({
            id: problem.id,
            title: problem.title,
            url: problem.url,
            platform: problem.platform,
            meta: problem.meta,
          })),
        }
      : null,
    alternatives,
    spacedReview,
    days,
    rationale,
    nextContests: nextContests.map((contest) => ({ ...contest })),
  };
}

// Re-export for callers that only need the recommendation type.
export type { PracticeRecommendation };
