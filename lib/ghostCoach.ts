import type { ContestAnalytics, ProblemResult } from "./postmortem";
import { recommendPracticeSet } from "./curriculum";

export type GhostReplayEventKind = "solve" | "unsolved" | "review";

export interface GhostReplayEvent {
  id: string;
  atSeconds: number | null;
  kind: GhostReplayEventKind;
  problemIndex: string;
  problemName: string;
  problemRating: number | null;
  label: string;
  detail: string;
}

export interface GhostTimeSink {
  index: string;
  name: string;
  rating: number | null;
  status: ProblemResult["status"];
  wrongAttempts: number;
  minutes: number;
  note: string;
}

export interface GhostDrill {
  tag: string;
  setId: string | null;
  setTitle: string | null;
  reason: string;
  problems: Array<{ id: string; title: string; url: string; platform: string }>;
}

export interface GhostReplay {
  generatedAt: string;
  contestId: number;
  contestName: string;
  headline: string;
  pace: {
    solvedCount: number;
    wrongSubmissions: number;
    cleanFirstSolves: number;
    firstSolveSeconds: number | null;
    medianSolveSeconds: number | null;
    attemptLoadMinutes: number;
    timingBuckets: ContestAnalytics["stats"]["timingBuckets"];
  };
  events: GhostReplayEvent[];
  timeSinks: GhostTimeSink[];
  counterfactuals: string[];
  drills: GhostDrill[];
  ghostScore: {
    actualSolved: number;
    estimatedUpside: number;
    note: string;
  };
}

function formatMinutes(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function buildGhostReplay(
  analytics: ContestAnalytics,
  now: number | Date = Date.now()
): GhostReplay {
  const generatedAt = (now instanceof Date ? now : new Date(now)).toISOString();
  const contestStart = analytics.contest.startTimeSeconds;
  const events: GhostReplayEvent[] = [];

  for (const problem of analytics.problems) {
    if (problem.status === "solved" && problem.solveTimeSeconds !== null) {
      events.push({
        id: `solve-${problem.index}`,
        atSeconds: problem.solveTimeSeconds,
        kind: "solve",
        problemIndex: problem.index,
        problemName: problem.name,
        problemRating: problem.rating,
        label: `Solved ${problem.index}`,
        detail:
          problem.wrongAttempts > 0
            ? `${problem.wrongAttempts} wrong attempt${problem.wrongAttempts === 1 ? "" : "s"} before AC at ${formatMinutes(problem.solveTimeSeconds)}.`
            : `Clean first-submission solve at ${formatMinutes(problem.solveTimeSeconds)}.`,
      });
    } else if (problem.status === "attempted-unsolved") {
      const relativeSeconds =
        contestStart !== null && problem.lastSubmissionTimeSeconds !== null
          ? Math.max(0, problem.lastSubmissionTimeSeconds - contestStart)
          : null;
      events.push({
        id: `unsolved-${problem.index}`,
        atSeconds: relativeSeconds,
        kind: "unsolved",
        problemIndex: problem.index,
        problemName: problem.name,
        problemRating: problem.rating,
        label: `Stuck on ${problem.index}`,
        detail: `${problem.attempts} attempt${problem.attempts === 1 ? "" : "s"} (${problem.wrongAttempts} wrong) without an accepted solve.`,
      });
    }
  }
  events.sort((a, b) => {
    const aTime = a.atSeconds ?? Number.POSITIVE_INFINITY;
    const bTime = b.atSeconds ?? Number.POSITIVE_INFINITY;
    return aTime - bTime || a.problemIndex.localeCompare(b.problemIndex);
  });

  const timeSinks: GhostTimeSink[] = analytics.problems
    .filter((problem) => problem.status !== "unattempted")
    .map((problem) => {
      const minutes =
        problem.solveTimeSeconds !== null
          ? Math.max(1, Math.round(problem.solveTimeSeconds / 60))
          : Math.max(10, problem.attempts * 10);
      const note =
        problem.status === "attempted-unsolved"
          ? `Unsolved after ${problem.attempts} attempt${problem.attempts === 1 ? "" : "s"} — rotate after 15–20 minutes next time.`
          : problem.wrongAttempts > 0
            ? `Solved after ${problem.wrongAttempts} wrong attempt${problem.wrongAttempts === 1 ? "" : "s"} at ${formatMinutes(problem.solveTimeSeconds)}.`
            : `Clean solve in ${formatMinutes(problem.solveTimeSeconds)}.`;
      return {
        index: problem.index,
        name: problem.name,
        rating: problem.rating,
        status: problem.status,
        wrongAttempts: problem.wrongAttempts,
        minutes,
        note,
      };
    })
    .sort((a, b) => b.minutes - a.minutes || b.wrongAttempts - a.wrongAttempts);

  const solvedProblems = analytics.solvedProblems;
  const unsolvedAttempted = analytics.attemptedUnsolvedProblems;
  const actualOrder = solvedProblems
    .slice()
    .sort((a, b) => (a.solveTimeSeconds ?? 0) - (b.solveTimeSeconds ?? 0))
    .map((problem) => problem.index);
  const ratingOrder = analytics.problems
    .filter((problem) => problem.rating !== null)
    .slice()
    .sort((a, b) => (a.rating ?? 0) - (b.rating ?? 0))
    .map((problem) => problem.index);

  const counterfactuals: string[] = [];
  if (unsolvedAttempted.length > 0) {
    counterfactuals.push(
      `You spent attempts on ${unsolvedAttempted.map((problem) => `${problem.index}${problem.rating ? ` (${problem.rating})` : ""}`).join(", ")} without solving. Next round, set a hard 15–20 minute cutoff per unsolved problem and rotate to bank another solve first.`
    );
  }
  if (actualOrder.length > 1 && ratingOrder.length === analytics.problems.length) {
    const actualRated = actualOrder.filter((index) => ratingOrder.includes(index));
    const sortedActual = actualRated.slice().sort((a, b) => ratingOrder.indexOf(a) - ratingOrder.indexOf(b));
    if (actualRated.join(",") !== sortedActual.join(",")) {
      counterfactuals.push(
        `Your solve order was ${actualOrder.join(" → ")}, while a rating-sorted order would be ${sortedActual.join(" → ")}. Try a 2-minute problem scan before coding to pick the cheapest solve first.`
      );
    }
  }
  if (analytics.stats.wrongSubmissions >= Math.max(3, solvedProblems.length * 2)) {
    counterfactuals.push(
      `${analytics.stats.wrongSubmissions} wrong submissions dragged the attempt load to ${analytics.stats.attemptLoadMinutes} minutes. Add one edge-case check before every submit; the ghost replay rewards clean first solves.`
    );
  }
  if (analytics.stats.attemptedCount > 0 && analytics.stats.cleanFirstSolveCount === 0) {
    counterfactuals.push(
      "No accepted submission was a first-try clean solve. Practice writing a 3-line verification checklist (bounds, overflow, sample edge cases) before submitting."
    );
  }
  if (counterfactuals.length === 0) {
    counterfactuals.push(
      "No major time leak detected. Keep the same scan-first order and protect your fastest solve window."
    );
  }

  const focusTags = analytics.tagInsights.focusTags.slice(0, 3);
  const drills: GhostDrill[] = focusTags.map((insight) => {
    const recommendation = recommendPracticeSet({
      rating: analytics.contest.oldRating ?? null,
      focusTags: [insight.tag],
    });
    return {
      tag: insight.tag,
      setId: recommendation?.set.id ?? null,
      setTitle: recommendation?.set.title ?? null,
      reason:
        recommendation?.reason ??
        `No exact practice set matched ${insight.tag}; use the focus tag to filter Codeforces problems.`,
      problems: (recommendation?.nextProblems ?? []).map((problem) => ({
        id: problem.id,
        title: problem.title,
        url: problem.url,
        platform: problem.platform,
      })),
    };
  });

  const estimatedUpside = Math.min(
    3,
    unsolvedAttempted.length +
      (analytics.stats.wrongSubmissions >= 4 ? 1 : 0) +
      (analytics.stats.firstSolveRate !== null && analytics.stats.firstSolveRate < 50 ? 1 : 0)
  );

  const headline =
    unsolvedAttempted.length > 0
      ? `${unsolvedAttempted.length} attempted problem${unsolvedAttempted.length === 1 ? "" : "s"} stayed unsolved; the replay highlights where the clock leaked.`
      : solvedProblems.length > 0
        ? `All ${solvedProblems.length} attempted problem${solvedProblems.length === 1 ? "" : "s"} were solved — the replay focuses on clean-solve speed.`
        : "No submissions were captured for this round yet — the replay will populate after your next contest.";

  return {
    generatedAt,
    contestId: analytics.contest.contestId,
    contestName: analytics.contest.contestName,
    headline,
    pace: {
      solvedCount: analytics.stats.solvedCount,
      wrongSubmissions: analytics.stats.wrongSubmissions,
      cleanFirstSolves: analytics.stats.cleanFirstSolveCount,
      firstSolveSeconds: analytics.stats.fastestSolve,
      medianSolveSeconds: analytics.stats.medianSolveTime,
      attemptLoadMinutes: analytics.stats.attemptLoadMinutes,
      timingBuckets: analytics.stats.timingBuckets,
    },
    events,
    timeSinks: timeSinks.slice(0, 5),
    counterfactuals: counterfactuals.slice(0, 4),
    drills,
    ghostScore: {
      actualSolved: analytics.stats.solvedCount,
      estimatedUpside,
      note: "Heuristic replay analysis only — not a rating prediction or an official judge simulation.",
    },
  };
}
