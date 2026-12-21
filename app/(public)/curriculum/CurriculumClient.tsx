"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  GraduationCap,
  LoaderCircle,
  RefreshCw,
  Target,
} from "lucide-react";
import {
  PRACTICE_PROGRESS_STORAGE_KEY,
  parsePracticeProgress,
} from "@/lib/practiceSets";

type CurriculumTask = {
  kind: string;
  title: string;
  detail: string;
  minutes: number;
  url?: string;
  setId?: string;
};

type CurriculumDay = {
  day: number;
  title: string;
  focus: string;
  minutes: number;
  tasks: CurriculumTask[];
};

type CurriculumPlan = {
  generatedAt: string;
  band: { band: string; label: string; suggestedTier: string };
  readiness: { score: number; label: string; note: string };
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
};

function readLocalProgress(): string[] {
  try {
    return parsePracticeProgress(window.localStorage.getItem(PRACTICE_PROGRESS_STORAGE_KEY));
  } catch {
    return [];
  }
}

export default function CurriculumClient({ signedIn }: { signedIn: boolean }) {
  const [plan, setPlan] = useState<CurriculumPlan | null>(null);
  const [loading, setLoading] = useState(signedIn);
  const [error, setError] = useState("");
  const [completedCount, setCompletedCount] = useState(0);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!signedIn) return;
    const completed = readLocalProgress();
    setCompletedCount(completed.length);
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/curriculum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completedProblemIds: completed }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        plan?: CurriculumPlan;
        error?: string;
      };
      if (requestId !== requestRef.current) return;
      if (!response.ok || !payload.ok || !payload.plan) {
        throw new Error(payload.error || "Could not build the curriculum.");
      }
      setPlan(payload.plan);
    } catch (loadError) {
      if (requestId !== requestRef.current) return;
      setError(loadError instanceof Error ? loadError.message : "Could not build the curriculum.");
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [signedIn]);

  useEffect(() => {
    void load();
    const onChange = () => void load();
    window.addEventListener("storage", onChange);
    window.addEventListener("contestradar:practice-progress-updated", onChange);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener("contestradar:practice-progress-updated", onChange);
    };
  }, [load]);

  if (!signedIn) {
    return (
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <p className="eyebrow">Signed-in feature</p>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
            The adaptive daily curriculum combines your linked rating, upsolve focus tags, local practice progress,
            and selected contests into a 7-day plan. Sign in to generate yours.
          </p>
        </div>
        <Link href="/login" className="btn btn-signal btn-sm shrink-0">
          Sign in
        </Link>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
          {error}
        </p>
      )}

      {loading && !plan ? (
        <div className="panel flex items-center gap-3 p-5 text-sm text-muted">
          <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
          Adapting your daily curriculum…
        </div>
      ) : plan ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel p-4">
              <p className="eyebrow flex items-center gap-1.5">
                <Target className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Readiness
              </p>
              <p className="mt-1 text-2xl font-semibold">{plan.readiness.score}/100</p>
              <p className="mt-1 text-[11px] text-muted">{plan.readiness.label} · heuristic signal</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Rating band</p>
              <p className="mt-1 text-lg font-semibold">{plan.band.label}</p>
              <p className="mt-1 text-[11px] text-muted">Suggested tier: {plan.band.suggestedTier}</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Focus tags</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {plan.focusTags.slice(0, 4).map((tag) => (
                  <span key={tag} className="chip">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Local progress</p>
              <p className="mt-1 text-2xl font-semibold">{completedCount}</p>
              <p className="mt-1 text-[11px] text-muted">
                Practice checkpoints synced from this browser
              </p>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <section className="panel overflow-hidden" aria-labelledby="curriculum-days-heading">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h2 id="curriculum-days-heading" className="text-sm font-semibold">
                    7-day adaptive plan
                  </h2>
                </div>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh
                </button>
              </div>
              <ol className="divide-y divide-line">
                {plan.days.map((day) => (
                  <li key={day.day} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">{day.title}</h3>
                      <span className="mono text-[10px] uppercase tracking-wider text-muted">
                        {day.focus} · {day.minutes}m
                      </span>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {day.tasks.map((task, index) => (
                        <li
                          key={`${day.day}-${index}-${task.title}`}
                          className="rounded-xl border border-line bg-panel-2 p-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <span className="chip shrink-0">{task.kind}</span>
                            <span className="mono text-[10px] text-muted">{task.minutes}m</span>
                          </div>
                          {task.url ? (
                            <a
                              href={task.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 block text-sm font-semibold hover:text-signal"
                            >
                              {task.title}
                            </a>
                          ) : (
                            <p className="mt-2 text-sm font-semibold">{task.title}</p>
                          )}
                          <p className="mt-1 text-[11px] leading-relaxed text-muted">{task.detail}</p>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </section>

            <div className="space-y-5">
              <section className="panel overflow-hidden" aria-labelledby="curriculum-primary-heading">
                <div className="flex items-center gap-2 border-b border-line px-5 py-3">
                  <BookOpen className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h2 id="curriculum-primary-heading" className="text-sm font-semibold">
                    Primary practice set
                  </h2>
                </div>
                <div className="p-5">
                  {plan.recommendedSet ? (
                    <div className="space-y-3">
                      <div>
                        <p className="text-sm font-semibold">{plan.recommendedSet.title}</p>
                        <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                          {plan.recommendedSet.tier} · target {plan.recommendedSet.targetRating} ·{" "}
                          {plan.recommendedSet.completedCount}/{plan.recommendedSet.totalCount} done
                        </p>
                      </div>
                      <p className="text-xs leading-relaxed text-muted">{plan.recommendedSet.reason}</p>
                      {plan.recommendedSet.nextProblems.length > 0 && (
                        <ul className="space-y-1.5">
                          {plan.recommendedSet.nextProblems.map((problem) => (
                            <li key={problem.id}>
                              <a
                                href={problem.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-medium text-signal underline-offset-4 hover:underline"
                              >
                                {problem.title} ({problem.platform}
                                {problem.meta ? ` · ${problem.meta}` : ""})
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                      <Link href="/practice" className="btn btn-outline btn-sm">
                        Open Practice
                      </Link>
                    </div>
                  ) : (
                    <p className="text-xs text-muted">All practice sets are complete — switch to virtual rounds.</p>
                  )}
                </div>
              </section>

              {plan.spacedReview.length > 0 && (
                <section className="panel overflow-hidden" aria-labelledby="curriculum-review-heading">
                  <div className="flex items-center gap-2 border-b border-line px-5 py-3">
                    <CalendarCheck className="h-4 w-4 text-signal" aria-hidden="true" />
                    <h2 id="curriculum-review-heading" className="text-sm font-semibold">
                      Spaced review queue
                    </h2>
                  </div>
                  <ul className="divide-y divide-line">
                    {plan.spacedReview.map((item) => (
                      <li key={item.setId} className="px-5 py-3">
                        <p className="text-xs font-semibold">{item.title}</p>
                        <p className="mono mt-1 text-[10px] text-muted">
                          {item.completedCount}/{item.totalCount} completed
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.note}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {plan.alternatives.length > 0 && (
                <section className="panel overflow-hidden" aria-labelledby="curriculum-alt-heading">
                  <div className="border-b border-line px-5 py-3">
                    <h2 id="curriculum-alt-heading" className="text-sm font-semibold">
                      Backup focus blocks
                    </h2>
                  </div>
                  <ul className="divide-y divide-line">
                    {plan.alternatives.map((item) => (
                      <li key={item.id} className="px-5 py-3">
                        <p className="text-xs font-semibold">{item.title}</p>
                        <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                          {item.tier} · {item.targetRating} · {item.completedCount}/{item.totalCount}
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.reason}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="panel p-5">
                <p className="eyebrow flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                  Why this plan
                </p>
                <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted">
                  {plan.rationale.map((line) => (
                    <li key={line}>· {line}</li>
                  ))}
                </ul>
                <p className="mt-3 border-t border-line pt-3 text-[10px] leading-relaxed text-muted">
                  {plan.readiness.note}
                </p>
              </section>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
