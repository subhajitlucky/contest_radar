"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Copy,
  Flame,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import {
  GYM_DIFFICULTIES,
  GYM_DIFFICULTY_LABELS,
  GYM_KINDS,
  GYM_KIND_LABELS,
  type GymDifficulty,
  type GymKind,
  type GymProgressSummary,
  type GymPublicExercise,
  type GymSource,
} from "@/lib/gym";
import PublishCredentialButton from "@/app/components/PublishCredentialButton";
import ExerciseRunner from "./ExerciseRunner";

interface DailyPayload {
  ok?: boolean;
  error?: string;
  dayKey?: string;
  timeZone?: string;
  signedIn?: boolean;
  exercises?: GymPublicExercise[];
  status?: Record<string, { attempted: boolean; correct: boolean }>;
  progress?: GymProgressSummary | null;
}

interface ExercisesPayload {
  ok?: boolean;
  error?: string;
  exercises?: GymPublicExercise[];
  total?: number;
  facets?: {
    topics?: string[];
    difficulties?: string[];
    kinds?: string[];
  };
}

interface ReceiptPayload {
  ok?: boolean;
  error?: string;
  dayKey?: string;
  receipt?: unknown;
  signed?: { keyId?: string; valid?: boolean } | null;
}

interface ActiveExercise {
  exercise: GymPublicExercise;
  source: GymSource;
  runnerKey: number;
}

export default function MasteryGymClient({
  signedIn,
  timeZone,
}: {
  signedIn: boolean;
  timeZone: string;
}) {
  const [daily, setDaily] = useState<DailyPayload | null>(null);
  const [dailyLoading, setDailyLoading] = useState(true);
  const [dailyError, setDailyError] = useState("");
  const [exercises, setExercises] = useState<GymPublicExercise[]>([]);
  const [facets, setFacets] = useState<{ topics: string[] }>({ topics: [] });
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState<"all" | GymDifficulty>("all");
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [kindFilter, setKindFilter] = useState<"all" | GymKind>("all");
  const [active, setActive] = useState<ActiveExercise | null>(null);
  const [guestStatus, setGuestStatus] = useState<
    Record<string, { attempted: boolean; correct: boolean }>
  >({});
  const [receipt, setReceipt] = useState<{
    credential: unknown;
    keyId: string | null;
    valid: boolean;
  } | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState("");
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const runnerRef = useRef<HTMLDivElement>(null);

  const loadDaily = useCallback(async () => {
    setDailyError("");
    try {
      const response = await fetch(
        `/api/gym/daily?timeZone=${encodeURIComponent(timeZone)}`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as DailyPayload;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not load Daily Radar.");
      }
      setDaily(payload);
    } catch (loadError) {
      setDailyError(loadError instanceof Error ? loadError.message : "Could not load Daily Radar.");
    } finally {
      setDailyLoading(false);
    }
  }, [timeZone]);

  const loadLibrary = useCallback(async () => {
    setLibraryError("");
    try {
      const response = await fetch("/api/gym/exercises", { cache: "no-store" });
      const payload = (await response.json()) as ExercisesPayload;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not load the exercise library.");
      }
      setExercises(payload.exercises ?? []);
      setFacets({ topics: payload.facets?.topics ?? [] });
    } catch (loadError) {
      setLibraryError(
        loadError instanceof Error ? loadError.message : "Could not load the exercise library."
      );
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDaily();
    void loadLibrary();
  }, [loadDaily, loadLibrary]);

  const progress = daily?.progress ?? null;
  const dailyExercises = useMemo(() => daily?.exercises ?? [], [daily]);
  const dailyIds = useMemo(() => new Set(dailyExercises.map((item) => item.id)), [dailyExercises]);

  const statusFor = useCallback(
    (exerciseId: string) => {
      const server = daily?.status?.[exerciseId];
      if (signedIn) return server ?? { attempted: false, correct: false };
      const guest = guestStatus[exerciseId];
      if (guest) return guest;
      return { attempted: false, correct: false };
    },
    [daily, guestStatus, signedIn]
  );

  const openExercise = (exercise: GymPublicExercise) => {
    setActive((previous) => ({
      exercise,
      source: dailyIds.has(exercise.id) ? "daily" : "practice",
      runnerKey: (previous?.runnerKey ?? 0) + 1,
    }));
    setReceipt(null);
    setReceiptError("");
    requestAnimationFrame(() => {
      runnerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleAttempted = useCallback(
    ({ exerciseId, correct }: { exerciseId: string; correct: boolean }) => {
      if (!signedIn) {
        setGuestStatus((previous) => ({
          ...previous,
          [exerciseId]: {
            attempted: true,
            correct: Boolean(previous[exerciseId]?.correct || correct),
          },
        }));
        return;
      }
      void loadDaily();
      if (correct) {
        setReceipt(null);
        setReceiptError("");
      }
    },
    [loadDaily, signedIn]
  );

  const fetchReceipt = async () => {
    if (!daily?.dayKey) return;
    setReceiptLoading(true);
    setReceiptError("");
    setReceipt(null);
    try {
      const response = await fetch(
        `/api/gym/receipt?day=${encodeURIComponent(daily.dayKey)}&timeZone=${encodeURIComponent(timeZone)}`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as ReceiptPayload;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not build a receipt yet.");
      }
      setReceipt({
        credential: payload.receipt,
        keyId: payload.signed?.keyId ?? null,
        valid: Boolean(payload.signed?.valid),
      });
    } catch (loadError) {
      setReceiptError(loadError instanceof Error ? loadError.message : "Could not build a receipt yet.");
    } finally {
      setReceiptLoading(false);
    }
  };

  const copyReceipt = async () => {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(receipt.credential, null, 2));
      setCopiedReceipt(true);
      window.setTimeout(() => setCopiedReceipt(false), 1800);
    } catch {
      setReceiptError("Could not copy the receipt to your clipboard.");
    }
  };

  const filteredLibrary = useMemo(() => {
    return exercises.filter((exercise) => {
      if (difficultyFilter !== "all" && exercise.difficulty !== difficultyFilter) return false;
      if (topicFilter !== "all" && exercise.topic !== topicFilter) return false;
      if (kindFilter !== "all" && exercise.kind !== kindFilter) return false;
      return true;
    });
  }, [difficultyFilter, exercises, kindFilter, topicFilter]);

  const guestDailyComplete =
    dailyExercises.length > 0 &&
    dailyExercises.every((exercise) => statusFor(exercise.id).correct);
  const dailyComplete = signedIn ? Boolean(progress?.dailyComplete) : guestDailyComplete;
  const dailyCorrectCount = signedIn
    ? progress?.dailyCorrectCount ?? 0
    : dailyExercises.filter((exercise) => statusFor(exercise.id).correct).length;

  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Gym summary">
        <div className="panel p-4">
          <p className="eyebrow flex items-center gap-1.5">
            <Flame className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Current streak
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">
            {signedIn && progress ? `${progress.streakCurrent}d` : "Guest"}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {signedIn && progress
              ? `Longest ${progress.streakLongest} day${progress.streakLongest === 1 ? "" : "s"}`
              : "Sign in to keep a daily streak"}
          </p>
        </div>
        <div className="panel p-4">
          <p className="eyebrow flex items-center gap-1.5">
            <Target className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Exercises solved
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">
            {signedIn && progress
              ? `${progress.solvedExercises}/${progress.totalExercises}`
              : "—"}
          </p>
          <p className="mt-1 text-[11px] text-muted">Distinct exercises answered correctly</p>
        </div>
        <div className="panel p-4">
          <p className="eyebrow flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Accuracy
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">
            {signedIn && progress ? `${progress.accuracyPercent}%` : "—"}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {signedIn && progress
              ? `${progress.correctAttempts}/${progress.totalAttempts} attempts`
              : "All attempts count, retries included"}
          </p>
        </div>
        <div className="panel p-4">
          <p className="eyebrow flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Daily Radar
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">
            {dailyCorrectCount}/{dailyExercises.length || 3}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {dailyComplete ? "Completed today" : "Three exercises, one habit"}
          </p>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="panel overflow-hidden" aria-labelledby="daily-radar-heading">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Daily Radar
                {daily?.dayKey && (
                  <span className="mono text-[10px] font-normal normal-case tracking-normal text-muted">
                    {daily.dayKey}
                  </span>
                )}
              </p>
              <h2 id="daily-radar-heading" className="mt-1.5 text-xl font-semibold tracking-tight">
                Today&apos;s three exercises.
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                One warm-up, one core question, one stretch. Same set for everyone today — answer
                all three to earn a signed receipt.
              </p>
            </div>
            {signedIn && (
              <button
                type="button"
                className="btn btn-ghost btn-sm shrink-0"
                onClick={() => void loadDaily()}
                disabled={dailyLoading}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </button>
            )}
          </div>

          <div className="space-y-3 p-5">
            {dailyError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink"
              >
                <span>{dailyError}</span>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void loadDaily()}>
                  Retry
                </button>
              </div>
            )}
            {dailyLoading && !daily ? (
              <p className="flex items-center gap-2 text-xs text-muted">
                <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
                Loading Daily Radar…
              </p>
            ) : dailyExercises.length === 0 ? (
              <p className="text-xs text-muted">Daily Radar is unavailable right now.</p>
            ) : (
              <ul className="space-y-3">
                {dailyExercises.map((exercise, index) => {
                  const status = statusFor(exercise.id);
                  const isActive = active?.exercise.id === exercise.id;
                  return (
                    <li
                      key={exercise.id}
                      className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                        isActive ? "border-signal/45 bg-signal/5" : "border-line bg-panel-2"
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                            status.correct
                              ? "border-signal/45 bg-signal/10 text-signal"
                              : "border-line bg-panel text-muted"
                          }`}
                          aria-hidden="true"
                        >
                          {status.correct ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <span className="mono text-[10px]">{index + 1}</span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold tracking-tight">{exercise.title}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="chip">{GYM_KIND_LABELS[exercise.kind]}</span>
                            <span className="chip">{GYM_DIFFICULTY_LABELS[exercise.difficulty]}</span>
                            <span className="chip">{exercise.topic}</span>
                            {status.correct ? (
                              <span className="text-[10px] font-semibold text-signal">Correct today</span>
                            ) : status.attempted ? (
                              <span className="text-[10px] font-semibold text-amber-400">
                                Attempted today
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-signal btn-sm shrink-0 self-start sm:self-center"
                        onClick={() => openExercise(exercise)}
                      >
                        {status.correct ? "Review" : status.attempted ? "Continue" : "Start"}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {dailyComplete && (
              <div className="rounded-xl border border-signal/40 bg-signal/5 p-4">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">Daily Radar complete.</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      You answered all three of today&apos;s exercises correctly. That&apos;s a
                      completed day for your streak.
                    </p>
                  </div>
                </div>
                {signedIn ? (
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
                      {receipt ? "Refresh receipt" : "Get signed receipt"}
                    </button>
                    {receipt && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => void copyReceipt()}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        {copiedReceipt ? "Copied" : "Copy credential JSON"}
                      </button>
                    )}
                    {daily?.dayKey && (
                      <PublishCredentialButton credentialType="daily_radar" sourceKey={daily.dayKey} />
                    )}
                    {receipt?.valid && (
                      <span className="text-[10px] font-semibold text-emerald-400">
                        Ed25519 signed · key {receipt.keyId ?? "unknown"}
                      </span>
                    )}
                  </div>
                ) : (
                  <Link href="/login" className="btn btn-signal btn-sm mt-3">
                    Sign in to save your streak &amp; receipt
                  </Link>
                )}
                {receiptError && (
                  <p role="alert" className="mt-2 text-xs text-hot">
                    {receiptError}
                  </p>
                )}
                {receipt && (
                  <pre className="mono mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-line bg-panel p-3 text-[10px] text-muted">
                    {JSON.stringify(receipt.credential, null, 2)}
                  </pre>
                )}
              </div>
            )}

            {!signedIn && !dailyComplete && (
              <p className="rounded-xl border border-line bg-panel-2 px-3.5 py-3 text-[11px] leading-relaxed text-muted">
                You&apos;re browsing as a guest. Try any exercise now;{" "}
                <Link href="/login" className="font-semibold text-signal underline-offset-4 hover:underline">
                  sign in
                </Link>{" "}
                to keep your streak, topic mastery, and signed receipts.
              </p>
            )}
          </div>
        </section>

        <div ref={runnerRef} className="scroll-mt-24">
          <ExerciseRunner
            key={active ? `${active.exercise.id}-${active.runnerKey}` : "empty"}
            exercise={active?.exercise ?? null}
            source={active?.source ?? "practice"}
            signedIn={signedIn}
            timeZone={timeZone}
            onAttempted={handleAttempted}
          />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="panel overflow-hidden" aria-labelledby="library-heading">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <BookOpen className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Mastery library
              </p>
              <h2 id="library-heading" className="mt-1.5 text-xl font-semibold tracking-tight">
                Original exercises, owned by ContestRadar.
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                No external links, no copied statements. Filter by level, topic, or exercise type.
              </p>
            </div>
            <span className="chip shrink-0">{filteredLibrary.length} exercises</span>
          </div>

          <div className="grid gap-2.5 border-b border-line px-5 py-4 sm:grid-cols-3">
            <label className="block">
              <span className="eyebrow">Difficulty</span>
              <select
                className="field mt-1.5"
                value={difficultyFilter}
                onChange={(event) => setDifficultyFilter(event.target.value as "all" | GymDifficulty)}
              >
                <option value="all">All levels</option>
                {GYM_DIFFICULTIES.map((difficulty) => (
                  <option key={difficulty} value={difficulty}>
                    {GYM_DIFFICULTY_LABELS[difficulty]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="eyebrow">Topic</span>
              <select
                className="field mt-1.5"
                value={topicFilter}
                onChange={(event) => setTopicFilter(event.target.value)}
              >
                <option value="all">All topics</option>
                {facets.topics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="eyebrow">Exercise type</span>
              <select
                className="field mt-1.5"
                value={kindFilter}
                onChange={(event) => setKindFilter(event.target.value as "all" | GymKind)}
              >
                <option value="all">All types</option>
                {GYM_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {GYM_KIND_LABELS[kind]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="p-5">
            {libraryError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink"
              >
                <span>{libraryError}</span>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void loadLibrary()}>
                  Retry
                </button>
              </div>
            )}
            {libraryLoading ? (
              <p className="flex items-center gap-2 text-xs text-muted">
                <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
                Loading library…
              </p>
            ) : filteredLibrary.length === 0 ? (
              <p className="text-xs leading-relaxed text-muted">
                No exercises match those filters yet. Try another level or topic.
              </p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {filteredLibrary.map((exercise) => {
                  const status = statusFor(exercise.id);
                  return (
                    <li
                      key={exercise.id}
                      className="flex min-w-0 flex-col rounded-xl border border-line bg-panel-2 p-4"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="chip">{GYM_DIFFICULTY_LABELS[exercise.difficulty]}</span>
                        <span className="chip">{GYM_KIND_LABELS[exercise.kind]}</span>
                        {dailyIds.has(exercise.id) && (
                          <span className="chip border-signal/40 text-signal">Daily Radar</span>
                        )}
                        {status.correct && (
                          <span className="text-[10px] font-semibold text-signal">Solved today</span>
                        )}
                      </div>
                      <h3 className="mt-2.5 text-sm font-semibold leading-snug tracking-tight">
                        {exercise.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 flex-1 text-[11px] leading-relaxed text-muted">
                        {exercise.prompt}
                      </p>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
                        <span className="mono text-[10px] uppercase tracking-wider text-muted">
                          {exercise.topic} · ~{Math.max(1, Math.round(exercise.estimatedSeconds / 60))}m
                        </span>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => openExercise(exercise)}
                        >
                          Practice
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <aside className="space-y-5">
          {signedIn && progress ? (
            <>
              <section className="panel overflow-hidden" aria-labelledby="topic-mastery-heading">
                <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                  <Target className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h2 id="topic-mastery-heading" className="text-sm font-semibold">
                    Topic mastery
                  </h2>
                </div>
                <ul className="space-y-3 p-4">
                  {progress.topics.map((topic) => (
                    <li key={topic.topic}>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium">{topic.topic}</span>
                        <span className="mono text-muted">
                          {topic.solved}/{topic.total}
                        </span>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel-2"
                        role="progressbar"
                        aria-label={`${topic.topic} mastery`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={topic.masteryPercent}
                      >
                        <div
                          className="h-full rounded-full bg-signal"
                          style={{ width: `${topic.masteryPercent}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="panel overflow-hidden" aria-labelledby="recent-attempts-heading">
                <div className="border-b border-line px-4 py-3">
                  <h2 id="recent-attempts-heading" className="text-sm font-semibold">
                    Recent attempts
                  </h2>
                </div>
                {progress.recentAttempts.length === 0 ? (
                  <p className="p-4 text-xs leading-relaxed text-muted">
                    No attempts yet. Start with today&apos;s Daily Radar above.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {progress.recentAttempts.slice(0, 6).map((attempt, index) => (
                      <li
                        key={`${attempt.exerciseId}-${attempt.createdAt}-${index}`}
                        className="flex items-start gap-2.5 px-4 py-2.5"
                      >
                        {attempt.correct ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
                        ) : (
                          <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">{attempt.title}</p>
                          <p className="mono mt-0.5 text-[10px] text-muted">
                            {attempt.correct ? "correct" : "retry"} · {attempt.source} ·{" "}
                            {attempt.hintsUsed > 0 ? `${attempt.hintsUsed} hint${attempt.hintsUsed === 1 ? "" : "s"}` : "no hints"}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : (
            <section className="panel p-5">
              <p className="eyebrow flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Keep your progress
              </p>
              <h2 className="mt-2 text-base font-semibold tracking-tight">
                Sign in to unlock streaks and receipts.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Guests can try every exercise and see explanations. A free account stores your
                attempts, topic mastery, daily streak, and lets you issue a signed Daily Radar
                receipt for completed days.
              </p>
              <Link href="/login" className="btn btn-signal btn-sm mt-4">
                Sign in or create account
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Want a guided tour of every feature? Read the{" "}
                <Link href="/guide" className="font-semibold text-signal underline-offset-4 hover:underline">
                  ContestRadar Guide
                </Link>
                .
              </p>
            </section>
          )}

          <section className="panel p-4">
            <p className="eyebrow">Daily Radar rules</p>
            <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted">
              <li>· Three original exercises per day: warm-up, core, and stretch.</li>
              <li>· A day counts toward your streak with at least one correct answer.</li>
              <li>· Complete all three correctly to unlock a signed receipt.</li>
              <li>· Hints are optional; they are recorded with your attempt.</li>
              <li>· No user code is executed — all checks are deterministic answers.</li>
            </ul>
            <p className="mt-3 border-t border-line pt-3 text-[10px] leading-relaxed text-muted">
              Looking for longer problem sequences? Try{" "}
              <Link href="/practice" className="font-semibold text-signal underline-offset-4 hover:underline">
                Practice sets
              </Link>
              .
            </p>
          </section>
        </aside>
      </div>

      {daily?.dayKey && (
        <p className="text-[11px] leading-relaxed text-muted">
          Daily set frozen for {daily.dayKey} ({timeZone}). A day counts toward your streak
          with at least one correct answer.
        </p>
      )}
    </div>
  );
}
