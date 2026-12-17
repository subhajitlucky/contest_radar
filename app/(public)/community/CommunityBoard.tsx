"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  Globe,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  COMMUNITY_MODES,
  COMMUNITY_MODE_LABELS,
  COMMUNITY_REGIONS,
  COMMUNITY_REGION_LABELS,
  COMMUNITY_TAG_SUGGESTIONS,
  buildCommunityGoogleCalendarUrl,
  truncateCommunityText,
  type CommunityContestPublic,
  type CommunityMode,
  type CommunityRegion,
} from "@/lib/community";
import { timeZoneLabel } from "@/lib/timezone";
import CommunityVoteButton from "./CommunityVoteButton";

type LoadStatus = "loading" | "error" | "ready";

type ListPayload = {
  ok?: boolean;
  contests?: unknown;
  total?: unknown;
  hasMore?: unknown;
  serverNow?: unknown;
  error?: string;
};

function isContestLike(value: unknown): value is CommunityContestPublic {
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
    Array.isArray(contest.tags) &&
    typeof contest.upvoteCount === "number" &&
    typeof contest.hasVoted === "boolean"
  );
}

function formatDateParts(
  startIso: string,
  endIso: string,
  timeZone: string,
): { dateLine: string; timeLine: string } {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return { dateLine: "Date to be announced", timeLine: "" };
  }

  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  const startDate = dateFormatter.format(start);
  const endDate = dateFormatter.format(end);
  const startTime = timeFormatter.format(start);
  const endTime = timeFormatter.format(end);

  if (startDate === endDate) {
    return {
      dateLine: startDate,
      timeLine: `${startTime} – ${endTime}`,
    };
  }

  return {
    dateLine: `${startDate} – ${endDate}`,
    timeLine: `${startTime} – ${endTime}`,
  };
}

export default function CommunityBoard({ timeZone }: { timeZone: string }) {
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"all" | CommunityMode>("all");
  const [region, setRegion] = useState<"all" | CommunityRegion>("all");
  const [tag, setTag] = useState<string | null>(null);
  const [includePast, setIncludePast] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const [status, setStatus] = useState<LoadStatus>("loading");
  const [contests, setContests] = useState<CommunityContestPublic[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [serverNow, setServerNow] = useState(() => new Date().toISOString());
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const loadMoreController = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (mode !== "all") params.set("mode", mode);
    if (region !== "all") params.set("region", region);
    if (tag) params.set("tag", tag);
    params.set("timeframe", includePast ? "all" : "upcoming");
    params.set("limit", "12");

    setStatus("loading");
    setError("");

    async function load() {
      try {
        const response = await fetch(`/api/community/contests?${params.toString()}`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        let payload: ListPayload = {};
        try {
          payload = (await response.json()) as ListPayload;
        } catch {
          payload = {};
        }
        if (!response.ok || !payload.ok || !Array.isArray(payload.contests)) {
          throw new Error(
            payload.error || "Could not load community contests. Try again.",
          );
        }
        if (!active) return;

        const nextContests = payload.contests.filter(isContestLike);
        const nextTotal =
          typeof payload.total === "number" ? payload.total : nextContests.length;
        setContests(nextContests);
        setTotal(nextTotal);
        setHasMore(Boolean(payload.hasMore));
        setServerNow(
          typeof payload.serverNow === "string"
            ? payload.serverNow
            : new Date().toISOString(),
        );
        setStatus("ready");
        setAnnouncement(
          `${nextTotal} approved ${nextTotal === 1 ? "contest" : "contests"} found.`,
        );
      } catch (caught) {
        if (!active || controller.signal.aborted) return;
        setStatus("error");
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not load community contests. Try again.",
        );
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [query, mode, region, tag, includePast, retryToken]);

  useEffect(() => {
    return () => {
      loadMoreController.current?.abort();
    };
  }, []);

  async function loadMore() {
    if (loadingMore || !hasMore) return;

    const controller = new AbortController();
    loadMoreController.current?.abort();
    loadMoreController.current = controller;
    setLoadingMore(true);
    setError("");

    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (mode !== "all") params.set("mode", mode);
    if (region !== "all") params.set("region", region);
    if (tag) params.set("tag", tag);
    params.set("timeframe", includePast ? "all" : "upcoming");
    params.set("limit", "12");
    params.set("offset", String(contests.length));

    try {
      const response = await fetch(`/api/community/contests?${params.toString()}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      let payload: ListPayload = {};
      try {
        payload = (await response.json()) as ListPayload;
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.ok || !Array.isArray(payload.contests)) {
        throw new Error(
          payload.error || "Could not load more contests. Try again.",
        );
      }
      if (controller.signal.aborted) return;

      const nextPage = payload.contests.filter(isContestLike);
      setContests((previous) => {
        const seen = new Set(previous.map((contest) => contest.id));
        return [...previous, ...nextPage.filter((contest) => !seen.has(contest.id))];
      });
      const nextTotal =
        typeof payload.total === "number" ? payload.total : total;
      setTotal(nextTotal);
      setHasMore(Boolean(payload.hasMore));
      if (typeof payload.serverNow === "string") setServerNow(payload.serverNow);
      setAnnouncement(`Loaded more contests. ${nextTotal} total.`);
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not load more contests. Try again.",
      );
      setAnnouncement("Could not load more contests.");
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  function clearFilters() {
    setSearchInput("");
    setQuery("");
    setMode("all");
    setRegion("all");
    setTag(null);
    setIncludePast(false);
  }

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    mode !== "all" ||
    region !== "all" ||
    tag !== null ||
    includePast;
  const nowMs = Date.parse(serverNow);

  return (
    <div>
      <section className="border-y border-line py-4" aria-label="Filter community contests">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_200px_auto] lg:items-center">
          <div className="relative min-w-0">
            <label htmlFor="community-search" className="sr-only">
              Search
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              id="community-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search contests, organizers, tags…"
              className="field"
              style={{ paddingLeft: "2.5rem" }}
              autoComplete="off"
            />
          </div>

          <div className="relative min-w-0">
            <label htmlFor="community-region" className="sr-only">
              Region
            </label>
            <select
              id="community-region"
              value={region}
              onChange={(event) =>
                setRegion(event.target.value as "all" | CommunityRegion)
              }
              className="field appearance-none"
              style={{ paddingRight: "2.5rem" }}
            >
              <option value="all">All regions</option>
              {COMMUNITY_REGIONS.map((item) => (
                <option key={item} value={item}>
                  {COMMUNITY_REGION_LABELS[item]}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-line px-4 text-xs font-medium text-muted transition-colors hover:text-[var(--ink)]">
              <input
                type="checkbox"
                checked={includePast}
                onChange={(event) => setIncludePast(event.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--signal)]"
              />
              Include past
            </label>
            <button
              type="button"
              onClick={clearFilters}
              disabled={!hasActiveFilters}
              className="btn btn-ghost btn-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2.5 border-t border-line/70 pt-3 lg:flex-row lg:items-center lg:gap-6">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="mr-1.5 text-[11px] font-semibold text-muted">Mode</span>
            <button
              type="button"
              onClick={() => setMode("all")}
              aria-pressed={mode === "all"}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                mode === "all"
                  ? "bg-[var(--ink)] text-[var(--bg)]"
                  : "text-muted hover:bg-panel-2 hover:text-[var(--ink)]"
              }`}
            >
              All
            </button>
            {COMMUNITY_MODES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMode(item)}
                aria-pressed={mode === item}
                data-mode={item}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  mode === item
                    ? "bg-[var(--ink)] text-[var(--bg)]"
                    : "text-muted hover:bg-panel-2 hover:text-[var(--ink)]"
                }`}
              >
                {COMMUNITY_MODE_LABELS[item]}
              </button>
            ))}
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 lg:border-l lg:border-line lg:pl-6">
            <span className="mr-1.5 text-[11px] font-semibold text-muted">Tags</span>
            <button
              type="button"
              onClick={() => setTag(null)}
              aria-pressed={tag === null}
              className={`text-[11px] font-semibold transition-colors ${
                tag === null ? "text-signal" : "text-muted hover:text-[var(--ink)]"
              }`}
            >
              All tags
            </button>
            {COMMUNITY_TAG_SUGGESTIONS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTag((current) => (current === item ? null : item))}
                aria-pressed={tag === item}
                data-tag={item}
                className={`text-[11px] font-medium transition-colors ${
                  tag === item ? "text-signal" : "text-muted hover:text-[var(--ink)]"
                }`}
              >
                #{item}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-muted" aria-live="polite">
          {status === "ready"
            ? `${total} approved ${total === 1 ? "contest" : "contests"} · Times in ${timeZoneLabel(timeZone)}`
            : "Approved community contests appear here after moderation."}
        </p>
      </div>

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      {status === "loading" && (
        <div className="mt-5 border-y border-line" aria-busy="true">
          <p className="sr-only">Loading community contests…</p>
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="animate-pulse border-b border-line py-6 last:border-b-0"
            >
              <div className="flex items-start gap-4">
                <div className="h-14 w-12 shrink-0 rounded-2xl bg-panel-2 sm:w-14" />
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="h-3 w-24 rounded-full bg-panel-2" />
                  <div className="h-6 w-2/3 rounded-full bg-panel-2" />
                  <div className="h-3 w-1/2 rounded-full bg-panel-2" />
                  <div className="h-3 w-full rounded-full bg-panel-2" />
                </div>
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
            <h2 className="display text-xl">The board is out of range right now</h2>
            <p className="mt-1.5 break-words text-sm leading-relaxed text-muted">
              {error || "Could not load community contests. Try again."}
            </p>
            <button
              type="button"
              onClick={() => setRetryToken((value) => value + 1)}
              className="btn btn-outline btn-sm mt-4"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        </div>
      )}

      {status === "ready" && error && (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-hot/40 bg-hot/10 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink)]"
        >
          {error}
        </p>
      )}

      {status === "ready" && contests.length === 0 && (
        <div className="panel mt-5 p-6 sm:p-9">
          <p className="text-[11px] font-semibold text-signal">Nothing matches yet</p>
          <h2 className="display mt-3 text-2xl sm:text-3xl">
            {hasActiveFilters
              ? "No approved contests match these filters."
              : "No community contests are live yet."}
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
            {hasActiveFilters
              ? "Try a different mode, region, or tag — or include past events."
              : "Know a hackathon, college fest, or community contest? Submit it for moderation."}
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {hasActiveFilters && (
              <button type="button" onClick={clearFilters} className="btn btn-outline btn-sm">
                Clear filters
              </button>
            )}
            <Link href="/community/submit" className="btn btn-signal btn-sm">
              Submit a contest
            </Link>
            <a href="/api/community/calendar.ics" className="btn btn-ghost btn-sm">
              Subscribe .ics
            </a>
          </div>
        </div>
      )}

      {status === "ready" && contests.length > 0 && (
        <div className="mt-5 border-t border-line">
          {contests.map((contest) => {
            const { dateLine, timeLine } = formatDateParts(
              contest.startTime,
              contest.endTime,
              timeZone,
            );
            const ended =
              Number.isFinite(nowMs) && Date.parse(contest.endTime) <= nowMs;
            const excerpt = truncateCommunityText(contest.description, 180);
            const locationOrMode =
              contest.location ||
              COMMUNITY_MODE_LABELS[contest.mode] ||
              "Online";

            return (
              <article
                key={contest.id}
                data-community-contest={contest.id}
                className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-4 border-b border-line py-6 sm:gap-5 sm:py-7"
              >
                <CommunityVoteButton
                  contestId={contest.id}
                  contestTitle={contest.title}
                  initialCount={contest.upvoteCount}
                  initialVoted={contest.hasVoted}
                  size="card"
                  onAnnounce={setAnnouncement}
                />

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      {contest.mode === "online" ? (
                        <Globe className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                      )}
                      {COMMUNITY_MODE_LABELS[contest.mode]}
                    </span>
                    <span>{COMMUNITY_REGION_LABELS[contest.region] ?? contest.region}</span>
                    {contest.verified && (
                      <span className="inline-flex items-center gap-1 text-signal">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Verified
                      </span>
                    )}
                    {ended && <span>Ended</span>}
                  </div>

                  <h2 className="display mt-2.5 break-words text-[1.45rem] sm:text-[1.7rem]">
                    <Link
                      href={`/community/${contest.id}`}
                      className="cr-link-underline text-[var(--ink)] transition-colors hover:text-signal"
                    >
                      {contest.title}
                    </Link>
                  </h2>

                  {contest.organizer && (
                    <p className="mt-1.5 break-words text-xs text-muted">
                      By {contest.organizer}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                      <span className="break-words">
                        {dateLine}
                        {timeLine ? ` · ${timeLine}` : ""}
                      </span>
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                      <span className="break-words">{locationOrMode}</span>
                    </span>
                  </div>

                  <p className="mt-3 break-words text-sm leading-relaxed text-muted">
                    {excerpt}
                  </p>

                  {contest.tags.length > 0 && (
                    <ul
                      className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1"
                      aria-label="Tags"
                    >
                      {contest.tags.map((item) => (
                        <li key={item} className="text-[11px] font-medium text-muted">
                          #{item}
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Link
                      href={`/community/${contest.id}`}
                      className="btn btn-outline btn-sm"
                    >
                      View details
                    </Link>
                    <a
                      href={buildCommunityGoogleCalendarUrl(contest)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-muted transition-colors hover:text-[var(--ink)]"
                    >
                      Add to Google Calendar
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {status === "ready" && hasMore && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="btn btn-outline btn-sm"
            aria-busy={loadingMore}
          >
            {loadingMore ? "Loading…" : "Load more contests"}
          </button>
        </div>
      )}
    </div>
  );
}
