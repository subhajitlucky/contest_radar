"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChevronRight,
  Download,
  LayoutGrid,
  Rows3,
  Search,
  Star,
  X,
} from "lucide-react";
import {
  PLATFORM_META,
  dayKey,
  formatDate,
  formatDuration,
  formatTime,
  getGoogleCalendarUrl,
  type Contest,
  type PlatformKey,
} from "@/lib/contestService";
import { timeZoneLabel } from "@/lib/timezone";
import ContestCard from "./ContestCard";
import { refreshFreshness } from "./contestFreshness";
import Countdown from "./Countdown";
import FavoriteButton from "./FavoriteButton";
import {
  contestKey,
  getFavoritesSnapshot,
  parseFavorites,
  subscribeFavorites,
} from "@/lib/favorites";

type PlatformFilter = "all" | PlatformKey;
type ViewMode = "agenda" | "grid";

const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

const RANGE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "live", label: "Live now" },
  { value: "next24h", label: "Next 24h" },
  { value: "week", label: "This week" },
] as const;

type DateRangeFilter = (typeof RANGE_OPTIONS)[number]["value"];
type ContestStatus = "upcoming" | "live" | "ended";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

function parsePlatformParam(value: string | null): PlatformFilter | null {
  if (!value) return null;
  if (value === "all") return "all";
  return Object.hasOwn(PLATFORM_META, value) ? (value as PlatformKey) : null;
}

function parseRangeParam(value: string | null): DateRangeFilter | null {
  return RANGE_OPTIONS.some((option) => option.value === value)
    ? (value as DateRangeFilter)
    : null;
}

function parseViewParam(value: string | null): ViewMode | null {
  return value === "grid" || value === "agenda" ? value : null;
}

function parseFavoritesParam(value: string | null): boolean {
  return value === "1" || value === "true";
}

function statusAt(contest: Contest, now: number): ContestStatus {
  const start = new Date(contest.startTime).getTime();
  const end = new Date(contest.endTime).getTime();
  if (now < start) return "upcoming";
  if (now <= end) return "live";
  return "ended";
}

function matchesRange(contest: Contest, range: DateRangeFilter, now: number): boolean {
  if (range === "all") return true;
  const start = new Date(contest.startTime).getTime();
  const end = new Date(contest.endTime).getTime();

  if (range === "live") return start <= now && end >= now;
  if (range === "next24h") return start > now && start <= now + DAY_MS;
  return end >= now && start <= now + WEEK_MS;
}

export default function ContestsExplorer({
  contests,
  initialPlatform = "all",
  initialQuery = "",
  initialView = "agenda",
  initialRange = "all",
  initialFavorites = false,
  initialHighlight,
  lastRefreshAt = null,
  timeZone,
}: {
  contests: Contest[];
  initialPlatform?: PlatformFilter;
  initialQuery?: string;
  initialView?: ViewMode;
  initialRange?: DateRangeFilter;
  initialFavorites?: boolean;
  initialHighlight?: string;
  lastRefreshAt?: string | null;
  timeZone: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [platform, setPlatform] = useState<PlatformFilter>(initialPlatform);
  const [view, setView] = useState<ViewMode>(initialView);
  const [range, setRange] = useState<DateRangeFilter>(initialRange);
  const [savedOnly, setSavedOnly] = useState(initialFavorites);
  const [now, setNow] = useState(() => Date.now());
  const urlReadyRef = useRef(false);
  const favoritesRaw = useSyncExternalStore(
    subscribeFavorites,
    getFavoritesSnapshot,
    () => ""
  );
  const favorites = useMemo(() => parseFavorites(favoritesRaw), [favoritesRaw]);
  const [selected, setSelected] = useState<Contest | null>(() => {
    if (!initialHighlight) return null;
    return contests.find((contest) => `${contest.platformKey}:${contest.id}` === initialHighlight) ?? null;
  });
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!urlReadyRef.current) return;

    const params = new URLSearchParams();
    if (platform !== "all") params.set("platform", platform);
    const trimmedQuery = query.trim();
    if (trimmedQuery) params.set("q", trimmedQuery);
    if (view !== "agenda") params.set("view", view);
    if (range !== "all") params.set("range", range);
    if (savedOnly) params.set("favorites", "1");

    const search = params.toString();
    const next = search ? `${window.location.pathname}?${search}` : window.location.pathname;
    if (`${window.location.pathname}${window.location.search}` !== next) {
      window.history.replaceState(window.history.state, "", next);
    }
  }, [platform, query, view, range, savedOnly]);

  useEffect(() => {
    const applyLocation = () => {
      const params = new URLSearchParams(window.location.search);
      setPlatform(parsePlatformParam(params.get("platform")) ?? "all");
      setQuery(params.get("q") ?? "");
      setView(parseViewParam(params.get("view")) ?? "agenda");
      setRange(parseRangeParam(params.get("range")) ?? "all");
      setSavedOnly(parseFavoritesParam(params.get("favorites")));
    };

    // Initial state already comes from server searchParams; do not re-apply
    // location on mount (it can race with user input during hydration).
    // Mark URL sync ready on the next task and only apply location on back/forward.
    urlReadyRef.current = true;
    window.addEventListener("popstate", applyLocation);
    return () => window.removeEventListener("popstate", applyLocation);
  }, []);

  useEffect(() => {
    if (!selected) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selected]);

  const counts = useMemo(() => {
    const map = new Map<PlatformKey, number>();
    for (const contest of contests) {
      map.set(contest.platformKey, (map.get(contest.platformKey) ?? 0) + 1);
    }
    return map;
  }, [contests]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return contests
      .filter((contest) => {
        if (platform !== "all" && contest.platformKey !== platform) return false;
        if (savedOnly && !favorites.includes(contestKey(contest))) return false;
        if (!matchesRange(contest, range, now)) return false;
        if (!needle) return true;
        return `${contest.name} ${contest.platform} ${contest.type}`.toLowerCase().includes(needle);
      })
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }, [contests, platform, query, savedOnly, favorites, range, now]);

  const live = filtered.filter((contest) => statusAt(contest, now) === "live");
  const upcoming = filtered.filter((contest) => statusAt(contest, now) === "upcoming");

  const groups = useMemo(() => {
    const map = new Map<string, Contest[]>();
    for (const contest of upcoming) {
      const key = dayKey(contest.startTime, timeZone);
      const list = map.get(key) ?? [];
      list.push(contest);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [upcoming, timeZone]);

  const hasFilters = platform !== "all" || query.trim().length > 0 || savedOnly || range !== "all";
  const freshness = refreshFreshness(lastRefreshAt, now);
  const freshnessDotClass =
    freshness.state === "fresh"
      ? "bg-emerald-500"
      : freshness.state === "stale"
        ? "bg-amber-500"
        : "bg-muted";

  return (
    <div className="space-y-4">
      <div className="sticky top-16 z-20 -mx-4 border-b border-line bg-background px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 w-full sm:flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search contests or platforms…"
                aria-label="Search contests"
                className="field h-11 pl-10 sm:h-10"
              />
            </div>

            <div
              role="group"
              aria-label="View"
              className="flex shrink-0 items-center self-end rounded-md border border-line p-0.5 sm:self-auto"
            >
              <button
                type="button"
                onClick={() => setView("agenda")}
                aria-pressed={view === "agenda"}
                aria-label="Agenda view"
                className={`flex h-11 w-11 items-center justify-center rounded sm:h-8 sm:w-8 ${
                  view === "agenda" ? "bg-panel-2 text-ink" : "text-muted hover:text-ink"
                }`}
              >
                <Rows3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setView("grid")}
                aria-pressed={view === "grid"}
                aria-label="Grid view"
                className={`flex h-11 w-11 items-center justify-center rounded sm:h-8 sm:w-8 ${
                  view === "grid" ? "bg-panel-2 text-ink" : "text-muted hover:text-ink"
                }`}
              >
                <LayoutGrid className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Date range"
            className="flex flex-wrap items-center gap-1.5"
          >
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setRange(option.value)}
                aria-pressed={range === option.value}
                data-range={option.value}
                className={`chip min-h-11 justify-center px-3 sm:min-h-9 ${
                  range === option.value ? "chip-active" : ""
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Platform and saved filters"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() => setPlatform("all")}
              aria-pressed={platform === "all"}
              className={`chip min-h-11 justify-center px-3 sm:min-h-9 ${
                platform === "all" ? "chip-active" : ""
              }`}
            >
              All
              <span className="tabular-nums">{contests.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setSavedOnly((value) => !value)}
              aria-pressed={savedOnly}
              className={`chip min-h-11 justify-center px-3 sm:min-h-9 ${
                savedOnly ? "chip-active" : ""
              }`}
            >
              <Star className="h-3.5 w-3.5" aria-hidden="true" />
              Saved
              <span className="tabular-nums">{favorites.length}</span>
            </button>
            {PLATFORM_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setPlatform(key)}
                aria-pressed={platform === key}
                data-platform={key}
                className={`chip min-h-11 justify-center px-3 sm:min-h-9 ${
                  platform === key ? "chip-active" : ""
                }`}
              >
                <span className="platform-dot" aria-hidden="true" />
                {PLATFORM_META[key].name}
                <span className="tabular-nums">{counts.get(key) ?? 0}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <p className="mono text-[11px] uppercase leading-[1.4] tracking-[0.12em] text-muted">
            {filtered.length} contest{filtered.length === 1 ? "" : "s"} · times in {timeZoneLabel(timeZone)}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-[1.4] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${freshnessDotClass}`}
                aria-hidden="true"
              />
              {freshness.label}
            </span>
            <span aria-hidden="true">·</span>
            <Link
              href="/status"
              className="inline-flex items-center gap-0.5 font-medium text-ink/80 underline-offset-4 transition-colors hover:text-ink hover:underline"
            >
              {freshness.state === "unknown" ? "Refresh status" : "Status"}
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </p>
        </div>
        <div className="flex items-center gap-3">
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setPlatform("all");
                setRange("all");
                setSavedOnly(false);
              }}
              className="inline-flex min-h-11 items-center text-[11px] font-medium text-muted underline underline-offset-4 hover:text-ink sm:min-h-0"
            >
              Clear
            </button>
          )}
          <a href="/api/calendar.ics" className="btn btn-ghost btn-sm min-h-11 sm:min-h-8">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export .ics
          </a>
        </div>
      </div>

      {live.length > 0 && (
        <section className="panel overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
            <span className="status-live mono text-[11px] uppercase leading-none tracking-[0.08em]">
              LIVE NOW
            </span>
          </div>
          <div className="divide-y divide-line">
            {live.map((contest) => (
              <button
                key={`${contest.platformKey}-${contest.id}`}
                type="button"
                onClick={() => setSelected(contest)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-panel-2"
              >
                <span className="platform-dot" data-platform={contest.platformKey} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{contest.name}</span>
                  <span className="mono block text-[11px] uppercase leading-[1.4] tracking-[0.08em] text-muted">
                    {contest.platform} · ends {formatTime(contest.endTime, timeZone)}
                  </span>
                </span>
                <Countdown
                  startTime={contest.endTime}
                  className="mono text-[11px] tabular-nums text-signal"
                />
                <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      {filtered.length === 0 ? (
        <div className="panel flex flex-col items-center gap-4 px-6 py-16 text-center">
          <p className="text-base font-medium">No contests match this view.</p>
          <p className="max-w-md text-sm text-muted">
            Try another date range, platform, or search. Sources refresh every five minutes.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setPlatform("all");
              setRange("all");
              setSavedOnly(false);
            }}
            className="btn btn-signal min-h-11"
          >
            Clear filters
          </button>
        </div>
      ) : view === "grid" ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((contest) => (
            <ContestCard
              key={`${contest.platformKey}-${contest.id}`}
              contest={contest}
              timeZone={timeZone}
            />
          ))}
        </div>
      ) : (
        groups.length > 0 && (
          <div className="border-t border-line">
            {groups.map(([day, items]) => (
              <section key={day} className="grid gap-3 border-b border-line py-5 sm:grid-cols-[132px_1fr] sm:gap-6">
                <div>
                  <p className="mono text-[11px] font-medium uppercase leading-[1.4] tracking-[0.1em]">
                    {formatDate(items[0].startTime, timeZone)}
                  </p>
                  <p className="mono mt-1 text-[11px] uppercase leading-[1.4] tracking-[0.08em] text-muted">
                    {items.length} round{items.length === 1 ? "" : "s"}
                  </p>
                </div>

                <div className="divide-y divide-line/70">
                  {items.map((contest) => (
                    <button
                      key={`${contest.platformKey}-${contest.id}`}
                      type="button"
                      onClick={() => setSelected(contest)}
                      data-platform={contest.platformKey}
                      className="group grid w-full grid-cols-[64px_12px_1fr_auto_16px] items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-panel"
                    >
                      <span className="mono whitespace-nowrap text-[11px] tabular-nums text-muted">
                        {formatTime(contest.startTime, timeZone)}
                      </span>
                      <span className="platform-dot" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium group-hover:text-signal">
                          {contest.name}
                        </span>
                        <span className="mono block text-[11px] uppercase leading-[1.4] tracking-[0.08em] text-muted">
                          {contest.platform} · {contest.type} · {formatDuration(contest.duration)}
                        </span>
                      </span>
                      <Countdown
                        startTime={contest.startTime}
                        className="mono text-[11px] tabular-nums text-muted"
                      />
                      <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      )}

      {selected && (
        <div className="fixed inset-0 z-[90] flex justify-end">
          <button
            type="button"
            aria-label="Close contest details"
            className="absolute inset-0 bg-black/55"
            onClick={() => setSelected(null)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={selected.name}
            className="relative h-full w-full max-w-md overflow-y-auto border-l border-line bg-panel p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <span className="eyebrow" data-platform={selected.platformKey}>
                <span className="mr-2 inline-block platform-dot align-middle" aria-hidden="true" />
                {selected.platform}
              </span>
              <div className="flex items-center gap-1">
                <FavoriteButton contestKey={contestKey(selected)} />
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setSelected(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-line text-muted hover:text-ink"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <h2 className="display mt-6 text-2xl font-semibold leading-tight tracking-tight">
              {selected.name}
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="chip">{selected.type}</span>
              {selected.difficulty && selected.difficulty !== "Unknown" && (
                <span
                  className="chip"
                  title="Estimated from the contest name; not official"
                  aria-label={`Estimated level: ${selected.difficulty}. Inferred from the contest name, not official.`}
                >
                  Est. level: {selected.difficulty}
                </span>
              )}
            </div>

            <dl className="mt-6 divide-y divide-line border-y border-line">
              <DetailRow label="Date" value={formatDate(selected.startTime, timeZone)} />
              <DetailRow
                label="Start"
                value={`${formatTime(selected.startTime, timeZone)} ${timeZoneLabel(timeZone)}`}
              />
              <DetailRow label="Duration" value={formatDuration(selected.duration)} />
              <DetailRow label="Status" value={statusAt(selected, now)} />
            </dl>

            <div className="mt-6">
              <p className="eyebrow">Starts in</p>
              <Countdown
                startTime={selected.startTime}
                className="mono mt-1 block text-3xl font-medium tabular-nums text-signal"
              />
            </div>

            {selected.description && (
              <p className="mt-6 text-sm leading-relaxed text-muted">{selected.description}</p>
            )}

            <div className="mt-7 grid gap-2">
              <a href={selected.url} target="_blank" rel="noopener noreferrer" className="btn btn-signal w-full">
                Open contest
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href={getGoogleCalendarUrl(selected)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline w-full"
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Add to calendar
              </a>
              <Link href="/alerts" className="btn btn-outline w-full">
                <Bell className="h-4 w-4" aria-hidden="true" />
                Set a reminder
              </Link>
              <Link
                href={`/contests/${selected.platformKey}/${encodeURIComponent(String(selected.id))}`}
                className="btn btn-ghost w-full"
              >
                View full page
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="eyebrow">{label}</dt>
      <dd className="text-[13px] font-medium">{value}</dd>
    </div>
  );
}
