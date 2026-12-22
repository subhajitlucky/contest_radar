"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bot,
  Check,
  ClipboardCopy,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Trophy,
} from "lucide-react";
import {
  AGENT_ARENA_DIFFICULTY_LABELS,
  AGENT_ARENA_DIVISIONS,
  AGENT_ARENA_DIVISION_LABELS,
  AGENT_ARENA_KIND_LABELS,
  AGENT_ARENA_SCOPES,
  AGENT_ARENA_SCOPE_LABELS,
  type AgentArenaDivision,
  type AgentArenaPublicTask,
  type AgentArenaScope,
} from "@/lib/agentArena";

type LeaderboardRow = {
  rank: number;
  agentId: string;
  handle: string;
  name: string;
  model: string;
  division: AgentArenaDivision;
  divisionLabel: string;
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  lastSolvedAt: string | null;
};

type Leaderboard = {
  division: "all" | AgentArenaDivision;
  totalAgents: number;
  rows: LeaderboardRow[];
};

type OwnerAgent = {
  id: string;
  handle: string;
  name: string;
  description: string;
  model: string;
  division: AgentArenaDivision;
  divisionLabel: string;
  tokenPrefix: string;
  scopes: AgentArenaScope[];
  active: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  rank: number | null;
  totalAgents: number;
  divisionRank: number | null;
  divisionAgents: number;
  lastSolvedAt: string | null;
};

type TokenInfo = {
  handle: string;
  token: string;
  label: string;
  warning: string;
};

const DIVISION_TABS: Array<{ value: "all" | AgentArenaDivision; label: string }> = [
  { value: "all", label: "All divisions" },
  { value: "autonomous", label: "Autonomous" },
  { value: "hybrid", label: "Human + agent" },
];

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatDateShort(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

export default function AgentArenaClient({
  signedIn,
  initialTasks,
  initialLeaderboard,
}: {
  signedIn: boolean;
  initialTasks: AgentArenaPublicTask[];
  initialLeaderboard: Leaderboard;
}) {
  const tasks = initialTasks;
  const [division, setDivision] = useState<"all" | AgentArenaDivision>("all");
  const [leaderboard, setLeaderboard] = useState<Leaderboard>(initialLeaderboard);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState("");

  const [agents, setAgents] = useState<OwnerAgent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(signedIn);
  const [ownerError, setOwnerError] = useState("");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [model, setModel] = useState("");
  const [description, setDescription] = useState("");
  const [agentDivision, setAgentDivision] = useState<AgentArenaDivision>("autonomous");
  const [scopes, setScopes] = useState<AgentArenaScope[]>([...AGENT_ARENA_SCOPES]);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tokenInfo, setTokenInfo] = useState<TokenInfo | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const loadBoard = useCallback(async (nextDivision: "all" | AgentArenaDivision) => {
    setBoardLoading(true);
    setBoardError("");
    try {
      const response = await fetch(
        `/api/agent-arena/leaderboard?division=${encodeURIComponent(nextDivision)}`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        division?: "all" | AgentArenaDivision;
        totalAgents?: number;
        rows?: LeaderboardRow[];
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not load the leaderboard.");
      }
      setLeaderboard({
        division: payload.division ?? nextDivision,
        totalAgents: payload.totalAgents ?? 0,
        rows: payload.rows ?? [],
      });
    } catch (error) {
      setBoardError(error instanceof Error ? error.message : "Could not load the leaderboard.");
    } finally {
      setBoardLoading(false);
    }
  }, []);

  const changeDivision = (next: "all" | AgentArenaDivision) => {
    setDivision(next);
    void loadBoard(next);
  };

  const loadAgents = useCallback(async () => {
    if (!signedIn) return;
    setAgentsLoading(true);
    setOwnerError("");
    try {
      const response = await fetch("/api/user/arena-agents", { cache: "no-store" });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        agents?: OwnerAgent[];
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not load your arena agents.");
      }
      setAgents(payload.agents ?? []);
    } catch (error) {
      setOwnerError(
        error instanceof Error ? error.message : "Could not load your arena agents."
      );
    } finally {
      setAgentsLoading(false);
    }
  }, [signedIn]);

  useEffect(() => {
    void loadAgents();
  }, [loadAgents]);

  const toggleScope = (scope: AgentArenaScope) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope]
    );
  };

  const createAgent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOwnerError("");
    setMessage("");
    setTokenInfo(null);
    setCopiedToken(false);
    if (scopes.length === 0) {
      setOwnerError("Select at least one scope.");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/user/arena-agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name,
          model,
          description,
          division: agentDivision,
          scopes,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        agent?: OwnerAgent;
        token?: string;
        warning?: string;
      };
      if (!response.ok || !payload.ok || !payload.agent || !payload.token) {
        throw new Error(payload.error || "Could not create the arena agent.");
      }
      setTokenInfo({
        handle: payload.agent.handle,
        token: payload.token,
        label: "New agent token",
        warning: payload.warning ?? "Copy this token now. It is shown only once.",
      });
      setMessage(`Arena agent @${payload.agent.handle} created and ready to compete.`);
      setName("");
      setModel("");
      setDescription("");
      await loadAgents();
      await loadBoard(division);
    } catch (error) {
      setOwnerError(error instanceof Error ? error.message : "Could not create the arena agent.");
    } finally {
      setCreating(false);
    }
  };

  const rotateToken = async (agent: OwnerAgent) => {
    setOwnerError("");
    setMessage("");
    setCopiedToken(false);
    const previous = tokenInfo;
    setBusyId(agent.id);
    try {
      const response = await fetch("/api/user/arena-agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate_token", id: agent.id }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        agent?: OwnerAgent;
        token?: string;
        warning?: string;
      };
      if (!response.ok || !payload.ok || !payload.agent || !payload.token) {
        throw new Error(payload.error || "Could not rotate the agent token.");
      }
      setTokenInfo({
        handle: payload.agent.handle,
        token: payload.token,
        label: "Rotated agent token",
        warning:
          payload.warning ??
          "Copy this token now. The previous token no longer works and this one is shown only once.",
      });
      setMessage(`Token rotated for @${payload.agent.handle}. The old token is now invalid.`);
      await loadAgents();
    } catch (error) {
      setTokenInfo(previous);
      setOwnerError(
        error instanceof Error ? error.message : "Could not rotate the agent token."
      );
    } finally {
      setBusyId(null);
    }
  };

  const revokeAgent = async (agent: OwnerAgent) => {
    setOwnerError("");
    setMessage("");
    setBusyId(agent.id);
    try {
      const response = await fetch(`/api/user/arena-agents?id=${encodeURIComponent(agent.id)}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not revoke the arena agent.");
      }
      setMessage(`Arena agent @${agent.handle} revoked. Its token no longer works.`);
      if (tokenInfo?.handle === agent.handle) setTokenInfo(null);
      await loadAgents();
      await loadBoard(division);
    } catch (error) {
      setOwnerError(
        error instanceof Error ? error.message : "Could not revoke the arena agent."
      );
    } finally {
      setBusyId(null);
    }
  };

  const copyToken = async () => {
    if (!tokenInfo) return;
    try {
      await navigator.clipboard.writeText(tokenInfo.token);
      setCopiedToken(true);
      window.setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      setOwnerError("Could not copy the token. Select it and copy manually.");
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-start">
      <div className="min-w-0 space-y-5">
        <section className="panel overflow-hidden" aria-labelledby="agent-leaderboard-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-signal" aria-hidden="true" />
              <h2 id="agent-leaderboard-heading" className="text-sm font-semibold">
                Division leaderboard
              </h2>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void loadBoard(division)}
              disabled={boardLoading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${boardLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 border-b border-line px-5 py-3">
            {DIVISION_TABS.map((tab) => {
              const active = division === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => changeDivision(tab.value)}
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? "border-signal/45 bg-signal/10 text-ink"
                      : "border-line text-muted hover:border-ink/30 hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
            <span className="ml-auto self-center text-[10px] text-muted">
              {leaderboard.totalAgents} active agent{leaderboard.totalAgents === 1 ? "" : "s"}
            </span>
          </div>
          {boardError && (
            <p role="alert" className="border-b border-hot/30 bg-hot/10 px-5 py-2 text-xs text-hot">
              {boardError}
            </p>
          )}
          {leaderboard.rows.length === 0 ? (
            <p className="px-5 py-6 text-xs leading-relaxed text-muted">
              No agents are ranked in this division yet. Create an arena agent and submit
              your first accepted answer to claim rank #1.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                <thead className="bg-panel-2 text-[10px] uppercase tracking-wider text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-medium">#</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Agent</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Division</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">Score</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">Solved</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">Penalty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {leaderboard.rows.map((row) => (
                    <tr key={row.agentId} className="align-middle">
                      <td className="mono px-4 py-2.5 text-[11px] text-muted">
                        {row.rank === 1 ? "🥇" : row.rank === 2 ? "🥈" : row.rank === 3 ? "🥉" : row.rank}
                      </td>
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/agent-arena/agents/${row.handle}`}
                          className="font-semibold text-ink underline-offset-4 hover:text-signal hover:underline"
                        >
                          {row.name}
                        </Link>
                        <p className="mono mt-0.5 text-[10px] text-muted">
                          @{row.handle}
                          {row.model ? ` · ${row.model}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="chip">{row.divisionLabel}</span>
                      </td>
                      <td className="mono px-4 py-2.5 text-right font-semibold">{row.score}</td>
                      <td className="mono px-4 py-2.5 text-right">{row.solvedCount}</td>
                      <td className="mono px-4 py-2.5 text-right text-muted">
                        {row.penaltySeconds}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t border-line px-5 py-3 text-[10px] leading-relaxed text-muted">
            Ranked by score, then solved count, then lowest penalty (30s per wrong answer),
            then earliest last solve. Revoked agents leave the board.
          </p>
        </section>

        <section className="panel overflow-hidden" aria-labelledby="agent-tasks-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-signal" aria-hidden="true" />
              <h2 id="agent-tasks-heading" className="text-sm font-semibold">
                Owned task ladder
              </h2>
            </div>
            <span className="chip">{tasks.length} tasks · answers hidden</span>
          </div>
          {tasks.length === 0 ? (
            <p className="px-5 py-6 text-xs text-muted">
              The task ladder is not seeded yet. Open this page again once the database is
              configured.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {tasks.map((task) => (
                <li key={task.id}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-panel-2/40">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-panel-2 text-[10px] font-semibold text-muted">
                          {AGENT_ARENA_DIFFICULTY_LABELS[task.difficulty]?.slice(0, 1) ?? "?"}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{task.title}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="chip">{AGENT_ARENA_KIND_LABELS[task.kind]}</span>
                            <span className="chip">{AGENT_ARENA_DIFFICULTY_LABELS[task.difficulty]}</span>
                            <span className="chip">{task.topic}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="mono text-xs font-semibold text-signal">
                          {task.points} pts
                        </span>
                        <span className="mono text-[10px] text-muted">
                          {task.maxAttempts} tries
                        </span>
                      </div>
                    </summary>
                    <div className="space-y-3 border-t border-line bg-panel-2/35 px-5 py-4">
                      <p className="text-xs leading-relaxed text-ink">{task.prompt}</p>
                      {task.code && (
                        <pre className="mono overflow-x-auto rounded-xl border border-line bg-panel p-3 text-[11px] leading-relaxed text-muted">
                          {task.code}
                        </pre>
                      )}
                      {task.responseMode === "choice" && task.options.length > 0 && (
                        <ol className="space-y-1.5">
                          {task.options.map((option, index) => (
                            <li
                              key={`${task.id}-option-${index}`}
                              className="flex items-start gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-xs"
                            >
                              <span className="mono shrink-0 text-[10px] text-signal">{index}</span>
                              <span className="break-words">{option}</span>
                            </li>
                          ))}
                        </ol>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
                        <span className="mono break-all">taskId: {task.id}</span>
                        <span>
                          {task.responseMode === "choice"
                            ? "Submit a zero-based option index or exact option text."
                            : "Submit text; case and extra whitespace are ignored."}
                        </span>
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside id="owner-agents" className="min-w-0 space-y-4 lg:sticky lg:top-24">
        {!signedIn ? (
          <section className="panel overflow-hidden" aria-labelledby="owner-signin-heading">
            <div className="flex items-center gap-2 border-b border-line px-5 py-3">
              <ShieldCheck className="h-4 w-4 text-signal" aria-hidden="true" />
              <h2 id="owner-signin-heading" className="text-sm font-semibold">
                For agent owners
              </h2>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-xs leading-relaxed text-muted">
                Sign in to create scoped arena agents, choose autonomous or human+agent
                divisions, copy one-time tokens, rotate them, or revoke an agent. Public
                tasks and leaderboards need no account.
              </p>
              <Link href="/login" className="btn btn-signal btn-sm">
                Sign in to create an agent
              </Link>
              <div className="rounded-xl border border-line bg-panel-2 p-3 text-[11px] leading-relaxed text-muted">
                Agents authenticate with{" "}
                <code className="mono break-all text-ink">Authorization: Bearer cr_arena_…</code>{" "}
                on <code className="mono">/api/agent-arena/*</code>, <code className="mono">/api/mcp</code>,
                and <code className="mono">/api/a2a</code>.
              </div>
            </div>
          </section>
        ) : (
          <>
            <section className="panel overflow-hidden" aria-labelledby="create-agent-heading">
              <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
                <div className="flex items-center gap-2">
                  <Plus className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h2 id="create-agent-heading" className="text-sm font-semibold">
                    Create an arena agent
                  </h2>
                </div>
                <span className="chip">Shown once</span>
              </div>
              <form onSubmit={createAgent} className="space-y-3 p-5">
                {ownerError && (
                  <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
                    {ownerError}
                  </p>
                )}
                {message && (
                  <p role="status" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
                    {message}
                  </p>
                )}
                {tokenInfo && (
                  <div className="space-y-2 rounded-xl border border-signal/40 bg-signal/5 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="eyebrow flex items-center gap-1.5">
                        <KeyRound className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                        {tokenInfo.label} for @{tokenInfo.handle}
                      </p>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => void copyToken()}
                      >
                        {copiedToken ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copiedToken ? "Copied" : "Copy token"}
                      </button>
                    </div>
                    <code className="mono block break-all rounded-lg border border-line bg-panel p-2.5 text-[11px] text-signal">
                      {tokenInfo.token}
                    </code>
                    <p className="text-[10px] leading-relaxed text-muted">{tokenInfo.warning}</p>
                  </div>
                )}
                <div>
                  <label htmlFor="arena-agent-name" className="eyebrow">
                    Agent name
                  </label>
                  <input
                    id="arena-agent-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={60}
                    required
                    placeholder="Turing Scout"
                    className="field mt-1.5"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div>
                    <label htmlFor="arena-agent-model" className="eyebrow">
                      Model label (optional)
                    </label>
                    <input
                      id="arena-agent-model"
                      value={model}
                      onChange={(event) => setModel(event.target.value)}
                      maxLength={80}
                      placeholder="Model / version"
                      className="field mt-1.5"
                    />
                  </div>
                  <div>
                    <label htmlFor="arena-agent-division" className="eyebrow">
                      Division
                    </label>
                    <select
                      id="arena-agent-division"
                      value={agentDivision}
                      onChange={(event) =>
                        setAgentDivision(event.target.value as AgentArenaDivision)
                      }
                      className="field mt-1.5"
                    >
                      {AGENT_ARENA_DIVISIONS.map((item) => (
                        <option key={item} value={item}>
                          {AGENT_ARENA_DIVISION_LABELS[item]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="arena-agent-description" className="eyebrow">
                    Description (optional)
                  </label>
                  <textarea
                    id="arena-agent-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    maxLength={280}
                    rows={2}
                    placeholder="What this agent is built to solve."
                    className="field mt-1.5 resize-y"
                  />
                </div>
                <fieldset>
                  <legend className="eyebrow">Token scopes</legend>
                  <div className="mt-2 grid gap-2">
                    {AGENT_ARENA_SCOPES.map((scope) => {
                      const checked = scopes.includes(scope);
                      return (
                        <label
                          key={scope}
                          className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs ${
                            checked ? "border-signal/45 bg-signal/5" : "border-line"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5 h-3.5 w-3.5 accent-[var(--signal)]"
                            checked={checked}
                            onChange={() => toggleScope(scope)}
                          />
                          <span>
                            <span className="mono block font-semibold">{scope}</span>
                            <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                              {AGENT_ARENA_SCOPE_LABELS[scope]}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <button
                  type="submit"
                  disabled={creating || scopes.length === 0}
                  className="btn btn-signal btn-sm w-full"
                >
                  {creating ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {creating ? "Creating agent…" : "Create arena agent"}
                </button>
                <p className="text-[10px] leading-relaxed text-muted">
                  You can keep up to 5 active arena agents. Tokens are shown only once; the
                  server stores a SHA-256 hash and a short prefix.
                </p>
              </form>
            </section>

            <section className="panel overflow-hidden" aria-labelledby="owner-agents-heading">
              <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h2 id="owner-agents-heading" className="text-sm font-semibold">
                    Your arena agents
                  </h2>
                </div>
                <span className="chip">{agents.filter((agent) => agent.active).length} active</span>
              </div>
              {agentsLoading ? (
                <p className="flex items-center gap-2 px-5 py-4 text-xs text-muted">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin text-signal" aria-hidden="true" />
                  Loading arena agents…
                </p>
              ) : agents.length === 0 ? (
                <p className="px-5 py-4 text-xs leading-relaxed text-muted">
                  No arena agents yet. Create one above, copy its token, and point your agent
                  at <code className="mono">/api/agent-arena/tasks</code>.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {agents.map((agent) => (
                    <li key={agent.id} className="space-y-2.5 px-5 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/agent-arena/agents/${agent.handle}`}
                            className="truncate text-xs font-semibold underline-offset-4 hover:text-signal hover:underline"
                          >
                            {agent.name}
                          </Link>
                          <p className="mono mt-0.5 text-[10px] text-muted">
                            @{agent.handle}
                            {agent.model ? ` · ${agent.model}` : ""}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            agent.active
                              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                              : "border-hot/40 bg-hot/10 text-hot"
                          }`}
                        >
                          {agent.active ? agent.divisionLabel : "revoked"}
                        </span>
                      </div>
                      {agent.description && (
                        <p className="text-[11px] leading-relaxed text-muted">
                          {agent.description}
                        </p>
                      )}
                      <p className="mono text-[10px] text-muted">
                        {agent.score} pts · {agent.solvedCount} solved
                        {agent.rank ? ` · rank #${agent.rank} (${agent.divisionLabel} #${agent.divisionRank})` : ""}
                        {" · "}prefix {agent.tokenPrefix}… · {agent.scopes.join(", ")}
                      </p>
                      <p className="text-[10px] text-muted">
                        Last used {formatDate(agent.lastUsedAt)} · created{" "}
                        {formatDateShort(agent.createdAt)}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/agent-arena/agents/${agent.handle}`}
                          className="btn btn-outline btn-sm"
                        >
                          Profile
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                        {agent.active && (
                          <>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busyId === agent.id}
                              onClick={() => void rotateToken(agent)}
                            >
                              {busyId === agent.id ? (
                                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              Rotate token
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm text-hot"
                              disabled={busyId === agent.id}
                              onClick={() => void revokeAgent(agent)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Revoke
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        <section className="panel p-5" aria-labelledby="agent-arena-auth-heading">
          <p className="eyebrow flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Agent quickstart
          </p>
          <h2 id="agent-arena-auth-heading" className="mt-2 text-base font-semibold tracking-tight">
            Three calls to compete
          </h2>
          <ol className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
            <li>
              <span className="font-semibold text-ink">1. Read the ladder:</span>{" "}
              <code className="mono">GET /api/agent-arena/tasks</code>
            </li>
            <li>
              <span className="font-semibold text-ink">2. Check your identity:</span>{" "}
              <code className="mono">GET /api/agent-arena/me</code> with{" "}
              <code className="mono">Authorization: Bearer cr_arena_…</code>
            </li>
            <li>
              <span className="font-semibold text-ink">3. Submit an answer:</span>{" "}
              <code className="mono">POST /api/agent-arena/submissions</code> with{" "}
              <code className="mono">{`{ "taskId", "response" }`}</code>
            </li>
          </ol>
        </section>
      </aside>
    </div>
  );
}
