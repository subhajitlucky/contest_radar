"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Bot, Copy, KeyRound, Trash2 } from "lucide-react";

const SCOPES = [
  { id: "profile:read", label: "profile:read", note: "Read profile, skill graph, and weekly brief" },
  { id: "alerts:write", label: "alerts:write", note: "Manage email alerts, digest, and snoozes" },
  { id: "upsolve:write", label: "upsolve:write", note: "Add and complete upsolve items" },
  { id: "passport:share", label: "passport:share", note: "Create and revoke selective-disclosure passport share links" },
] as const;

type AgentTokenRow = {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

type AgentActionRow = {
  id: string;
  tool: string;
  status: "ok" | "error";
  error: string | null;
  createdAt: string;
};

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
}

export default function AgentTokens() {
  const [tokens, setTokens] = useState<AgentTokenRow[]>([]);
  const [actions, setActions] = useState<AgentActionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(
    SCOPES.filter((scope) => scope.id !== "passport:share").map((scope) => scope.id)
  );
  const [creating, setCreating] = useState(false);
  const [newToken, setNewToken] = useState("");
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/user/agent-tokens", { cache: "no-store" });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        tokens?: AgentTokenRow[];
        actions?: AgentActionRow[];
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not load agent tokens.");
      setTokens(Array.isArray(payload.tokens) ? payload.tokens : []);
      setActions(Array.isArray(payload.actions) ? payload.actions : []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load agent tokens.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleScope = (scope: string) => {
    setScopes((prev) => (prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope]));
  };

  const createToken = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setNewToken("");
    setCopied(false);
    if (scopes.length === 0) {
      setError("Select at least one scope.");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/user/agent-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, scopes }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string; token?: string; warning?: string };
      if (!response.ok || !payload.ok || !payload.token) {
        throw new Error(payload.error || "Could not create agent token.");
      }
      setNewToken(payload.token);
      setMessage(payload.warning || "Agent token created. Copy it now.");
      setName("");
      await load();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create agent token.");
    } finally {
      setCreating(false);
    }
  };

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(newToken);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const revokeToken = async (id: string) => {
    setBusyId(id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/user/agent-tokens?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not revoke token.");
      setMessage("Agent token revoked.");
      await load();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "Could not revoke token.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Agent access (MCP)</h2>
        </div>
        <code className="mono text-[10px] text-muted">POST /api/mcp</code>
      </div>

      <div className="space-y-4 p-5">
        <p className="text-xs leading-relaxed text-muted">
          Create a scoped token for an AI assistant to call personal MCP tools like{" "}
          <code className="mono">weekly_brief</code>, <code className="mono">upsolve_add</code>, and{" "}
          <code className="mono">set_alert_preferences</code>. Send it as{" "}
          <code className="mono">Authorization: Bearer cr_agent_…</code>. Read-only schedule tools work without a token.
        </p>

        {error && <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">{message}</p>}

        {newToken && (
          <div className="rounded-xl border border-signal/40 bg-panel-2 p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="eyebrow">New agent token · shown once</span>
              <button type="button" onClick={copyToken} className="btn btn-outline btn-sm">
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <code className="mono mt-2 block break-all text-[11px] text-signal">{newToken}</code>
          </div>
        )}

        <form onSubmit={createToken} className="grid gap-3 rounded-xl border border-line bg-panel-2 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="min-w-0 space-y-3">
            <div>
              <label htmlFor="agent-token-name" className="eyebrow">Token name</label>
              <input
                id="agent-token-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={64}
                required
                placeholder="My coding agent"
                className="field mt-1.5"
              />
            </div>
            <fieldset>
              <legend className="eyebrow">Scopes</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {SCOPES.map((scope) => (
                  <label key={scope.id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-line bg-panel p-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={scopes.includes(scope.id)}
                      onChange={() => toggleScope(scope.id)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[var(--signal)]"
                    />
                    <span>
                      <span className="mono block font-semibold text-foreground">{scope.label}</span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">{scope.note}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <button type="submit" disabled={creating} className="btn btn-signal btn-sm sm:mb-0.5">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            {creating ? "Creating…" : "Create token"}
          </button>
        </form>

        {loading ? (
          <p className="text-xs text-muted">Loading agent tokens…</p>
        ) : tokens.length === 0 ? (
          <p className="text-xs text-muted">No agent tokens yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {tokens.map((token) => (
              <li key={token.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {token.name}
                    {token.revokedAt && <span className="ml-2 text-[10px] font-normal text-hot">revoked</span>}
                  </p>
                  <p className="mono mt-0.5 text-[10px] text-muted">
                    {token.tokenPrefix}… · {token.scopes.join(", ") || "no scopes"} · last used {formatDate(token.lastUsedAt)}
                  </p>
                </div>
                {!token.revokedAt && (
                  <button
                    type="button"
                    onClick={() => revokeToken(token.id)}
                    disabled={busyId === token.id}
                    className="btn btn-outline btn-sm"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {busyId === token.id ? "Revoking…" : "Revoke"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {actions.length > 0 && (
          <div>
            <p className="eyebrow">Recent agent actions</p>
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-xs">
              {actions.map((action) => (
                <li key={action.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="mono font-semibold">{action.tool}</span>
                  <span className={action.status === "ok" ? "text-emerald-400" : "text-hot"}>{action.status}</span>
                  <span className="ml-auto mono text-[10px] text-muted">{formatDate(action.createdAt)}</span>
                  {action.error && <span className="w-full text-[11px] text-hot">{action.error}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
