"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  AtSign,
  Compass,
  History,
  ListChecks,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { Contest } from "@/lib/contestTypes";
import {
  buildCopilotPlan,
  isValidCodeforcesHandle,
  type CopilotHistoryEntry,
  type CopilotProfile,
  type CopilotStats,
} from "@/lib/copilot";
import { getWeekStreaks } from "@/lib/streak";
import {
  getFavoritesSnapshot,
  parseFavorites,
  subscribeFavorites,
} from "@/lib/favorites";
import RecommendationsPanel from "./RecommendationsPanel";
import WeeklyPlanPanel from "./WeeklyPlanPanel";
import RecapPanel from "./RecapPanel";

interface RatingApiResponse {
  ok?: boolean;
  profile?: CopilotProfile;
  stats?: CopilotStats;
  history?: CopilotHistoryEntry[];
  error?: string;
}

interface ContestsApiResponse {
  success?: boolean;
  data?: Contest[];
  error?: string;
}

interface LoadedProfile {
  handle: string;
  profile: CopilotProfile;
  stats: CopilotStats;
  history: CopilotHistoryEntry[];
  loadedAt: number;
}

function titleCaseRank(rank: string | null | undefined): string {
  if (!rank) return "Unrated";
  return rank
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function initialsFor(handle: string): string {
  const clean = handle.replace(/[^A-Za-z0-9]/g, "");
  return (clean.slice(0, 2) || "CF").toUpperCase();
}

function SummaryStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-panel-2/50 p-4">
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1.5 break-words text-xl font-semibold leading-tight tracking-tight sm:text-2xl">
        {value}
      </dd>
      <dd className="mt-1 truncate text-[11px] text-muted">{hint}</dd>
    </div>
  );
}

function PreviewCard({
  number,
  icon: Icon,
  title,
  body,
}: {
  number: string;
  icon: LucideIcon;
  title: string;
  body: string;
}) {
  return (
    <article className="panel min-w-0 p-5">
      <div className="flex items-center justify-between gap-2">
        <Icon className="h-5 w-5 text-signal" aria-hidden="true" />
        <span className="mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
          {number}
        </span>
      </div>
      <h3 className="mt-4 text-sm font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
    </article>
  );
}

export default function CopilotClient({
  initialHandle,
  signedIn,
}: {
  initialHandle: string | null;
  signedIn: boolean;
}) {
  const [handleInput, setHandleInput] = useState(initialHandle ?? "");
  const [loaded, setLoaded] = useState<LoadedProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const profileRequestRef = useRef(0);

  const [contests, setContests] = useState<Contest[] | null>(null);
  const [contestsLoading, setContestsLoading] = useState(true);
  const [contestsError, setContestsError] = useState<string | null>(null);
  const contestsRequestRef = useRef(0);
  const autoLoadedRef = useRef(false);

  const loadProfile = useCallback(async (rawHandle: string) => {
    const handle = rawHandle.trim();
    if (!handle) {
      profileRequestRef.current += 1;
      setLoading(false);
      setLoaded(null);
      setError("Enter your Codeforces handle to build a plan.");
      return;
    }
    if (!isValidCodeforcesHandle(handle)) {
      profileRequestRef.current += 1;
      setLoading(false);
      setLoaded(null);
      setError(
        "Enter a valid Codeforces handle: letters, numbers, dots, dashes, or underscores, up to 32 characters.",
      );
      return;
    }

    const requestId = profileRequestRef.current + 1;
    profileRequestRef.current = requestId;
    setLoading(true);
    setError(null);
    setLoaded(null);

    try {
      const response = await fetch(`/api/rating?handle=${encodeURIComponent(handle)}`, {
        headers: { Accept: "application/json" },
      });
      let payload: RatingApiResponse | null = null;
      try {
        payload = (await response.json()) as RatingApiResponse;
      } catch {
        payload = null;
      }
      if (requestId !== profileRequestRef.current) return;

      const profile = payload?.profile;
      const stats = payload?.stats;
      const history = payload?.history;

      if (!response.ok || !payload?.ok || !profile || !stats || !Array.isArray(history)) {
        let message: string;
        if (response.status === 400) {
          message = payload?.error ?? "Enter a valid Codeforces handle.";
        } else if (response.status === 404) {
          message = "We couldn't find that Codeforces handle. Check the spelling and try again.";
        } else if (response.status === 429) {
          message = "Too many lookups right now. Wait a minute, then try again.";
        } else if (response.status >= 500) {
          message = "Codeforces didn't respond in time. Try again in a moment.";
        } else {
          message = payload?.error ?? "Could not build your plan right now. Try again.";
        }
        setError(message);
        return;
      }

      setLoaded({
        handle: profile.handle || handle,
        profile,
        stats,
        history,
        loadedAt: Date.now(),
      });
    } catch {
      if (requestId !== profileRequestRef.current) return;
      setError("Network error — check your connection and try again.");
    } finally {
      if (requestId === profileRequestRef.current) setLoading(false);
    }
  }, []);

  const loadContests = useCallback(async () => {
    const requestId = contestsRequestRef.current + 1;
    contestsRequestRef.current = requestId;
    setContestsLoading(true);
    setContestsError(null);

    try {
      const response = await fetch("/api/contests", {
        headers: { Accept: "application/json" },
      });
      let payload: ContestsApiResponse | null = null;
      try {
        payload = (await response.json()) as ContestsApiResponse;
      } catch {
        payload = null;
      }
      if (requestId !== contestsRequestRef.current) return;

      if (!response.ok || payload?.success === false || !Array.isArray(payload?.data)) {
        setContests(null);
        setContestsError(
          "Could not load the upcoming contest schedule. Try again in a moment.",
        );
        return;
      }
      setContests(payload.data);
    } catch {
      if (requestId !== contestsRequestRef.current) return;
      setContests(null);
      setContestsError(
        "Could not load the upcoming contest schedule. Check your connection and try again.",
      );
    } finally {
      if (requestId === contestsRequestRef.current) setContestsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContests();
  }, [loadContests]);

  useEffect(() => {
    if (autoLoadedRef.current) return;
    if (initialHandle && isValidCodeforcesHandle(initialHandle)) {
      autoLoadedRef.current = true;
      void loadProfile(initialHandle);
    }
  }, [initialHandle, loadProfile]);

  const rawFavorites = useSyncExternalStore(
    subscribeFavorites,
    getFavoritesSnapshot,
    () => "",
  );
  const favorites = useMemo(() => parseFavorites(rawFavorites), [rawFavorites]);

  const plan = useMemo(() => {
    if (!loaded) return null;
    return buildCopilotPlan({
      handle: loaded.handle,
      rating: loaded.profile.rating,
      stats: loaded.stats,
      history: loaded.history,
      contests: contests ?? [],
      favorites,
      now: loaded.loadedAt,
    });
  }, [loaded, contests, favorites]);

  const weekStreak = useMemo(
    () => getWeekStreaks((loaded?.history ?? []).map((entry) => entry.timestamp)),
    [loaded],
  );

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void loadProfile(handleInput);
  };

  const tier = plan?.tier ?? null;
  const isRated = loaded ? loaded.profile.rating !== null : false;
  const effectiveRating = loaded?.profile.rating ?? 0;
  const nextTier = tier?.nextTier ?? null;
  const progressMax = nextTier && tier ? nextTier.minRating - tier.minRating : 1;
  const progressValue =
    nextTier && tier
      ? Math.min(progressMax, Math.max(0, effectiveRating - tier.minRating))
      : 1;
  const progressPercent = nextTier ? Math.round((progressValue / progressMax) * 100) : 100;

  return (
    <div className="min-w-0">
      <section className="relative overflow-hidden border-b border-line">
        <div
          className="landing-grid pointer-events-none absolute inset-0 opacity-70"
          aria-hidden="true"
        />
        <div className="relative px-5 pb-12 pt-12 sm:px-8 sm:pb-16 sm:pt-16">
          <div className="grid min-w-0 items-start gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
            <div className="min-w-0">
              <p className="eyebrow flex flex-wrap items-center gap-3">
                <span className="status-live">Free</span>
                <span>No login required</span>
                <span aria-hidden="true">·</span>
                <span>Codeforces-powered</span>
              </p>

              <h1 className="display mt-6 max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
                Contest Copilot
                <span className="serif-accent mt-2 block text-3xl leading-[1.02] sm:text-5xl">
                  Your next rating climb, planned.
                </span>
              </h1>

              <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                Enter a Codeforces handle and get three upcoming rounds worth your time, a
                weekly prep checklist, and an honest post-contest recap with upsolve tasks.
                No account, no paywall — just public rating data turned into a plan.
              </p>

              <ul
                className="mt-6 flex flex-wrap gap-2"
                aria-label="What Contest Copilot includes"
              >
                <li className="chip">3 smart round picks</li>
                <li className="chip">Weekly prep checklist</li>
                <li className="chip">Post-contest recap</li>
              </ul>

              <dl className="mt-8 grid max-w-md grid-cols-3 gap-3 border-t border-line pt-5 sm:gap-4">
                <div className="min-w-0">
                  <dt className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Cost
                  </dt>
                  <dd className="display mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">
                    Free
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Login
                  </dt>
                  <dd className="display mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">
                    Optional
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Paywalls
                  </dt>
                  <dd className="display mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">
                    0
                  </dd>
                </div>
              </dl>
            </div>

            <form
              onSubmit={onSubmit}
              noValidate
              className="panel relative min-w-0 p-5 sm:p-6"
              aria-labelledby="copilot-form-heading"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow" id="copilot-form-heading">
                  Build your plan
                </p>
                {signedIn && initialHandle ? (
                  <span className="chip border-signal/40 text-signal">Linked handle</span>
                ) : (
                  <span className="chip">Public data only</span>
                )}
              </div>

              <label htmlFor="copilot-handle" className="mt-4 block text-sm font-medium">
                Codeforces handle
              </label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <AtSign
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    id="copilot-handle"
                    name="handle"
                    value={handleInput}
                    onChange={(event) => {
                      setHandleInput(event.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="tourist"
                    className="field h-11 pl-9"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={32}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={
                      error ? "copilot-handle-hint copilot-handle-error" : "copilot-handle-hint"
                    }
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-signal h-11 shrink-0 px-5 disabled:cursor-not-allowed disabled:opacity-70"
                  aria-busy={loading}
                >
                  {loading ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  {loading ? "Building plan…" : "Build my plan"}
                </button>
              </div>

              {signedIn && initialHandle ? (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Signed in — we prefilled and loaded your linked handle{" "}
                  <span className="font-semibold text-foreground">@{initialHandle}</span>.
                  Edit it to plan for another handle, or manage it in your{" "}
                  <Link
                    href="/profile"
                    className="font-semibold text-signal underline-offset-4 hover:underline"
                  >
                    profile
                  </Link>
                  .
                </p>
              ) : signedIn ? (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Signed in. Type a handle below, or link one on your{" "}
                  <Link
                    href="/profile"
                    className="font-semibold text-signal underline-offset-4 hover:underline"
                  >
                    profile
                  </Link>{" "}
                  for a one-click start next time.
                </p>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Works without an account — sign in only if you want your Codeforces handle
                  prefilled next time.
                </p>
              )}

              <p id="copilot-handle-hint" className="mt-2 text-[11px] leading-relaxed text-muted">
                Letters, numbers, dots, dashes, or underscores (up to 32). Reads public
                Codeforces data via ContestRadar&apos;s cached API; checklists stay in this
                browser.
              </p>

              {error && (
                <p
                  id="copilot-handle-error"
                  role="alert"
                  className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs leading-relaxed text-hot"
                >
                  {error}
                </p>
              )}

              <p className="sr-only" role="status" aria-live="polite">
                {loading
                  ? "Loading Codeforces profile and building your plan."
                  : loaded
                    ? "Your contest plan is ready."
                    : ""}
              </p>
            </form>
          </div>
        </div>
      </section>

      {loading && (
        <section className="px-5 pt-8 sm:px-8" aria-busy="true">
          <div className="panel flex items-center gap-3 p-6" role="status">
            <LoaderCircle
              className="h-5 w-5 shrink-0 animate-spin text-signal"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Building your plan…</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                Reading public Codeforces rating history and matching it with upcoming
                rounds.
              </p>
            </div>
          </div>
        </section>
      )}

      {loaded && plan && tier && (
        <div className="space-y-10 px-5 py-8 sm:px-8 sm:py-10">
          <section aria-labelledby="copilot-summary-heading" className="min-w-0">
            <div className="panel overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-5 sm:p-6">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2 text-sm font-semibold"
                    aria-hidden="true"
                  >
                    {initialsFor(loaded.profile.handle)}
                  </span>
                  <div className="min-w-0">
                    <p className="eyebrow">Plan for</p>
                    <h2
                      id="copilot-summary-heading"
                      className="truncate text-lg font-semibold tracking-tight sm:text-xl"
                    >
                      {loaded.profile.handle}
                    </h2>
                    <p className="mt-0.5 break-words text-xs text-muted">
                      <span className="font-semibold text-signal">{tier.label}</span> ·{" "}
                      {tier.rangeLabel}
                      {loaded.profile.organization
                        ? ` · ${loaded.profile.organization}`
                        : loaded.profile.country
                          ? ` · ${loaded.profile.country}`
                          : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="chip">{titleCaseRank(loaded.profile.rank)}</span>
                  <a
                    href={`https://codeforces.com/profile/${encodeURIComponent(
                      loaded.profile.handle,
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline btn-sm"
                  >
                    Codeforces profile
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 sm:p-6 lg:grid-cols-5">
                <SummaryStat
                  label="Rating"
                  value={
                    loaded.profile.rating !== null ? String(loaded.profile.rating) : "Unrated"
                  }
                  hint={tier.label}
                />
                <SummaryStat
                  label="Max rating"
                  value={
                    loaded.profile.maxRating !== null
                      ? String(loaded.profile.maxRating)
                      : "—"
                  }
                  hint={
                    loaded.profile.maxRank && loaded.profile.maxRank !== "unrated"
                      ? `Peak ${titleCaseRank(loaded.profile.maxRank)}`
                      : "No peak yet"
                  }
                />
                <SummaryStat
                  label="Rank"
                  value={titleCaseRank(loaded.profile.rank)}
                  hint={loaded.profile.country ?? "Codeforces"}
                />
                <SummaryStat
                  label="Contests"
                  value={String(loaded.stats.contests)}
                  hint={
                    loaded.history.length > 0
                      ? `${loaded.history.length} recent in history`
                      : "No rated rounds yet"
                  }
                />
                <SummaryStat
                  label="Week streak"
                  value={weekStreak.current > 0 ? `${weekStreak.current} wk` : "—"}
                  hint={
                    weekStreak.longest > 0
                      ? `Best ${weekStreak.longest} wk`
                      : "Start this week"
                  }
                />
              </dl>

              <div className="border-t border-line px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs leading-relaxed text-muted">
                    <span className="font-semibold text-foreground">{tier.label}</span> band (
                    {tier.rangeLabel})
                    {!isRated
                      ? " — unrated; your first rated round sets your baseline."
                      : nextTier
                        ? ` — +${tier.pointsToNext ?? 0} points to ${nextTier.label}.`
                        : " — top rating band."}
                  </p>
                  <p className="mono text-[10px] uppercase tracking-wider text-muted">
                    {nextTier
                      ? `Next: ${nextTier.label} at ${nextTier.minRating}`
                      : "Grandmaster · 2400+"}
                  </p>
                </div>
                <div
                  className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-panel-2"
                  role="progressbar"
                  aria-label={
                    nextTier ? `Progress toward ${nextTier.label}` : "Rating tier progress"
                  }
                  aria-valuemin={0}
                  aria-valuemax={progressMax}
                  aria-valuenow={progressValue}
                  aria-valuetext={
                    isRated ? `${tier.label} band progress` : "Unrated — no rating yet"
                  }
                >
                  <div
                    className="h-full rounded-full bg-signal"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

          <RecommendationsPanel
            plan={plan.recommendations}
            loading={contestsLoading}
            error={contestsError}
            onRetry={() => {
              void loadContests();
            }}
          />

          <WeeklyPlanPanel plan={plan.weekly} handle={loaded.handle} />

          <RecapPanel recap={plan.recap} handle={loaded.handle} />
        </div>
      )}

      {!loaded && !loading && (
        <section
          className="px-5 py-12 sm:px-8"
          aria-labelledby="copilot-preview-heading"
        >
          <div className="max-w-2xl">
            <p className="eyebrow">What you get</p>
            <h2
              id="copilot-preview-heading"
              className="display mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
            >
              From handle to habit in one page.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              No sign-up, no paywall. Type any public Codeforces handle and Contest Copilot
              turns rating history into a practical week.
            </p>
          </div>

          <div className="mt-8 grid gap-3 md:grid-cols-3">
            <PreviewCard
              number="01"
              icon={Compass}
              title="Three rounds worth your time"
              body="Upcoming rounds in the next 10 days scored against your rating band, platform variety, and saved favorites — with a plain-English reason for each pick and an honest skip list."
            />
            <PreviewCard
              number="02"
              icon={ListChecks}
              title="A weekly prep checklist"
              body="Six or seven concrete tasks matched to your tier and recent form, with verified practice links. Tick them off and progress stays in this browser."
            />
            <PreviewCard
              number="03"
              icon={History}
              title="Post-contest recap & upsolve"
              body="Your last few rated rounds, form insights, and an upsolve checklist per contest. Works for any handle, signed in or not."
            />
          </div>

          <div className="panel mt-3 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-muted">
              <span className="font-semibold text-foreground">How it works:</span> enter a
              handle → we read its public Codeforces rating history and the upcoming schedule
              → you get round picks, a weekly checklist, and a recap.
            </p>
            <Link href="/contests" className="btn btn-outline btn-sm shrink-0">
              Browse schedule
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      <section className="px-5 pb-14 pt-2 sm:px-8" aria-label="About Contest Copilot guidance">
        <div className="panel flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-3xl text-xs leading-relaxed text-muted">
            <span className="font-semibold text-foreground">Guidance, not official.</span>{" "}
            Plans are generated from public Codeforces data and contest-name heuristics.
            Difficulty and fit estimates are not official. Always trust your own judgement and
            the official problem set. Free forever — no paywall, no sponsored picks.
          </p>
          <p className="mono inline-flex shrink-0 items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Free · Public data
          </p>
        </div>
      </section>
    </div>
  );
}
