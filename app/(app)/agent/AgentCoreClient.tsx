"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Bot,
  Check,
  LoaderCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

type AgentProfile = {
  goals: string[];
  timeZone: string;
  dailyMinutes: number;
  weeklyCap: number;
  maxPerDay: number;
  upsolveMinutes: number;
  sleepGuard: boolean;
  sleepStart: number;
  sleepEnd: number;
  restDay: number | null;
  autoPlan: boolean;
};

type Memory = { id: string; kind: string; content: string; createdAt: string };

type PlanItem = {
  key: string;
  name: string;
  platform: string;
  startTime: string;
  endTime: string;
  localDateLabel: string;
  localStart: string;
  localEnd: string;
  score: number;
  reasons: string[];
  url: string;
};

type RunPlan = {
  selected?: PlanItem[];
  favoriteKeys?: string[];
  steps?: string[];
  memorySummary?: string[];
  skippedCount?: number;
  guardedCount?: number;
  clashesDodged?: number;
  recommendedPracticeSetId?: string | null;
  focusTag?: string | null;
};

type AgentRun = {
  id: string;
  kind: string;
  status: string;
  summary: string | null;
  plan: RunPlan;
  createdAt: string;
  decidedAt: string | null;
};

type AgentContext = {
  rating: number | null;
  linkedHandles: number;
  verifiedHandles: number;
  digestEnabled: boolean;
  upsolveTodo: number;
  focusTag: string | null;
  focusTags: string[];
};

const MEMORY_KINDS = ["note", "goal", "preference", "insight"] as const;

const DEFAULT_PROFILE: AgentProfile = {
  goals: [],
  timeZone: "Asia/Kolkata",
  dailyMinutes: 180,
  weeklyCap: 4,
  maxPerDay: 1,
  upsolveMinutes: 30,
  sleepGuard: true,
  sleepStart: 23,
  sleepEnd: 7,
  restDay: null,
  autoPlan: false,
};

function formatWhen(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

export default function AgentCoreClient() {
  const [profile, setProfile] = useState<AgentProfile>(DEFAULT_PROFILE);
  const [goalsInput, setGoalsInput] = useState("");
  const [memories, setMemories] = useState<Memory[]>([]);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [context, setContext] = useState<AgentContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [memoryKind, setMemoryKind] = useState<string>("note");
  const [memoryContent, setMemoryContent] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/agent/core", { cache: "no-store" });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        profile?: AgentProfile;
        memories?: Memory[];
        runs?: AgentRun[];
        context?: AgentContext;
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not load Agent Core.");
      if (payload.profile) setProfile(payload.profile);
      setGoalsInput((payload.profile?.goals ?? []).join(", "));
      setMemories(payload.memories ?? []);
      setRuns(payload.runs ?? []);
      setContext(payload.context ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load Agent Core.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const post = async (body: Record<string, unknown>, busyKey: string) => {
    setError("");
    setMessage("");
    setBusy(busyKey);
    try {
      const response = await fetch("/api/agent/core", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Agent request failed.");
      return payload;
    } finally {
      setBusy(null);
    }
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const payload = await post(
        {
          action: "save_profile",
          profile: {
            ...profile,
            goals: goalsInput
              .split(",")
              .map((goal) => goal.trim())
              .filter(Boolean),
          },
        },
        "save-profile"
      );
      const saved = (payload as { profile?: AgentProfile }).profile;
      if (saved) setProfile(saved);
      setMessage("Agent profile saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save profile.");
    }
  };

  const addMemory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (memoryContent.trim().length < 2) {
      setError("Memory content must be at least 2 characters.");
      return;
    }
    try {
      await post({ action: "add_memory", kind: memoryKind, content: memoryContent }, "add-memory");
      setMemoryContent("");
      setMessage("Memory saved.");
      await load();
    } catch (memoryError) {
      setError(memoryError instanceof Error ? memoryError.message : "Could not save memory.");
    }
  };

  const deleteMemory = async (id: string) => {
    try {
      await post({ action: "delete_memory", id }, `delete-memory-${id}`);
      await load();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete memory.");
    }
  };

  const generatePlan = async () => {
    try {
      await post({ action: "generate_plan" }, "generate");
      setMessage("New weekly plan proposed — review and approve below.");
      await load();
    } catch (planError) {
      setError(planError instanceof Error ? planError.message : "Could not generate plan.");
    }
  };

  const decide = async (runId: string, decision: "approve" | "reject") => {
    try {
      const payload = (await post({ action: "decide_run", runId, decision }, `decide-${runId}`)) as {
        favoritesAdded?: number;
      };
      setMessage(
        decision === "approve"
          ? `Plan approved — ${payload.favoritesAdded ?? 0} new favorite${payload.favoritesAdded === 1 ? "" : "s"} saved.`
          : "Plan rejected."
      );
      await load();
    } catch (decideError) {
      setError(decideError instanceof Error ? decideError.message : "Could not decide on plan.");
    }
  };

  if (loading) {
    return (
      <div className="panel flex items-center gap-3 p-5 text-sm text-muted">
        <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
        Loading Agent Core…
      </div>
    );
  }

  const proposedRun = runs.find((run) => run.status === "proposed") ?? runs[0] ?? null;

  return (
    <div className="space-y-5">
      {error && (
        <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
          {message}
        </p>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-4">
          <p className="eyebrow">Rating signal</p>
          <p className="mt-1 text-2xl font-semibold">{context?.rating ?? "—"}</p>
          <p className="mt-1 text-[11px] text-muted">
            {context?.linkedHandles ?? 0} linked · {context?.verifiedHandles ?? 0} verified handles
          </p>
        </div>
        <div className="panel p-4">
          <p className="eyebrow">Upsolve focus</p>
          <p className="mt-1 truncate text-2xl font-semibold">{context?.focusTag ?? "—"}</p>
          <p className="mt-1 text-[11px] text-muted">{context?.upsolveTodo ?? 0} open upsolve items</p>
        </div>
        <div className="panel p-4">
          <p className="eyebrow">Memories</p>
          <p className="mt-1 text-2xl font-semibold">{memories.length}</p>
          <p className="mt-1 text-[11px] text-muted">Persistent notes, goals, and preferences</p>
        </div>
        <div className="panel p-4">
          <p className="eyebrow">Runs</p>
          <p className="mt-1 text-2xl font-semibold">{runs.length}</p>
          <p className="mt-1 text-[11px] text-muted">Proposed, approved, or rejected plans</p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="space-y-5">
          <section className="panel overflow-hidden" aria-labelledby="agent-profile-heading">
            <div className="flex items-center gap-2 border-b border-line px-5 py-3">
              <Bot className="h-4 w-4 text-signal" aria-hidden="true" />
              <h2 id="agent-profile-heading" className="text-sm font-semibold">
                Agent profile &amp; planning guardrails
              </h2>
            </div>
            <form onSubmit={saveProfile} className="space-y-4 p-5">
              <label className="block">
                <span className="eyebrow">Goals for this season (comma separated)</span>
                <input
                  className="field mt-1.5"
                  value={goalsInput}
                  onChange={(event) => setGoalsInput(event.target.value)}
                  placeholder="Reach Expert, upsolve 2 problems per round, practice DP weekly"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="eyebrow">Daily minutes</span>
                  <input
                    type="number"
                    className="field mt-1.5"
                    min={30}
                    max={720}
                    value={profile.dailyMinutes}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, dailyMinutes: Number(event.target.value) }))
                    }
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Rounds per week</span>
                  <input
                    type="number"
                    className="field mt-1.5"
                    min={1}
                    max={14}
                    value={profile.weeklyCap}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, weeklyCap: Number(event.target.value) }))
                    }
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Max rounds per day</span>
                  <input
                    type="number"
                    className="field mt-1.5"
                    min={1}
                    max={4}
                    value={profile.maxPerDay}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, maxPerDay: Number(event.target.value) }))
                    }
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Upsolve buffer (minutes)</span>
                  <input
                    type="number"
                    className="field mt-1.5"
                    min={0}
                    max={120}
                    value={profile.upsolveMinutes}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, upsolveMinutes: Number(event.target.value) }))
                    }
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Sleep window start</span>
                  <input
                    type="number"
                    className="field mt-1.5"
                    min={0}
                    max={23}
                    value={profile.sleepStart}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, sleepStart: Number(event.target.value) }))
                    }
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Sleep window end</span>
                  <input
                    type="number"
                    className="field mt-1.5"
                    min={0}
                    max={23}
                    value={profile.sleepEnd}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, sleepEnd: Number(event.target.value) }))
                    }
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Rest day (ISO weekday)</span>
                  <select
                    className="field mt-1.5"
                    value={profile.restDay === null ? "" : String(profile.restDay)}
                    onChange={(event) =>
                      setProfile((prev) => ({
                        ...prev,
                        restDay: event.target.value === "" ? null : Number(event.target.value),
                      }))
                    }
                  >
                    <option value="">No protected rest day</option>
                    {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map(
                      (label, index) => (
                        <option key={label} value={String(index + 1)}>
                          {label}
                        </option>
                      )
                    )}
                  </select>
                </label>
                <label className="block">
                  <span className="eyebrow">Time zone</span>
                  <input
                    className="field mt-1.5"
                    value={profile.timeZone}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, timeZone: event.target.value }))
                    }
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={profile.sleepGuard}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, sleepGuard: event.target.checked }))
                    }
                  />
                  Sleep guard enabled
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={profile.autoPlan}
                    onChange={(event) =>
                      setProfile((prev) => ({ ...prev, autoPlan: event.target.checked }))
                    }
                  />
                  Proactive planning note flag
                </label>
              </div>
              <button type="submit" className="btn btn-signal btn-sm" disabled={busy === "save-profile"}>
                {busy === "save-profile" && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Save profile
              </button>
            </form>
          </section>

          <section className="panel overflow-hidden" aria-labelledby="agent-memory-heading">
            <div className="flex items-center gap-2 border-b border-line px-5 py-3">
              <Sparkles className="h-4 w-4 text-signal" aria-hidden="true" />
              <h2 id="agent-memory-heading" className="text-sm font-semibold">
                Persistent memory
              </h2>
            </div>
            <div className="space-y-4 p-5">
              <form onSubmit={addMemory} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="w-full sm:w-36">
                  <span className="eyebrow">Kind</span>
                  <select
                    className="field mt-1.5"
                    value={memoryKind}
                    onChange={(event) => setMemoryKind(event.target.value)}
                  >
                    {MEMORY_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {kind}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0 flex-1">
                  <span className="eyebrow">Remember</span>
                  <input
                    className="field mt-1.5"
                    value={memoryContent}
                    onChange={(event) => setMemoryContent(event.target.value)}
                    placeholder="I struggle with tree DP; prefer Sunday evening practice"
                    maxLength={300}
                  />
                </label>
                <button type="submit" className="btn btn-outline btn-sm shrink-0" disabled={busy === "add-memory"}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add
                </button>
              </form>
              {memories.length === 0 ? (
                <p className="text-xs text-muted">
                  No agent memories yet. Add a goal, preference, or observation so plans carry context forward.
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {memories.map((memory) => (
                    <li key={memory.id} className="flex items-start justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <span className="chip">{memory.kind}</span>
                        <p className="mt-1.5 text-sm leading-relaxed">{memory.content}</p>
                        <p className="mono mt-1 text-[10px] text-muted">{formatWhen(memory.createdAt)}</p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm shrink-0 text-hot"
                        onClick={() => void deleteMemory(memory.id)}
                        aria-label="Delete memory"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="panel overflow-hidden" aria-labelledby="agent-plan-heading">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
              <h2 id="agent-plan-heading" className="text-sm font-semibold">
                Proactive weekly plan
              </h2>
              <button
                type="button"
                className="btn btn-signal btn-sm"
                onClick={() => void generatePlan()}
                disabled={busy === "generate"}
              >
                {busy === "generate" ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Generate 7-day plan
              </button>
            </div>
            <div className="space-y-4 p-5">
              {!proposedRun ? (
                <p className="text-xs leading-relaxed text-muted">
                  No plan generated yet. The agent scores upcoming rounds against your guardrails, then proposes a
                  clash-free shortlist for your approval — it never changes your favorites without consent.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`chip ${
                        proposedRun.status === "proposed"
                          ? "border-signal/40 text-signal"
                          : proposedRun.status === "approved"
                            ? "border-emerald-500/35 text-emerald-400"
                            : ""
                      }`}
                    >
                      {proposedRun.status}
                    </span>
                    <span className="mono text-[10px] text-muted">
                      {formatWhen(proposedRun.createdAt)}
                    </span>
                  </div>
                  {proposedRun.summary && (
                    <p className="text-sm leading-relaxed">{proposedRun.summary}</p>
                  )}
                  {proposedRun.status === "proposed" && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-signal btn-sm"
                        onClick={() => void decide(proposedRun.id, "approve")}
                        disabled={busy === `decide-${proposedRun.id}`}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve &amp; save favorites
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => void decide(proposedRun.id, "reject")}
                        disabled={busy === `decide-${proposedRun.id}`}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Reject
                      </button>
                    </div>
                  )}
                  {(proposedRun.plan.selected ?? []).length > 0 && (
                    <ul className="divide-y divide-line rounded-xl border border-line">
                      {(proposedRun.plan.selected ?? []).map((item) => (
                        <li key={item.key} className="px-4 py-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm font-semibold hover:text-signal"
                              >
                                {item.name}
                              </a>
                              <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                                {item.platform} · {item.localDateLabel} · {item.localStart}–{item.localEnd}
                              </p>
                            </div>
                            <span className="chip shrink-0">score {item.score}</span>
                          </div>
                          {item.reasons.length > 0 && (
                            <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                              {item.reasons.join(" · ")}
                            </p>
                          )}
                          <p className="mono mt-1 text-[10px] text-muted">{formatTime(item.startTime)}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {(proposedRun.plan.steps ?? []).length > 0 && (
                    <div>
                      <p className="eyebrow">Next steps</p>
                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
                        {(proposedRun.plan.steps ?? []).map((step) => (
                          <li key={step} className="flex gap-2">
                            <span className="text-signal">→</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(proposedRun.plan.memorySummary ?? []).length > 0 && (
                    <div>
                      <p className="eyebrow">Guardrail context used</p>
                      <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-muted">
                        {(proposedRun.plan.memorySummary ?? []).map((line) => (
                          <li key={line}>· {line}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 text-[11px] text-muted">
                    <span>{proposedRun.plan.skippedCount ?? 0} skipped</span>
                    <span>·</span>
                    <span>{proposedRun.plan.guardedCount ?? 0} guarded</span>
                    <span>·</span>
                    <span>{proposedRun.plan.clashesDodged ?? 0} clashes dodged</span>
                  </div>
                  {proposedRun.plan.recommendedPracticeSetId && (
                    <Link
                      href="/curriculum"
                      className="inline-flex text-xs font-semibold text-signal underline-offset-4 hover:underline"
                    >
                      Practice set: {proposedRun.plan.recommendedPracticeSetId} → Daily curriculum
                    </Link>
                  )}
                </div>
              )}
            </div>
          </section>

          {runs.length > 0 && (
            <section className="panel overflow-hidden" aria-labelledby="agent-runs-heading">
              <div className="border-b border-line px-5 py-3">
                <h2 id="agent-runs-heading" className="text-sm font-semibold">
                  Recent runs
                </h2>
              </div>
              <ul className="divide-y divide-line">
                {runs.map((run) => (
                  <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium">{run.summary ?? run.kind}</p>
                      <p className="mono text-[10px] text-muted">{formatWhen(run.createdAt)}</p>
                    </div>
                    <span className="chip shrink-0">{run.status}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
