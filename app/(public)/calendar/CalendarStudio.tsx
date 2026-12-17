"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  PLATFORM_META,
  getGoogleCalendarUrl,
  type Contest,
  type PlatformKey,
} from "@/lib/contestService";
import {
  CALENDAR_PREFS_KEY,
  DEFAULT_CALENDAR_PREFS,
  PLATFORM_KEYS,
  buildCalendarFeedMeta,
  buildCalendarFeedPath,
  buildClashMap,
  computeCalendarSelection,
  filterCalendarContests,
  normalizePlatforms,
  parseCalendarPrefs,
  suggestConflictFreeExclusions,
  type CalendarWindowDays,
} from "@/lib/calendarPlan";
import {
  getFavoritesSnapshot,
  parseFavorites,
  subscribeFavorites,
} from "@/lib/favorites";
import { buildCalendar, toICSDate } from "@/lib/ics";
import AgendaPreview from "./AgendaPreview";
import CalendarControls from "./CalendarControls";
import {
  EmptyView,
  ErrorPanel,
  LoadingPanel,
  NoContestsPanel,
} from "./CalendarStates";
import CalendarSummary from "./CalendarSummary";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; contests: Contest[] };

const EMPTY_CONTESTS: Contest[] = [];

function isContestLike(value: unknown): value is Contest {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;

  return (
    (typeof candidate.id === "string" || typeof candidate.id === "number") &&
    typeof candidate.name === "string" &&
    typeof candidate.platform === "string" &&
    typeof candidate.platformKey === "string" &&
    Object.hasOwn(PLATFORM_META, candidate.platformKey) &&
    typeof candidate.startTime === "string" &&
    Number.isFinite(Date.parse(candidate.startTime)) &&
    typeof candidate.endTime === "string" &&
    Number.isFinite(Date.parse(candidate.endTime)) &&
    typeof candidate.duration === "number" &&
    typeof candidate.type === "string" &&
    typeof candidate.url === "string"
  );
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard?.writeText &&
      window.isSecureContext
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy selection-based copy path.
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-1000px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

export default function CalendarStudio({ timeZone }: { timeZone: string }) {
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [platforms, setPlatforms] = useState<PlatformKey[]>(() => [
    ...DEFAULT_CALENDAR_PREFS.platforms,
  ]);
  const [windowDays, setWindowDays] = useState<CalendarWindowDays>(
    DEFAULT_CALENDAR_PREFS.days
  );
  const [savedOnly, setSavedOnly] = useState(false);
  const [excludedKeys, setExcludedKeys] = useState<Set<string>>(
    () => new Set<string>()
  );
  const [prefsReady, setPrefsReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [origin, setOrigin] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [copiedFeed, setCopiedFeed] = useState(false);
  const [copiedGoogle, setCopiedGoogle] = useState(false);
  const feedbackTimer = useRef<number | null>(null);

  // Fetch the live public schedule on mount and on explicit retry.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoadState({ status: "loading" });

    async function load() {
      try {
        const response = await fetch("/api/contests", {
          signal: controller.signal,
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(
            `The schedule API responded with status ${response.status}.`
          );
        }
        const payload: unknown = await response.json();
        if (
          !payload ||
          typeof payload !== "object" ||
          !Array.isArray((payload as { data?: unknown }).data)
        ) {
          throw new Error("The schedule API returned an unexpected response.");
        }

        const body = payload as { data: unknown[] };
        const contests = body.data.filter(isContestLike);
        if (!active) return;

        setLoadState({ status: "ready", contests });
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setLoadState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "The schedule request failed.",
        });
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  // Restore saved studio preferences after hydration, then persist changes.
  useEffect(() => {
    try {
      const prefs = parseCalendarPrefs(
        window.localStorage.getItem(CALENDAR_PREFS_KEY)
      );
      setPlatforms(prefs.platforms);
      setWindowDays(prefs.days);
    } catch {
      // Storage can be blocked; defaults remain active.
    }
    setPrefsReady(true);
  }, []);

  useEffect(() => {
    if (!prefsReady) return;
    try {
      window.localStorage.setItem(
        CALENDAR_PREFS_KEY,
        JSON.stringify({ platforms, days: windowDays })
      );
    } catch {
      // Ignore storage failures so the studio stays usable.
    }
  }, [prefsReady, platforms, windowDays]);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimer.current !== null) {
        window.clearTimeout(feedbackTimer.current);
      }
    };
  }, []);

  const favoritesRaw = useSyncExternalStore(
    subscribeFavorites,
    getFavoritesSnapshot,
    () => ""
  );
  const favoriteKeys = useMemo(
    () => parseFavorites(favoritesRaw),
    [favoritesRaw]
  );

  const allContests =
    loadState.status === "ready" ? loadState.contests : EMPTY_CONTESTS;

  // Counts per platform ignore the platform selection itself so chip counts
  // preview what each platform would contribute to the current window.
  const baseInWindow = useMemo(
    () =>
      filterCalendarContests(allContests, {
        platforms: null,
        days: windowDays,
        favoritesOnly: savedOnly,
        favoriteKeys,
        now,
      }),
    [allContests, windowDays, savedOnly, favoriteKeys, now]
  );

  const platformCounts = useMemo(() => {
    const counts: Partial<Record<PlatformKey, number>> = {};
    for (const contest of baseInWindow) {
      counts[contest.platformKey] = (counts[contest.platformKey] ?? 0) + 1;
    }
    return counts;
  }, [baseInWindow]);

  const filtered = useMemo(
    () =>
      filterCalendarContests(allContests, {
        platforms,
        days: windowDays,
        favoritesOnly: savedOnly,
        favoriteKeys,
        now,
      }),
    [allContests, platforms, windowDays, savedOnly, favoriteKeys, now]
  );

  const selection = useMemo(
    () => computeCalendarSelection(filtered, excludedKeys),
    [filtered, excludedKeys]
  );

  const clashMap = useMemo(
    () => buildClashMap(selection.clashes),
    [selection.clashes]
  );

  const feedMeta = useMemo(
    () => buildCalendarFeedMeta(platforms, windowDays),
    [platforms, windowDays]
  );

  const feedUrl = origin
    ? `${origin}${buildCalendarFeedPath(platforms, windowDays)}`
    : buildCalendarFeedPath(platforms, windowDays);

  function flashFeedback(kind: "feed" | "google", message: string) {
    setAnnouncement(message);
    if (kind === "feed") setCopiedFeed(true);
    else setCopiedGoogle(true);

    if (feedbackTimer.current !== null) {
      window.clearTimeout(feedbackTimer.current);
    }
    feedbackTimer.current = window.setTimeout(() => {
      setCopiedFeed(false);
      setCopiedGoogle(false);
      feedbackTimer.current = null;
    }, 2600);
  }

  function handleTogglePlatform(key: PlatformKey) {
    setPlatforms((current) => {
      const next = current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key];
      return normalizePlatforms(next);
    });
  }

  function handleSelectAllPlatforms() {
    setPlatforms([...PLATFORM_KEYS]);
  }

  function handleToggleContest(key: string) {
    setExcludedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handleIncludeAll() {
    setExcludedKeys(new Set<string>());
    setAnnouncement("All rounds in view are included.");
  }

  function handleResolveClashes() {
    const exclusions = suggestConflictFreeExclusions(selection.included);
    if (exclusions.length === 0) {
      setAnnouncement("No overlapping rounds to skip.");
      return;
    }

    setExcludedKeys((current) => new Set([...current, ...exclusions]));
    const kept = selection.included.length - exclusions.length;
    setAnnouncement(
      `Skipped ${exclusions.length} overlapping round${
        exclusions.length === 1 ? "" : "s"
      }. ${kept} non-overlapping round${kept === 1 ? "" : "s"} kept.`
    );
  }

  function handleResetStudio() {
    setPlatforms([...PLATFORM_KEYS]);
    setWindowDays(DEFAULT_CALENDAR_PREFS.days);
    setSavedOnly(false);
    setExcludedKeys(new Set<string>());
    setAnnouncement("Studio reset to defaults.");
  }

  function handleDownloadIcs() {
    if (selection.included.length === 0) return;

    const stamp = toICSDate(new Date().toISOString());
    const ics = buildCalendar(
      selection.included,
      stamp,
      feedMeta.calendarName
    );
    const blob = new Blob([ics], {
      type: "text/calendar;charset=utf-8",
    });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = feedMeta.filename;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

    setAnnouncement(
      `Downloaded ${feedMeta.filename} with ${selection.included.length} round${
        selection.included.length === 1 ? "" : "s"
      }.`
    );
  }

  async function handleCopyFeedUrl() {
    if (platforms.length === 0) return;
    const url = `${window.location.origin}${buildCalendarFeedPath(
      platforms,
      windowDays
    )}`;
    const copied = await writeClipboard(url);
    if (copied) {
      flashFeedback("feed", "Feed URL copied to clipboard.");
    } else {
      setAnnouncement(
        "Couldn't copy automatically. Select the feed URL and copy it manually."
      );
    }
  }

  async function handleCopyGoogleLinks() {
    if (selection.included.length === 0) return;
    const links = selection.included
      .map((contest) => getGoogleCalendarUrl(contest))
      .join("\n");
    const copied = await writeClipboard(links);
    if (copied) {
      flashFeedback(
        "google",
        `Copied ${selection.included.length} Google Calendar link${
          selection.included.length === 1 ? "" : "s"
        }.`
      );
    } else {
      setAnnouncement(
        "Couldn't copy automatically. Use the Google Calendar link on each round instead."
      );
    }
  }

  const isReady = loadState.status === "ready";
  const hasNoContests =
    isReady && loadState.contests.length === 0;
  const showFilteredEmpty =
    isReady && loadState.contests.length > 0 && filtered.length === 0;
  const showAgenda = isReady && filtered.length > 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <CalendarControls
          platforms={platforms}
          windowDays={windowDays}
          savedOnly={savedOnly}
          favoriteCount={favoriteKeys.length}
          platformCounts={platformCounts}
          timeZone={timeZone}
          onTogglePlatform={handleTogglePlatform}
          onSelectAllPlatforms={handleSelectAllPlatforms}
          onWindowChange={setWindowDays}
          onSavedOnlyChange={setSavedOnly}
        />
      </div>

      <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
        <CalendarSummary
          includedCount={selection.included.length}
          visibleCount={filtered.length}
          metrics={selection.metrics}
          clashes={selection.clashes}
          feedUrl={feedUrl}
          platformsSelected={platforms.length > 0}
          onResolveClashes={handleResolveClashes}
          onDownloadIcs={handleDownloadIcs}
          onCopyFeedUrl={handleCopyFeedUrl}
          onCopyGoogleLinks={handleCopyGoogleLinks}
          announcement={announcement}
          copiedFeed={copiedFeed}
          copiedGoogle={copiedGoogle}
        />
      </div>

      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        {loadState.status === "loading" && <LoadingPanel />}

        {loadState.status === "error" && (
          <ErrorPanel
            message={loadState.message}
            onRetry={() => setAttempt((value) => value + 1)}
          />
        )}

        {hasNoContests && (
          <NoContestsPanel onRetry={() => setAttempt((value) => value + 1)} />
        )}

        {showFilteredEmpty && (
          <EmptyView
            platformsSelected={platforms.length > 0}
            savedOnly={savedOnly}
            windowDays={windowDays}
            onSelectAllPlatforms={handleSelectAllPlatforms}
            onShowAllRounds={() => setSavedOnly(false)}
            onExpandWindow={setWindowDays}
            onReset={handleResetStudio}
          />
        )}

        {showAgenda && (
          <AgendaPreview
            contests={filtered}
            timeZone={timeZone}
            now={now}
            clashMap={clashMap}
            clashes={selection.clashes}
            excludedKeys={excludedKeys}
            includedCount={selection.included.length}
            onToggleContest={handleToggleContest}
            onIncludeAll={handleIncludeAll}
            onResolveClashes={handleResolveClashes}
          />
        )}
      </div>
    </div>
  );
}
