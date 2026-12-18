"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Copy,
  Download,
  LoaderCircle,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  TriangleAlert,
} from "lucide-react";
import type { Contest, PlatformKey } from "@/lib/contestTypes";
import { PLATFORM_META } from "@/lib/contestTypes";
import { formatMinutesCompact } from "@/lib/calendarPlan";
import {
  DEFAULT_TIMEFOLD_OPTIONS,
  TIMEFOLD_PLATFORM_KEYS,
  TIMEFOLD_PRESETS,
  TIMEFOLD_WINDOW_OPTIONS,
  buildTimefoldApiPath,
  buildTimefoldIcsPath,
  buildTimefoldPlan,
  buildTimefoldQuery,
  formatTimefoldDateTime,
  formatTimefoldWeek,
  normalizeTimefoldOptions,
  parseTimefoldOptions,
  serializeTimefoldOptions,
  type TimefoldOptions,
  type TimefoldPlan,
  type TimefoldPlannedContest,
  type TimefoldSkippedContest,
  type TimefoldGuardedContest,
} from "@/lib/timefold";
import {
  TIMEZONE_COOKIE,
  TIMEZONE_EVENT,
  isValidTimeZone,
} from "@/lib/timezone";

const STORAGE_KEY = "cr-timefold:v1";

interface ContestsResponse {
  success?: boolean;
  data?: Contest[];
  error?: string;
}

type LoadState =
  | { status: "loading" }
  | { status: "ready"; contests: Contest[] }
  | { status: "error"; message: string };

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const REST_DAYS = [
  { value: 0, label: "No rest day" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
] as const;

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function readTimeZoneCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${TIMEZONE_COOKIE}=([^;]+)`)
  );
  if (!match) return null;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded && isValidTimeZone(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

function activePresetId(options: TimefoldOptions): string | null {
  const match = TIMEFOLD_PRESETS.find(
    (preset) =>
      preset.values.weeklyCap === options.weeklyCap &&
      preset.values.dailyMinutes === options.dailyMinutes &&
      preset.values.maxPerDay === options.maxPerDay &&
      preset.values.upsolveMinutes === options.upsolveMinutes
  );
  return match?.id ?? null;
}

function skipReasonText(
  item: TimefoldSkippedContest,
  plan: TimefoldPlan
): string {
  switch (item.reason) {
    case "overlap": {
      const names = item.blockedBy
        .map(
          (key) =>
            plan.selected.find((entry) => entry.key === key)?.contest.name ?? key
        )
        .filter(Boolean);
      return names.length > 0
        ? `Overlaps ${names.join(", ")}`
        : "Overlaps a better-ranked round";
    }
    case "weekly-cap":
      return `Weekly cap reached (${plan.options.weeklyCap} rounds)`;
    case "daily-cap":
      return `Daily cap reached (${plan.options.maxPerDay} round${
        plan.options.maxPerDay === 1 ? "" : "s"
      })`;
    case "daily-budget":
      return `Would exceed ${formatMinutesCompact(
        plan.options.dailyMinutes
      )}/day with the upsolve buffer`;
  }
}

function guardReasonText(
  item: TimefoldGuardedContest,
  options: TimefoldOptions
): string {
  if (item.reason === "rest-day") {
    return "Starts on your protected rest day";
  }
  return `Overlaps ${formatHour(options.sleepGuard.startHour)}–${formatHour(
    options.sleepGuard.endHour
  )} local sleep window`;
}

function PlannedRow({ item }: { item: TimefoldPlannedContest }) {
  return (
    <article className="panel-flat p-4 transition-colors hover:border-ink/20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <span
                className="platform-dot"
                data-platform={item.contest.platformKey}
                aria-hidden="true"
              />
              {item.contest.platform}
            </span>
            <span className="text-muted">·</span>
            <span className="text-muted">{item.contest.type}</span>
          </div>
          <h4 className="mt-1.5 text-base font-semibold leading-snug text-ink">
            <Link
              href={`/contests/${item.contest.platformKey}/${item.contest.id}`}
              className="hover:text-signal"
            >
              {item.contest.name}
            </Link>
          </h4>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {item.localDateLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              {item.startLocalTime}–{item.endLocalTime} (
              {formatMinutesCompact(item.durationMinutes)} round
              {item.budgetMinutes > item.durationMinutes
                ? ` + ${formatMinutesCompact(
                    item.budgetMinutes - item.durationMinutes
                  )} upsolve`
                : ""}
              )
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="chip">score {item.score}</span>
          <Link
            href={`/contests/${item.contest.platformKey}/${item.contest.id}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:border-ink/30 hover:text-ink"
            aria-label={`Open ${item.contest.name} details`}
          >
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {item.reasons.map((reason) => (
          <span key={reason} className="chip">
            {reason}
          </span>
        ))}
        {item.contest.difficulty && (
          <span className="chip">{item.contest.difficulty}</span>
        )}
      </div>
    </article>
  );
}

export default function TimefoldClient({
  initialTimeZone,
}: {
  initialTimeZone: string;
}) {
  const [options, setOptions] = useState<TimefoldOptions>(() =>
    normalizeTimefoldOptions({ timeZone: initialTimeZone })
  );
  const [hydrated, setHydrated] = useState(false);
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const requestRef = useRef(0);

  const loadContests = useCallback(async () => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    try {
      const response = await fetch("/api/contests", {
        headers: { Accept: "application/json" },
      });
      let payload: ContestsResponse | null = null;
      try {
        payload = (await response.json()) as ContestsResponse;
      } catch {
        payload = null;
      }
      if (requestId !== requestRef.current) return;
      if (!response.ok || !payload?.success || !Array.isArray(payload.data)) {
        setLoadState({
          status: "error",
          message:
            payload?.error ??
            "The live schedule could not be loaded right now. Try again in a moment.",
        });
        return;
      }
      setLoadState({ status: "ready", contests: payload.data });
    } catch {
      if (requestId !== requestRef.current) return;
      setLoadState({
        status: "error",
        message:
          "The live schedule could not be reached. Check your connection and retry.",
      });
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadContests();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      requestRef.current += 1;
    };
  }, [loadContests]);

  // Hydrate from shared URL / local storage / active timezone cookie.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      let next = normalizeTimefoldOptions({ timeZone: initialTimeZone });
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            next = normalizeTimefoldOptions({
              ...next,
              ...(parsed as Partial<TimefoldOptions>),
              timeZone: initialTimeZone,
            });
          }
        }
      } catch {
        // Storage can be unavailable; defaults remain active.
      }

      const cookieZone = readTimeZoneCookie();
      if (cookieZone) next = { ...next, timeZone: cookieZone };

      try {
        const search = new URLSearchParams(window.location.search);
        if (Array.from(search.keys()).length > 0) {
          if (!search.has("timeZone")) search.set("timeZone", next.timeZone);
          next = parseTimefoldOptions(search);
        }
      } catch {
        // Malformed query strings fall back to the hydrated defaults.
      }

      setOptions(next);
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialTimeZone]);

  // Persist options and keep the URL shareable.
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(options));
    } catch {
      // Ignore storage failures.
    }
    const query = serializeTimefoldOptions(options).toString();
    try {
      window.history.replaceState(null, "", `/timefold?${query}`);
    } catch {
      // History can be unavailable in embedded previews.
    }
  }, [hydrated, options]);

  // Follow the global timezone selector.
  useEffect(() => {
    const sync = () => {
      const zone = readTimeZoneCookie();
      if (!zone) return;
      setOptions((prev) =>
        prev.timeZone === zone ? prev : { ...prev, timeZone: zone }
      );
    };
    window.addEventListener(TIMEZONE_EVENT, sync);
    return () => window.removeEventListener(TIMEZONE_EVENT, sync);
  }, []);

  // Keep relative window labels fresh without re-fetching.
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const plan = useMemo(() => {
    if (loadState.status !== "ready") return null;
    return buildTimefoldPlan(loadState.contests, options, nowMs);
  }, [loadState, options, nowMs]);

  const activePreset = activePresetId(options);
  const icsHref = buildTimefoldIcsPath(options);
  const apiHref = buildTimefoldApiPath(options);

  function updateOptions(patch: Partial<TimefoldOptions>) {
    setOptions((prev) => normalizeTimefoldOptions({ ...prev, ...patch }));
  }

  function updateSleepGuard(patch: Partial<TimefoldOptions["sleepGuard"]>) {
    setOptions((prev) =>
      normalizeTimefoldOptions({
        ...prev,
        sleepGuard: { ...prev.sleepGuard, ...patch },
      })
    );
  }

  function togglePlatform(key: PlatformKey) {
    setOptions((prev) => {
      const selected = prev.platforms.includes(key);
      if (selected && prev.platforms.length === 1) return prev;
      const nextPlatforms = selected
        ? prev.platforms.filter((item) => item !== key)
        : [...prev.platforms, key];
      return normalizeTimefoldOptions({ ...prev, platforms: nextPlatforms });
    });
  }

  function applyPreset(presetId: string) {
    const preset = TIMEFOLD_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    updateOptions({ ...preset.values });
  }

  function resetOptions() {
    setOptions(
      normalizeTimefoldOptions({
        ...DEFAULT_TIMEFOLD_OPTIONS,
        timeZone: options.timeZone,
      })
    );
  }

  async function copyPlanLink() {
    const url = `${window.location.origin}/timefold?${buildTimefoldQuery(options)}`;
    let copiedOk = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copiedOk = true;
      }
    } catch {
      copiedOk = false;
    }

    if (!copiedOk) {
      try {
        const input = document.createElement("input");
        input.value = url;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        copiedOk = document.execCommand("copy");
        input.remove();
      } catch {
        copiedOk = false;
      }
    }

    if (copiedOk) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2200);
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:gap-8">
      <aside
        className="panel space-y-5 p-5 sm:p-6 lg:sticky lg:top-24"
        aria-label="Timefold plan controls"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Parameters</p>
            <h2 className="display mt-1.5 text-2xl font-bold leading-none tracking-[-0.045em]">
              Shape your week
            </h2>
          </div>
          <button
            type="button"
            onClick={resetOptions}
            className="btn btn-ghost btn-sm"
          >
            Reset
          </button>
        </div>

        <div>
          <p className="eyebrow">Intensity preset</p>
          <div
            className="mt-2 grid grid-cols-3 gap-2"
            role="group"
            aria-label="Intensity preset"
          >
            {TIMEFOLD_PRESETS.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyPreset(preset.id)}
                  className={`min-h-10 rounded-lg border px-2 text-xs font-semibold transition-colors ${
                    active
                      ? "border-signal bg-signal text-[var(--signal-ink)]"
                      : "border-line bg-panel-2 text-muted hover:border-ink/30 hover:text-ink"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            {activePreset
              ? TIMEFOLD_PRESETS.find((item) => item.id === activePreset)?.description
              : "Custom budget — scores stay deterministic and explainable."}
          </p>
        </div>

        <fieldset>
          <legend className="eyebrow">Window</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {TIMEFOLD_WINDOW_OPTIONS.map((days) => (
              <button
                key={days}
                type="button"
                aria-pressed={options.days === days}
                onClick={() => updateOptions({ days })}
                className={`min-h-10 rounded-lg border text-xs font-semibold transition-colors ${
                  options.days === days
                    ? "border-ink bg-ink text-[var(--bg)]"
                    : "border-line bg-panel-2 text-muted hover:border-ink/30 hover:text-ink"
                }`}
              >
                Next {days} days
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="eyebrow">Platforms</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {TIMEFOLD_PLATFORM_KEYS.map((key) => {
              const selected = options.platforms.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => togglePlatform(key)}
                  className={`chip min-h-8 ${
                    selected ? "chip-active" : ""
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                  title={
                    selected && options.platforms.length === 1
                      ? "Keep at least one platform selected"
                      : undefined
                  }
                >
                  <span
                    className="platform-dot"
                    data-platform={key}
                    aria-hidden="true"
                  />
                  {PLATFORM_META[key].name}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-muted">
            All five sources share one merged schedule.
          </p>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="eyebrow">Rounds / week</span>
            <select
              className="field mt-1.5"
              value={options.weeklyCap}
              onChange={(event) =>
                updateOptions({ weeklyCap: Number(event.target.value) })
              }
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="eyebrow">Minutes / day</span>
            <select
              className="field mt-1.5"
              value={options.dailyMinutes}
              onChange={(event) =>
                updateOptions({ dailyMinutes: Number(event.target.value) })
              }
            >
              {[60, 90, 120, 180, 240, 300, 360, 480, 600, 720].map((value) => (
                <option key={value} value={value}>
                  {formatMinutesCompact(value)}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="eyebrow">Max / day</span>
            <select
              className="field mt-1.5"
              value={options.maxPerDay}
              onChange={(event) =>
                updateOptions({ maxPerDay: Number(event.target.value) })
              }
            >
              {[1, 2, 3, 4].map((value) => (
                <option key={value} value={value}>
                  {value} round{value === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="eyebrow">Upsolve buffer</span>
            <select
              className="field mt-1.5"
              value={options.upsolveMinutes}
              onChange={(event) =>
                updateOptions({ upsolveMinutes: Number(event.target.value) })
              }
            >
              {[0, 15, 30, 45, 60, 90, 120].map((value) => (
                <option key={value} value={value}>
                  {value === 0 ? "None" : `+${value}m`}
                </option>
              ))}
            </select>
          </label>
        </div>

        <fieldset className="rounded-xl border border-line bg-panel-2/60 p-4">
          <legend className="sr-only">Recovery guardrails</legend>
          <label className="flex cursor-pointer items-start justify-between gap-3">
            <span>
              <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Moon className="h-4 w-4 text-signal" aria-hidden="true" />
                Sleep guard
              </span>
              <span className="mt-1 block text-[11px] leading-relaxed text-muted">
                Skip rounds overlapping your local sleep window.
              </span>
            </span>
            <input
              type="checkbox"
              checked={options.sleepGuard.enabled}
              onChange={(event) =>
                updateSleepGuard({ enabled: event.target.checked })
              }
              className="mt-1 h-4 w-4 accent-[var(--signal)]"
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="eyebrow">Sleep starts</span>
              <select
                className="field mt-1.5 disabled:opacity-60"
                disabled={!options.sleepGuard.enabled}
                value={options.sleepGuard.startHour}
                onChange={(event) =>
                  updateSleepGuard({ startHour: Number(event.target.value) })
                }
              >
                {HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {formatHour(hour)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="eyebrow">Sleep ends</span>
              <select
                className="field mt-1.5 disabled:opacity-60"
                disabled={!options.sleepGuard.enabled}
                value={options.sleepGuard.endHour}
                onChange={(event) =>
                  updateSleepGuard({ endHour: Number(event.target.value) })
                }
              >
                {HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {formatHour(hour)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>

        <label className="block">
          <span className="eyebrow">Protected rest day</span>
          <select
            className="field mt-1.5"
            value={options.restDay ?? 0}
            onChange={(event) =>
              updateOptions({
                restDay:
                  Number(event.target.value) === 0
                    ? null
                    : Number(event.target.value),
              })
            }
          >
            {REST_DAYS.map((day) => (
              <option key={day.value} value={day.value}>
                {day.label}
              </option>
            ))}
          </select>
          <span className="mt-1.5 block text-[11px] text-muted">
            Rounds that start on this local weekday are skipped.
          </span>
        </label>

        <p className="border-t border-line pt-4 text-[11px] leading-relaxed text-muted">
          <Sparkles className="mr-1.5 inline h-3.5 w-3.5 text-signal" aria-hidden="true" />
          Timefold scores each eligible round, then enforces clashes, weekly cap,
          daily cap, daily minutes, sleep guard, and rest day in one deterministic
          pass.
        </p>
      </aside>

      <section className="min-w-0 space-y-6" aria-busy={loadState.status === "loading"}>
        <div className="panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <p className="eyebrow">Your Timefold</p>
            <h2 className="display mt-1.5 text-2xl font-bold leading-tight tracking-[-0.045em] sm:text-3xl">
              {plan
                ? `${plan.totals.selectedCount} clash-free round${
                    plan.totals.selectedCount === 1 ? "" : "s"
                  } selected`
                : "Folding your schedule…"}
            </h2>
            <p className="mt-2 text-xs text-muted" role="status" aria-live="polite">
              {loadState.status === "ready" && plan
                ? plan.totals.selectedCount > 0
                  ? `${formatMinutesCompact(
                      plan.totals.plannedMinutes
                    )} planned including upsolve buffer · times in ${
                      plan.timeZoneLabel
                    } · generated ${new Date(
                      plan.generatedAt
                    ).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}`
                  : `No eligible rounds in the next ${plan.options.days} days. Try widening the window or relaxing a guard.`
                : loadState.status === "error"
                  ? "Schedule unavailable"
                  : "Loading the live schedule from five platforms…"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyPlanLink}
              className="btn btn-outline btn-sm"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? "Link copied" : "Copy plan link"}
            </button>
            <a href={icsHref} className="btn btn-signal btn-sm" download>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download .ics
            </a>
          </div>
        </div>

        {loadState.status === "loading" && (
          <div className="space-y-3" role="status" aria-live="polite">
            <div className="panel flex items-center gap-3 p-5 text-sm text-muted">
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
              Requesting the live merged schedule…
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="panel h-28 animate-pulse bg-panel-2/60" />
              <div className="panel h-28 animate-pulse bg-panel-2/60" />
            </div>
          </div>
        )}

        {loadState.status === "error" && (
          <div
            className="panel flex flex-col items-start gap-3 p-5 text-sm"
            role="alert"
          >
            <p className="flex items-center gap-2 font-semibold text-ink">
              <TriangleAlert className="h-4 w-4 text-signal" aria-hidden="true" />
              Could not load the schedule
            </p>
            <p className="text-muted">{loadState.message}</p>
            <button
              type="button"
              onClick={() => {
                setLoadState({ status: "loading" });
                void loadContests();
              }}
              className="btn btn-outline btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {plan && (
          <>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="panel p-4">
                <dt className="eyebrow">Selected</dt>
                <dd className="display mt-2 text-3xl font-bold leading-none tracking-[-0.045em] tabular-nums">
                  {plan.totals.selectedCount}
                </dd>
                <dd className="mt-2 text-[11px] text-muted">
                  of {plan.totals.eligibleCount} eligible ·{" "}
                  {plan.totals.platformsUsed.length} platform
                  {plan.totals.platformsUsed.length === 1 ? "" : "s"}
                </dd>
              </div>
              <div className="panel p-4">
                <dt className="eyebrow">Planned time</dt>
                <dd className="display mt-2 text-3xl font-bold leading-none tracking-[-0.045em] tabular-nums">
                  {formatMinutesCompact(plan.totals.plannedMinutes)}
                </dd>
                <dd className="mt-2 text-[11px] text-muted">
                  {formatMinutesCompact(plan.totals.contestMinutes)} rounds +{" "}
                  {plan.options.upsolveMinutes}m buffer each
                </dd>
              </div>
              <div className="panel p-4">
                <dt className="eyebrow">Clashes dodged</dt>
                <dd className="display mt-2 text-3xl font-bold leading-none tracking-[-0.045em] tabular-nums text-signal">
                  {plan.totals.clashesDodged}
                </dd>
                <dd className="mt-2 text-[11px] text-muted">
                  {plan.totals.skippedCount} eligible round
                  {plan.totals.skippedCount === 1 ? "" : "s"} left out
                </dd>
              </div>
              <div className="panel p-4">
                <dt className="eyebrow">Guarded</dt>
                <dd className="display mt-2 text-3xl font-bold leading-none tracking-[-0.045em] tabular-nums">
                  {plan.totals.guardedCount}
                </dd>
                <dd className="mt-2 text-[11px] text-muted">
                  sleep window + rest day protection
                </dd>
              </div>
            </dl>

            <div className="space-y-5">
              {plan.weeks.map((week) => (
                <section
                  key={week.weekKey}
                  aria-labelledby={`timefold-week-${week.weekKey}`}
                  className="panel overflow-hidden"
                >
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel-2/50 px-4 py-3 sm:px-5">
                    <div className="flex items-center gap-2.5">
                      <CalendarDays className="h-4 w-4 text-signal" aria-hidden="true" />
                      <h3
                        id={`timefold-week-${week.weekKey}`}
                        className="text-sm font-semibold text-ink"
                      >
                        {formatTimefoldWeek(week.weekKey)}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                      <span className="chip">
                        {week.count} round{week.count === 1 ? "" : "s"}
                      </span>
                      <span className="mono">
                        {formatMinutesCompact(week.plannedMinutes)}
                      </span>
                    </div>
                  </header>
                  <div className="space-y-3 p-4 sm:p-5">
                    {week.planned.length > 0 ? (
                      week.planned.map((item) => (
                        <PlannedRow key={item.key} item={item} />
                      ))
                    ) : (
                      <p className="rounded-xl border border-dashed border-line px-4 py-5 text-xs leading-relaxed text-muted">
                        No rounds selected for this week. Relax a guard, widen the
                        window, or add another platform to fill it.
                      </p>
                    )}
                    {(week.guardedCount > 0 || week.skippedCount > 0) && (
                      <p className="text-[11px] text-muted">
                        {week.eligibleCount} eligible · {week.skippedCount} left out by
                        caps/clashes · {week.guardedCount} guarded.
                      </p>
                    )}
                  </div>
                </section>
              ))}
            </div>

            <div className="grid gap-5 xl:grid-cols-2">
              <section className="panel p-5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-ink">
                    Why not the others?
                  </h3>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Transparent reasons for every eligible round left out of the plan.
                </p>
                {plan.skipped.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-line p-4 text-xs text-muted">
                    Every eligible round made the cut. No clashes or cap conflicts in
                    this window.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {plan.skipped.slice(0, 12).map((item) => (
                      <li
                        key={item.key}
                        className="rounded-xl border border-line bg-panel-2/40 p-3"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Link
                            href={`/contests/${item.contest.platformKey}/${item.contest.id}`}
                            className="text-xs font-semibold text-ink hover:text-signal"
                          >
                            {item.contest.name}
                          </Link>
                          <span className="mono text-[10px] text-muted">
                            {formatTimefoldDateTime(
                              item.contest.startTime,
                              plan.options.timeZone
                            )}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">
                          {skipReasonText(item, plan)}
                        </p>
                      </li>
                    ))}
                    {plan.skipped.length > 12 && (
                      <li className="text-[11px] text-muted">
                        +{plan.skipped.length - 12} more left out —{" "}
                        <a
                          href={`${apiHref}`}
                          className="font-semibold text-signal hover:underline"
                        >
                          see the full JSON plan
                        </a>
                        .
                      </li>
                    )}
                  </ul>
                )}
              </section>

              <section className="panel p-5">
                <div className="flex items-center gap-2">
                  <Moon className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-ink">
                    Guardrail exclusions
                  </h3>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Rounds protected by your sleep window and rest day.
                </p>
                {plan.guarded.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-line p-4 text-xs text-muted">
                    No rounds fell inside your sleep window or rest day.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {plan.guarded.slice(0, 12).map((item) => (
                      <li
                        key={item.key}
                        className="rounded-xl border border-line bg-panel-2/40 p-3"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Link
                            href={`/contests/${item.contest.platformKey}/${item.contest.id}`}
                            className="text-xs font-semibold text-ink hover:text-signal"
                          >
                            {item.contest.name}
                          </Link>
                          <span className="mono text-[10px] text-muted">
                            {formatTimefoldDateTime(
                              item.contest.startTime,
                              plan.options.timeZone
                            )}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">
                          {guardReasonText(item, plan.options)}
                        </p>
                      </li>
                    ))}
                    {plan.guarded.length > 12 && (
                      <li className="text-[11px] text-muted">
                        +{plan.guarded.length - 12} more guarded rounds in the full
                        JSON plan.
                      </li>
                    )}
                  </ul>
                )}
              </section>
            </div>

            <div className="panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs leading-relaxed text-muted">
                <p className="flex items-center gap-1.5 font-semibold text-ink">
                  <Sun className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                  Take it with you
                </p>
                <p className="mt-1">
                  Download the clash-free plan as `.ics`, or consume the same
                  deterministic plan from the API or MCP tool{" "}
                  <code className="mono text-[11px] text-ink">timefold_plan</code>.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={icsHref} className="btn btn-outline btn-sm" download>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Plan .ics
                </a>
                <a
                  href={apiHref}
                  className="btn btn-outline btn-sm"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Raw JSON <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <Link href="/developers" className="btn btn-ghost btn-sm">
                  API docs
                </Link>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
