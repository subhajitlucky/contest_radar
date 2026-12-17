import Link from "next/link";
import { ArrowUpRight, Bell, CalendarDays } from "lucide-react";
import type { Contest } from "@/lib/contestService";
import {
  formatDate,
  formatDuration,
  formatTime,
  getContestStatus,
  getGoogleCalendarUrl,
} from "@/lib/contestService";
import Countdown from "./Countdown";
import FavoriteButton from "./FavoriteButton";
import { contestKey } from "@/lib/favorites";

export default function ContestCard({
  contest,
  timeZone,
  className = "",
}: {
  contest: Contest;
  timeZone: string;
  className?: string;
}) {
  const status = getContestStatus(contest.startTime, contest.endTime);

  return (
    <article
      data-platform={contest.platformKey}
      className={`panel panel-hover group relative flex h-full flex-col overflow-hidden p-5 sm:p-6 ${className}`}
    >
      <span className="platform-bar absolute inset-x-0 top-0" aria-hidden="true" />

      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-muted">
          <span className="platform-dot" aria-hidden="true" />
          {contest.platform}
        </span>
        <span className="flex items-center gap-2 text-xs text-muted">
          {status === "live" && (
            <span className="status-live text-[11px] font-semibold uppercase tracking-[0.1em]">
              LIVE
            </span>
          )}
          <span className="truncate">{contest.type}</span>
        </span>
      </div>

      <h3
        className="display mt-4 text-[1.42rem] font-bold text-foreground transition-colors duration-200 group-hover:text-signal"
        style={{ lineHeight: 1.08, letterSpacing: "-0.035em" }}
      >
        {contest.name}
      </h3>

      <div className="mt-3 space-y-1 text-xs leading-relaxed text-muted">
        <p className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {formatDate(contest.startTime, timeZone)} · {formatTime(contest.startTime, timeZone)}
          </span>
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-5">
          <span>{formatDuration(contest.duration)}</span>
          {contest.difficulty && contest.difficulty !== "Unknown" && (
            <>
              <span className="h-1 w-1 rounded-full bg-line" aria-hidden="true" />
              <span
                title="Estimated from the contest name; not official"
                aria-label={`Estimated level: ${contest.difficulty}. Inferred from the contest name, not official.`}
              >
                Est. level: {contest.difficulty}
              </span>
            </>
          )}
        </p>
      </div>

      <div className="mt-auto flex flex-wrap items-end justify-between gap-4 pt-6">
        <div>
          <p className="text-[11px] font-medium text-muted">
            {status === "live" ? "Ends in" : "Starts in"}
          </p>
          <Countdown
            startTime={status === "live" ? contest.endTime : contest.startTime}
            className="mono mt-1 block text-xl font-semibold tabular-nums tracking-[-0.03em] text-signal"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <FavoriteButton contestKey={contestKey(contest)} />
          <a
            href={getGoogleCalendarUrl(contest)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Add ${contest.name} to Google Calendar`}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-signal/60 hover:text-foreground"
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
          </a>
          <Link
            href="/alerts"
            aria-label={`Set a reminder for ${contest.name}`}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-signal/60 hover:text-foreground"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
          </Link>
          <a href={contest.url} target="_blank" rel="noopener noreferrer" className="btn btn-signal btn-sm">
            Enter
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
}
