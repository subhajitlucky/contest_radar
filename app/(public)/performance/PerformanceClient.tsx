"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { Copy, Plus, TrendingUp } from "lucide-react";
import {
  MAX_PERFORMANCE_HANDLES,
  PERFORMANCE_PLATFORMS,
  PERFORMANCE_PLATFORM_META,
  RECENT_PERFORMANCE_STORAGE_KEY,
  buildPerformanceInsights,
  coercePerformanceProfile,
  mergeRecentPerformanceSelection,
  parsePerformanceQuery,
  parseRecentPerformanceSelections,
  performanceSharePath,
  serializePerformanceQuery,
  validatePerformanceHandle,
  type AdapterErrorType,
  type PerformancePlatform,
  type PerformanceProfile,
  type PerformanceSelection,
} from "@/lib/performance";
import PlatformCard from "./PlatformCard";
import {
  ContestActivityChart,
  RatingProgressChart,
} from "./PerformanceCharts";
import { InsightsPanel, StatsGrid } from "./PerformancePanels";

interface PerformanceEntry {
  selection: PerformanceSelection;
  status: "loading" | "ready" | "error";
  profile?: PerformanceProfile;
  error?: string;
  errorType?: AdapterErrorType;
  warning?: string;
}

const EXAMPLE_HANDLES: readonly { platform: PerformancePlatform; handle: string }[] = [
  { platform: "codeforces", handle: "tourist" },
  { platform: "atcoder", handle: "tourist" },
  { platform: "leetcode", handle: "neal" },
];

function entryKey(selection: { platform: string; normalizedHandle: string }): string {
  return `${selection.platform}:${selection.normalizedHandle}`;
}

function platformIndex(platform: PerformancePlatform): number {
  return PERFORMANCE_PLATFORMS.indexOf(platform);
}

function sortEntries(entries: PerformanceEntry[]): PerformanceEntry[] {
  return [...entries].sort(
    (a, b) =>
      platformIndex(a.selection.platform) - platformIndex(b.selection.platform),
  );
}

export default function PerformanceClient({
  initialSelections,
  signedIn,
}: {
  initialSelections: PerformanceSelection[];
  signedIn: boolean;
}) {
  const [entries, setEntries] = useState<PerformanceEntry[]>(() =>
    sortEntries(
      initialSelections
        .slice(0, MAX_PERFORMANCE_HANDLES)
        .map((selection) => ({ selection, status: "loading" })),
    ),
  );
  const [platform, setPlatform] = useState<PerformancePlatform>("codeforces");
  const [handleInput, setHandleInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [recent, setRecent] = useState<PerformanceSelection[]>([]);
  const [mounted, setMounted] = useState(false);
  const [copied, setCopied] = useState(false);

  const requestSeq = useRef(0);
  const activeRequests = useRef(new Map<string, number>());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    // Reconcile the shareable query on the client as well (safe in effect so
    // SSR markup and first client render always match).
    const fromUrl = parsePerformanceQuery(window.location.search);
    if (fromUrl.length > 0) {
      setEntries((current) => {
        if (current.length > 0) return current;
        return sortEntries(
          fromUrl
            .slice(0, MAX_PERFORMANCE_HANDLES)
            .map((selection) => ({ selection, status: "loading" })),
        );
      });
    }

    try {
      const raw = window.localStorage.getItem(RECENT_PERFORMANCE_STORAGE_KEY);
      setRecent(parseRecentPerformanceSelections(raw));
    } catch {
      // localStorage may be unavailable; recent handles are optional.
    }

    setMounted(true);
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const rememberRecent = useCallback((selection: PerformanceSelection) => {
    setRecent((current) => {
      const next = mergeRecentPerformanceSelection(current, selection);
      try {
        window.localStorage.setItem(
          RECENT_PERFORMANCE_STORAGE_KEY,
          JSON.stringify(
            next.map((item) => ({
              platform: item.platform,
              handle: item.handle,
            })),
          ),
        );
      } catch {
        // Ignore storage quota/privacy mode errors.
      }
      return next;
    });
  }, []);

  const startFetch = useCallback(
    async (selection: PerformanceSelection) => {
      const key = entryKey(selection);
      if (activeRequests.current.has(key)) return;

      const requestId = requestSeq.current + 1;
      requestSeq.current = requestId;
      activeRequests.current.set(key, requestId);

      try {
        const response = await fetch(
          `/api/performance?platform=${encodeURIComponent(
            selection.platform,
          )}&handle=${encodeURIComponent(selection.handle)}`,
          {
            headers: { Accept: "application/json" },
            cache: "no-store",
          },
        );

        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        if (activeRequests.current.get(key) !== requestId) return;
        activeRequests.current.delete(key);
        if (!mountedRef.current) return;

        const body =
          payload && typeof payload === "object" && !Array.isArray(payload)
            ? (payload as Record<string, unknown>)
            : {};
        const profile = coercePerformanceProfile(
          body.profile,
          selection.platform,
          selection.normalizedHandle,
        );

        if (response.ok && body.ok === true && profile) {
          const warning =
            typeof body.warning === "string" && body.warning.trim()
              ? body.warning.trim()
              : undefined;
          setEntries((current) =>
            current.map((entry) =>
              entryKey(entry.selection) === key
                ? { selection: entry.selection, status: "ready", profile, warning }
                : entry,
            ),
          );
          rememberRecent(selection);
          return;
        }

        const rawType = body.errorType;
        const errorType: AdapterErrorType =
          rawType === "not_found" ||
          rawType === "invalid" ||
          rawType === "unavailable"
            ? rawType
            : response.status === 404
              ? "not_found"
              : "unavailable";
        const message =
          typeof body.error === "string" && body.error.trim()
            ? body.error.trim()
            : response.status === 404
              ? "Handle not found."
              : response.status === 429
                ? "Too many requests. Wait a moment and try again."
                : "Could not load that profile. Try again shortly.";

        setEntries((current) =>
          current.map((entry) =>
            entryKey(entry.selection) === key
              ? {
                  selection: entry.selection,
                  status: "error",
                  error: message,
                  errorType,
                }
              : entry,
          ),
        );
      } catch {
        if (activeRequests.current.get(key) !== requestId) return;
        activeRequests.current.delete(key);
        if (!mountedRef.current) return;
        setEntries((current) =>
          current.map((entry) =>
            entryKey(entry.selection) === key
              ? {
                  selection: entry.selection,
                  status: "error",
                  error: "Network error. Check your connection and try again.",
                  errorType: "unavailable",
                }
              : entry,
          ),
        );
      }
    },
    [rememberRecent],
  );

  useEffect(() => {
    for (const entry of entries) {
      if (entry.status === "loading") {
        const key = entryKey(entry.selection);
        if (!activeRequests.current.has(key)) {
          void startFetch(entry.selection);
        }
      }
    }
  }, [entries, startFetch]);

  const addSelection = (platformValue: string, rawHandle: string): boolean => {
    setFormError(null);
    setCopied(false);
    const validation = validatePerformanceHandle(platformValue, rawHandle);
    if (!validation.ok) {
      setFormError(validation.error);
      return false;
    }

    const selection: PerformanceSelection = {
      platform: validation.platform,
      handle: validation.handle,
      normalizedHandle: validation.normalizedHandle,
    };
    const key = entryKey(selection);
    const existingSame = entries.find(
      (entry) => entryKey(entry.selection) === key,
    );

    if (existingSame) {
      if (existingSame.status === "error") {
        activeRequests.current.delete(key);
        setEntries((current) =>
          current.map((entry) =>
            entryKey(entry.selection) === key
              ? { selection: entry.selection, status: "loading" }
              : entry,
          ),
        );
      }
      setHandleInput("");
      return true;
    }

    const remainingCount = entries.filter(
      (entry) => entry.selection.platform !== selection.platform,
    ).length;
    if (remainingCount >= MAX_PERFORMANCE_HANDLES) {
      setFormError(
        `You can compare up to ${MAX_PERFORMANCE_HANDLES} platforms at once. Remove one before adding another.`,
      );
      return false;
    }

    for (const entry of entries) {
      if (entry.selection.platform === selection.platform) {
        activeRequests.current.delete(entryKey(entry.selection));
      }
    }

    setEntries((current) => {
      const filtered = current.filter(
        (entry) => entry.selection.platform !== selection.platform,
      );
      return sortEntries([...filtered, { selection, status: "loading" }]);
    });
    setHandleInput("");
    return true;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    addSelection(platform, handleInput);
  };

  const retryEntry = (selection: PerformanceSelection) => {
    const key = entryKey(selection);
    activeRequests.current.delete(key);
    setEntries((current) =>
      current.map((entry) =>
        entryKey(entry.selection) === key
          ? { selection: entry.selection, status: "loading" }
          : entry,
      ),
    );
  };

  const removeEntry = (selection: PerformanceSelection) => {
    const key = entryKey(selection);
    activeRequests.current.delete(key);
    setEntries((current) =>
      current.filter((entry) => entryKey(entry.selection) !== key),
    );
    setCopied(false);
  };

  const readyProfiles = useMemo(
    () =>
      entries
        .filter(
          (
            entry,
          ): entry is PerformanceEntry & { profile: PerformanceProfile } =>
            entry.status === "ready" && entry.profile !== undefined,
        )
        .map((entry) => entry.profile),
    [entries],
  );

  const insights = useMemo(
    () => buildPerformanceInsights(readyProfiles),
    [readyProfiles],
  );

  const serializedQuery = useMemo(
    () =>
      serializePerformanceQuery(entries.map((entry) => entry.selection)),
    [entries],
  );

  useEffect(() => {
    if (!mounted) return;
    const nextPath = serializedQuery
      ? `/performance?${serializedQuery}`
      : "/performance";
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== nextPath) {
      window.history.replaceState(null, "", nextPath);
    }
  }, [mounted, serializedQuery]);

  const handleCopy = async () => {
    const path = performanceSharePath(entries.map((entry) => entry.selection));
    const url = `${window.location.origin}${path}`;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard is unavailable");
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setFormError(null);
    } catch {
      setCopied(false);
      setFormError(
        "Could not copy the link automatically — copy the URL from the address bar.",
      );
    }
  };

  const currentMeta = PERFORMANCE_PLATFORM_META[platform];

  return (
    <div className="min-w-0 pb-16">
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <TrendingUp className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Performance tracker
          </p>
          <h1 className="display mt-4 max-w-4xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Multi-Platform <span className="serif-accent">Performance</span>
          </h1>
          <p className="display mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            One handle. <span className="serif-accent">Every rating.</span>
          </p>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Track ratings, contest rhythm, and practice gaps across Codeforces,
            AtCoder, LeetCode, CodeChef, and HackerRank in one shareable view.
            Free, no login required.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="chip">5 platforms</span>
            <span className="chip">Shareable URL</span>
            <span className="chip">Free</span>
          </div>
        </div>
      </section>

      <section className="px-4 pt-6 sm:px-6 lg:px-8">
        <div className="panel min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="eyebrow">Add a handle</p>
              <h2 className="mt-1 text-base font-semibold tracking-tight">
                Compare up to {MAX_PERFORMANCE_HANDLES} platforms
              </h2>
            </div>
            <span className="mono text-[10px] uppercase tracking-wider text-muted">
              {entries.length}/{MAX_PERFORMANCE_HANDLES} selected
            </span>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3" noValidate>
            <div className="grid min-w-0 gap-3 sm:grid-cols-[170px_minmax(0,1fr)_auto] sm:items-end">
              <div className="min-w-0">
                <label
                  htmlFor="performance-platform"
                  className="eyebrow mb-1.5 block"
                >
                  Platform
                </label>
                <div className="relative" data-platform={platform}>
                  <span
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  >
                    <span className="platform-dot block" />
                  </span>
                  <select
                    id="performance-platform"
                    value={platform}
                    onChange={(event) => {
                      setPlatform(event.target.value as PerformancePlatform);
                      setFormError(null);
                    }}
                    className="field h-10 w-full appearance-none pl-8"
                  >
                    {PERFORMANCE_PLATFORMS.map((key) => (
                      <option key={key} value={key}>
                        {PERFORMANCE_PLATFORM_META[key].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="performance-handle"
                  className="eyebrow mb-1.5 block"
                >
                  Handle
                </label>
                <input
                  id="performance-handle"
                  value={handleInput}
                  onChange={(event) => {
                    setHandleInput(event.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={currentMeta.placeholder}
                  className="field h-10"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={64}
                  aria-describedby="performance-handle-hint"
                  aria-invalid={formError ? true : undefined}
                />
              </div>

              <button
                type="submit"
                className="btn btn-signal h-10 w-full sm:w-auto"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add handle
              </button>
            </div>

            <p
              id="performance-handle-hint"
              className="text-[11px] leading-relaxed text-muted"
            >
              {currentMeta.label}: {currentMeta.handleHint}
            </p>

            {formError && (
              <p
                id="performance-add-error"
                role="alert"
                className="rounded-lg border border-hot/40 bg-panel-2 px-3 py-2 text-xs text-hot"
              >
                {formError}
              </p>
            )}
          </form>

          {recent.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="eyebrow">Recent</span>
              {recent.map((item) => {
                const meta = PERFORMANCE_PLATFORM_META[item.platform];
                return (
                  <button
                    key={`${item.platform}:${item.normalizedHandle}`}
                    type="button"
                    data-platform={item.platform}
                    onClick={() => addSelection(item.platform, item.handle)}
                    className="chip max-w-full normal-case tracking-normal transition-colors hover:border-signal hover:text-ink"
                    title={`Add ${meta.label} handle ${item.handle}`}
                    aria-label={`Add ${meta.label} handle ${item.handle}`}
                  >
                    <span className="platform-dot" aria-hidden="true" />
                    <span className="truncate">{meta.label}</span>
                    <span className="mono truncate text-[10px] text-muted">
                      {item.handle}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <p className="min-w-0 text-[11px] leading-relaxed text-muted">
              {signedIn ? (
                <>
                  Signed in — manage saved handles on your{" "}
                  <Link
                    href="/profile"
                    className="font-semibold text-signal hover:underline"
                  >
                    profile
                  </Link>
                  .
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="font-semibold text-signal hover:underline"
                  >
                    Sign in
                  </Link>{" "}
                  to save handles on your profile.
                </>
              )}
            </p>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={handleCopy}
                className="btn btn-outline btn-sm"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copied ? "Link copied" : "Copy share link"}
              </button>
            )}
          </div>
          <p className="sr-only" role="status" aria-live="polite">
            {copied ? "Share link copied to clipboard." : ""}
          </p>
        </div>
      </section>

      {entries.length === 0 ? (
        <section
          className="px-4 pt-4 sm:px-6 lg:px-8"
          aria-labelledby="performance-empty-heading"
        >
          <div className="panel min-w-0 p-6 sm:p-8">
            <p className="eyebrow">Start with one handle</p>
            <h2
              id="performance-empty-heading"
              className="display mt-2 text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              One handle. Every rating.
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
              Add a public handle above to preview a platform card, normalized
              rating chart, contest activity, and practice gaps. The URL updates
              automatically so you can share the comparison.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="eyebrow">Examples</span>
              {EXAMPLE_HANDLES.map((example) => {
                const meta = PERFORMANCE_PLATFORM_META[example.platform];
                return (
                  <button
                    key={`${example.platform}-${example.handle}`}
                    type="button"
                    data-platform={example.platform}
                    onClick={() => {
                      setPlatform(example.platform);
                      addSelection(example.platform, example.handle);
                    }}
                    className="chip normal-case tracking-normal transition-colors hover:border-signal hover:text-ink"
                  >
                    <span className="platform-dot" aria-hidden="true" />
                    <span>{meta.label}</span>
                    <span className="mono text-[10px] text-muted">
                      {example.handle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <>
          {readyProfiles.length > 0 && (
            <>
              <div className="px-4 pt-4 sm:px-6 lg:px-8">
                <StatsGrid insights={insights} />
              </div>
              <div className="grid min-w-0 gap-4 px-4 pt-4 sm:px-6 lg:grid-cols-2 lg:px-8">
                <RatingProgressChart insights={insights} />
                <ContestActivityChart insights={insights} />
              </div>
              <div className="px-4 pt-4 sm:px-6 lg:px-8">
                <InsightsPanel insights={insights} />
              </div>
            </>
          )}

          <section
            className="px-4 pt-4 sm:px-6 lg:px-8"
            aria-label="Platform profiles"
          >
            <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {entries.map((entry) => (
                <PlatformCard
                  key={entryKey(entry.selection)}
                  selection={entry.selection}
                  status={entry.status}
                  profile={entry.profile}
                  error={entry.error}
                  warning={entry.warning}
                  onRetry={retryEntry}
                  onRemove={removeEntry}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
