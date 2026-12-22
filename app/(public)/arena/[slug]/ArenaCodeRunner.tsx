"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  CheckCircle2,
  Clock,
  Code2,
  Expand,
  LoaderCircle,
  Minimize,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Terminal,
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
import {
  ARENA_RUN_VERDICT_LABELS,
  type ArenaCodeRunView,
} from "@/lib/arenaStudio";
import { GYM_DIFFICULTY_LABELS } from "@/lib/gym";

const ArenaCodeEditor = dynamic(() => import("./ArenaCodeEditor"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[360px] items-center justify-center rounded-xl border border-line bg-[#282c34] text-xs text-muted sm:h-[440px]">
      Loading editor…
    </div>
  ),
});

const VERDICT_STYLES: Record<string, string> = {
  accepted: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  wrong_answer: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  compile_error: "border-hot/40 bg-hot/10 text-hot",
  runtime_error: "border-hot/40 bg-hot/10 text-hot",
  time_limit_exceeded: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  memory_limit_exceeded: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  internal_error: "border-line bg-panel-2 text-muted",
};

type ConsoleTab = "result" | "tests" | "submissions";
type MobilePane = "problem" | "code" | "results";

interface JudgeStatus {
  online: boolean;
  queued: number;
  judging: number;
  runsQueued: number;
  runsJudging: number;
  workersOnline?: number;
  lastHeartbeatAt?: string | null;
  lastCompletedAt: string | null;
}

function draftKey(slug: string, problemId: string, language: ArenaCodeLanguage) {
  return `cr-arena-draft:${slug}:${problemId}:${language}`;
}

function readDraft(slug: string, problemId: string, language: ArenaCodeLanguage): string | null {
  try {
    return window.localStorage.getItem(draftKey(slug, problemId, language));
  } catch {
    return null;
  }
}

function writeDraft(slug: string, problemId: string, language: ArenaCodeLanguage, value: string) {
  try {
    const key = draftKey(slug, problemId, language);
    if (!value.trim()) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable in private mode; drafts are best effort.
  }
}

function clearDraft(slug: string, problemId: string, language: ArenaCodeLanguage) {
  try {
    window.localStorage.removeItem(draftKey(slug, problemId, language));
  } catch {
    // ignore
  }
}

function formatTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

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
  const [submissions, setSubmissions] = useState<ArenaCodeSubmissionView[]>([]);
  const [submission, setSubmission] = useState<ArenaCodeSubmissionView | null>(null);
  const [pollingSubmission, setPollingSubmission] = useState(false);
  const [pollExpired, setPollExpired] = useState(false);
  const [runs, setRuns] = useState<ArenaCodeRunView[]>([]);
  const [latestRun, setLatestRun] = useState<ArenaCodeRunView | null>(null);
  const [runBusy, setRunBusy] = useState(false);
  const [runError, setRunError] = useState("");
  const [activeTab, setActiveTab] = useState<ConsoleTab>("result");
  const [mobilePane, setMobilePane] = useState<MobilePane>("problem");
  const [selectedSample, setSelectedSample] = useState(0);
  const [customInput, setCustomInput] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [splitPercent, setSplitPercent] = useState(44);
  const [draftRestored, setDraftRestored] = useState(false);
  const [judgeStatus, setJudgeStatus] = useState<JudgeStatus | null>(null);
  const [lastAction, setLastAction] = useState<"run" | "submit" | null>(null);
  const notifiedRef = useRef<string | null>(null);
  const containerRef = useRef<HTMLElement>(null);
  const draggingRef = useRef(false);

  // Initialize from starter code or a saved draft for this problem.
  useEffect(() => {
    if (!problem) return;
    setLanguage("cpp");
    const saved = readDraft(slug, problem.id, "cpp");
    const starter = problem.starterCode.cpp ?? "";
    setSourceCode(saved ?? starter);
    setDraftRestored(Boolean(saved && saved !== starter));
    setSubmission(null);
    setLatestRun(null);
    setRuns([]);
    setSubmissions([]);
    setError("");
    setRunError("");
    setPollExpired(false);
    setRunBusy(false);
    setActiveTab("result");
    setMobilePane("problem");
    setSelectedSample(0);
    setCustomInput("");
    setLastAction(null);
    notifiedRef.current = null;
  }, [problem, slug]);

  // Autosave drafts.
  useEffect(() => {
    if (!problem) return;
    writeDraft(slug, problem.id, language, sourceCode);
  }, [language, problem, slug, sourceCode]);

  const fetchRuns = useCallback(async () => {
    if (!problem || !joined) return null;
    try {
      const response = await fetch(`/api/arena/contests/${encodeURIComponent(slug)}/code-run`, {
        cache: "no-store",
      });
      if (!response.ok) return null;
      const payload = (await response.json()) as { ok?: boolean; runs?: ArenaCodeRunView[] };
      if (!payload.ok || !Array.isArray(payload.runs)) return null;
      setRuns(payload.runs);
      const latest = payload.runs[0] ?? null;
      setLatestRun(latest);
      return latest;
    } catch {
      return null;
    }
  }, [joined, problem, slug]);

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
      setSubmissions(payload.submissions);
      const latest = payload.submissions.find((item) => item.problemId === problem.id) ?? null;
      if (latest) setSubmission(latest);
      return latest;
    } catch {
      return null;
    }
  }, [joined, problem, slug]);

  const fetchJudgeStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/arena/judge-status", { cache: "no-store" });
      if (!response.ok) return;
      const payload = (await response.json()) as { ok?: boolean } & JudgeStatus;
      if (payload.ok) setJudgeStatus(payload);
    } catch {
      // non-critical indicator
    }
  }, []);

  useEffect(() => {
    if (!problem || !joined) return;
    let cancelled = false;
    (async () => {
      const [latestSub, latestRun] = await Promise.all([
        fetchSubmissions(),
        fetchRuns(),
        fetchJudgeStatus(),
      ]);
      if (cancelled) return;
      if (latestSub && latestSub.status !== "completed") setPollingSubmission(true);
      if (latestRun && latestRun.status !== "completed") setRunBusy(true);
    })();
    const statusTimer = window.setInterval(() => void fetchJudgeStatus(), 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(statusTimer);
    };
  }, [fetchJudgeStatus, fetchRuns, fetchSubmissions, joined, problem]);

  // Poll active submission.
  useEffect(() => {
    if (!problem || !submission) return;
    if (submission.status === "completed") {
      if (submission.verdict === "accepted" && notifiedRef.current !== submission.id) {
        notifiedRef.current = submission.id;
        onSubmitted({ problemId: problem.id, verdict: "accepted" });
      }
      setPollingSubmission(false);
      return;
    }
    if (!pollingSubmission) return;
    const startedAt = Date.now();
    const interval = window.setInterval(async () => {
      if (Date.now() - startedAt > 90_000) {
        setPollingSubmission(false);
        setPollExpired(true);
        return;
      }
      const latest = await fetchSubmissions();
      if (latest && latest.status === "completed") {
        setPollingSubmission(false);
        setPollExpired(false);
        void fetchJudgeStatus();
      }
    }, 1500);
    return () => window.clearInterval(interval);
  }, [
    fetchJudgeStatus,
    fetchSubmissions,
    onSubmitted,
    pollingSubmission,
    problem,
    submission,
  ]);

  // Poll active run.
  useEffect(() => {
    if (!problem || !latestRun || latestRun.status === "completed" || !runBusy) return;
    const startedAt = Date.now();
    const interval = window.setInterval(async () => {
      if (Date.now() - startedAt > 90_000) {
        setRunBusy(false);
        setRunError("Still waiting for a judge worker. Your run is safely queued.");
        return;
      }
      const latest = await fetchRuns();
      if (latest && latest.status === "completed") {
        setRunBusy(false);
        void fetchJudgeStatus();
      }
    }, 1500);
    return () => window.clearInterval(interval);
  }, [fetchJudgeStatus, fetchRuns, latestRun, problem, runBusy]);

  // Resizable divider drag.
  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const next = ((event.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.min(65, Math.max(30, next)));
    };
    const up = () => {
      draggingRef.current = false;
      document.body.style.cursor = "";
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  if (!problem) {
    return (
      <section className="panel flex min-h-[300px] flex-col items-center justify-center p-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-panel-2 text-signal">
          <Code2 className="h-4 w-4" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-base font-semibold tracking-tight">Arena Studio</h2>
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted">
          Pick a code problem while the round is live and you have joined. The workspace opens
          here with the statement, editor, sandboxed runs, and submission history.
        </p>
      </section>
    );
  }

  if (!joined) {
    return (
      <section className="panel p-5" aria-labelledby="arena-code-runner-heading">
        <p className="eyebrow">Arena Studio</p>
        <h2 id="arena-code-runner-heading" className="mt-1.5 text-base font-semibold">
          {problem.title}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Join this contest to open the editor, run samples, and submit code. Problem details and
          sample tests are visible while browsing.
        </p>
      </section>
    );
  }

  if (!live) {
    return (
      <section className="panel p-5" aria-labelledby="arena-code-runner-heading">
        <p className="eyebrow">Arena Studio</p>
        <h2 id="arena-code-runner-heading" className="mt-1.5 text-base font-semibold">
          {problem.title}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Code submissions and runs open during the contest window and close when it ends. Hidden
          tests and solutions stay hidden.
        </p>
      </section>
    );
  }

  const submissionBusy = submission?.status === "queued" || submission?.status === "judging";
  const accepted = submission?.status === "completed" && submission.verdict === "accepted";
  const failedSubmission = submission?.status === "completed" && submission.verdict !== "accepted";
  const latestCompletedRun = latestRun?.status === "completed" ? latestRun : null;
  const runFailed = Boolean(
    latestCompletedRun && latestCompletedRun.verdict !== "ok" && latestCompletedRun.verdict !== null
  );
  const anyBusy = submitting || submissionBusy || runBusy;
  const displayError = error || runError;

  const changeLanguage = (next: ArenaCodeLanguage) => {
    setLanguage(next);
    const saved = readDraft(slug, problem.id, next);
    const starter = problem.starterCode[next] ?? "";
    setSourceCode(saved ?? starter);
    setDraftRestored(Boolean(saved && saved !== starter));
    setError("");
    setRunError("");
    setLatestRun(null);
    setPollExpired(false);
  };

  const resetStarter = () => {
    clearDraft(slug, problem.id, language);
    setSourceCode(problem.starterCode[language] ?? "");
    setDraftRestored(false);
    setError("");
  };

  const submit = async () => {
    setError("");
    if (!sourceCode.trim()) {
      setError("Write some code before submitting.");
      return;
    }
    if (anyBusy) {
      setError("Wait for the current run or submission to finish first.");
      return;
    }
    setSubmitting(true);
    setPollExpired(false);
    setLastAction("submit");
    setActiveTab("result");
    setMobilePane("results");
    try {
      const response = await fetch(`/api/arena/contests/${encodeURIComponent(slug)}/code-submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problemId: problem.id, language, sourceCode }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        submission?: ArenaCodeSubmissionView;
      };
      if (!response.ok || !payload.ok || !payload.submission) {
        throw new Error(payload.error || "Could not queue your code submission.");
      }
      setSubmission(payload.submission);
      setSubmissions((prev) => [payload.submission as ArenaCodeSubmissionView, ...prev]);
      setPollingSubmission(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not queue your code submission.");
    } finally {
      setSubmitting(false);
    }
  };

  const runCode = async (mode: "sample" | "custom", sampleIndex?: number) => {
    setRunError("");
    if (!sourceCode.trim()) {
      setRunError("Write some code before running.");
      return;
    }
    if (anyBusy) {
      setRunError("Wait for the current run or submission to finish first.");
      return;
    }
    setRunBusy(true);
    setLastAction("run");
    setActiveTab("result");
    setMobilePane("results");
    if (mode === "sample" && typeof sampleIndex === "number") setSelectedSample(sampleIndex);
    try {
      const response = await fetch(`/api/arena/contests/${encodeURIComponent(slug)}/code-run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problemId: problem.id,
          language,
          sourceCode,
          mode,
          ...(mode === "sample" ? { sampleIndex: sampleIndex ?? selectedSample } : { customInput }),
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string; run?: ArenaCodeRunView };
      if (!response.ok || !payload.ok || !payload.run) {
        throw new Error(payload.error || "Could not queue the run.");
      }
      setLatestRun(payload.run);
      setRuns((prev) => [payload.run as ArenaCodeRunView, ...prev].slice(0, 10));
      if (payload.run.status === "completed") setRunBusy(false);
    } catch (runFailure) {
      setRunBusy(false);
      setRunError(runFailure instanceof Error ? runFailure.message : "Could not queue the run.");
    }
  };

  const resetResultView = () => {
    setSubmission(null);
    setLatestRun(null);
    setError("");
    setRunError("");
    setPollExpired(false);
    setRunBusy(false);
    setActiveTab("result");
  };


  return (
    <section
      ref={containerRef}
      aria-labelledby="arena-code-runner-heading"
      className={
        fullscreen
          ? "fixed inset-0 z-50 overflow-auto bg-[var(--bg)] p-2 sm:p-4"
          : "scroll-mt-24"
      }
    >
      <div className={fullscreen ? "panel mx-auto max-w-[1600px] overflow-hidden" : "panel overflow-hidden"}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <Code2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Arena Studio
            </p>
            <h2
              id="arena-code-runner-heading"
              className="mt-1 text-base font-semibold tracking-tight sm:text-lg"
            >
              {problem.title}
            </h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="chip border-signal/40 text-signal">+{problem.points} pts</span>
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
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                judgeStatus?.online
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                  : "border-line bg-panel-2 text-muted"
              }`}
              title={
                judgeStatus?.workersOnline
                  ? `${judgeStatus.workersOnline} always-on worker${judgeStatus.workersOnline === 1 ? "" : "s"} online${judgeStatus.lastHeartbeatAt ? ` · last heartbeat ${formatTime(judgeStatus.lastHeartbeatAt)}` : ""}`
                  : judgeStatus?.lastCompletedAt
                    ? `Last verdict ${formatTime(judgeStatus.lastCompletedAt)}`
                    : "Waiting for judge activity"
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  judgeStatus?.online ? "bg-emerald-400" : "bg-muted"
                }`}
                aria-hidden="true"
              />
              {judgeStatus?.online ? "Judge online" : "Judge scheduled"}
              {judgeStatus && judgeStatus.queued + judgeStatus.runsQueued > 0
                ? ` · ${judgeStatus.queued + judgeStatus.runsQueued} queued`
                : ""}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setFullscreen((value) => !value)}
              aria-label={fullscreen ? "Exit fullscreen workspace" : "Open fullscreen workspace"}
            >
              {fullscreen ? (
                <Minimize className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Expand className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {fullscreen ? "Exit focus" : "Focus mode"}
            </button>
          </div>
        </div>

        <div className="flex gap-1 border-b border-line px-3 py-2 lg:hidden" role="tablist" aria-label="Workspace panes">
          {(
            [
              ["problem", "Problem"],
              ["code", "Code"],
              ["results", "Results"],
            ] as Array<[MobilePane, string]>
          ).map(([pane, label]) => (
            <button
              key={pane}
              type="button"
              role="tab"
              aria-selected={mobilePane === pane}
              onClick={() => setMobilePane(pane)}
              className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                mobilePane === pane
                  ? "bg-panel-2 text-ink shadow-[inset_0_0_0_1px_var(--line)]"
                  : "text-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div
          className="lg:grid"
          style={{ gridTemplateColumns: `${splitPercent}% 10px minmax(0, 1fr)` }}
        >
          <div
            className={`${mobilePane === "problem" ? "block" : "hidden"} min-w-0 p-4 sm:p-5 lg:block`}
          >
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <p className="eyebrow">Problem statement</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{problem.statement}</p>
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
            </div>

            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow">Sample tests</p>
                <span className="text-[10px] text-muted">Hidden tests are never shown</span>
              </div>
              <div className="mt-2 space-y-2">
                {problem.samples.map((sample, index) => (
                  <div
                    key={`${problem.id}-sample-${index}`}
                    className={`rounded-xl border p-3 ${
                      selectedSample === index ? "border-signal/40 bg-signal/5" : "border-line bg-panel"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="mono text-[10px] uppercase tracking-wider text-muted">
                        Sample {index + 1}
                      </p>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={anyBusy}
                        onClick={() => {
                          setSelectedSample(index);
                          void runCode("sample", index);
                        }}
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        Run sample {index + 1}
                      </button>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div>
                        <p className="mono text-[10px] text-muted">Input {index + 1}</p>
                        <pre className="mono mt-1 max-h-28 overflow-auto rounded-lg border border-line bg-panel-2 p-2.5 text-[11px]">
                          {sample.input}
                        </pre>
                      </div>
                      <div>
                        <p className="mono text-[10px] text-muted">Output {index + 1}</p>
                        <pre className="mono mt-1 max-h-28 overflow-auto rounded-lg border border-line bg-panel-2 p-2.5 text-[11px]">
                          {sample.output}
                        </pre>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize problem and editor panes"
            aria-valuenow={Math.round(splitPercent)}
            aria-valuemin={30}
            aria-valuemax={65}
            tabIndex={0}
            onPointerDown={(event) => {
              draggingRef.current = true;
              document.body.style.cursor = "col-resize";
              event.preventDefault();
            }}
            onDoubleClick={() => setSplitPercent(44)}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                setSplitPercent((value) => Math.max(30, value - 4));
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                setSplitPercent((value) => Math.min(65, value + 4));
              }
            }}
            className="hidden cursor-col-resize items-center justify-center border-x border-line bg-panel-2/50 focus:outline-none focus-visible:bg-signal/15 lg:flex"
          >
            <span className="h-10 w-0.5 rounded-full bg-line" aria-hidden="true" />
          </div>

          <div
            className={`${mobilePane === "problem" ? "hidden lg:block" : "block"} min-w-0 p-4 sm:p-5`}
          >
            <div className={`${mobilePane === "results" ? "hidden lg:block" : "block"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-w-[130px]">
                  <span className="sr-only">Language</span>
                  <select
                    aria-label="Language"
                    className="field h-9 text-xs"
                    value={language}
                    onChange={(event) => changeLanguage(event.target.value as ArenaCodeLanguage)}
                    disabled={anyBusy}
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
                  className="btn btn-outline btn-sm"
                  disabled={anyBusy || !live}
                  onClick={() => void runCode("sample")}
                >
                  {runBusy ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Run sample {selectedSample + 1}
                </button>
                <button
                  type="button"
                  className="btn btn-signal btn-sm"
                  onClick={() => void submit()}
                  disabled={anyBusy || !live}
                >
                  {submitting || submissionBusy ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Submit solution
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={anyBusy}
                  onClick={resetStarter}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
                <span className="ml-auto flex flex-wrap items-center gap-2 text-[10px] text-muted">
                  {draftRestored ? (
                    <span className="text-signal">Draft restored</span>
                  ) : (
                    <span>Draft autosaved locally</span>
                  )}
                  <span className="mono hidden xl:inline">⌘/Ctrl+Enter submit</span>
                </span>
              </div>

              <div className="mt-3">
                <ArenaCodeEditor
                  value={sourceCode}
                  language={language}
                  onChange={setSourceCode}
                  onSubmit={() => void submit()}
                  onRun={() => void runCode("sample")}
                  readOnly={anyBusy}
                />
                <div className="mono mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
                  <span>{sourceCode.length} / 65536 characters · stdin/stdout</span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3 w-3 text-signal" aria-hidden="true" />
                    Network-isolated Docker sandbox
                  </span>
                </div>
              </div>
            </div>

            <div
              className={`${mobilePane === "code" ? "hidden lg:block" : "block"} mt-4 border-t border-line pt-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1" role="tablist" aria-label="Result console">
                  {(
                    [
                      ["result", "Result"],
                      ["tests", "Tests"],
                      ["submissions", "Submissions"],
                    ] as Array<[ConsoleTab, string]>
                  ).map(([tab, label]) => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === tab}
                      onClick={() => setActiveTab(tab)}
                      className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                        activeTab === tab
                          ? "bg-signal/10 text-signal shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--signal)_35%,transparent)]"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    void fetchRuns();
                    void fetchSubmissions();
                    void fetchJudgeStatus();
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh
                </button>
              </div>

              <div className="mt-3">
                {displayError && (
                  <p role="alert" className="mb-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-hot">
                    {displayError}
                  </p>
                )}

                {activeTab === "result" && (
                  <div className="space-y-3">
                    {lastAction === "run" && latestRun && (
                      <div
                        role="status"
                        className={`rounded-xl border p-4 ${
                          latestRun.status !== "completed"
                            ? "border-signal/35 bg-signal/5"
                            : VERDICT_STYLES[latestRun.verdict ?? "wrong_answer"] ?? "border-line"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {latestRun.status !== "completed" ? (
                            <LoaderCircle className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-signal" aria-hidden="true" />
                          ) : runFailed ? (
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold">
                              {latestRun.status === "queued"
                                ? "Run queued for the sandbox."
                                : latestRun.status === "judging"
                                  ? "Running in an isolated sandbox…"
                                  : latestRun.mode === "custom" && latestRun.verdict === "ok"
                                    ? "Run finished"
                                    : latestRun.verdict
                                      ? ARENA_RUN_VERDICT_LABELS[latestRun.verdict]
                                      : "Run completed"}
                            </p>
                            <p className="mono mt-1 text-[10px] uppercase tracking-wider opacity-80">
                              {latestRun.mode === "sample"
                                ? `sample ${latestRun.sampleIndex !== null ? latestRun.sampleIndex + 1 : 1}`
                                : "custom input"}{" "}
                              · {ARENA_CODE_LANGUAGE_LABELS[latestRun.language]} ·{" "}
                              {latestRun.runtimeMs ?? 0} ms wall
                            </p>
                            {latestRun.message && (
                              <p className="mt-2 text-xs leading-relaxed">{latestRun.message}</p>
                            )}
                            {latestRun.output !== null && latestRun.output !== undefined && (
                              <div className="mt-2">
                                <p className="eyebrow">Your output</p>
                                <pre className="mono mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line/60 bg-panel/80 p-2.5 text-[11px] leading-relaxed">
                                  {latestRun.output.length > 0 ? latestRun.output : "(no output)"}
                                </pre>
                              </div>
                            )}
                            {latestRun.status === "completed" &&
                              latestRun.mode === "sample" &&
                              latestRun.verdict === "wrong_answer" && (
                                <p className="mt-2 text-[11px] opacity-80">
                                  The sample output did not match — compare with the sample output
                                  in the Problem tab. Expected values are never revealed for hidden tests.
                                </p>
                              )}
                          </div>
                        </div>
                      </div>
                    )}

                    {(lastAction !== "run" || !latestRun) && submission && (
                      <>
                        {submissionBusy && (
                          <div role="status" className="rounded-xl border border-signal/35 bg-signal/5 p-4">
                            <div className="flex items-start gap-2">
                              <LoaderCircle className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-signal" aria-hidden="true" />
                              <div>
                                <p className="text-sm font-semibold">
                                  {submission.status === "queued"
                                    ? "Queued for the judge."
                                    : "Judging in an isolated sandbox…"}
                                </p>
                                <p className="mt-1 text-xs leading-relaxed text-muted">
                                  Your submission is saved. If no judge worker is online right now,
                                  it will be picked up when one becomes available.
                                </p>
                              </div>
                            </div>
                          </div>
                        )}
                        {accepted && (
                          <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                            <p className="flex items-center gap-2 text-sm font-semibold">
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                              Accepted!
                            </p>
                            <p className="mt-1.5 text-xs leading-relaxed text-muted">
                              All {submission.totalTests} tests passed in {submission.runtimeMs ?? 0} ms wall time.
                              {submission.agentHandle
                                ? ` Submitted via @${submission.agentHandle} (Agent Bridge).`
                                : " Your score will update on the leaderboard."}
                            </p>
                          </div>
                        )}
                        {failedSubmission && (
                          <div
                            role="status"
                            className={`rounded-xl border p-4 ${
                              VERDICT_STYLES[submission.verdict ?? "wrong_answer"] ?? ""
                            }`}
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
                                <button type="button" className="btn btn-outline btn-sm mt-3" onClick={resetResultView}>
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  Edit &amp; try again
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {solved && !submission && (
                      <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                        <p className="flex items-center gap-2 text-sm font-semibold">
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                          Accepted in this contest · +{problem.points} points
                        </p>
                        <p className="mt-1.5 text-xs leading-relaxed text-muted">
                          Only your first accepted submission counts for score and penalty time. Use
                          Run sample to experiment without affecting your standing.
                        </p>
                      </div>
                    )}

                    {!latestRun && !submission && !solved && (
                      <div className="flex min-h-[120px] flex-col items-center justify-center rounded-xl border border-dashed border-line p-4 text-center">
                        <Terminal className="h-5 w-5 text-muted" aria-hidden="true" />
                        <p className="mt-2 text-xs text-muted">
                          Run a sample or submit your solution. Verdicts and output will appear here.
                        </p>
                      </div>
                    )}

                    {pollExpired && submissionBusy && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel-2 px-3.5 py-2.5 text-xs text-muted">
                        <span>Still waiting for a judge worker. Your submission is safely queued.</span>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setPollExpired(false);
                            setPollingSubmission(true);
                            void fetchSubmissions();
                          }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Refresh verdict
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "tests" && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="eyebrow">Public samples</p>
                        <span className="text-[10px] text-muted">
                          Runs are sandboxed and never affect scoring
                        </span>
                      </div>
                      <div className="mt-2 space-y-2">
                        {problem.samples.map((sample, index) => (
                          <div key={`tests-sample-${index}`} className="rounded-lg border border-line bg-panel p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="mono text-[10px] uppercase tracking-wider text-muted">
                                Sample {index + 1}
                              </p>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={anyBusy}
                                onClick={() => {
                                  setSelectedSample(index);
                                  void runCode("sample", index);
                                }}
                              >
                                <Play className="h-3 w-3" aria-hidden="true" />
                                Run sample {index + 1}
                              </button>
                            </div>
                            <div className="mono mt-2 grid gap-2 text-[10px] sm:grid-cols-2">
                              <div>
                                <span className="text-muted">stdin</span>
                                <pre className="mt-1 overflow-x-auto rounded border border-line bg-panel-2 p-2">{sample.input}</pre>
                              </div>
                              <div>
                                <span className="text-muted">expected stdout</span>
                                <pre className="mt-1 overflow-x-auto rounded border border-line bg-panel-2 p-2">{sample.output}</pre>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                      <label htmlFor="arena-custom-input" className="eyebrow">
                        Custom input
                      </label>
                      <textarea
                        id="arena-custom-input"
                        aria-label="Custom input"
                        value={customInput}
                        onChange={(event) => setCustomInput(event.target.value)}
                        rows={4}
                        maxLength={10_000}
                        spellCheck={false}
                        placeholder="Type any stdin for your program…"
                        className="field mono mt-1.5 min-h-[96px] resize-y text-[11px]"
                        disabled={anyBusy}
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={anyBusy}
                          onClick={() => void runCode("custom")}
                        >
                          {runBusy ? (
                            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Run custom input
                        </button>
                        <span className="text-[10px] text-muted">
                          One run at a time · {customInput.length}/10000 chars
                        </span>
                      </div>
                    </div>

                    {runs.length > 0 && (
                      <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                        <p className="eyebrow">Recent runs</p>
                        <ul className="mt-2 divide-y divide-line">
                          {runs.map((item) => (
                            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px]">
                              <span className="mono text-muted">
                                {item.mode === "custom"
                                  ? "custom"
                                  : `sample ${item.sampleIndex !== null ? item.sampleIndex + 1 : 1}`}{" "}
                                · {ARENA_CODE_LANGUAGE_LABELS[item.language]} · {formatTime(item.createdAt)}
                              </span>
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${VERDICT_STYLES[item.verdict ?? "wrong_answer"] ?? "border-line"}`}>
                                {item.status !== "completed"
                                  ? item.status
                                  : item.mode === "custom" && item.verdict === "ok"
                                    ? "Finished"
                                    : item.verdict
                                      ? ARENA_RUN_VERDICT_LABELS[item.verdict]
                                      : "Completed"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "submissions" && (
                  <div className="rounded-xl border border-line bg-panel-2 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="eyebrow">Submission history</p>
                      <span className="text-[10px] text-muted">{submissions.length} recent</span>
                    </div>
                    {submissions.length === 0 ? (
                      <p className="mt-3 text-xs text-muted">
                        No judged submissions yet. Submit your solution to start a history.
                      </p>
                    ) : (
                      <ul className="mt-2 divide-y divide-line">
                        {submissions.map((item) => (
                          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[11px]">
                            <button
                              type="button"
                              className="min-w-0 text-left"
                              onClick={() => {
                                setSubmission(item);
                                setLastAction("submit");
                                setActiveTab("result");
                              }}
                            >
                              <span className="font-semibold text-ink">
                                {item.problemId === problem.id ? problem.title : item.problemId}
                              </span>
                              <span className="mono ml-2 text-[10px] text-muted">
                                {ARENA_CODE_LANGUAGE_LABELS[item.language]} · {formatTime(item.createdAt)}
                                {item.passedTests !== undefined
                                  ? ` · ${item.passedTests}/${item.totalTests}`
                                  : ""}
                              </span>
                              {item.agentHandle && (
                                <span className="chip ml-1.5">via @{item.agentHandle}</span>
                              )}
                            </button>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                item.status !== "completed"
                                  ? "border-signal/35 bg-signal/10 text-signal"
                                  : VERDICT_STYLES[item.verdict ?? "wrong_answer"] ?? "border-line"
                              }`}
                            >
                              {item.status !== "completed"
                                ? item.status
                                : item.verdict
                                  ? ARENA_CODE_VERDICT_LABELS[item.verdict]
                                  : "Completed"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
