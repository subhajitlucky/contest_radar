"use client";

import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  Check,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  COMMUNITY_MODERATION_STORAGE_KEY,
  COMMUNITY_MODE_LABELS,
  COMMUNITY_REGION_LABELS,
  COMMUNITY_STATUS_LABELS,
  type CommunityContestModeration,
  type CommunityModerationAction,
  type CommunityStatus,
} from "@/lib/community";

type ModerationTab = CommunityStatus | "all";

type ListPayload = {
  ok?: boolean;
  contests?: unknown;
  total?: unknown;
  error?: string;
};

type ActionPayload = {
  ok?: boolean;
  contest?: unknown;
  error?: string;
};

const TABS: Array<{ value: ModerationTab; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

const ACTION_DONE_LABEL: Record<CommunityModerationAction, string> = {
  approve: "Approved",
  reject: "Rejected",
  verify: "Verified",
  unverify: "Unverified",
  archive: "Archived",
};

function isModerationContestLike(
  value: unknown,
): value is CommunityContestModeration {
  if (!value || typeof value !== "object") return false;
  const contest = value as Record<string, unknown>;
  return (
    typeof contest.id === "string" &&
    typeof contest.title === "string" &&
    typeof contest.description === "string" &&
    typeof contest.url === "string" &&
    typeof contest.startTime === "string" &&
    typeof contest.endTime === "string" &&
    typeof contest.mode === "string" &&
    typeof contest.region === "string" &&
    typeof contest.status === "string" &&
    typeof contest.verified === "boolean" &&
    Array.isArray(contest.tags)
  );
}

function statusTone(status: CommunityStatus): string {
  if (status === "rejected") return "border-hot/40 bg-hot/10 text-hot";
  if (status === "archived") return "border-line text-muted";
  if (status === "approved") return "border-signal/45 bg-signal/10 text-signal";
  return "border-signal/30 text-[var(--ink)]";
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (!Number.isFinite(parsed.getTime())) return iso;
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDateRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return "Invalid date";
  }
  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${dateFormatter.format(start)} · ${timeFormatter.format(start)} – ${timeFormatter.format(end)}`;
}

export default function ModerationConsole() {
  const [tokenInput, setTokenInput] = useState("");
  const [token, setToken] = useState("");
  const [tab, setTab] = useState<ModerationTab>("pending");
  const [refreshToken, setRefreshToken] = useState(0);
  const [status, setStatus] = useState<"locked" | "loading" | "ready" | "error">(
    "locked",
  );
  const [contests, setContests] = useState<CommunityContestModeration[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [gateError, setGateError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(
        COMMUNITY_MODERATION_STORAGE_KEY,
      );
      if (stored && stored.trim()) {
        const trimmed = stored.trim();
        setTokenInput(trimmed);
        setToken(trimmed);
      }
    } catch {
      // sessionStorage can be blocked; the token can still be typed manually.
    }
  }, []);

  useEffect(() => {
    if (!token) {
      setStatus("locked");
      return;
    }

    const controller = new AbortController();
    let active = true;
    setStatus("loading");
    setError("");

    async function loadQueue() {
      try {
        const response = await fetch(
          `/api/community/moderation?status=${encodeURIComponent(tab)}`,
          {
            signal: controller.signal,
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          },
        );

        let payload: ListPayload = {};
        try {
          payload = (await response.json()) as ListPayload;
        } catch {
          payload = {};
        }

        if (!response.ok || !payload.ok || !Array.isArray(payload.contests)) {
          if (response.status === 503) {
            throw new Error(
              "Moderation is not configured on this deployment. Set COMMUNITY_MODERATION_TOKEN on the server, then unlock again.",
            );
          }
          if (response.status === 401) {
            throw new Error(
              "That token was not accepted. Check the moderation token and try again.",
            );
          }
          if (response.status === 429) {
            throw new Error("Too many moderation requests. Wait a moment and retry.");
          }
          throw new Error(payload.error || "Could not load the moderation queue.");
        }
        if (!active) return;

        const items = payload.contests.filter(isModerationContestLike);
        setContests(items);
        setTotal(typeof payload.total === "number" ? payload.total : items.length);
        setStatus("ready");
      } catch (caught) {
        if (!active || controller.signal.aborted) return;
        setStatus("error");
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not load the moderation queue.",
        );
      }
    }

    void loadQueue();
    return () => {
      active = false;
      controller.abort();
    };
  }, [token, tab, refreshToken]);

  function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = tokenInput.trim();
    if (!value) {
      setGateError("Enter the moderation token to continue.");
      return;
    }
    setGateError("");
    setError("");
    setMessage("");
    setCardErrors({});
    try {
      window.sessionStorage.setItem(COMMUNITY_MODERATION_STORAGE_KEY, value);
    } catch {
      // Keep working in memory if sessionStorage is unavailable.
    }
    if (value === token) {
      setRefreshToken((current) => current + 1);
    } else {
      setTab("pending");
      setToken(value);
      setStatus("loading");
    }
  }

  function clearToken() {
    try {
      window.sessionStorage.removeItem(COMMUNITY_MODERATION_STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
    setToken("");
    setTokenInput("");
    setContests([]);
    setTotal(0);
    setError("");
    setGateError("");
    setMessage("");
    setCardErrors({});
    setReasons({});
    setBusyId(null);
    setStatus("locked");
  }

  async function runAction(
    contest: CommunityContestModeration,
    action: CommunityModerationAction,
  ) {
    if (busyId) return;

    setMessage("");
    setCardErrors((previous) => {
      if (!(contest.id in previous)) return previous;
      const next = { ...previous };
      delete next[contest.id];
      return next;
    });

    let reason: string | null = null;
    if (action === "reject") {
      const value = (reasons[contest.id] ?? "").trim();
      if (value.length < 3 || value.length > 300) {
        setCardErrors((previous) => ({
          ...previous,
          [contest.id]: "Enter a rejection reason between 3 and 300 characters.",
        }));
        return;
      }
      reason = value;
    }

    setBusyId(contest.id);
    try {
      const response = await fetch(
        `/api/community/contests/${encodeURIComponent(contest.id)}/moderate`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(reason ? { action, reason } : { action }),
        },
      );

      let payload: ActionPayload = {};
      try {
        payload = (await response.json()) as ActionPayload;
      } catch {
        payload = {};
      }

      if (!response.ok || !payload.ok || !isModerationContestLike(payload.contest)) {
        if (response.status === 503) {
          throw new Error(
            "Community moderation is temporarily unavailable or not configured.",
          );
        }
        if (response.status === 401) {
          throw new Error("Token rejected. Clear and re-enter the moderation token.");
        }
        throw new Error(payload.error || "Could not update this contest.");
      }

      const updated = payload.contest;
      setContests((previous) => {
        if (tab === "all") {
          return previous.map((item) => (item.id === updated.id ? updated : item));
        }
        if (updated.status !== tab) {
          return previous.filter((item) => item.id !== updated.id);
        }
        return previous.map((item) => (item.id === updated.id ? updated : item));
      });
      if (tab !== "all" && updated.status !== tab) {
        setTotal((current) => Math.max(0, current - 1));
      }
      setReasons((previous) => {
        if (!(contest.id in previous)) return previous;
        const next = { ...previous };
        delete next[contest.id];
        return next;
      });
      setMessage(
        `${ACTION_DONE_LABEL[action]}: “${updated.title}” is now ${COMMUNITY_STATUS_LABELS[updated.status] ?? updated.status}${updated.verified ? " and verified" : ""}.`,
      );
    } catch (caught) {
      setCardErrors((previous) => ({
        ...previous,
        [contest.id]:
          caught instanceof Error
            ? caught.message
            : "Could not update this contest.",
      }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="cr-surface-glass p-5 sm:p-6" aria-label="Moderation access">
        <form
          onSubmit={handleUnlock}
          className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end"
        >
          <div className="min-w-0">
            <label
              htmlFor="moderation-token"
              className="text-xs font-semibold text-[var(--ink)]"
            >
              Moderation token
            </label>
            <input
              id="moderation-token"
              type="password"
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              placeholder="Server bearer token"
              className="field mt-2"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="moderation-token-hint"
            />
            <p id="moderation-token-hint" className="mt-2 text-xs leading-relaxed text-muted">
              Kept in this tab&apos;s sessionStorage only (
              <span className="mono text-[10px]">{COMMUNITY_MODERATION_STORAGE_KEY}</span>
              ). Never added to URLs or logs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="btn btn-signal"
              disabled={status === "loading" && Boolean(token)}
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              Unlock queue
            </button>
            {(token || tokenInput) && (
              <button type="button" onClick={clearToken} className="btn btn-outline">
                Clear
              </button>
            )}
          </div>
        </form>
        {gateError && (
          <p role="alert" className="mt-3 text-xs leading-relaxed text-hot">
            {gateError}
          </p>
        )}
      </section>

      {status === "locked" && !token && (
        <div className="panel p-6 sm:p-9">
          <p className="flex items-center gap-2 text-[11px] font-semibold text-signal">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Locked
          </p>
          <h2 className="display mt-3 text-2xl sm:text-3xl">
            Moderation queue access
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
            Enter the bearer token configured in the server environment as{" "}
            <span className="mono text-xs text-[var(--ink)]">COMMUNITY_MODERATION_TOKEN</span>{" "}
            to review pending submissions. The token stays in this tab&apos;s
            sessionStorage only, and moderation pages are marked noindex.
          </p>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">
            If the variable isn&apos;t configured, the API returns a 503 and public
            submissions stay pending. Visitors can still browse the{" "}
            <Link href="/community" className="font-semibold text-signal hover:underline">
              community board
            </Link>
            .
          </p>
        </div>
      )}

      {token && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div
              className="inline-flex flex-wrap gap-1 rounded-full border border-line bg-panel/70 p-1"
              role="group"
              aria-label="Moderation status filter"
            >
              {TABS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTab(item.value)}
                  aria-pressed={tab === item.value}
                  data-moderation-tab={item.value}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                    tab === item.value
                      ? "bg-[var(--ink)] text-[var(--bg)]"
                      : "text-muted hover:text-[var(--ink)]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setRefreshToken((current) => current + 1)}
              disabled={status === "loading"}
              className="btn btn-ghost btn-sm"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${status === "loading" ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs leading-relaxed text-muted" aria-live="polite">
              {status === "ready"
                ? `${total} ${total === 1 ? "contest" : "contests"} in ${tab}`
                : "Loading moderation queue…"}
            </p>
            <p className="text-[11px] text-muted">
              Token stored in sessionStorage only
            </p>
          </div>

          <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {message}
          </p>
          {message && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-signal/35 bg-signal/10 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink)]">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
              <span>{message}</span>
            </p>
          )}

          {status === "loading" && (
            <div className="mt-5 space-y-4" aria-busy="true">
              <p className="sr-only">Loading moderation queue…</p>
              {[0, 1].map((item) => (
                <div key={item} className="panel animate-pulse p-5 sm:p-6">
                  <div className="space-y-3">
                    <div className="h-3 w-24 rounded-full bg-panel-2" />
                    <div className="h-6 w-2/3 rounded-full bg-panel-2" />
                    <div className="h-3 w-full rounded-full bg-panel-2" />
                    <div className="h-3 w-4/5 rounded-full bg-panel-2" />
                    <div className="h-8 w-48 rounded-full bg-panel-2" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {status === "error" && (
            <div
              className="mt-5 flex items-start gap-3 rounded-[22px] border border-hot/35 bg-hot/10 p-5 sm:p-6"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-hot" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="display text-xl">
                  Could not load the moderation queue
                </h2>
                <p className="mt-1.5 break-words text-sm leading-relaxed text-muted">
                  {error || "Try again or clear the token and re-enter it."}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setRefreshToken((current) => current + 1)}
                    className="btn btn-outline btn-sm"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry
                  </button>
                  <button type="button" onClick={clearToken} className="btn btn-ghost btn-sm">
                    Clear token
                  </button>
                </div>
              </div>
            </div>
          )}

          {status === "ready" && contests.length === 0 && (
            <div className="panel mt-5 p-6 sm:p-9">
              <p className="text-[11px] font-semibold text-signal">All clear</p>
              <h2 className="display mt-3 text-2xl sm:text-3xl">
                No contests in this queue.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
                Try another status tab, or refresh to check for new public
                submissions.
              </p>
            </div>
          )}

          {status === "ready" && contests.length > 0 && (
            <div className="mt-5 space-y-4">
              {contests.map((contest) => {
                const busy = busyId === contest.id;
                const cardError = cardErrors[contest.id];
                const reasonId = `reject-reason-${contest.id}`;
                const errorId = `moderation-error-${contest.id}`;

                return (
                  <article
                    key={contest.id}
                    data-moderation-contest={contest.id}
                    className="panel min-w-0 p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-semibold text-muted">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusTone(contest.status)}`}
                      >
                        {COMMUNITY_STATUS_LABELS[contest.status] ?? contest.status}
                      </span>
                      {contest.verified && (
                        <span className="inline-flex items-center gap-1 text-signal">
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Verified
                        </span>
                      )}
                      <span>{COMMUNITY_MODE_LABELS[contest.mode] ?? contest.mode}</span>
                      <span>{COMMUNITY_REGION_LABELS[contest.region] ?? contest.region}</span>
                      <span className="ml-auto font-medium text-muted">
                        {contest.upvoteCount} {contest.upvoteCount === 1 ? "vote" : "votes"}
                      </span>
                    </div>

                    <h2 className="display mt-3 break-words text-2xl">
                      {contest.title}
                    </h2>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      <span className="break-words">
                        Organizer:{" "}
                        <span className="text-[var(--ink)]">
                          {contest.organizer ?? "—"}
                        </span>
                      </span>
                      <span className="break-words">
                        {formatDateRange(contest.startTime, contest.endTime)}
                      </span>
                      <span className="break-all">{contest.url}</span>
                    </div>

                    <p className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-muted">
                      {contest.description}
                    </p>

                    {contest.tags.length > 0 && (
                      <ul className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1" aria-label="Tags">
                        {contest.tags.map((tag) => (
                          <li key={tag} className="text-[11px] font-medium text-muted">
                            #{tag}
                          </li>
                        ))}
                      </ul>
                    )}

                    <dl className="mt-4 grid gap-x-5 gap-y-3 border-t border-line pt-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
                      {contest.location && (
                        <div>
                          <dt className="text-[10px] font-semibold text-muted">
                            Location
                          </dt>
                          <dd className="mt-1 break-words text-[var(--ink)]">
                            {contest.location}
                          </dd>
                        </div>
                      )}
                      {contest.eligibility && (
                        <div>
                          <dt className="text-[10px] font-semibold text-muted">
                            Eligibility
                          </dt>
                          <dd className="mt-1 break-words text-[var(--ink)]">
                            {contest.eligibility}
                          </dd>
                        </div>
                      )}
                      {contest.prize && (
                        <div>
                          <dt className="text-[10px] font-semibold text-muted">
                            Prize
                          </dt>
                          <dd className="mt-1 break-words text-[var(--ink)]">
                            {contest.prize}
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt className="text-[10px] font-semibold text-muted">
                          Submitted
                        </dt>
                        <dd className="mt-1 break-words text-[var(--ink)]">
                          {formatTimestamp(contest.createdAt)}
                          {contest.submitterName
                            ? ` · ${contest.submitterName}`
                            : ""}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] font-semibold text-muted">
                          Moderated
                        </dt>
                        <dd className="mt-1 break-words text-[var(--ink)]">
                          {formatTimestamp(contest.moderatedAt)}
                        </dd>
                      </div>
                    </dl>

                    {contest.rejectionReason && (
                      <p className="mt-4 rounded-xl border border-hot/30 bg-hot/10 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink)]">
                        <span className="font-semibold">Rejection reason:</span>{" "}
                        {contest.rejectionReason}
                      </p>
                    )}

                    <div className="mt-5 border-t border-line pt-4">
                      <label htmlFor={reasonId} className="text-xs font-semibold text-[var(--ink)]">
                        Rejection reason{" "}
                        <span className="font-normal text-muted">
                          (required to reject, 3–300 characters)
                        </span>
                      </label>
                      <input
                        id={reasonId}
                        type="text"
                        value={reasons[contest.id] ?? ""}
                        onChange={(event) =>
                          setReasons((previous) => ({
                            ...previous,
                            [contest.id]: event.target.value,
                          }))
                        }
                        placeholder="e.g. Duplicate listing or broken official link"
                        className="field mt-2"
                        maxLength={300}
                        disabled={busy}
                        aria-invalid={Boolean(cardError)}
                        aria-describedby={cardError ? errorId : undefined}
                      />

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void runAction(contest, "approve")}
                          disabled={busy || contest.status === "approved"}
                          className="btn btn-signal btn-sm"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void runAction(contest, "reject")}
                          disabled={busy}
                          className="btn btn-outline btn-sm"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              contest,
                              contest.verified ? "unverify" : "verify",
                            )
                          }
                          disabled={busy}
                          aria-pressed={contest.verified}
                          className="btn btn-outline btn-sm"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          {contest.verified ? "Unverify" : "Verify"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void runAction(contest, "archive")}
                          disabled={busy || contest.status === "archived"}
                          className="btn btn-ghost btn-sm"
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          Archive
                        </button>
                        <a
                          href={contest.url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-ghost btn-sm"
                        >
                          Open link
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>

                      {cardError && (
                        <p
                          id={errorId}
                          role="alert"
                          className="mt-2 text-xs leading-relaxed text-hot"
                        >
                          {cardError}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
