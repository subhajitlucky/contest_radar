"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Link2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestTypes";
import { PLATFORM_KEYS } from "@/lib/calendarPlan";
import type {
  CalendarProvider,
  SerializedCalendarConnection,
} from "@/lib/calendarSync";

const PROVIDER_LABELS: Record<CalendarProvider, string> = {
  google: "Google Calendar",
  microsoft: "Microsoft Outlook",
  caldav: "CalDAV",
};

const PROVIDER_CHIP_CLASSES: Record<CalendarProvider, string> = {
  google:
    "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200",
  microsoft:
    "border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200",
  caldav: "border-line bg-panel-2 text-ink",
};

interface ProviderConfig {
  google: boolean;
  microsoft: boolean;
  caldav: boolean;
}

type LoadState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "unavailable" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      connections: SerializedCalendarConnection[];
      configured: ProviderConfig;
      serverNow: string | null;
    };

type Banner = {
  kind: "success" | "warning" | "error";
  text: string;
} | null;

const SYNC_WINDOWS = [7, 30, 90] as const;

function isProvider(value: unknown): value is CalendarProvider {
  return value === "google" || value === "microsoft" || value === "caldav";
}

function parseConnection(value: unknown): SerializedCalendarConnection | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== "string" || !candidate.id) return null;
  if (!isProvider(candidate.provider)) return null;

  const provider = candidate.provider;
  const syncPlatforms = Array.isArray(candidate.syncPlatforms)
    ? candidate.syncPlatforms.filter(
        (item): item is PlatformKey =>
          typeof item === "string" && Object.hasOwn(PLATFORM_META, item),
      )
    : [];
  const syncDays =
    typeof candidate.syncDays === "number" && Number.isFinite(candidate.syncDays)
      ? Math.min(90, Math.max(1, Math.floor(candidate.syncDays)))
      : 30;

  return {
    id: candidate.id,
    provider,
    label:
      typeof candidate.label === "string" && candidate.label.trim()
        ? candidate.label
        : PROVIDER_LABELS[provider],
    accountEmail:
      typeof candidate.accountEmail === "string"
        ? candidate.accountEmail
        : null,
    calendarId:
      typeof candidate.calendarId === "string" ? candidate.calendarId : null,
    calendarHost:
      typeof candidate.calendarHost === "string" ? candidate.calendarHost : null,
    syncPlatforms,
    syncDays,
    active: candidate.active !== false,
    lastSyncedAt:
      typeof candidate.lastSyncedAt === "string"
        ? candidate.lastSyncedAt
        : null,
    lastError:
      typeof candidate.lastError === "string" ? candidate.lastError : null,
    syncedCount:
      typeof candidate.syncedCount === "number" &&
      Number.isFinite(candidate.syncedCount) &&
      candidate.syncedCount > 0
        ? Math.floor(candidate.syncedCount)
        : 0,
  };
}

interface ParsedConnectionsResponse {
  connections: SerializedCalendarConnection[];
  configured: ProviderConfig;
  serverNow: string | null;
}

function parseConnectionsResponse(value: unknown): ParsedConnectionsResponse | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (!Array.isArray(candidate.connections)) return null;
  const configuredRaw =
    candidate.configured &&
    typeof candidate.configured === "object" &&
    !Array.isArray(candidate.configured)
      ? (candidate.configured as Record<string, unknown>)
      : {};
  return {
    connections: candidate.connections
      .map(parseConnection)
      .filter((item): item is SerializedCalendarConnection => item !== null),
    configured: {
      google: configuredRaw.google === true,
      microsoft: configuredRaw.microsoft === true,
      caldav: configuredRaw.caldav === true,
    },
    serverNow:
      typeof candidate.serverNow === "string" ? candidate.serverNow : null,
  };
}

async function readJsonObject(
  response: Response,
): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return data as Record<string, unknown>;
    }
  } catch {
    // Ignore non-JSON responses.
  }
  return null;
}

function errorFromPayload(
  payload: Record<string, unknown> | null,
  fallback: string,
): string {
  return typeof payload?.error === "string" && payload.error.trim()
    ? payload.error
    : fallback;
}

function syncErrorReason(reason: string | null): string {
  switch (reason) {
    case "access_denied":
      return "access was cancelled or denied";
    case "oauth_error":
      return "the provider returned an error";
    case "unconfigured":
      return "this provider is not configured on this deployment";
    case "unavailable":
      return "calendar sync storage is not available";
    case "missing_code":
    case "invalid_state":
    case "state_expired":
      return "the sign-in link expired or was invalid";
    case "session_mismatch":
      return "your login session changed; sign in and try again";
    case "token_exchange_failed":
      return "the provider rejected the token exchange";
    case "invalid_provider":
      return "that provider is not supported";
    default:
      return "try again";
  }
}

function formatSyncedAt(value: string | null): string {
  if (!value) return "Never synced";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never synced";
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function scopeLabel(platforms: PlatformKey[]): string {
  if (platforms.length === 0) return "All platforms";
  return platforms
    .map((key) => PLATFORM_META[key]?.name ?? key)
    .join(", ");
}

interface ConnectionCardProps {
  connection: SerializedCalendarConnection;
  onUpdated: (connection: SerializedCalendarConnection) => void;
  onDeleted: (id: string) => void;
  onRefresh: () => Promise<boolean>;
  onUnauthorized: () => void;
  onAnnounce: (message: string) => void;
}

function ConnectionCard({
  connection,
  onUpdated,
  onDeleted,
  onRefresh,
  onUnauthorized,
  onAnnounce,
}: ConnectionCardProps) {
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);

  const accountLine =
    connection.accountEmail ??
    connection.calendarHost ??
    (connection.provider === "caldav" ? "CalDAV calendar" : null);

  async function handleToggleActive() {
    if (busy) return;
    const nextActive = !connection.active;
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch(
        `/api/calendar/connections/${encodeURIComponent(connection.id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          credentials: "same-origin",
          body: JSON.stringify({ active: nextActive }),
        },
      );
      const payload = await readJsonObject(response);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        setStatus({
          kind: "error",
          text: errorFromPayload(
            payload,
            "Could not update this connection.",
          ),
        });
        return;
      }
      const updated = parseConnection(payload?.connection);
      if (updated) onUpdated(updated);
      const message = nextActive
        ? `Resumed ${connection.label}.`
        : `Paused ${connection.label}.`;
      setStatus({ kind: "info", text: message });
      onAnnounce(message);
    } catch {
      setStatus({
        kind: "error",
        text: "Could not reach the server. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncNow() {
    if (syncing || !connection.active) return;
    setSyncing(true);
    setStatus({ kind: "info", text: "Syncing this connection…" });
    try {
      const response = await fetch("/api/calendar/sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ connectionId: connection.id }),
      });
      const payload = await readJsonObject(response);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        const fallback =
          response.status === 429
            ? "Too many syncs. Wait a minute and try again."
            : "Sync failed. Try again shortly.";
        const message = errorFromPayload(payload, fallback);
        setStatus({ kind: "error", text: message });
        return;
      }

      const results = Array.isArray(payload?.results)
        ? payload.results
        : [];
      const entry = results.find(
        (item): item is Record<string, unknown> =>
          Boolean(
            item &&
              typeof item === "object" &&
              (item as { connectionId?: unknown }).connectionId ===
                connection.id,
          ),
      );
      const created =
        typeof entry?.created === "number" ? entry.created : 0;
      const updated =
        typeof entry?.updated === "number" ? entry.updated : 0;
      const deleted =
        typeof entry?.deleted === "number" ? entry.deleted : 0;
      const failed = typeof entry?.failed === "number" ? entry.failed : 0;
      const entryErrors = Array.isArray(entry?.errors)
        ? entry.errors.filter(
            (item): item is string => typeof item === "string",
          )
        : [];

      await onRefresh();

      if (failed === 0) {
        const message = `Synced: ${created} created, ${updated} updated, ${deleted} deleted.`;
        setStatus({ kind: "info", text: message });
        onAnnounce(message);
      } else {
        const firstError = entryErrors[0] ? ` ${entryErrors[0]}` : "";
        const message = `Sync finished with ${failed} failure${failed === 1 ? "" : "s"}.${firstError}`;
        setStatus({ kind: "error", text: message });
        onAnnounce(message);
      }
    } catch {
      setStatus({
        kind: "error",
        text: "Could not reach the server. Try again.",
      });
    } finally {
      setSyncing(false);
    }
  }

  async function handleDisconnect() {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch(
        `/api/calendar/connections/${encodeURIComponent(connection.id)}`,
        {
          method: "DELETE",
          headers: { Accept: "application/json" },
          credentials: "same-origin",
        },
      );
      const payload = await readJsonObject(response);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        setStatus({
          kind: "error",
          text: errorFromPayload(
            payload,
            "Could not disconnect this calendar.",
          ),
        });
        return;
      }
      const remoteDeleted =
        typeof payload?.remoteDeleted === "number"
          ? payload.remoteDeleted
          : 0;
      const remoteFailed =
        typeof payload?.remoteFailed === "number"
          ? payload.remoteFailed
          : 0;
      const message =
        `Disconnected ${connection.label}. Removed ${remoteDeleted} remote event${
          remoteDeleted === 1 ? "" : "s"
        }.` +
        (remoteFailed > 0
          ? ` ${remoteFailed} remote event${remoteFailed === 1 ? "" : "s"} could not be removed.`
          : "");
      onAnnounce(message);
      onDeleted(connection.id);
    } catch {
      setStatus({
        kind: "error",
        text: "Could not reach the server. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <article
      className="panel-flat min-w-0 p-4"
      data-connection-id={connection.id}
      data-provider={connection.provider}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 mono text-[10px] font-medium uppercase leading-[1.4] tracking-[0.06em] ${PROVIDER_CHIP_CLASSES[connection.provider]}`}
            >
              {PROVIDER_LABELS[connection.provider]}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 mono text-[10px] uppercase leading-[1.4] tracking-[0.06em] ${
                connection.active
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-line bg-panel-2 text-muted"
              }`}
            >
              {connection.active ? "Active" : "Paused"}
            </span>
          </div>
          <h3 className="mt-2 break-words text-sm font-semibold tracking-tight">
            {connection.label}
          </h3>
          {accountLine && (
            <p className="mt-0.5 break-words text-[11px] leading-relaxed text-muted">
              {accountLine}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleToggleActive}
          disabled={busy || syncing}
          aria-label={`${connection.active ? "Pause" : "Resume"} ${connection.label}`}
          className="btn btn-outline btn-sm min-h-11 shrink-0 disabled:pointer-events-none disabled:opacity-50 sm:min-h-9"
        >
          {connection.active ? (
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {connection.active ? "Pause" : "Resume"}
        </button>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[11px] sm:grid-cols-3">
        <div className="min-w-0">
          <dt className="eyebrow">Platforms</dt>
          <dd className="mt-1 break-words leading-relaxed">
            {scopeLabel(connection.syncPlatforms)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="eyebrow">Window</dt>
          <dd className="mt-1">Next {connection.syncDays} days</dd>
        </div>
        <div className="min-w-0">
          <dt className="eyebrow">Tracked</dt>
          <dd className="mt-1">
            {connection.syncedCount} event
            {connection.syncedCount === 1 ? "" : "s"}
          </dd>
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-3">
          <dt className="eyebrow">Last synced</dt>
          <dd className="mt-1 break-words text-muted">
            {connection.lastSyncedAt ? (
              <time dateTime={connection.lastSyncedAt}>
                {formatSyncedAt(connection.lastSyncedAt)}
              </time>
            ) : (
              "Never synced"
            )}
          </dd>
        </div>
      </dl>

      {connection.lastError && (
        <p className="mt-3 break-words rounded-md border border-amber-500/30 bg-amber-500/[0.07] px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
          Last error: {connection.lastError}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <button
          type="button"
          onClick={handleSyncNow}
          disabled={syncing || busy || !connection.active}
          title={
            !connection.active
              ? "Resume this connection before syncing"
              : undefined
          }
          className="btn btn-outline btn-sm min-h-11 disabled:pointer-events-none disabled:opacity-50 sm:min-h-9"
        >
          {syncing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {syncing ? "Syncing…" : "Sync now"}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={busy || syncing}
          className="btn btn-ghost btn-sm min-h-11 border border-line text-red-700 hover:bg-red-500/10 disabled:pointer-events-none disabled:opacity-50 sm:min-h-9 dark:text-red-300"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Disconnect
        </button>
      </div>

      <p
        role="status"
        aria-live="polite"
        className={`mt-2 min-h-4 break-words text-[11px] leading-relaxed ${
          status?.kind === "error" ? "text-red-700 dark:text-red-300" : "text-muted"
        }`}
      >
        {status?.text ?? ""}
      </p>

      {confirming && (
        <div
          className="mt-2 rounded-lg border border-red-500/30 bg-red-500/[0.06] p-3"
          role="group"
          aria-label={`Confirm disconnect ${connection.label}`}
        >
          <p className="text-xs font-semibold">
            Disconnect {connection.label}?
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Events ContestRadar created in this calendar will be removed on a
            best-effort basis. Your .ics feed is unaffected.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={busy}
              className="btn btn-signal btn-sm min-h-11 disabled:pointer-events-none disabled:opacity-50 sm:min-h-9"
            >
              {busy ? "Disconnecting…" : "Confirm disconnect"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className="btn btn-outline btn-sm min-h-11 sm:min-h-9"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

interface CalDavFormProps {
  configured: boolean;
  onCreated: (connection: SerializedCalendarConnection) => void;
  onUnauthorized: () => void;
  onAnnounce: (message: string) => void;
}

function CalDavForm({
  configured,
  onCreated,
  onUnauthorized,
  onAnnounce,
}: CalDavFormProps) {
  const [label, setLabel] = useState("");
  const [calendarUrl, setCalendarUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [syncPlatforms, setSyncPlatforms] = useState<PlatformKey[]>([]);
  const [syncDays, setSyncDays] = useState<number>(30);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function togglePlatform(key: PlatformKey) {
    setSyncPlatforms((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : PLATFORM_KEYS.filter(
            (item) => item === key || current.includes(item),
          ),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !configured) return;
    setError(null);
    setSuccess(null);

    const trimmedLabel = label.trim();
    const trimmedUrl = calendarUrl.trim();
    const trimmedUsername = username.trim();

    if (!trimmedLabel) {
      setError("Add a label for this calendar.");
      return;
    }
    if (trimmedLabel.length > 80) {
      setError("Label must be at most 80 characters.");
      return;
    }
    let parsedUrl: URL | null = null;
    try {
      parsedUrl = new URL(trimmedUrl);
    } catch {
      parsedUrl = null;
    }
    if (!parsedUrl || parsedUrl.protocol !== "https:") {
      setError("Enter a valid HTTPS CalDAV calendar URL.");
      return;
    }
    if (!trimmedUsername || trimmedUsername.length > 120) {
      setError("Enter your CalDAV email or username.");
      return;
    }
    if (!password || password.length > 256) {
      setError("Enter your app password.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/calendar/caldav", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({
          label: trimmedLabel,
          calendarUrl: trimmedUrl,
          username: trimmedUsername,
          password,
          syncPlatforms,
          syncDays,
        }),
      });
      const payload = await readJsonObject(response);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        const fallback =
          response.status === 429
            ? "Too many attempts. Wait a few minutes and try again."
            : "Could not connect that CalDAV calendar.";
        setError(errorFromPayload(payload, fallback));
        return;
      }
      const connection = parseConnection(payload?.connection);
      if (!connection) {
        setError("The server returned an unexpected response.");
        return;
      }
      setLabel("");
      setCalendarUrl("");
      setUsername("");
      setPassword("");
      setSyncPlatforms([]);
      setSyncDays(30);
      setSuccess(`Connected ${connection.label}.`);
      onCreated(connection);
      onAnnounce(
        `Connected ${connection.label}. Use Sync now to push upcoming rounds.`,
      );
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = !configured || submitting;

  return (
    <div className="panel-flat mt-3 min-w-0 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold tracking-tight">
            CalDAV calendar
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            Apple Calendar, Nextcloud, Fastmail, and other CalDAV servers.
          </p>
        </div>
        <span className="chip shrink-0">HTTPS only</span>
      </div>

      {!configured && (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/[0.07] px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
          <span className="font-semibold">Not configured on this deployment.</span>{" "}
          Use the free .ics subscribe feed above instead.
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-3 space-y-3" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="caldav-label" className="eyebrow">
              Label
            </label>
            <input
              id="caldav-label"
              name="label"
              type="text"
              required
              maxLength={80}
              disabled={disabled}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="e.g. Fastmail — Contests"
              className="field mt-1.5 h-11 sm:h-10"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="caldav-window" className="eyebrow">
              Sync window
            </label>
            <select
              id="caldav-window"
              name="syncDays"
              disabled={disabled}
              value={syncDays}
              onChange={(event) => setSyncDays(Number(event.target.value))}
              className="field mt-1.5 h-11 sm:h-10"
            >
              {SYNC_WINDOWS.map((days) => (
                <option key={days} value={days}>
                  Next {days} days
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <label htmlFor="caldav-url" className="eyebrow">
              Calendar URL
            </label>
            <input
              id="caldav-url"
              name="calendarUrl"
              type="url"
              inputMode="url"
              required
              disabled={disabled}
              value={calendarUrl}
              onChange={(event) => setCalendarUrl(event.target.value)}
              placeholder="https://caldav.fastmail.com/dav/calendars/you/calendar/"
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="off"
              className="field mt-1.5 h-11 font-mono text-base sm:h-10 sm:text-[13px]"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="caldav-username" className="eyebrow">
              Email or username
            </label>
            <input
              id="caldav-username"
              name="username"
              type="text"
              required
              maxLength={120}
              disabled={disabled}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="you@example.com"
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="username"
              className="field mt-1.5 h-11 sm:h-10"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="caldav-password" className="eyebrow">
              App password
            </label>
            <input
              id="caldav-password"
              name="password"
              type="password"
              required
              maxLength={256}
              disabled={disabled}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="App-specific password"
              autoComplete="new-password"
              className="field mt-1.5 h-11 sm:h-10"
            />
          </div>
        </div>

        <fieldset className="min-w-0">
          <legend className="eyebrow">Platforms (optional)</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PLATFORM_KEYS.map((key) => {
              const checked = syncPlatforms.includes(key);
              return (
                <label
                  key={key}
                  className={`chip min-h-11 cursor-pointer select-none items-center px-2.5 sm:min-h-9 ${
                    checked ? "chip-active" : ""
                  } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => togglePlatform(key)}
                    className="sr-only"
                  />
                  <span className="platform-dot" aria-hidden="true" />
                  {PLATFORM_META[key].name}
                </label>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            Leave all unchecked to sync every platform.
          </p>
        </fieldset>

        {error && (
          <p
            role="alert"
            className="break-words rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-2 text-xs leading-relaxed"
          >
            {error}
          </p>
        )}
        {success && (
          <p
            role="status"
            className="break-words rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2 text-xs leading-relaxed text-emerald-800 dark:text-emerald-200"
          >
            {success}
          </p>
        )}

        <button
          type="submit"
          disabled={disabled}
          className="btn btn-outline min-h-11 w-full disabled:pointer-events-none disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Link2 className="h-4 w-4" aria-hidden="true" />
          )}
          {submitting ? "Testing connection…" : "Connect CalDAV"}
        </button>
        <p className="text-[11px] leading-relaxed text-muted">
          Use an app-specific password, not your main account password.
          Credentials are encrypted at rest. We verify the calendar with a
          read-only PROPFIND request before saving it.
        </p>
      </form>
    </div>
  );
}

export default function CalendarSyncPanel() {
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [banner, setBanner] = useState<Banner>(null);
  const [announcement, setAnnouncement] = useState("");
  const [syncingAll, setSyncingAll] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sync = params.get("sync");
    if (!sync) return;
    const providerParam = params.get("provider") ?? "";
    const providerLabel =
      providerParam === "google" ||
      providerParam === "microsoft" ||
      providerParam === "caldav"
        ? PROVIDER_LABELS[providerParam]
        : "Calendar";
    if (sync === "connected") {
      setBanner({
        kind: "success",
        text: `Connected ${providerLabel}. Use Sync now to push upcoming rounds.`,
      });
    } else if (sync === "unconfigured") {
      setBanner({
        kind: "warning",
        text: `${providerLabel} sync is not configured on this deployment. Use the free .ics subscribe feed above instead.`,
      });
    } else if (sync === "error") {
      setBanner({
        kind: "error",
        text: `Couldn't connect ${providerLabel}: ${syncErrorReason(
          params.get("reason"),
        )}.`,
      });
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("sync");
    url.searchParams.delete("provider");
    url.searchParams.delete("reason");
    window.history.replaceState(
      {},
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoadState({ status: "loading" });

    async function load() {
      try {
        // Check for a session first so signed-out visitors get a clean state
        // without triggering an expected 401 on the connections endpoint.
        const authResponse = await fetch("/api/auth/me", {
          method: "GET",
          headers: { Accept: "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!active) return;
        if (authResponse.status === 401) {
          setLoadState({ status: "signed-out" });
          return;
        }
        if (authResponse.ok) {
          let user: unknown = null;
          try {
            const authPayload: unknown = await authResponse.json();
            if (authPayload && typeof authPayload === "object") {
              user = (authPayload as { user?: unknown }).user ?? null;
            }
          } catch {
            user = null;
          }
          if (!active) return;
          if (!user) {
            setLoadState({ status: "signed-out" });
            return;
          }
        }

        const response = await fetch("/api/calendar/connections", {
          method: "GET",
          headers: { Accept: "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!active) return;
        if (response.status === 401) {
          setLoadState({ status: "signed-out" });
          return;
        }
        if (response.status === 503) {
          setLoadState({ status: "unavailable" });
          return;
        }
        if (!response.ok) {
          throw new Error(
            `The calendar sync API responded with status ${response.status}.`,
          );
        }
        const payload = parseConnectionsResponse(await response.json());
        if (!payload) {
          throw new Error("The calendar sync API returned an unexpected response.");
        }
        if (!active) return;
        setLoadState({
          status: "ready",
          connections: payload.connections,
          configured: payload.configured,
          serverNow: payload.serverNow,
        });
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setLoadState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "The calendar sync request failed.",
        });
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadKey]);

  async function refreshConnections(): Promise<boolean> {
    try {
      const response = await fetch("/api/calendar/connections", {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      });
      if (response.status === 401) {
        setLoadState({ status: "signed-out" });
        return false;
      }
      if (response.status === 503) {
        setLoadState({ status: "unavailable" });
        return false;
      }
      if (!response.ok) return false;
      const payload = parseConnectionsResponse(await response.json());
      if (!payload) return false;
      setLoadState({
        status: "ready",
        connections: payload.connections,
        configured: payload.configured,
        serverNow: payload.serverNow,
      });
      return true;
    } catch {
      return false;
    }
  }

  async function handleSyncAll() {
    if (syncingAll) return;
    setSyncingAll(true);
    setAnnouncement("Syncing active calendar connections…");
    try {
      const response = await fetch("/api/calendar/sync", {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      const payload = await readJsonObject(response);
      if (response.status === 401) {
        setLoadState({ status: "signed-out" });
        return;
      }
      if (!response.ok) {
        const fallback =
          response.status === 429
            ? "Too many syncs. Wait a minute and try again."
            : "Sync all failed. Try again shortly.";
        setAnnouncement(errorFromPayload(payload, fallback));
        return;
      }
      const results = Array.isArray(payload?.results)
        ? payload.results
        : [];
      let created = 0;
      let updated = 0;
      let deleted = 0;
      let failedConnections = 0;
      for (const item of results) {
        if (!item || typeof item !== "object") continue;
        const entry = item as Record<string, unknown>;
        if (typeof entry.created === "number") created += entry.created;
        if (typeof entry.updated === "number") updated += entry.updated;
        if (typeof entry.deleted === "number") deleted += entry.deleted;
        if (entry.ok !== true) failedConnections += 1;
      }
      await refreshConnections();
      const message =
        results.length === 0
          ? "No active connections to sync."
          : `Synced ${results.length - failedConnections} of ${results.length} connection${
              results.length === 1 ? "" : "s"
            }: ${created} created, ${updated} updated, ${deleted} deleted.` +
            (failedConnections > 0
              ? ` ${failedConnections} connection${failedConnections === 1 ? "" : "s"} reported failures.`
              : "");
      setAnnouncement(message);
    } catch {
      setAnnouncement("Could not reach the server. Try again.");
    } finally {
      setSyncingAll(false);
    }
  }

  function handleUpdated(updated: SerializedCalendarConnection) {
    setLoadState((current) =>
      current.status === "ready"
        ? {
            ...current,
            connections: current.connections.map((connection) =>
              connection.id === updated.id ? updated : connection,
            ),
          }
        : current,
    );
  }

  function handleCreated(connection: SerializedCalendarConnection) {
    setLoadState((current) =>
      current.status === "ready"
        ? {
            ...current,
            connections: [...current.connections, connection],
          }
        : current,
    );
  }

  function handleDeleted(id: string) {
    setLoadState((current) =>
      current.status === "ready"
        ? {
            ...current,
            connections: current.connections.filter(
              (connection) => connection.id !== id,
            ),
          }
        : current,
    );
  }

  const activeConnections =
    loadState.status === "ready"
      ? loadState.connections.filter((connection) => connection.active)
      : [];

  return (
    <section
      className="panel min-w-0 overflow-hidden"
      aria-labelledby="calendar-sync-heading"
      data-calendar-sync
    >
      <div className="border-b border-line px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <CalendarClock
                className="h-3.5 w-3.5 text-signal"
                aria-hidden="true"
              />
              Two-way sync
            </p>
            <h2
              id="calendar-sync-heading"
              className="mt-1.5 text-lg font-semibold tracking-tight sm:text-xl"
            >
              Two-way calendar sync
            </h2>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted">
              Push upcoming rounds into Google Calendar, Microsoft Outlook, or
              any CalDAV calendar. Events update and cancel automatically;
              credentials are encrypted at rest. Your existing .ics export and
              subscribe feed still work.
            </p>
          </div>
          {loadState.status === "ready" && activeConnections.length > 0 && (
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={syncingAll}
              className="btn btn-outline btn-sm min-h-11 shrink-0 disabled:pointer-events-none disabled:opacity-50 sm:min-h-9"
            >
              {syncingAll ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {syncingAll ? "Syncing all…" : "Sync all"}
            </button>
          )}
        </div>

        {banner && (
          <div
            role={banner.kind === "error" ? "alert" : "status"}
            className={`mt-4 flex items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
              banner.kind === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                : banner.kind === "warning"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                  : "border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200"
            }`}
          >
            <span className="min-w-0 break-words">{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss notice"
              className="shrink-0 rounded px-1.5 text-[11px] font-semibold underline underline-offset-2 hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {loadState.status === "loading" && (
        <div
          className="px-4 py-5 sm:px-5"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <p className="text-xs text-muted">Checking calendar sync…</p>
          <div className="mt-3 grid gap-3 lg:grid-cols-2" aria-hidden="true">
            {[0, 1].map((item) => (
              <div
                key={item}
                className="panel-flat h-28 animate-pulse bg-panel-2"
              />
            ))}
          </div>
        </div>
      )}

      {loadState.status === "signed-out" && (
        <div className="px-4 py-5 sm:px-5">
          <div className="panel-flat flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight">
                Sign in to connect a calendar
              </p>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
                Two-way sync keeps connections with your account. Credentials
                are encrypted at rest, and changes you make here update or
                cancel synced events automatically.
              </p>
            </div>
            <Link
              href="/login"
              className="btn btn-signal min-h-11 shrink-0"
            >
              Sign in to connect
            </Link>
          </div>
          <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
            <ShieldCheck
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              No account needed for the free .ics download and subscribe feed
              above — they keep working without signing in.
            </span>
          </p>
        </div>
      )}

      {loadState.status === "unavailable" && (
        <div className="px-4 py-5 sm:px-5">
          <div className="panel-flat p-4">
            <p className="text-sm font-semibold tracking-tight">
              Two-way calendar sync is not available on this deployment yet.
            </p>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
              The free .ics download and subscribe feed above work without an
              account and keep every round on your calendar.
            </p>
          </div>
        </div>
      )}

      {loadState.status === "error" && (
        <div className="px-4 py-5 sm:px-5">
          <div
            role="alert"
            className="panel-flat flex flex-col items-start gap-2 p-4"
          >
            <p className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              <AlertTriangle
                className="h-4 w-4 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              Couldn&apos;t load calendar sync.
            </p>
            <p className="break-words text-xs leading-relaxed text-muted">
              {loadState.message} Check your connection and try again. Your
              .ics feed above is unaffected.
            </p>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="btn btn-outline btn-sm mt-1 min-h-11 sm:min-h-9"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        </div>
      )}

      {loadState.status === "ready" && (
        <div className="grid min-w-0 gap-5 px-4 py-5 sm:px-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="panel-flat min-w-0 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold tracking-tight">
                    Google Calendar
                  </h3>
                  <span className="chip shrink-0">OAuth</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  Read/write event access on your primary Google Calendar.
                </p>
                {loadState.configured.google ? (
                  <a
                    href="/api/calendar/oauth/google/start"
                    className="btn btn-outline btn-sm mt-3 min-h-11 w-full sm:min-h-9"
                  >
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Connect Google Calendar
                  </a>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled
                      aria-describedby="google-unconfigured-hint"
                      className="btn btn-outline btn-sm mt-3 min-h-11 w-full disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-9"
                    >
                      Connect Google Calendar
                    </button>
                    <p
                      id="google-unconfigured-hint"
                      className="mt-2 text-[11px] leading-relaxed text-muted"
                    >
                      <span className="font-semibold text-ink">
                        Not configured on this deployment.
                      </span>{" "}
                      Use the free .ics subscribe feed above instead.
                    </p>
                  </>
                )}
              </div>

              <div className="panel-flat min-w-0 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold tracking-tight">
                    Microsoft Outlook
                  </h3>
                  <span className="chip shrink-0">OAuth</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  Read/write event access to your Microsoft 365 or Outlook.com
                  calendar.
                </p>
                {loadState.configured.microsoft ? (
                  <a
                    href="/api/calendar/oauth/microsoft/start"
                    className="btn btn-outline btn-sm mt-3 min-h-11 w-full sm:min-h-9"
                  >
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Connect Outlook Calendar
                  </a>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled
                      aria-describedby="microsoft-unconfigured-hint"
                      className="btn btn-outline btn-sm mt-3 min-h-11 w-full disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-9"
                    >
                      Connect Outlook Calendar
                    </button>
                    <p
                      id="microsoft-unconfigured-hint"
                      className="mt-2 text-[11px] leading-relaxed text-muted"
                    >
                      <span className="font-semibold text-ink">
                        Not configured on this deployment.
                      </span>{" "}
                      Use the free .ics subscribe feed above instead.
                    </p>
                  </>
                )}
              </div>
            </div>

            <CalDavForm
              configured={loadState.configured.caldav}
              onCreated={handleCreated}
              onUnauthorized={() => setLoadState({ status: "signed-out" })}
              onAnnounce={setAnnouncement}
            />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold tracking-tight">
                Connected calendars
              </h3>
              <span className="chip">
                {loadState.connections.length} connected
              </span>
            </div>

            {loadState.connections.length === 0 ? (
              <div className="panel-flat mt-3 flex flex-col items-center gap-2 px-4 py-10 text-center">
                <CheckCircle2
                  className="h-5 w-5 text-muted"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium">No calendars connected yet</p>
                <p className="max-w-sm text-xs leading-relaxed text-muted">
                  Connect a provider or CalDAV calendar to push rounds
                  automatically. Until then, your .ics export and subscribe feed
                  above keep working.
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {loadState.connections.map((connection) => (
                  <ConnectionCard
                    key={connection.id}
                    connection={connection}
                    onUpdated={handleUpdated}
                    onDeleted={handleDeleted}
                    onRefresh={refreshConnections}
                    onUnauthorized={() =>
                      setLoadState({ status: "signed-out" })
                    }
                    onAnnounce={setAnnouncement}
                  />
                ))}
              </div>
            )}

            <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
              <ShieldCheck
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>
                Credentials are encrypted at rest. Synced events update, move,
                and cancel automatically as rounds change. Disconnecting removes
                events ContestRadar created.
              </span>
            </p>
          </div>
        </div>
      )}

      <div className="border-t border-line bg-panel-2/40 px-4 py-3 sm:px-5">
        <p
          role="status"
          aria-live="polite"
          className="min-h-4 break-words text-[11px] font-medium leading-relaxed text-signal"
        >
          {announcement}
        </p>
      </div>
    </section>
  );
}
