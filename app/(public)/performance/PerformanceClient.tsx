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
import { ChevronDown, Copy, Plus } from "lucide-react";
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
    <div className="min-w-0 pb-16 sm:pb-20">
      <section className="border-b border-line">
        <div className="cr-container grid min-w-0 items-start gap-8 pb-10 pt-10 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:items-end lg:gap-12 lg:pb-12 lg:pt-14">
          <div className="min-w-0 cr-rise">
            <p className="cr-kicker">Performance tracker</p>
            <h1 className="display mt-5 text-[clamp(2.7rem,5.6vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              Multi-Platform <span className="text-signal">Performance</span>
            </h1>
            <p className="cr-lede mt-5">
              Every rating, contest, and practice gap across five platforms — one
              shareable view.
            </p>
          </div>

          <div className="cr-surface-glass relative min-w-0 p-5 cr-rise cr-rise-1 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="eyebrow">Add a handle</p>
              <span className="mono text-[10px] tracking-wider text-muted">
                {entries.length}/{MAX_PERFORMANCE_HANDLES} selected
              </span>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3" noValidate>
              <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,150px)_minmax(0,1fr)]">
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
                      className="field h-10 w-full appearance-none pl-8 pr-8"
                    >
                      {PERFORMANCE_PLATFORMS.map((key) => (
                        <option key={key} value={key}>
                          {PERFORMANCE_PLATFORM_META[key].label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                      aria-hidden="true"
                    />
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
              </div>

              <button type="submit" className="btn btn-signal h-10 w-full">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add handle
              </button>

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
                  className="border-l-2 border-hot pl-2.5 text-xs leading-relaxed text-hot"
                >
                  {formError}
                </p>
              )}
            </form>

            {recent.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] text-muted">Recent</span>
                {recent.map((item) => {
                  const meta = PERFORMANCE_PLATFORM_META[item.platform];
                  return (
                    <button
                      key={`${item.platform}:${item.normalizedHandle}`}
                      type="button"
                      data-platform={item.platform}
                      onClick={() => addSelection(item.platform, item.handle)}
                      className="chip max-w-full transition-colors hover:border-signal hover:text-foreground"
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
                      className="font-medium text-signal hover:underline"
                    >
                      profile
                    </Link>
                    .
                  </>
                ) : (
                  <>
                    <Link
                      href="/login"
                      className="font-medium text-signal hover:underline"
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
        </div>
      </section>

      {entries.length === 0 ? (
        <section
          className="cr-container pt-8 sm:pt-10"
          aria-labelledby="performance-empty-heading"
        >
          <div className="border-t border-line pt-8">
            <p className="eyebrow">Start with one handle</p>
            <h2
              id="performance-empty-heading"
              className="display mt-2 text-[clamp(2.2rem,4.4vw,3.4rem)] font-bold leading-[0.96] tracking-[-0.055em]"
            >
              One handle. Every rating.
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
              Add a public handle above to see your platform card, rating curve,
              contest rhythm, and practice gaps.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[11px] text-muted">Examples</span>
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
                    className="chip transition-colors hover:border-signal hover:text-foreground"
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
        <div className="cr-container space-y-10 pt-8 sm:pt-10">
          {readyProfiles.length > 0 && <StatsGrid insights={insights} />}

          <section className="min-w-0" aria-label="Platform profiles">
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

          {readyProfiles.length > 0 && (
            <>
              <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                <RatingProgressChart insights={insights} />
                <ContestActivityChart insights={insights} />
              </div>
              <InsightsPanel insights={insights} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
