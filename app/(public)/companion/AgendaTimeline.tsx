"use client";

import Link from "next/link";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import {
  buildCompanionContestHref,
  formatCompanionTimeRange,
  formatDurationShort,
  groupCompanionByDay,
  type CompanionSchedule,
} from "@/lib/companion";
import { timeZoneLabel } from "@/lib/timezone";

export interface AgendaTimelineProps {
  loading: boolean;
  schedule: CompanionSchedule | null;
  nowMs: number;
  timeZone: string;
  onRetry: () => void;
}

function AgendaSkeleton() {
  return (
    <section
      className="panel min-w-0 overflow-hidden"
      aria-labelledby="agenda-heading"
      aria-busy="true"
    >
      <div className="flex flex-wrap items-end justify-between gap-2 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
        <div>
          <p className="cr-kicker">Agenda</p>
          <h2
            id="agenda-heading"
            className="display mt-2 text-2xl font-bold tracking-[-0.045em] sm:text-3xl"
          >
            Today &amp; next 7 days
          </h2>
        </div>
        <RefreshCw
          className="h-4 w-4 animate-spin text-muted"
          aria-hidden="true"
        />
      </div>
      <div
        role="status"
        aria-live="polite"
        className="divide-y divide-line border-t border-line"
      >
        <span className="sr-only">Loading the agenda…</span>
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="flex gap-3 px-5 py-4 sm:px-7"
            aria-hidden="true"
          >
            <div className="mt-1.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-panel-2" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-panel-2" />
              <div className="h-2.5 w-2/5 animate-pulse rounded bg-panel-2" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function AgendaTimeline({
  loading,
  schedule,
  nowMs,
  timeZone,
  onRetry,
}: AgendaTimelineProps) {
  if (loading || !schedule) return <AgendaSkeleton />;

  const zone = timeZoneLabel(timeZone);
  const groups = groupCompanionByDay(schedule.timeline, timeZone, nowMs);

  return (
    <section
      className="panel min-w-0 overflow-hidden"
      aria-labelledby="agenda-heading"
    >
      <div className="flex flex-wrap items-end justify-between gap-2 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
        <div className="min-w-0">
          <p className="cr-kicker">Agenda</p>
          <h2
            id="agenda-heading"
            className="display mt-2 text-2xl font-bold tracking-[-0.045em] sm:text-3xl"
          >
            Today &amp; next 7 days
          </h2>
        </div>
        <p className="text-xs text-muted">
          {schedule.totalCount} round{schedule.totalCount === 1 ? "" : "s"} ·{" "}
          {zone}
        </p>
      </div>

      {groups.length === 0 ? (
        <div className="flex min-w-0 flex-col items-start gap-2 border-t border-line px-5 py-8 sm:px-7 sm:py-10">
          <h3 className="display text-2xl font-bold tracking-[-0.045em]">
            No upcoming contests in view.
          </h3>
          <p className="max-w-md text-sm leading-relaxed text-muted">
            Nothing is live or starts in the next 7 days. Refresh the schedule,
            browse every platform, or keep the daily checklist warm.
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRetry}
              className="btn btn-signal btn-sm min-h-10"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh schedule
            </button>
            <Link href="/contests" className="btn btn-outline btn-sm min-h-10">
              Browse contests
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-line border-t border-line">
          {groups.map((group) => (
            <section
              key={group.dayKey}
              aria-labelledby={`agenda-day-${group.dayKey}`}
              className="min-w-0 px-5 py-3.5 sm:px-7"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3
                  id={`agenda-day-${group.dayKey}`}
                  className="text-xs font-semibold text-ink"
                >
                  {group.label}
                </h3>
                <span className="mono text-[10px] uppercase tracking-[0.1em] text-muted">
                  {group.entries.length} round
                  {group.entries.length === 1 ? "" : "s"}
                </span>
              </div>

              <ol className="mt-1">
                {group.entries.map((entry) => {
                  const { contest } = entry;
                  return (
                    <li
                      key={entry.key}
                      data-contest-key={entry.key}
                      data-platform={contest.platformKey}
                      data-status={entry.status}
                    >
                      <Link
                        href={buildCompanionContestHref(contest)}
                        aria-label={`View details for ${contest.name}`}
                        className="group -mx-2 flex min-w-0 items-start gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-panel-2/60"
                      >
                        <span
                          className="platform-dot mt-[7px] shrink-0"
                          data-platform={contest.platformKey}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="break-words text-[13px] font-medium leading-snug text-ink transition-colors group-hover:text-signal">
                              {contest.name}
                            </span>
                            {entry.status === "live" && (
                              <span className="status-live text-[10px] font-semibold">
                                Live now
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-relaxed text-muted">
                            <span>{contest.platform}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatCompanionTimeRange(
                                contest.startTime,
                                contest.endTime,
                                timeZone,
                              )}{" "}
                              {zone}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatDurationShort(contest.duration)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{contest.type}</span>
                          </span>
                        </span>
                        <ArrowUpRight
                          className="mt-1 h-3.5 w-3.5 shrink-0 text-muted transition-colors group-hover:text-ink"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}

      {schedule.truncated && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 text-[11px] text-muted sm:px-7">
          <span>
            Showing the first {schedule.timeline.length} of{" "}
            {schedule.totalCount} rounds in the next 7 days.
          </span>
          <Link
            href="/contests"
            className="inline-flex items-center gap-1 font-medium text-ink underline-offset-4 hover:underline"
          >
            Full schedule
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  );
}
