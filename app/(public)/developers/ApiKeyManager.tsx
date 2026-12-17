"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Copy, KeyRound } from "lucide-react";

type ApiKeyUsage = {
  today?: number;
  last_7d?: number;
  last_30d?: number;
  current_window?: number;
  current_window_reset_at?: string | null;
};

type ApiKeyItem = {
  id: string;
  name: string;
  key_prefix: string;
  rate_limit_per_hour: number;
  created_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
  usage?: ApiKeyUsage | null;
};

type CreatedKey = {
  id: string;
  name: string;
  key: string;
  keyPrefix: string;
  rateLimitPerHour: number;
  createdAt?: string | null;
};

type SessionState = "checking" | "signed-out" | "signed-in" | "error";

function formatTimestamp(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function formatCount(value: number | undefined): string {
  const count = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return count.toLocaleString();
}

export default function ApiKeyManager() {
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [sessionError, setSessionError] = useState("");

  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);
  const [keysError, setKeysError] = useState("");

  const [name, setName] = useState("");
  const [rateLimit, setRateLimit] = useState("600");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [createdKey, setCreatedKey] = useState<CreatedKey | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const loadKeys = useCallback(async () => {
    setKeysLoading(true);
    try {
      const response = await fetch("/api/user/api-keys", { cache: "no-store" });
      const payload = await response.json().catch(() => null);

      if (response.status === 401) {
        setSessionState("signed-out");
        return;
      }

      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || "Could not load API keys.");
      }

      setKeys(Array.isArray(payload.keys) ? (payload.keys as ApiKeyItem[]) : []);
      setKeysError("");
    } catch (error) {
      setKeysError(
        error instanceof Error ? error.message : "Could not load API keys.",
      );
    } finally {
      setKeysLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        const payload = response.ok ? await response.json().catch(() => null) : null;

        if (!active) return;

        if (payload?.user) {
          setSessionState("signed-in");
          await loadKeys();
        } else {
          setSessionState("signed-out");
        }
      } catch {
        if (active) {
          setSessionState("error");
          setSessionError("Could not check your session. Refresh the page to try again.");
        }
      }
    };

    void checkSession();
    return () => {
      active = false;
    };
  }, [loadKeys]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    setCreateError("");
    setActionError("");
    setCopyState("idle");

    try {
      const response = await fetch("/api/user/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          rateLimitPerHour: Number(rateLimit),
        }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.ok) {
        setCreateError(payload?.error || "Could not create API key.");
        return;
      }

      setCreatedKey(payload.key as CreatedKey);
      setName("");
      setRateLimit("600");
      await loadKeys();
    } catch {
      setCreateError("Network error. Try again.");
    } finally {
      setCreating(false);
    }
  };

  const copyKey = async () => {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey.key);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  };

  const revoke = async (id: string) => {
    setRevokingId(id);
    setActionError("");

    try {
      const response = await fetch(
        `/api/user/api-keys?id=${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.ok) {
        setActionError(payload?.error || "Could not revoke API key.");
        return;
      }

      if (createdKey?.id === id) {
        setCreatedKey(null);
        setCopyState("idle");
      }

      await loadKeys();
    } catch {
      setActionError("Network error. Try again.");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="api-keys-heading">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line">
          <KeyRound className="h-4 w-4 text-signal" aria-hidden="true" />
        </span>
        <div>
          <h2 id="api-keys-heading" className="text-lg font-semibold tracking-tight">
            API keys
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Optional keys raise your v1 quota to a configurable hourly limit (default 600
            requests/hour, 60&ndash;10000). Keys are shown once at creation and stored only
            as a hash. Usage is counted per key by UTC day.
          </p>
        </div>
      </div>

      {sessionState === "checking" && (
        <p className="mt-5 text-sm text-muted" role="status">
          Checking your session…
        </p>
      )}

      {sessionState === "error" && (
        <p className="mt-5 text-sm text-hot" role="alert">
          {sessionError}
        </p>
      )}

      {sessionState === "signed-out" && (
        <div className="mt-5 rounded-lg border border-line bg-panel-2 p-4">
          <p className="text-sm font-medium text-ink">
            Sign in to create and manage API keys
          </p>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            API keys are tied to your ContestRadar account so you can raise your hourly
            quota and revoke keys later. Sign in with a passwordless email link — no
            password needed. Anonymous read-only API access still works without an
            account.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Link href="/login" className="btn btn-signal btn-sm">
              Sign in to manage keys
            </Link>
            <a
              href="#quickstart"
              className="text-xs font-semibold text-muted transition-colors hover:text-ink"
            >
              Continue with anonymous quickstart
            </a>
          </div>
        </div>
      )}

      {sessionState === "signed-in" && (
        <div className="mt-6 space-y-6">
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end">
            <div>
              <label htmlFor="api-key-name" className="eyebrow">
                Key name
              </label>
              <input
                id="api-key-name"
                type="text"
                required
                maxLength={64}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="My integration"
                className="field mt-2"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="api-key-rate-limit" className="eyebrow">
                Requests per hour
              </label>
              <input
                id="api-key-rate-limit"
                type="number"
                required
                min={60}
                max={10000}
                step={1}
                value={rateLimit}
                onChange={(event) => setRateLimit(event.target.value)}
                className="field mt-2"
                aria-describedby="api-key-rate-limit-hint"
              />
              <span id="api-key-rate-limit-hint" className="sr-only">
                Whole number between 60 and 10000, default 600.
              </span>
            </div>
            <button
              type="submit"
              className="btn btn-signal"
              disabled={creating}
            >
              {creating ? "Creating…" : "Create key"}
            </button>
          </form>

          {createError && (
            <p className="text-sm text-hot" role="alert">
              {createError}
            </p>
          )}

          {createdKey && (
            <div
              className="rounded-lg border border-hot/60 bg-hot/10 p-4"
              role="status"
              aria-live="polite"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-hot"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">
                    New key: {createdKey.name}
                  </p>
                  <p className="mt-1 text-xs font-medium leading-relaxed text-ink">
                    One-time secret: copy this key now. It will not be shown again after
                    you dismiss this panel.
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code
                  className="mono min-w-0 flex-1 break-all rounded-md border border-line bg-panel px-3 py-2 text-[11px] text-ink"
                  aria-label="New API key value"
                >
                  {createdKey.key}
                </code>
                <button
                  type="button"
                  className="btn btn-signal btn-sm"
                  onClick={() => void copyKey()}
                >
                  {copyState === "copied" ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy key
                    </>
                  )}
                </button>
              </div>
              {copyState === "error" && (
                <p className="mt-2 text-xs text-hot" role="alert">
                  Could not copy automatically. Select the key and copy it manually.
                </p>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm mt-2"
                onClick={() => {
                  setCreatedKey(null);
                  setCopyState("idle");
                }}
              >
                I have saved this key
              </button>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold tracking-tight">Your keys</h3>
              {keysLoading && (
                <span className="text-xs text-muted" role="status">
                  Loading…
                </span>
              )}
            </div>

            {keysError && (
              <p className="mt-2 text-sm text-hot" role="alert">
                {keysError}
              </p>
            )}

            {actionError && (
              <p className="mt-2 text-sm text-hot" role="alert">
                {actionError}
              </p>
            )}

            {!keysLoading && !keysError && keys.length === 0 && (
              <p className="mt-3 text-sm text-muted">
                No API keys yet. Create one above to raise your request quota.
              </p>
            )}

            {keys.length > 0 && (
              <ul className="mt-3 divide-y divide-line border-y border-line">
                {keys.map((apiKey) => {
                  const revoked = Boolean(apiKey.revoked_at);
                  return (
                    <li
                      key={apiKey.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-ink">
                            {apiKey.name}
                          </span>
                          <code className="mono rounded border border-line bg-panel-2 px-1.5 py-0.5 text-[11px] text-muted">
                            {apiKey.key_prefix}…
                          </code>
                          <span className={`chip ${revoked ? "" : "chip-active"}`}>
                            {revoked ? "Revoked" : "Active"}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-muted">
                          {apiKey.rate_limit_per_hour.toLocaleString()} req/hour ·
                          Created {formatTimestamp(apiKey.created_at)} · Last used{" "}
                          {formatTimestamp(apiKey.last_used_at)}
                          {revoked
                            ? ` · Revoked ${formatTimestamp(apiKey.revoked_at)}`
                            : ""}
                        </p>
                        <dl
                          className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md border border-line bg-panel-2 px-3 py-2 text-[11px]"
                          aria-label={`Usage for ${apiKey.name}`}
                        >
                          <div className="flex items-baseline gap-1.5">
                            <dt className="eyebrow">Today</dt>
                            <dd className="mono font-medium text-ink">
                              {formatCount(apiKey.usage?.today)}
                            </dd>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <dt className="eyebrow">7d</dt>
                            <dd className="mono font-medium text-ink">
                              {formatCount(apiKey.usage?.last_7d)}
                            </dd>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <dt className="eyebrow">30d</dt>
                            <dd className="mono font-medium text-ink">
                              {formatCount(apiKey.usage?.last_30d)}
                            </dd>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <dt className="eyebrow">Hour window</dt>
                            <dd className="mono font-medium text-ink">
                              {formatCount(apiKey.usage?.current_window)} /{" "}
                              {apiKey.rate_limit_per_hour.toLocaleString()}
                            </dd>
                          </div>
                        </dl>
                      </div>
                      {!revoked && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => void revoke(apiKey.id)}
                          disabled={revokingId === apiKey.id}
                          aria-label={`Revoke API key ${apiKey.name}`}
                        >
                          {revokingId === apiKey.id ? "Revoking…" : "Revoke"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
