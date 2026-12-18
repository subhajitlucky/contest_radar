"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";

type UpsolveStatus = "todo" | "doing" | "done";

type UpsolveItem = {
  id: string;
  platform: string;
  contestId: string;
  problemKey: string;
  problemName: string;
  url: string | null;
  tags: string[];
  difficulty: number | null;
  status: UpsolveStatus;
  source: string;
  notes: string | null;
  createdAt: string;
  completedAt: string | null;
};

type Counts = { todo: number; doing: number; done: number };

const FILTERS: Array<{ id: "all" | UpsolveStatus; label: string }> = [
  { id: "all", label: "All" },
  { id: "todo", label: "To do" },
  { id: "doing", label: "Doing" },
  { id: "done", label: "Done" },
];

export default function UpsolveClient() {
  const [items, setItems] = useState<UpsolveItem[]>([]);
  const [counts, setCounts] = useState<Counts>({ todo: 0, doing: 0, done: 0 });
  const [filter, setFilter] = useState<"all" | UpsolveStatus>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const [problemName, setProblemName] = useState("");
  const [platform, setPlatform] = useState("codeforces");
  const [contestId, setContestId] = useState("");
  const [problemKey, setProblemKey] = useState("");
  const [url, setUrl] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [tags, setTags] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(async (statusFilter: "all" | UpsolveStatus) => {
    try {
      const response = await fetch(`/api/upsolve?status=${statusFilter}`, { cache: "no-store" });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        items?: UpsolveItem[];
        counts?: Counts;
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not load upsolve queue.");
      setItems(Array.isArray(payload.items) ? payload.items : []);
      setCounts(payload.counts ?? { todo: 0, doing: 0, done: 0 });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load upsolve queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  const addItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setAdding(true);
    try {
      const response = await fetch("/api/upsolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add",
          problemName,
          platform,
          contestId,
          problemKey,
          url,
          difficulty,
          tags,
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not add problem.");
      setProblemName("");
      setContestId("");
      setProblemKey("");
      setUrl("");
      setDifficulty("");
      setTags("");
      setMessage("Problem added to your upsolve queue.");
      await load(filter);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Could not add problem.");
    } finally {
      setAdding(false);
    }
  };

  const syncCodeforces = async () => {
    setError("");
    setMessage("");
    setSyncing(true);
    try {
      const response = await fetch("/api/upsolve/sync", { method: "POST" });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        handle?: string;
        scanned?: number;
        unsolvedFound?: number;
        synced?: number;
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not sync Codeforces.");
      setMessage(
        `Synced @${payload.handle}: scanned ${payload.scanned ?? 0} submissions, found ${payload.unsolvedFound ?? 0} unsolved problems.`,
      );
      await load(filter);
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : "Could not sync Codeforces.");
    } finally {
      setSyncing(false);
    }
  };

  const act = async (action: "complete" | "reopen" | "stop" | "delete", id: string) => {
    setBusy(`${action}:${id}`);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/upsolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not update item.");
      await load(filter);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not update item.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Upsolve counts">
        <div className="panel p-4">
          <p className="eyebrow">To do</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{counts.todo}</p>
        </div>
        <div className="panel p-4">
          <p className="eyebrow">In progress</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{counts.doing}</p>
        </div>
        <div className="panel p-4">
          <p className="eyebrow">Done</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{counts.done}</p>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
          {error}
        </p>
      )}
      {message && (
        <p role="status" aria-live="polite" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
          {message}
        </p>
      )}

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div>
            <h2 className="text-sm font-semibold">Add a problem</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              Or sync unsolved Codeforces submissions from recent rounds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void syncCodeforces()}
            disabled={syncing}
            className="btn btn-outline btn-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
            {syncing ? "Syncing…" : "Sync Codeforces"}
          </button>
        </div>

        <form onSubmit={addItem} className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor="upsolve-name" className="eyebrow">Problem name</label>
            <input
              id="upsolve-name"
              value={problemName}
              onChange={(event) => setProblemName(event.target.value)}
              required
              maxLength={160}
              placeholder="C. Hard Problem"
              className="field mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="upsolve-platform" className="eyebrow">Platform</label>
            <select
              id="upsolve-platform"
              value={platform}
              onChange={(event) => setPlatform(event.target.value)}
              className="field mt-1.5"
            >
              <option value="codeforces">Codeforces</option>
              <option value="leetcode">LeetCode</option>
              <option value="codechef">CodeChef</option>
              <option value="atcoder">AtCoder</option>
              <option value="hackerrank">HackerRank</option>
            </select>
          </div>
          <div>
            <label htmlFor="upsolve-contest" className="eyebrow">Contest ID</label>
            <input
              id="upsolve-contest"
              value={contestId}
              onChange={(event) => setContestId(event.target.value)}
              maxLength={64}
              placeholder="2277"
              className="field mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="upsolve-key" className="eyebrow">Problem key</label>
            <input
              id="upsolve-key"
              value={problemKey}
              onChange={(event) => setProblemKey(event.target.value)}
              maxLength={80}
              placeholder="C"
              className="field mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="upsolve-difficulty" className="eyebrow">Difficulty (optional)</label>
            <input
              id="upsolve-difficulty"
              value={difficulty}
              onChange={(event) => setDifficulty(event.target.value)}
              inputMode="numeric"
              placeholder="1600"
              className="field mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="upsolve-url" className="eyebrow">URL (optional)</label>
            <input
              id="upsolve-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              type="url"
              placeholder="https://codeforces.com/..."
              className="field mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="upsolve-tags" className="eyebrow">Tags (comma separated)</label>
            <input
              id="upsolve-tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="dp, graphs"
              className="field mt-1.5"
            />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={adding} className="btn btn-signal btn-sm w-full sm:w-auto">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {adding ? "Adding…" : "Add problem"}
            </button>
          </div>
        </form>
      </section>

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="text-sm font-semibold">Queue</h2>
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter upsolve items">
            {FILTERS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={filter === entry.id}
                onClick={() => {
                  setLoading(true);
                  setFilter(entry.id);
                }}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  filter === entry.id
                    ? "border-signal/50 bg-signal/10 text-signal"
                    : "border-line text-muted hover:text-ink"
                }`}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="px-5 py-6 text-xs text-muted">Loading queue…</p>
        ) : items.length === 0 ? (
          <p className="px-5 py-6 text-xs text-muted">
            Nothing here yet. Sync Codeforces or add a problem above.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono text-[10px] uppercase tracking-wider text-muted">{item.platform}</span>
                    {item.difficulty !== null && (
                      <span className="chip px-1.5 py-0.5 text-[10px]">{item.difficulty}</span>
                    )}
                    {item.status === "done" && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Done
                      </span>
                    )}
                    {item.status === "doing" && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-signal">
                        <Clock className="h-3 w-3" aria-hidden="true" /> Doing
                      </span>
                    )}
                  </div>
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-sm font-medium hover:text-signal"
                    >
                      {item.problemName}
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <p className="mt-1 text-sm font-medium">{item.problemName}</p>
                  )}
                  {item.tags.length > 0 && (
                    <p className="mono mt-1 text-[10px] text-muted">{item.tags.join(" · ")}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {item.status !== "done" ? (
                    <>
                      {item.status === "todo" && (
                        <button
                          type="button"
                          onClick={() => void act("stop", item.id)}
                          disabled={busy !== null}
                          className="btn btn-outline btn-sm"
                        >
                          Start
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void act("complete", item.id)}
                        disabled={busy !== null}
                        className="btn btn-signal btn-sm"
                      >
                        {busy === `complete:${item.id}` ? "Saving…" : "Complete"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void act("reopen", item.id)}
                      disabled={busy !== null}
                      className="btn btn-outline btn-sm"
                    >
                      Reopen
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void act("delete", item.id)}
                    disabled={busy !== null}
                    aria-label={`Delete ${item.problemName}`}
                    className="btn btn-ghost btn-sm text-hot"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
