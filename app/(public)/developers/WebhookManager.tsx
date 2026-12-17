"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Copy, Webhook } from "lucide-react";

type WebhookEventName = "contest.added" | "contest.updated" | "contest.removed";

const EVENT_OPTIONS: ReadonlyArray<{
  value: WebhookEventName;
  label: string;
  detail: string;
}> = [
  { value: "contest.added", label: "Added", detail: "New contest on the schedule" },
  { value: "contest.updated", label: "Updated", detail: "Contest details changed" },
  { value: "contest.removed", label: "Removed", detail: "Contest left the schedule" },
];

const ALL_EVENTS: WebhookEventName[] = EVENT_OPTIONS.map((option) => option.value);
const MAX_WEBHOOKS = 5;

type LastDelivery = {
  status_code: number | null;
  success: boolean | null;
  attempted_at: string | null;
};

type WebhookItem = {
  id: string;
  url: string;
  description: string | null;
  events: string[];
  active: boolean;
  secret_masked: string;
  created_at: string | null;
  last_triggered_at: string | null;
  last_error: string | null;
  deliveries_total?: number;
  deliveries_succeeded?: number;
  last_delivery?: LastDelivery | null;
};

type RevealedSecret = {
  webhookId: string;
  url: string;
  secret: string;
  reason: "created" | "rotated";
};

type SessionState = "checking" | "signed-out" | "signed-in" | "error";

type BusyState = {
  id: string;
  action: "toggle" | "rotate" | "delete";
} | null;

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function describeLastDelivery(webhook: WebhookItem): string {
  const last = webhook.last_delivery;
  if (last) {
    const outcome = last.success ? "Delivered" : "Failed";
    const status =
      typeof last.status_code === "number" ? ` (HTTP ${last.status_code})` : "";
    return `${outcome}${status} · ${formatTimestamp(last.attempted_at)}`;
  }
  if (webhook.last_triggered_at) {
    return `Attempted · ${formatTimestamp(webhook.last_triggered_at)}`;
  }
  return "Never";
}

export default function WebhookManager() {
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [sessionError, setSessionError] = useState("");

  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [webhooksLoading, setWebhooksLoading] = useState(false);
  const [webhooksError, setWebhooksError] = useState("");

  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [events, setEvents] = useState<WebhookEventName[]>(ALL_EVENTS);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [revealedSecret, setRevealedSecret] = useState<RevealedSecret | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  const [busy, setBusy] = useState<BusyState>(null);
  const [actionError, setActionError] = useState("");

  const loadWebhooks = useCallback(async () => {
    setWebhooksLoading(true);
    try {
      const response = await fetch("/api/user/webhooks", { cache: "no-store" });
      const payload = await response.json().catch(() => null);

      if (response.status === 401) {
        setSessionState("signed-out");
        return;
      }

      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || "Could not load webhooks.");
      }

      setWebhooks(
        Array.isArray(payload.webhooks) ? (payload.webhooks as WebhookItem[]) : [],
      );
      setWebhooksError("");
    } catch (error) {
      setWebhooksError(
        error instanceof Error ? error.message : "Could not load webhooks.",
      );
    } finally {
      setWebhooksLoading(false);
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
          await loadWebhooks();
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
  }, [loadWebhooks]);

  const toggleEvent = (value: WebhookEventName) => {
    setEvents((current) =>
      current.includes(value)
        ? current.filter((event) => event !== value)
        : [...current, value],
    );
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError("");
    setActionError("");

    if (events.length === 0) {
      setCreateError("Select at least one event.");
      return;
    }

    setCreating(true);
    setCopyState("idle");

    try {
      const response = await fetch("/api/user/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          description: description.trim() ? description : undefined,
          events,
        }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.ok) {
        setCreateError(payload?.error || "Could not create webhook.");
        return;
      }

      const created = payload.webhook as WebhookItem & { secret?: string };
      if (created?.secret) {
        setRevealedSecret({
          webhookId: created.id,
          url: created.url,
          secret: created.secret,
          reason: "created",
        });
      }
      setUrl("");
      setDescription("");
      setEvents(ALL_EVENTS);
      await loadWebhooks();
    } catch {
      setCreateError("Network error. Try again.");
    } finally {
      setCreating(false);
    }
  };

  const copySecret = async () => {
    if (!revealedSecret) return;
    try {
      await navigator.clipboard.writeText(revealedSecret.secret);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  };

  const toggleActive = async (webhook: WebhookItem) => {
    setBusy({ id: webhook.id, action: "toggle" });
    setActionError("");
    try {
      const response = await fetch(
        `/api/user/webhooks/${encodeURIComponent(webhook.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: !webhook.active }),
        },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setActionError(payload?.error || "Could not update webhook.");
        return;
      }
      await loadWebhooks();
    } catch {
      setActionError("Network error. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const rotateSecret = async (webhook: WebhookItem) => {
    setBusy({ id: webhook.id, action: "rotate" });
    setActionError("");
    setCopyState("idle");
    try {
      const response = await fetch(
        `/api/user/webhooks/${encodeURIComponent(webhook.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rotateSecret: true }),
        },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setActionError(payload?.error || "Could not rotate signing secret.");
        return;
      }
      const updated = payload.webhook as WebhookItem & { secret?: string };
      if (updated?.secret) {
        setRevealedSecret({
          webhookId: updated.id,
          url: updated.url,
          secret: updated.secret,
          reason: "rotated",
        });
      }
      await loadWebhooks();
    } catch {
      setActionError("Network error. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const removeWebhook = async (webhook: WebhookItem) => {
    setBusy({ id: webhook.id, action: "delete" });
    setActionError("");
    try {
      const response = await fetch(
        `/api/user/webhooks/${encodeURIComponent(webhook.id)}`,
        { method: "DELETE" },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setActionError(payload?.error || "Could not delete webhook.");
        return;
      }
      if (revealedSecret?.webhookId === webhook.id) {
        setRevealedSecret(null);
        setCopyState("idle");
      }
      await loadWebhooks();
    } catch {
      setActionError("Network error. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const limitReached = webhooks.length >= MAX_WEBHOOKS;

  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="webhooks-heading">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-panel-2/60">
          <Webhook className="h-4 w-4 text-signal" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="webhooks-heading" className="display text-3xl sm:text-4xl">
            Contest webhooks
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Signed JSON POST requests when refreshes add, update, or remove a contest —
            up to {MAX_WEBHOOKS} HTTPS endpoints, HMAC-SHA256 signatures.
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
        <div className="mt-6 rounded-2xl border border-line bg-panel-2/50 p-4 sm:p-5">
          <p className="text-sm font-semibold text-[var(--ink)]">
            Sign in to register webhook endpoints
          </p>
          <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted">
            Webhooks are tied to your account so you can rotate secrets, pause delivery,
            and remove endpoints later. Passwordless email sign-in.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link href="/login" className="btn btn-signal btn-sm">
              Sign in to manage webhooks
            </Link>
            <a
              href="#api-keys"
              className="text-xs font-semibold text-muted transition-colors hover:text-[var(--ink)]"
            >
              Set up an API key instead
            </a>
          </div>
        </div>
      )}

      {sessionState === "signed-in" && (
        <div className="mt-6 space-y-7">
          <form onSubmit={submit} className="space-y-4 border-t border-line pt-6">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,240px)]">
              <div className="min-w-0">
                <label htmlFor="webhook-url" className="text-xs font-semibold text-[var(--ink)]">
                  Endpoint URL
                </label>
                <input
                  id="webhook-url"
                  type="url"
                  required
                  maxLength={2048}
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://example.com/hooks/contests"
                  className="field mt-2"
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="webhook-url-hint"
                />
                <span id="webhook-url-hint" className="sr-only">
                  HTTPS URL on a public host. Localhost, private networks, credentials,
                  and reserved hosts are blocked.
                </span>
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="webhook-description"
                  className="text-xs font-semibold text-[var(--ink)]"
                >
                  Description (optional)
                </label>
                <input
                  id="webhook-description"
                  type="text"
                  maxLength={80}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="CI notifications"
                  className="field mt-2"
                  autoComplete="off"
                />
              </div>
            </div>

            <fieldset>
              <legend className="text-xs font-semibold text-[var(--ink)]">Events</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {EVENT_OPTIONS.map((option) => {
                  const selected = events.includes(option.value);
                  return (
                    <label
                      key={option.value}
                      className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors ${
                        selected
                          ? "border-signal/50 bg-signal/10"
                          : "border-line hover:border-[color-mix(in_srgb,var(--ink)_22%,var(--line))]"
                      }`}
                      title={option.detail}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleEvent(option.value)}
                        className="h-3.5 w-3.5 accent-[var(--signal)]"
                      />
                      <span className="font-semibold text-[var(--ink)]">{option.label}</span>
                      <code className="mono text-[10px] text-muted">{option.value}</code>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] leading-relaxed text-muted">
                HTTPS only · public hosts · 8s timeout · max {MAX_WEBHOOKS} endpoints
              </p>
              <button
                type="submit"
                className="btn btn-signal"
                disabled={creating || limitReached}
              >
                {creating ? "Creating…" : "Create webhook"}
              </button>
            </div>

            {limitReached && (
              <p className="text-xs leading-relaxed text-muted">
                You have reached the limit of {MAX_WEBHOOKS} webhooks. Delete one to add
                another.
              </p>
            )}
          </form>

          {createError && (
            <p className="text-sm text-hot" role="alert">
              {createError}
            </p>
          )}

          {revealedSecret && (
            <div
              className="rounded-2xl border border-hot/50 bg-hot/10 p-4 sm:p-5"
              role="status"
              aria-live="polite"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-hot"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--ink)]">
                    {revealedSecret.reason === "created"
                      ? "Webhook created — copy this signing secret now"
                      : "Signing secret rotated — update your receiver"}
                  </p>
                  <p className="mt-1 break-all text-xs font-medium leading-relaxed text-[var(--ink)]">
                    {revealedSecret.reason === "created"
                      ? "One-time secret: copy it now. It will not be shown again after you dismiss this panel."
                      : "The previous secret stopped working. Copy the new secret now; it will not be shown again."}{" "}
                    Verify <code className="mono">X-ContestRadar-Signature</code> with
                    it before dismissing.
                  </p>
                  <p className="mt-1 break-all text-[11px] text-muted">
                    Endpoint: {revealedSecret.url}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code
                  className="mono min-w-0 flex-1 break-all rounded-xl border border-white/10 bg-[#0c0c0f] px-3 py-2 text-[11px] text-[#f5f2ea]"
                  aria-label="New webhook signing secret"
                >
                  {revealedSecret.secret}
                </code>
                <button
                  type="button"
                  className="btn btn-signal btn-sm"
                  onClick={() => void copySecret()}
                >
                  {copyState === "copied" ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy secret
                    </>
                  )}
                </button>
              </div>
              {copyState === "error" && (
                <p className="mt-2 text-xs text-hot" role="alert">
                  Could not copy automatically. Select the secret and copy it manually.
                </p>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm mt-2"
                onClick={() => {
                  setRevealedSecret(null);
                  setCopyState("idle");
                }}
              >
                I have saved this secret
              </button>
            </div>
          )}

          <div className="border-t border-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--ink)]">
                Your endpoints{" "}
                <span className="font-normal text-muted">
                  ({webhooks.length}/{MAX_WEBHOOKS})
                </span>
              </h3>
              {webhooksLoading && (
                <span className="text-xs text-muted" role="status">
                  Loading…
                </span>
              )}
            </div>

            {webhooksError && (
              <p className="mt-2 text-sm text-hot" role="alert">
                {webhooksError}
              </p>
            )}

            {actionError && (
              <p className="mt-2 text-sm text-hot" role="alert">
                {actionError}
              </p>
            )}

            {!webhooksLoading && !webhooksError && webhooks.length === 0 && (
              <p className="mt-3 text-sm text-muted">
                No webhooks yet. Add an HTTPS endpoint above to start receiving contest
                change events.
              </p>
            )}

            {webhooks.length > 0 && (
              <ul className="mt-3 divide-y divide-line border-t border-line">
                {webhooks.map((webhook) => {
                  const isBusy = busy?.id === webhook.id;
                  const succeeded = webhook.deliveries_succeeded ?? 0;
                  const total = webhook.deliveries_total ?? 0;
                  return (
                    <li
                      key={webhook.id}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <code className="mono break-all text-xs font-medium text-[var(--ink)]">
                            {webhook.url}
                          </code>
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                              webhook.active ? "text-signal" : "text-muted"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                webhook.active ? "bg-signal" : "bg-[var(--muted)]"
                              }`}
                              aria-hidden="true"
                            />
                            {webhook.active ? "Active" : "Paused"}
                          </span>
                        </div>
                        {webhook.description && (
                          <p className="break-words text-xs leading-relaxed text-muted">
                            {webhook.description}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                          {webhook.events.map((eventName) => (
                            <code key={eventName} className="mono text-[10px] text-muted">
                              {eventName}
                            </code>
                          ))}
                        </div>
                        <p className="text-[11px] leading-relaxed text-muted">
                          Secret{" "}
                          <code className="mono text-[10px]">{webhook.secret_masked}</code>{" "}
                          · Last delivery {describeLastDelivery(webhook)} ·{" "}
                          {succeeded.toLocaleString()}/{total.toLocaleString()} succeeded
                        </p>
                        {webhook.last_error && (
                          <p
                            className="break-words text-xs leading-relaxed text-hot"
                            role="status"
                          >
                            Last error: {webhook.last_error}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => void toggleActive(webhook)}
                          disabled={isBusy}
                          aria-label={`${webhook.active ? "Pause" : "Resume"} webhook ${webhook.url}`}
                        >
                          {isBusy && busy?.action === "toggle"
                            ? "Saving…"
                            : webhook.active
                              ? "Pause"
                              : "Resume"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => void rotateSecret(webhook)}
                          disabled={isBusy}
                          aria-label={`Rotate signing secret for webhook ${webhook.url}`}
                        >
                          {isBusy && busy?.action === "rotate"
                            ? "Rotating…"
                            : "Rotate secret"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void removeWebhook(webhook)}
                          disabled={isBusy}
                          aria-label={`Delete webhook ${webhook.url}`}
                        >
                          {isBusy && busy?.action === "delete" ? "Deleting…" : "Delete"}
                        </button>
                      </div>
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
