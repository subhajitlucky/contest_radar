"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Compass,
  Info,
  LoaderCircle,
  RotateCcw,
  Star,
} from "lucide-react";
import Countdown from "@/app/components/Countdown";
import {
  formatDate,
  formatDuration,
  formatTime,
  getGoogleCalendarUrl,
} from "@/lib/contestService";
import type {
  ContestRecommendation,
  ContestRecommendationPlan,
  FitKind,
} from "@/lib/copilot";

function fitBadgeClass(kind: FitKind): string {
  switch (kind) {
    case "strong":
      return "border-signal/40 bg-signal/10 text-signal";
    case "good":
      return "border-cyan/40 bg-cyan/10 text-cyan";
    case "stretch":
      return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400";
    case "too-advanced":
      return "border-hot/40 bg-hot/10 text-hot";
    case "too-easy":
    default:
      return "border-line bg-panel-2 text-muted";
  }
}

function RecommendationCard({
  rec,
  rank,
}: {
  rec: ContestRecommendation;
  rank: number;
}) {
  const { contest } = rec;
  const calendarUrl = getGoogleCalendarUrl(contest);

  return (
    <article
      data-platform={contest.platformKey}
      className="panel panel-hover relative flex min-w-0 flex-col overflow-hidden p-5"
    >
      <span className="platform-bar absolute inset-x-0 top-0" aria-hidden="true" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className="platform-dot shrink-0" aria-hidden="true" />
          <span className="mono truncate text-[10px] uppercase tracking-[0.12em] text-muted">
            {contest.platform}
          </span>
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] uppercase leading-none tracking-wider ${fitBadgeClass(
            rec.fitKind,
          )}`}
          title="Estimated fit from the contest name and your rating band — guidance, not official"
        >
          <span className="font-semibold">#{rank}</span>
          <span aria-hidden="true">·</span>
          {rec.fitLabel}
        </span>
      </div>

      <h3 className="display mt-3 break-words text-xl font-semibold leading-tight tracking-tight">
        {contest.name}
      </h3>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          {formatDate(contest.startTime)} · {formatTime(contest.startTime)} IST
        </span>
        <span className="h-1 w-1 rounded-full bg-line" aria-hidden="true" />
        <span>{formatDuration(contest.duration)}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="chip">{rec.formatLabel}</span>
        {rec.isFavorite && (
          <span className="chip border-signal/40 text-signal">
            <Star className="h-3 w-3 fill-current" aria-hidden="true" />
            Favorite
          </span>
        )}
        <span className="chip">Est. band: {rec.audienceLabel}</span>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-y border-line py-3">
        <div>
          <p className="eyebrow">Starts in</p>
          <Countdown
            startTime={contest.startTime}
            className="mono mt-1 block text-xl font-semibold tabular-nums tracking-tight text-signal"
          />
        </div>
        <p className="mono text-right text-[10px] uppercase leading-relaxed tracking-wider text-muted">
          Guidance only
          <br />
          estimated from name
        </p>
      </div>

      <p className="mt-3 break-words text-[13px] leading-relaxed text-muted">{rec.reason}</p>
      <p className="mt-2 break-words text-[11px] leading-relaxed text-muted">{rec.skipAdvice}</p>

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <Link
          href={`/contests/${contest.platformKey}/${contest.id}`}
          className="btn btn-outline btn-sm"
        >
          View round
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <a
          href={calendarUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-sm"
        >
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          Calendar
        </a>
      </div>
    </article>
  );
}

export default function RecommendationsPanel({
  plan,
  loading,
  error,
  onRetry,
}: {
  plan: ContestRecommendationPlan | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const windowDays = plan?.windowDays ?? 10;
  const recommendations = plan?.recommendations ?? [];
  const skip = plan?.skip ?? [];
  const hasWindowContests = (plan?.windowContestCount ?? 0) > 0;
  const showInitialLoading = loading && recommendations.length === 0;

  return (
    <section aria-labelledby="recommendations-heading" className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <p className="eyebrow">Next {windowDays} days</p>
          <h2
            id="recommendations-heading"
            className="display mt-2 text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            Rounds worth your time.
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Top picks in the next {windowDays} days, balancing your rating band, platform
            variety, favorites, and how soon the round starts. Difficulty is estimated from
            contest names — guidance, not official.
          </p>
        </div>
        <Link href="/contests" className="btn btn-outline btn-sm shrink-0">
          Full schedule
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-5" aria-live="polite">
        {error ? (
          <div
            className="panel flex flex-wrap items-center justify-between gap-4 border-hot/30 p-5"
            role="alert"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-hot" aria-hidden="true" />
              <p className="text-sm leading-relaxed text-muted">{error}</p>
            </div>
            <button type="button" onClick={onRetry} className="btn btn-outline btn-sm shrink-0">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : showInitialLoading ? (
          <div className="panel flex items-center gap-3 p-5" role="status">
            <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
            <p className="text-sm text-muted">Loading upcoming rounds…</p>
          </div>
        ) : recommendations.length === 0 ? (
          <div className="panel flex flex-col items-start gap-2 p-5 sm:p-6">
            <Compass className="h-5 w-5 text-signal" aria-hidden="true" />
            <h3 className="text-base font-semibold">
              {hasWindowContests
                ? "Nothing in this window matches your current band."
                : `No upcoming contests found in the next ${windowDays} days.`}
            </h3>
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              {hasWindowContests
                ? `The rounds scheduled in the next ${windowDays} days are estimated to sit above or below your current band, so none made the cut. Check the skip list or browse the full schedule.`
                : "The schedule may be quiet right now. Browse the full schedule to look further ahead."}
            </p>
            <Link href="/contests" className="btn btn-outline btn-sm mt-2">
              Browse full schedule
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-3">
            {recommendations.map((rec, index) => (
              <RecommendationCard key={rec.key} rec={rec} rank={index + 1} />
            ))}
          </div>
        )}
      </div>

      {skip.length > 0 && !error && !showInitialLoading && (
        <div className="panel mt-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <p className="eyebrow flex items-center gap-2">
              <Info className="h-3.5 w-3.5 text-hot" aria-hidden="true" />
              Skip for now — likely too advanced
            </p>
            <span className="mono text-[10px] uppercase tracking-wider text-muted">
              Estimated from name
            </span>
          </div>
          <ul className="divide-y divide-line">
            {skip.map((rec) => (
              <li
                key={rec.key}
                data-platform={rec.contest.platformKey}
                className="flex flex-wrap items-start gap-3 px-5 py-3.5"
              >
                <span className="platform-dot mt-1.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[13px] font-medium">{rec.contest.name}</p>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-muted">
                    {rec.reason}
                  </p>
                </div>
                <Link
                  href={`/contests/${rec.contest.platformKey}/${rec.contest.id}`}
                  className="btn btn-ghost btn-sm shrink-0"
                >
                  Details
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
