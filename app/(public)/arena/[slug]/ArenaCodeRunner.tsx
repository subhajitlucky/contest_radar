"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Code2,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  ARENA_CODE_LANGUAGES,
  ARENA_CODE_LANGUAGE_LABELS,
  ARENA_CODE_VERDICT_LABELS,
  type ArenaCodeLanguage,
  type ArenaCodeSubmissionView,
  type ArenaProblemPublicView,
} from "@/lib/arenaCode";
import { GYM_DIFFICULTY_LABELS } from "@/lib/gym";

const VERDICT_STYLES: Record<string, string> = {
  accepted: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  wrong_answer: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  compile_error: "border-hot/40 bg-hot/10 text-hot",
  runtime_error: "border-hot/40 bg-hot/10 text-hot",
  time_limit_exceeded: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  memory_limit_exceeded: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  internal_error: "border-line bg-panel-2 text-muted",
};

export default function ArenaCodeRunner({
  problem,
  slug,
  live,
  joined,
  solved,
  onSubmitted,
}: {
  problem: ArenaProblemPublicView | null;
  slug: string;
  live: boolean;
  joined: boolean;
  solved: boolean;
  onSubmitted: (input: { problemId: string; verdict: string }) => void;
}) {
  const [language, setLanguage] = useState<ArenaCodeLanguage>("cpp");
  const [sourceCode, setSourceCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submission, setSubmission] = useState<ArenaCodeSubmissionView | null>(null);
  const [polling, setPolling] = useState(false);
  const [pollExpired, setPollExpired] = useState(false);
  const notifiedRef = useRef<string | null>(null);

  // Initialize the editor from the problem's starter code.
  useEffect(() => {
    if (!problem) return;
    setLanguage("cpp");
    setSourceCode(problem.starterCode.cpp ?? "");
    setSubmission(null);
    setError("");
    setPollExpired(false);
    notifiedRef.current = null;
  }, [problem]);

  const fetchSubmissions = useCallback(async () => {
    if (!problem || !joined) return null;
    try {
      const response = await fetch(
        `/api/arena/contests/${encodeURIComponent(slug)}/code-submissions`,
        { cache: "no-store" }
      );
      if (!response.ok) return null;
      const payload = (await response.json()) as {
        ok?: boolean;
        submissions?: ArenaCodeSubmissionView[];
      };
      if (!payload.ok || !Array.isArray(payload.submissions)) return null;
      const latest = payload.submissions.find((item) => item.problemId === problem.id) ?? null;
      if (latest) setSubmission(latest);
      return latest;
    } catch {
      return null;
    }
  }, [joined, problem, slug]);

  useEffect(() => {
    if (!problem || !joined) return;
    let cancelled = false;
    (async () => {
      const latest = await fetchSubmissions();
      if (cancelled || !latest) return;
      if (latest.status !== "completed") {
        setPolling(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchSubmissions, joined, problem]);

  useEffect(() => {
    if (!problem || !submission) return;
    if (submission.status === "completed") {
      if (submission.verdict === "accepted" && notifiedRef.current !== submission.id) {
        notifiedRef.current = submission.id;
        onSubmitted({ problemId: problem.id, verdict: "accepted" });
      }
      setPolling(false);
      return;
    }
    if (!polling) return;
    const startedAt = Date.now();
    const interval = window.setInterval(async () => {
      if (Date.now() - startedAt > 90_000) {
        setPolling(false);
        setPollExpired(true);
        return;
      }
      const latest = await fetchSubmissions();
      if (latest && latest.status === "completed") {
        setPolling(false);
        setPollExpired(false);
      }
    }, 1500);
    return () => window.clearInterval(interval);
  }, [fetchSubmissions, onSubmitted, polling, problem, submission]);

  if (!problem) {
    return (
      <section className="panel flex min-h-[260px] flex-col items-center justify-center p-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-panel-2 text-signal">
          <Code2 className="h-4 w-4" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-base font-semibold tracking-tight">Contest desk</h2>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted">
          Pick a code problem when the round is live and you have joined. Submissions are judged in
          an isolated Docker sandbox; hidden tests are never shown.
        </p>
      </section>
    );
  }

  if (!joined) {
    return (
      <section className="panel p-5" aria-labelledby="arena-code-runner-heading">
        <p className="eyebrow">Code desk</p>
        <h2 id="arena-code-runner-heading" className="mt-1.5 text-base font-semibold">
          {problem.title}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Join this contest to submit code. Problem details and sample tests are visible while
          browsing.
        </p>
      </section>
    );
  }

  if (!live) {
    return (
      <section className="panel p-5" aria-labelledby="arena-code-runner-heading">
        <p className="eyebrow">Code desk</p>
        <h2 id="arena-code-runner-heading" className="mt-1.5 text-base font-semibold">
          {problem.title}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Code submissions open during the contest window and close when it ends. Hidden tests and
          solutions stay hidden.
        </p>
      </section>
    );
  }

  const busy = submission?.status === "queued" || submission?.status === "judging";
  const accepted = submission?.status === "completed" && submission.verdict === "accepted";
  const failed = submission?.status === "completed" && submission.verdict !== "accepted";

  const changeLanguage = (next: ArenaCodeLanguage) => {
    setLanguage(next);
    setSubmission(null);
    setError("");
    setPollExpired(false);
    setSourceCode(problem.starterCode[next] ?? "");
  };

  const submit = async () => {
    setError("");
    if (!sourceCode.trim()) {
      setError("Write some code before submitting.");
      return;
    }
    setSubmitting(true);
    setPollExpired(false);
    try {
      const response = await fetch(
        `/api/arena/contests/${encodeURIComponent(slug)}/code-submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ problemId: problem.id, language, sourceCode }),
        }
      );
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        submission?: ArenaCodeSubmissionView;
      };
      if (!response.ok || !payload.ok || !payload.submission) {
        throw new Error(payload.error || "Could not queue your code submission.");
      }
      setSubmission(payload.submission);
      setPolling(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not queue your code submission.");
    } finally {
      setSubmitting(false);
    }
  };

  const tryAgain = () => {
    setSubmission(null);
    setError("");
    setPollExpired(false);
    notifiedRef.current = null;
  };

  return (
    <section className="panel overflow-hidden" aria-labelledby="arena-code-runner-heading">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-2">
            <Code2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Code desk
          </p>
          <h2
            id="arena-code-runner-heading"
            className="mt-1.5 text-base font-semibold tracking-tight"
          >
            {problem.title}
          </h2>
        </div>
        <span className="chip shrink-0 border-signal/40 text-signal">+{problem.points} pts</span>
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-1.5">
          <span className="chip">{GYM_DIFFICULTY_LABELS[problem.difficulty]}</span>
          <span className="chip">{problem.topic}</span>
          <span className="chip">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {problem.timeLimitMs} ms
          </span>
          <span className="chip">{problem.memoryLimitMb} MB</span>
          {solved && (
            <span className="chip border-emerald-500/35 text-emerald-400">Solved</span>
          )}
        </div>

        {solved && !submission ? (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Accepted in this contest · +{problem.points} points
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Only your first accepted submission counts for score and penalty time. Hidden tests
              and model answers stay private.
            </p>
          </div>
        ) : (submission && (busy || accepted || failed) && !failed) ? (
          <div
            role="status"
            className={`rounded-xl border p-4 ${
              accepted
                ? "border-emerald-500/40 bg-emerald-500/10"
                : "border-signal/35 bg-signal/5"
            }`}
          >
            <div className="flex items-start gap-2">
              {busy ? (
                <LoaderCircle className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-signal" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {accepted
                    ? "Accepted!"
                    : submission.status === "queued"
                      ? "Queued for the judge."
                      : "Judging in an isolated sandbox…"}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {accepted
                    ? `All ${submission.totalTests} tests passed in ${submission.runtimeMs ?? 0} ms wall time. Your score will update on the leaderboard.`
                    : "Your submission is saved. If no judge worker is online right now, it will be picked up when one becomes available — keep this page open or check back."}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {failed && submission && (
          <div
            role="status"
            className={`rounded-xl border p-4 ${VERDICT_STYLES[submission.verdict ?? "wrong_answer"] ?? ""}`}
          >
            <div className="flex items-start gap-2">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {submission.verdict
                    ? ARENA_CODE_VERDICT_LABELS[submission.verdict]
                    : "Submission failed"}
                </p>
                <p className="mono mt-1 text-[10px] uppercase tracking-wider opacity-80">
                  {submission.passedTests}/{submission.totalTests} tests passed ·{" "}
                  {submission.runtimeMs ?? 0} ms wall
                </p>
                {submission.message && (
                  <pre className="mono mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line/60 bg-panel/60 p-2.5 text-[10px] leading-relaxed">
                    {submission.message}
                  </pre>
                )}
                <button type="button" className="btn btn-outline btn-sm mt-3" onClick={tryAgain}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit &amp; try again
                </button>
              </div>
            </div>
          </div>
        )}

        {pollExpired && busy && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel-2 px-3.5 py-2.5 text-xs text-muted">
            <span>Still waiting for a judge worker. Your submission is safely queued.</span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setPollExpired(false);
                setPolling(true);
                void fetchSubmissions();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh verdict
            </button>
          </div>
        )}

        {!accepted && (
          <>
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow">Problem statement</p>
              <p className="mt-2 text-sm leading-relaxed">{problem.statement}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="eyebrow">Input</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{problem.inputFormat}</p>
                </div>
                <div>
                  <p className="eyebrow">Output</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{problem.outputFormat}</p>
                </div>
              </div>
              {problem.constraints && (
                <div className="mt-3">
                  <p className="eyebrow">Constraints</p>
                  <p className="mono mt-1 text-[11px] leading-relaxed text-muted">
                    {problem.constraints}
                  </p>
                </div>
              )}
              {problem.samples.length > 0 && (
                <div className="mt-4">
                  <p className="eyebrow">Sample tests</p>
                  <div className="mt-2 space-y-2">
                    {problem.samples.map((sample, index) => (
                      <div key={`${problem.id}-sample-${index}`} className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <p className="mono text-[10px] text-muted">Input {index + 1}</p>
                          <pre className="mono mt-1 overflow-x-auto rounded-lg border border-line bg-panel p-2.5 text-[11px]">
                            {sample.input}
                          </pre>
                        </div>
                        <div>
                          <p className="mono text-[10px] text-muted">Output {index + 1}</p>
                          <pre className="mono mt-1 overflow-x-auto rounded-lg border border-line bg-panel p-2.5 text-[11px]">
                            {sample.output}
                          </pre>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <label className="block">
                <span className="eyebrow">Language</span>
                <select
                  className="field mt-1.5"
                  value={language}
                  onChange={(event) => changeLanguage(event.target.value as ArenaCodeLanguage)}
                  disabled={busy || submitting}
                >
                  {ARENA_CODE_LANGUAGES.map((value) => (
                    <option key={value} value={value}>
                      {ARENA_CODE_LANGUAGE_LABELS[value]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy || submitting}
                onClick={() => setSourceCode(problem.starterCode[language] ?? "")}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset starter code
              </button>
            </div>

            <label className="block">
              <span className="eyebrow">Your solution</span>
              <textarea
                className="mono mt-1.5 min-h-[260px] w-full resize-y rounded-xl border border-line bg-panel-2 p-3.5 text-[12px] leading-relaxed text-ink focus:border-signal focus:outline-none"
                value={sourceCode}
                onChange={(event) => setSourceCode(event.target.value)}
                spellCheck={false}
                disabled={busy || submitting}
                aria-label="Source code"
              />
              <span className="mono mt-1 block text-[10px] text-muted">
                {sourceCode.length} / 65536 characters · stdin/stdout
              </span>
            </label>

            {error && (
              <p role="alert" className="border-l-2 border-hot pl-3 text-xs leading-relaxed text-hot">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-signal btn-sm"
                onClick={() => void submit()}
                disabled={submitting || busy || !live}
              >
                {submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Submit solution
              </button>
              <span className="inline-flex items-center gap-1.5 text-[10px] leading-relaxed text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Runs in a network-isolated Docker sandbox. No hints or hidden test details.
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
