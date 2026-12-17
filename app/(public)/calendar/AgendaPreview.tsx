"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarPlus,
  ListChecks,
  RotateCcw,
} from "lucide-react";
import {
  dayKey,
  formatDate,
  formatDuration,
  formatTime,
  getGoogleCalendarUrl,
  type Contest,
} from "@/lib/contestService";
import {
  formatMinutesCompact,
  type Clash,
  type ContestOverlap,
} from "@/lib/calendarPlan";
import { contestKey } from "@/lib/favorites";
import { timeZoneLabel } from "@/lib/timezone";

export interface AgendaPreviewProps {
  contests: Contest[];
  timeZone: string;
  now: number;
  clashMap: Map<string, ContestOverlap[]>;
  clashes: Clash[];
  excludedKeys: ReadonlySet<string>;
  includedCount: number;
  onToggleContest: (key: string) => void;
  onIncludeAll: () => void;
  onResolveClashes: () => void;
}

export default function AgendaPreview({
  contests,
  timeZone,
  now,
  clashMap,
  clashes,
  excludedKeys,
  includedCount,
  onToggleContest,
  onIncludeAll,
  onResolveClashes,
}: AgendaPreviewProps) {
  const excludedInView = Math.max(0, contests.length - includedCount);

  const groups = useMemo(() => {
    const map = new Map<string, Contest[]>();
    for (const contest of contests) {
      const key = dayKey(contest.startTime, timeZone);
      const list = map.get(key) ?? [];
      list.push(contest);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [contests, timeZone]);

  return (
    <section
      className="panel overflow-hidden"
      aria-labelledby="agenda-heading"
    >
      <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <h2
            id="agenda-heading"
            className="display text-xl font-bold leading-none tracking-[-0.045em]"
          >
            Agenda preview
          </h2>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            {contests.length} round{contests.length === 1 ? "" : "s"} in view ·{" "}
            {includedCount} included · times in {timeZoneLabel(timeZone)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {clashes.length > 0 && (
            <button
              type="button"
              onClick={onResolveClashes}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-amber-500/45 bg-amber-500/10 px-3 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-500/15 sm:min-h-8 dark:text-amber-200"
            >
              <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
              Skip clashes
            </button>
          )}
          {excludedInView > 0 && (
            <button
              type="button"
              onClick={onIncludeAll}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3 text-[11px] font-medium text-muted transition-colors hover:text-foreground sm:min-h-8"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Include all
            </button>
          )}
        </div>
      </div>

      <div>
        {groups.map(([day, items]) => {
          const dayIncluded = items.filter(
            (contest) => !excludedKeys.has(contestKey(contest))
          ).length;
          const dayLabel = formatDate(items[0].startTime, timeZone);

          return (
            <section key={day} className="border-t border-line first:border-t-0">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
                <h3 className="text-xs font-semibold tracking-[-0.01em] text-foreground">
                  {dayLabel}
                </h3>
                <p className="text-[10px] font-medium text-muted">
                  {dayIncluded} of {items.length} included
                </p>
              </div>
              <ul className="divide-y divide-line/70 border-t border-line/70">
                {items.map((contest) => {
                  const key = contestKey(contest);
                  return (
                    <ContestAgendaRow
                      key={key}
                      contest={contest}
                      timeZone={timeZone}
                      now={now}
                      included={!excludedKeys.has(key)}
                      overlaps={clashMap.get(key) ?? []}
                      onToggle={onToggleContest}
                    />
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function ContestAgendaRow({
  contest,
  timeZone,
  now,
  included,
  overlaps,
  onToggle,
}: {
  contest: Contest;
  timeZone: string;
  now: number;
  included: boolean;
  overlaps: ContestOverlap[];
  onToggle: (key: string) => void;
}) {
  const key = contestKey(contest);
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  const isLive =
    Number.isFinite(start) && Number.isFinite(end) && start <= now && now <= end;
  const clashing = included && overlaps.length > 0;
  const detailHref = `/contests/${contest.platformKey}/${encodeURIComponent(
    String(contest.id)
  )}`;

  return (
    <li
      data-contest-key={key}
      data-platform={contest.platformKey}
      data-included={included ? "true" : "false"}
      data-clashing={clashing ? "true" : "false"}
      className={`relative flex gap-2 px-2 py-3.5 transition-colors sm:gap-3 sm:px-5 sm:py-4 ${
        clashing ? "bg-amber-500/[0.06]" : ""
      } ${included ? "" : "bg-panel-2/25"}`}
    >
      {clashing && (
        <span
          className="absolute inset-y-0 left-0 w-[3px] bg-amber-500"
          aria-hidden="true"
        />
      )}

      <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-panel-2">
        <input
          type="checkbox"
          checked={included}
          onChange={() => onToggle(key)}
          aria-label={`Include ${contest.name} in calendar`}
          className="h-[17px] w-[17px] cursor-pointer rounded border-line"
          style={{ accentColor: "var(--signal)" }}
        />
      </label>

      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <div
              className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${
                included ? "" : "opacity-60"
              }`}
            >
              <span className="mono text-[13px] font-semibold tabular-nums leading-none tracking-[-0.02em]">
                {formatTime(contest.startTime, timeZone)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
                <span className="platform-dot" aria-hidden="true" />
                {contest.platform}
              </span>
              <span className="text-muted/50" aria-hidden="true">
                ·
              </span>
              <span className="text-[11px] text-muted">{contest.type}</span>
              <span className="text-muted/50" aria-hidden="true">
                ·
              </span>
              <span className="text-[11px] text-muted">
                {formatDuration(contest.duration)}
              </span>
              {isLive && (
                <span className="status-live text-[10px] uppercase leading-none tracking-[0.08em]">
                  Live now
                </span>
              )}
            </div>

            <p
              className={`mt-1.5 break-words text-sm font-semibold leading-snug tracking-[-0.015em] ${
                included ? "" : "text-muted line-through decoration-line"
              }`}
            >
              {contest.name}
            </p>

            {!included && (
              <p className="mt-1 text-[10px] font-medium text-muted">
                Excluded from export
              </p>
            )}

            {clashing && (
              <ul
                className="mt-2 space-y-1"
                aria-label={`Clashes for ${contest.name}`}
              >
                {overlaps.map(({ contest: other, overlapMinutes }) => (
                  <li
                    key={contestKey(other)}
                    className="flex items-start gap-1.5 text-[11px] leading-snug text-amber-700 dark:text-amber-300"
                  >
                    <AlertTriangle
                      className="mt-px h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">
                      Overlaps with{" "}
                      <span className="font-semibold">{other.name}</span> by{" "}
                      {formatMinutesCompact(overlapMinutes)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1 sm:flex-col sm:items-stretch">
            <a
              href={getGoogleCalendarUrl(contest)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Add ${contest.name} to Google Calendar`}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line px-3 text-[11px] font-medium text-muted transition-colors hover:border-foreground/25 hover:text-foreground sm:min-h-8"
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Google Calendar
            </a>
            <Link
              href={detailHref}
              aria-label={`View details for ${contest.name}`}
              className="inline-flex min-h-11 items-center justify-center gap-1 rounded-full px-3 text-[11px] font-medium text-muted transition-colors hover:bg-panel-2 hover:text-foreground sm:min-h-8"
            >
              Details
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </li>
  );
}
