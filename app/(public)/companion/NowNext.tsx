"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
} from "lucide-react";
import type { Contest } from "@/lib/contestTypes";
import {
  buildCompanionContestHref,
  buildCompanionGoogleCalendarUrl,
  formatCompanionDate,
  formatCompanionTime,
  formatCompanionTimeRange,
  formatDurationShort,
  formatTimeRemaining,
  type CompanionEntry,
  type CompanionSchedule,
} from "@/lib/companion";
import { timeZoneLabel } from "@/lib/timezone";

export interface NowNextProps {
  loading: boolean;
  schedule: CompanionSchedule | null;
  nowMs: number;
  timeZone: string;
  onDownloadIcs: (contest: Contest) => void;
  onCopyLink: (contest: Contest) => void;
  copiedKey: string | null;
}

function NowNextSkeleton() {
  return (
    <section
      className="panel min-w-0 overflow-hidden"
      aria-labelledby="now-next-heading"
      aria-busy="true"
    >
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
        <div>
          <p className="cr-kicker">Now &amp; next</p>
          <h2
            id="now-next-heading"
            className="display mt-2 text-2xl font-bold tracking-[-0.045em] sm:text-3xl"
          >
            Live and coming up.
          </h2>
        </div>
        <span className="text-xs text-muted">Loading…</span>
      </div>
      <div
        className="space-y-6 border-t border-line px-5 py-5 sm:px-7 sm:py-6"
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Loading the latest schedule…</span>
        {[0, 1].map((item) => (
          <div key={item} aria-hidden="true" className="space-y-3">
            <div className="h-3 w-28 animate-pulse rounded bg-panel-2" />
            <div className="h-7 w-3/4 animate-pulse rounded bg-panel-2" />
            <div className="h-3 w-2/5 animate-pulse rounded bg-panel-2" />
            <div className="h-8 w-24 animate-pulse rounded-lg bg-panel-2" />
          </div>
        ))}
      </div>
    </section>
  );
}

function NowNextCard({
  entry,
  nowMs,
  timeZone,
  onDownloadIcs,
  onCopyLink,
  copiedKey,
}: {
  entry: CompanionEntry;
  nowMs: number;
  timeZone: string;
  onDownloadIcs: (contest: Contest) => void;
  onCopyLink: (contest: Contest) => void;
  copiedKey: string | null;
}) {
  const { contest } = entry;
  const zone = timeZoneLabel(timeZone);
  const isLive = entry.status === "live";
  const targetMs = isLive ? entry.endMs : entry.startMs;
  const staticLabel = isLive
    ? `Ends ${formatCompanionTime(contest.endTime, timeZone)} ${zone}`
    : `Starts ${formatCompanionDate(contest.startTime, timeZone)} · ${formatCompanionTime(contest.startTime, timeZone)} ${zone}`;

  return (
    <article
      data-contest-key={entry.key}
      data-status={entry.status}
      className={`relative min-w-0 px-5 py-5 sm:px-7 sm:py-6 ${
        isLive ? "bg-signal/[0.045]" : ""
      }`}
    >
      {isLive && (
        <span
          className="absolute inset-y-0 left-0 w-[3px] bg-signal"
          aria-hidden="true"
        />
      )}

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <span
            className="platform-dot"
            data-platform={contest.platformKey}
            aria-hidden="true"
          />
          {contest.platform}
        </span>
        <span aria-hidden="true">·</span>
        {isLive ? (
          <span className="status-live text-[11px] font-semibold">Live now</span>
        ) : (
          <span>{entry.status === "today" ? "Later today" : "Upcoming"}</span>
        )}
        <span aria-hidden="true">·</span>
        <span>{contest.type}</span>
      </div>

      <div className="mt-2.5 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-8">
        <div className="min-w-0">
          <h3 className="display break-words text-[clamp(1.55rem,2.8vw,2.1rem)] font-bold leading-[1.02] tracking-[-0.045em]">
            {contest.name}
          </h3>
          <p className="mt-2 break-words text-[13px] leading-relaxed text-muted">
            {formatCompanionDate(contest.startTime, timeZone)} ·{" "}
            {formatCompanionTimeRange(contest.startTime, contest.endTime, timeZone)}{" "}
            {zone} · {formatDurationShort(contest.duration)}
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-5 gap-y-1.5 lg:flex-col lg:items-end lg:text-right">
          <div>
            <p className="eyebrow">{isLive ? "Ends in" : "Starts in"}</p>
            <p
              data-countdown={entry.key}
              className="mono mt-1 break-words text-2xl font-semibold tabular-nums tracking-tight text-signal sm:text-3xl"
            >
              {formatTimeRemaining(targetMs - nowMs)}
            </p>
          </div>
          <p className="text-[11px] leading-relaxed text-muted">{staticLabel}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2">
        <Link
          href={buildCompanionContestHref(contest)}
          className="btn btn-signal btn-sm min-h-10"
          aria-label={`View contest: ${contest.name}`}
        >
          View contest
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <a
          href={buildCompanionGoogleCalendarUrl(contest)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-outline btn-sm min-h-10"
          aria-label={`Add ${contest.name} to Google Calendar (opens in new tab)`}
        >
          <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
          Add to Google Calendar
          <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
        </a>
        <button
          type="button"
          onClick={() => onDownloadIcs(contest)}
          className="btn btn-outline btn-sm min-h-10"
          aria-label={`Download .ics for ${contest.name}`}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download .ics
        </button>
        <button
          type="button"
          onClick={() => onCopyLink(contest)}
          className="btn btn-ghost btn-sm min-h-10"
          aria-label={`Copy link for ${contest.name}`}
        >
          {copiedKey === entry.key ? (
            <Check className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {copiedKey === entry.key ? "Copied" : "Copy link"}
        </button>
      </div>
    </article>
  );
}

export default function NowNext({
  loading,
  schedule,
  nowMs,
  timeZone,
  onDownloadIcs,
  onCopyLink,
  copiedKey,
}: NowNextProps) {
  if (loading || !schedule) return <NowNextSkeleton />;

  const live = schedule.live;
  const nextUp = schedule.nextUp;
  const hasCards = live.length > 0 || nextUp !== null;

  return (
    <section
      className="panel min-w-0 overflow-hidden"
      aria-labelledby="now-next-heading"
    >
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
        <div className="min-w-0">
          <p className="cr-kicker">Now &amp; next</p>
          <h2
            id="now-next-heading"
            className="display mt-2 text-2xl font-bold leading-none tracking-[-0.045em] sm:text-3xl"
          >
            Live and coming up.
          </h2>
        </div>
      </div>

      {hasCards ? (
        <div className="divide-y divide-line border-t border-line">
          {live.map((entry) => (
            <NowNextCard
              key={entry.key}
              entry={entry}
              nowMs={nowMs}
              timeZone={timeZone}
              onDownloadIcs={onDownloadIcs}
              onCopyLink={onCopyLink}
              copiedKey={copiedKey}
            />
          ))}
          {nextUp ? (
            <NowNextCard
              entry={nextUp}
              nowMs={nowMs}
              timeZone={timeZone}
              onDownloadIcs={onDownloadIcs}
              onCopyLink={onCopyLink}
              copiedKey={copiedKey}
            />
          ) : live.length > 0 ? (
            <p className="px-5 py-3 text-xs leading-relaxed text-muted sm:px-7">
              No other rounds start in the next 7 days. Check the agenda below
              or browse the full schedule.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex min-w-0 flex-col items-start gap-2 border-t border-line px-5 py-8 sm:px-7 sm:py-10">
          <Clock className="h-4 w-4 text-signal" aria-hidden="true" />
          <h3 className="display text-2xl font-bold tracking-[-0.045em]">
            Nothing on the clock in the next 7 days.
          </h3>
          <p className="max-w-md text-sm leading-relaxed text-muted">
            Live rounds and anything starting this week will appear here. Check
            the full schedule, or keep the daily checklist warm.
          </p>
          <Link
            href="/contests"
            className="btn btn-outline btn-sm mt-1 min-h-10"
          >
            Browse contests
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  );
}
