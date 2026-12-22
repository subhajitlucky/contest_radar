"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Flag,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import {
  ARENA_POLICY_META,
  type ArenaKind,
  type ArenaPolicy,
  type ArenaStatus,
  type ArenaTrack,
} from "@/lib/arena";
import type { ArenaProblemPublicView } from "@/lib/arenaCode";
import { GYM_DIFFICULTY_LABELS, GYM_KIND_LABELS } from "@/lib/gym";
import PublishCredentialButton from "@/app/components/PublishCredentialButton";
import ArenaAgentBridge from "./ArenaAgentBridge";
import ArenaCodeRunner from "./ArenaCodeRunner";
import ArenaExerciseRunner, { type ArenaExercise } from "./ArenaExerciseRunner";

interface ArenaLeaderboardRow {
  rank: number;
  displayName: string;
  solvedCount: number;
  score: number;
  penaltySeconds: number;
  isViewer: boolean;
}

interface ArenaViewer {
  joined: boolean;
  startedAt: string | null;
  isHost: boolean;
  solvedExerciseIds: string[];
  attemptedExerciseIds: string[];
  solvedProblemIds?: string[];
  attemptedProblemIds?: string[];
  score: number;
  penaltySeconds: number;
  rank: number | null;
}

interface ContestDetailPayload {
  ok?: boolean;
  error?: string;
  now?: string;
  signedIn?: boolean;
  contest?: {
    slug: string;
    title: string;
    description: string;
    kind: ArenaKind;
    track?: ArenaTrack;
    policy: ArenaPolicy;
    startsAt: string;
    endsAt: string;
    cancelledAt: string | null;
    createdAt: string;
    status: ArenaStatus;
  };
  hostName?: string | null;
  exercises?: ArenaExercise[];
  problems?: ArenaProblemPublicView[];
  leaderboard?: ArenaLeaderboardRow[];
  participantCount?: number;
  viewer?: ArenaViewer | null;
}

interface ReceiptPayload {
  ok?: boolean;
  error?: string;
  receipt?: unknown;
  signed?: { keyId?: string; valid?: boolean } | null;
}

const STATUS_STYLES: Record<ArenaStatus, string> = {
  live: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  upcoming: "border-signal/40 bg-signal/10 text-signal",
  ended: "opacity-70",
  cancelled: "border-hot/40 bg-hot/10 text-hot",
};

const STATUS_LABELS: Record<ArenaStatus, string> = {
  live: "Live",
  upcoming: "Upcoming",
  ended: "Ended",
  cancelled: "Cancelled",
};

function deriveStatus(
  contest: NonNullable<ContestDetailPayload["contest"]>,
  nowMs: number
): ArenaStatus {
  if (contest.cancelledAt) return "cancelled";
  const starts = Date.parse(contest.startsAt);
  const ends = Date.parse(contest.endsAt);
  if (!Number.isFinite(starts) || !Number.isFinite(ends)) return "ended";
  if (nowMs < starts) return "upcoming";
  if (nowMs <= ends) return "live";
  return "ended";
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function formatPenalty(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins <= 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function formatWhen(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ArenaContestClient({
  slug,
  signedIn,
  timeZone,
}: {
  slug: string;
  signedIn: boolean;
  timeZone: string;
}) {
  const [detail, setDetail] = useState<ContestDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [active, setActive] = useState<{ exercise: ArenaExercise; key: number } | null>(null);
  const [activeProblem, setActiveProblem] = useState<{
    problem: ArenaProblemPublicView;
    key: number;
  } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [receipt, setReceipt] = useState<{
    credential: unknown;
    keyId: string | null;
    valid: boolean;
  } | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState("");
  const [copied, setCopied] = useState(false);
  const runnerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setError("");
    else setRefreshing(true);
    try {
      const response = await fetch(`/api/arena/contests/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as ContestDetailPayload;
      if (response.status === 404) {
        setNotFound(true);
        setDetail(null);
        return;
      }
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not load this contest.");
      }
      setNotFound(false);
      setDetail(payload);
      setNowMs(Date.now());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load this contest.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    const poll = window.setInterval(() => void load(true), 15_000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [load]);

  const joined = Boolean(detail?.viewer?.joined);
  const solvedIds = useMemo(() => new Set(detail?.viewer?.solvedExerciseIds ?? []), [detail]);
  const attemptedIds = useMemo(
    () => new Set(detail?.viewer?.attemptedExerciseIds ?? []),
    [detail]
  );
  const solvedProblemIds = useMemo(
    () => new Set(detail?.viewer?.solvedProblemIds ?? []),
    [detail]
  );
  const attemptedProblemIds = useMemo(
    () => new Set(detail?.viewer?.attemptedProblemIds ?? []),
    [detail]
  );
  const status: ArenaStatus = detail?.contest
    ? deriveStatus(detail.contest, nowMs)
    : detail?.contest?.status ?? "ended";
  const live = status === "live";
  const exercises = detail?.exercises ?? [];
  const problems = detail?.problems ?? [];
  const activeExercise = active?.exercise ?? null;

  const join = async () => {
    setJoinError("");
    setJoining(true);
    try {
      const response = await fetch(
        `/api/arena/contests/${encodeURIComponent(slug)}/join`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }
      );
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not join the contest.");
      }
      await load(true);
    } catch (joinFailure) {
      setJoinError(joinFailure instanceof Error ? joinFailure.message : "Could not join the contest.");
    } finally {
      setJoining(false);
    }
  };

  const openExercise = (exercise: ArenaExercise) => {
    if (!joined || !live) return;
    setActiveProblem(null);
    setActive((previous) => ({ exercise, key: (previous?.key ?? 0) + 1 }));
    requestAnimationFrame(() => {
      runnerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const openProblem = (problem: ArenaProblemPublicView) => {
    if (!joined || !live) return;
    setActive(null);
    setActiveProblem((previous) => ({ problem, key: (previous?.key ?? 0) + 1 }));
    requestAnimationFrame(() => {
      runnerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleSubmitted = useCallback(
    ({ correct }: { exerciseId: string; correct: boolean }) => {
      void load(true);
      if (correct) {
        setReceipt(null);
        setReceiptError("");
      }
    },
    [load]
  );

  const handleProblemSubmitted = useCallback(
    ({ verdict }: { problemId: string; verdict: string }) => {
      if (verdict === "accepted") {
        void load(true);
        setReceipt(null);
        setReceiptError("");
      }
    },
    [load]
  );

  const cancelContest = async () => {
    if (typeof window !== "undefined" && !window.confirm("Cancel this contest? Participants will no longer be able to submit.")) {
      return;
    }
    setCancelError("");
    setCancelling(true);
    try {
      const response = await fetch(`/api/arena/contests/${encodeURIComponent(slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not cancel the contest.");
      }
      await load(true);
    } catch (cancelFailure) {
      setCancelError(cancelFailure instanceof Error ? cancelFailure.message : "Could not cancel the contest.");
    } finally {
      setCancelling(false);
    }
  };

  const fetchReceipt = async () => {
    setReceiptLoading(true);
    setReceiptError("");
    setReceipt(null);
    try {
      const response = await fetch(
        `/api/arena/contests/${encodeURIComponent(slug)}/receipt`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as ReceiptPayload;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not build a result receipt.");
      }
      setReceipt({
        credential: payload.receipt,
        keyId: payload.signed?.keyId ?? null,
        valid: Boolean(payload.signed?.valid),
      });
    } catch (loadError) {
      setReceiptError(loadError instanceof Error ? loadError.message : "Could not build a result receipt.");
    } finally {
      setReceiptLoading(false);
    }
  };

  const copyReceipt = async () => {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(receipt.credential, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setReceiptError("Could not copy the receipt.");
    }
  };

  if (loading) {
    return (
      <div className="panel flex items-center gap-2 p-6 text-sm text-muted">
        <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
        Loading Arena contest…
      </div>
    );
  }

  if (notFound || !detail?.contest) {
    return (
      <div className="panel p-8 text-center">
        <XCircle className="mx-auto h-6 w-6 text-hot" aria-hidden="true" />
        <h1 className="display mt-3 text-2xl font-bold tracking-[-0.04em]">Contest not found.</h1>
        <p className="mt-1.5 text-sm text-muted">
          This Arena link may have expired or never existed. Browse current and upcoming rounds.
        </p>
        <Link href="/arena" className="btn btn-outline btn-sm mt-4">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Arena
        </Link>
      </div>
    );
  }

  const contest = detail.contest;
  const policyMeta = ARENA_POLICY_META[contest.policy];
  const viewer = detail.viewer;
  const leaderboard = detail.leaderboard ?? [];

  let countdownText = "";
  if (status === "upcoming") {
    countdownText = `Starts in ${formatRemaining(Date.parse(contest.startsAt) - nowMs)}`;
  } else if (status === "live") {
    countdownText = `Ends in ${formatRemaining(Date.parse(contest.endsAt) - nowMs)}`;
  } else if (status === "cancelled") {
    countdownText = "Cancelled by host";
  } else {
    countdownText = "Contest ended";
  }

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink"
        >
          <span>{error}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      <section className="panel overflow-hidden" aria-labelledby="arena-contest-heading">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <Link
              href="/arena"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Radar Arena
            </Link>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className={`chip ${STATUS_STYLES[status]}`}>{STATUS_LABELS[status]}</span>
              <span className="chip">{contest.kind === "daily" ? "Daily Arena" : "Club hosted"}</span>
              <span className="chip">
                {contest.track === "code" ? "Code problems" : "Interactive exercises"}
              </span>
              <span className="chip">{policyMeta.label}</span>
            </div>
            <h1
              id="arena-contest-heading"
              className="display mt-3 text-2xl font-bold tracking-[-0.04em] sm:text-3xl"
            >
              {contest.title}
            </h1>
            {contest.description && (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                {contest.description}
              </p>
            )}
            <div className="mono mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] uppercase tracking-wider text-muted">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3 w-3" aria-hidden="true" />
                {formatWhen(contest.startsAt, timeZone)} → {formatWhen(contest.endsAt, timeZone)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3" aria-hidden="true" />
                {detail.participantCount ?? 0} joined
              </span>
              {detail.hostName && <span>host: {detail.hostName}</span>}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span
              className="chip border-signal/40 text-signal"
              role="status"
              aria-live="polite"
            >
              <Clock className="h-3 w-3" aria-hidden="true" />
              {countdownText}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void load(true)}
              disabled={refreshing}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        <div className="space-y-3 px-5 py-4">
          <p className="text-xs leading-relaxed text-muted">
            <span className="font-semibold text-ink">Policy: {policyMeta.label}.</span>{" "}
            {policyMeta.description}
          </p>
          {signedIn ? (
            viewer?.joined ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  You&apos;re in
                </span>
                <span className="chip">Rank #{viewer.rank ?? "—"}</span>
                <span className="chip">{viewer.score} pts</span>
                <span className="chip">
                  {viewer.solvedExerciseIds.length + (viewer.solvedProblemIds?.length ?? 0)} solved
                </span>
                <span className="chip">penalty {formatPenalty(viewer.penaltySeconds)}</span>
              </div>
            ) : status === "live" || status === "upcoming" ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-signal btn-sm"
                  onClick={() => void join()}
                  disabled={joining}
                >
                  {joining && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  Join contest
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="text-[11px] text-muted">
                  {status === "upcoming"
                    ? "Join now; your clock starts when the contest begins."
                    : "Join now to unlock submissions for this round."}
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted">
                {status === "cancelled"
                  ? "This contest was cancelled by its host."
                  : "You did not join this contest, so it is read-only for you."}
              </p>
            )
          ) : (
            <Link href="/login" className="btn btn-signal btn-sm">
              Sign in to join or host
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          {joinError && (
            <p role="alert" className="border-l-2 border-hot pl-3 text-xs text-hot">
              {joinError}
            </p>
          )}
          {cancelError && (
            <p role="alert" className="border-l-2 border-hot pl-3 text-xs text-hot">
              {cancelError}
            </p>
          )}
          {viewer?.isHost && contest.kind === "club" && (status === "upcoming" || status === "live") && (
            <div>
              <button
                type="button"
                className="btn btn-outline btn-sm text-hot"
                onClick={() => void cancelContest()}
                disabled={cancelling}
              >
                {cancelling && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Cancel contest
              </button>
            </div>
          )}
        </div>
      </section>

      {problems.length > 0 ? (
        <div className="space-y-5">
        {problems.length > 0 && (
          <section className="panel overflow-hidden" aria-labelledby="arena-problems-heading">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <div>
                <p className="eyebrow flex items-center gap-2">
                  <Code2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                  Code problems
                </p>
                <h2 id="arena-problems-heading" className="mt-1.5 text-lg font-semibold tracking-tight">
                  {problems.length} judged problem{problems.length === 1 ? "" : "s"}
                </h2>
              </div>
              <span className="mono text-[10px] uppercase tracking-wider text-muted">
                C++17 · Python 3 · JavaScript · hidden tests
              </span>
            </div>
            <ul className="divide-y divide-line">
              {problems.map((problem) => {
                const solved = solvedProblemIds.has(problem.id);
                const attempted = attemptedProblemIds.has(problem.id);
                const isActive = activeProblem?.problem.id === problem.id;
                const canOpen = joined && live;
                return (
                  <li
                    key={problem.id}
                    className={`flex flex-col gap-2.5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                      isActive ? "bg-signal/5" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="chip border-signal/40 text-signal">+{problem.points} pts</span>
                        <span className="chip">{GYM_DIFFICULTY_LABELS[problem.difficulty]}</span>
                        <span className="chip">{problem.topic}</span>
                        <span className="chip">{problem.timeLimitMs} ms</span>
                        <span className="chip">{problem.memoryLimitMb} MB</span>
                        {solved && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Solved
                          </span>
                        )}
                        {!solved && attempted && (
                          <span className="text-[10px] font-semibold text-amber-400">Attempted</span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm font-semibold tracking-tight">{problem.title}</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm shrink-0 self-start sm:self-center"
                      disabled={!canOpen}
                      onClick={() => openProblem(problem)}
                    >
                      {solved ? "View solved" : status === "ended" ? "Ended" : !joined ? "Join first" : !live ? "Not live" : "Open"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

          <div ref={runnerRef} className="scroll-mt-24">
            <ArenaCodeRunner
              key={activeProblem ? `code-${activeProblem.problem.id}-${activeProblem.key}` : "code-empty"}
              problem={activeProblem ? activeProblem.problem : null}
              slug={slug}
              live={live}
              joined={joined}
              solved={Boolean(activeProblem && solvedProblemIds.has(activeProblem.problem.id))}
              onSubmitted={handleProblemSubmitted}
            />
          </div>
          {signedIn && (
            <ArenaAgentBridge
              slug={slug}
              policy={contest.policy}
              live={live}
              joined={joined}
            />
          )}
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-2">
          <div className="space-y-5">
          {exercises.length > 0 && (
            <section className="panel overflow-hidden" aria-labelledby="arena-exercises-heading">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
                <div>
                  <p className="eyebrow flex items-center gap-2">
                    <Flag className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                    Contest exercises
                  </p>
                  <h2 id="arena-exercises-heading" className="mt-1.5 text-lg font-semibold tracking-tight">
                    {exercises.length} owned exercise{exercises.length === 1 ? "" : "s"}
                  </h2>
                </div>
                <span className="mono text-[10px] uppercase tracking-wider text-muted">
                  points + 60s per wrong answer
                </span>
              </div>
              <ul className="divide-y divide-line">
                {exercises.map((exercise) => {
                  const solved = solvedIds.has(exercise.id);
                  const attempted = attemptedIds.has(exercise.id);
                  const isActive = activeExercise?.id === exercise.id;
                  const canOpen = joined && live;
                  return (
                    <li
                      key={exercise.id}
                      className={`flex flex-col gap-2.5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                        isActive ? "bg-signal/5" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="chip border-signal/40 text-signal">+{exercise.points} pts</span>
                          <span className="chip">{GYM_DIFFICULTY_LABELS[exercise.difficulty]}</span>
                          <span className="chip">{GYM_KIND_LABELS[exercise.kind]}</span>
                          <span className="chip">{exercise.topic}</span>
                          {solved && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Solved
                            </span>
                          )}
                          {!solved && attempted && (
                            <span className="text-[10px] font-semibold text-amber-400">Attempted</span>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-semibold tracking-tight">{exercise.title}</p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm shrink-0 self-start sm:self-center"
                        disabled={!canOpen}
                        onClick={() => openExercise(exercise)}
                      >
                        {solved ? "View solved" : status === "ended" ? "Ended" : !joined ? "Join first" : !live ? "Not live" : "Open"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          </div>
          <div ref={runnerRef} className="scroll-mt-24">
            <ArenaExerciseRunner
              key={active ? `${active.exercise.id}-${active.key}` : "empty"}
              exercise={activeExercise}
              slug={slug}
              live={live}
              joined={joined}
              solved={Boolean(activeExercise && solvedIds.has(activeExercise.id))}
              onSubmitted={handleSubmitted}
            />
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="panel overflow-hidden" aria-labelledby="arena-leaderboard-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-signal" aria-hidden="true" />
              <h2 id="arena-leaderboard-heading" className="text-base font-semibold tracking-tight">
                Leaderboard
              </h2>
            </div>
            <span className="mono text-[10px] text-muted">
              {detail.participantCount ?? 0} participant{detail.participantCount === 1 ? "" : "s"}
            </span>
          </div>
          {leaderboard.length === 0 ? (
            <p className="p-5 text-xs leading-relaxed text-muted">
              No participants yet. Be the first to join this round.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-panel-2 text-[11px] uppercase tracking-wider text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">#</th>
                    <th scope="col" className="px-4 py-3 font-medium">Competitor</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Solved</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Score</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Penalty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {leaderboard.map((row) => (
                    <tr key={`${row.rank}-${row.displayName}`} className={row.isViewer ? "bg-signal/5" : undefined}>
                      <td className="mono px-4 py-3 text-[11px] text-muted">{row.rank}</td>
                      <td className="px-4 py-3 text-xs font-medium">
                        {row.displayName}
                        {row.isViewer && <span className="ml-2 text-[10px] font-semibold text-signal">you</span>}
                      </td>
                      <td className="mono px-4 py-3 text-right text-[11px]">{row.solvedCount}</td>
                      <td className="mono px-4 py-3 text-right text-[11px] font-semibold">{row.score}</td>
                      <td className="mono px-4 py-3 text-right text-[11px] text-muted">
                        {formatPenalty(row.penaltySeconds)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="space-y-5">
          {status === "ended" && signedIn && joined && (
            <section className="panel p-5" aria-labelledby="arena-receipt-heading">
              <p className="eyebrow flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Result receipt
              </p>
              <h2 id="arena-receipt-heading" className="mt-1.5 text-base font-semibold tracking-tight">
                Get your signed result.
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Your credential includes the contest, rank, score, penalty, and solved exercises.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-signal btn-sm"
                  onClick={() => void fetchReceipt()}
                  disabled={receiptLoading}
                >
                  {receiptLoading ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {receipt ? "Refresh receipt" : "Get signed result receipt"}
                </button>
                {receipt && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void copyReceipt()}>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {copied ? "Copied" : "Copy JSON"}
                  </button>
                )}
                <PublishCredentialButton credentialType="arena_result" sourceKey={slug} />
              </div>
              {receipt?.valid && (
                <p className="mt-2 text-[10px] font-semibold text-emerald-400">
                  Ed25519 signed · key {receipt.keyId ?? "unknown"}
                </p>
              )}
              {receiptError && (
                <p role="alert" className="mt-2 text-xs text-hot">
                  {receiptError}
                </p>
              )}
              {receipt && (
                <pre className="mono mt-3 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-line bg-panel-2 p-3 text-[10px] text-muted">
                  {JSON.stringify(receipt.credential, null, 2)}
                </pre>
              )}
            </section>
          )}

          {status === "ended" && signedIn && !joined && (
            <section className="panel p-5">
              <p className="eyebrow">Result receipt</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Only joined participants receive signed result receipts for this contest.
              </p>
            </section>
          )}

          {!signedIn && (
            <section className="panel p-5">
              <p className="eyebrow">Want to compete?</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Sign in to join, submit answers, appear on the leaderboard, and collect signed
                result receipts.
              </p>
              <Link href="/login" className="btn btn-signal btn-sm mt-3">
                Sign in
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </section>
          )}

          <section className="panel p-4">
            <p className="eyebrow">Contest rules</p>
            <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted">
              <li>· First correct submission per exercise adds its points.</li>
              <li>· Every wrong answer adds 60 seconds to your tie-break penalty.</li>
              <li>· Solve time is measured from when the contest starts or when you join.</li>
              <li>· Answers, hints, and explanations stay hidden before and after the round.</li>
              <li>· One rank per participant; ties go to score, solved count, penalty, then join time.</li>
            </ul>
            <p className="mt-3 border-t border-line pt-3 text-[10px] leading-relaxed text-muted">
              Need the practice version? Try{" "}
              <Link href="/gym" className="font-semibold text-signal underline-offset-4 hover:underline">
                Mastery Gym
              </Link>{" "}
              or read the{" "}
              <Link href="/guide" className="font-semibold text-signal underline-offset-4 hover:underline">
                Guide
              </Link>
              .
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
