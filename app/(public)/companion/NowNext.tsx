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
  Radio,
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
      className="panel overflow-hidden"
      aria-labelledby="now-next-heading"
      aria-busy="true"
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-4 sm:px-5">
        <div>
          <p className="eyebrow">Now &amp; Next</p>
          <h2
            id="now-next-heading"
            className="display mt-1.5 text-xl font-semibold tracking-tight sm:text-2xl"
          >
            Live and coming up.
          </h2>
        </div>
        <span className="mono text-[10px] uppercase tracking-[0.12em] text-muted">
          Loading…
        </span>
      </div>
      <div
        className="space-y-4 p-4 sm:p-5"
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Loading the latest schedule…</span>
        {[0, 1].map((item) => (
          <div
            key={item}
            aria-hidden="true"
            className="rounded-xl border border-line bg-panel-2/40 p-4 sm:p-5"
          >
            <div className="flex gap-2">
              <div className="h-6 w-24 animate-pulse rounded bg-panel-2" />
              <div className="h-6 w-16 animate-pulse rounded bg-panel-2" />
            </div>
            <div className="mt-4 h-7 w-3/4 animate-pulse rounded bg-panel-2" />
            <div className="mt-3 h-3 w-2/3 animate-pulse rounded bg-panel-2" />
            <div className="mt-5 h-20 w-full animate-pulse rounded-xl bg-panel-2" />
            <div className="mt-4 flex flex-wrap gap-2">
              <div className="h-9 w-28 animate-pulse rounded-lg bg-panel-2" />
              <div className="h-9 w-36 animate-pulse rounded-lg bg-panel-2" />
              <div className="h-9 w-28 animate-pulse rounded-lg bg-panel-2" />
            </div>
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
      className={`min-w-0 rounded-xl border bg-panel-2/40 p-4 sm:p-5 ${
        isLive ? "border-signal/50" : "border-line"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip" data-platform={contest.platformKey}>
          <span className="platform-dot" aria-hidden="true" />
          {contest.platform}
        </span>
        {isLive ? (
          <span className="status-live text-[10px] uppercase tracking-[0.1em]">
            Live now
          </span>
        ) : (
          <span className="chip">
            {entry.status === "today" ? "Later today" : "Upcoming"}
          </span>
        )}
        <span className="chip">{contest.type}</span>
      </div>

      <h3 className="display mt-3 break-words text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
        {contest.name}
      </h3>

      <p className="mt-2 break-words text-sm leading-relaxed text-muted">
        {formatCompanionDate(contest.startTime, timeZone)} ·{" "}
        {formatCompanionTimeRange(contest.startTime, contest.endTime, timeZone)}{" "}
        {zone} · {formatDurationShort(contest.duration)}
      </p>

      <div className="mt-5 rounded-xl border border-line bg-panel p-4">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="eyebrow">{isLive ? "Ends in" : "Starts in"}</p>
            <p
              data-countdown={entry.key}
              className="mono mt-1 break-words text-2xl font-semibold tabular-nums tracking-tight text-signal sm:text-3xl"
            >
              {formatTimeRemaining(targetMs - nowMs)}
            </p>
          </div>
          <p className="text-[11px] leading-relaxed text-muted sm:text-right">
            {staticLabel}
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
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
    <section className="panel overflow-hidden" aria-labelledby="now-next-heading">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-1.5">
            <Radio className="h-3 w-3 text-signal" aria-hidden="true" />
            Now &amp; Next
          </p>
          <h2
            id="now-next-heading"
            className="display mt-1.5 text-xl font-semibold tracking-tight sm:text-2xl"
          >
            Live and coming up.
          </h2>
        </div>
        <span className="chip shrink-0">Times in {timeZoneLabel(timeZone)}</span>
      </div>

      {hasCards ? (
        <div className="grid gap-4 p-4 sm:p-5">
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
            <p className="rounded-xl border border-dashed border-line px-4 py-3 text-xs leading-relaxed text-muted">
              No other rounds start in the next 7 days. Once this one wraps,
              check the agenda below or browse the full schedule.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2 text-muted">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </span>
          <h3 className="display text-2xl font-semibold tracking-tight">
            Nothing on the clock in the next 7 days.
          </h3>
          <p className="max-w-md text-sm leading-relaxed text-muted">
            Live rounds and any contest starting in the next week would show up
            here. The schedule refreshes from all five platforms — check the
            full list, or start with the daily checklist.
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <Link href="/contests" className="btn btn-outline btn-sm min-h-10">
              Browse contests
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
