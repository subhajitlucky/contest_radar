import Link from "next/link";
import { ArrowRight, ArrowUpRight, Bell } from "lucide-react";
import Countdown from "@/app/components/Countdown";
import RadarVisual from "@/app/components/home/RadarVisual";
import {
  formatDate,
  formatDuration,
  formatTime,
} from "@/lib/contestService";
import { summarizeContests, getUpcomingContests } from "@/lib/contestSchedule";
import { getTimeZone } from "@/lib/timezoneServer";
import { timeZoneLabel } from "@/lib/timezone";

const TOOLS = [
  {
    index: "01",
    stage: "Before the bell",
    title: "Alerts & Calendar",
    copy: "Email, Telegram, Discord, or push reminders, live .ics feeds, two-way calendar sync, and Timefold plans for the week you can actually fit.",
    links: [
      { href: "/alerts", label: "Set reminders" },
      { href: "/calendar", label: "Calendar Studio" },
      { href: "/timefold", label: "Timefold Planner" },
    ],
  },
  {
    index: "02",
    stage: "On contest day",
    title: "Companion & Watch Rooms",
    copy: "A live countdown, pre-round checklist, offline snapshot, and private rooms with friends.",
    links: [
      { href: "/companion", label: "Open Companion" },
      { href: "/watch", label: "Watch Rooms" },
    ],
  },
  {
    index: "03",
    stage: "After the round",
    title: "Copilot & Post-Mortem",
    copy: "Turn rating history and submissions into a weekly plan and a concrete upsolve queue.",
    links: [
      { href: "/copilot", label: "Build a plan" },
      { href: "/postmortem", label: "Review a contest" },
    ],
  },
] as const;

function nowMs() {
  return Date.now();
}

export default async function PublicHomePage() {
  const [contests, timeZone] = await Promise.all([
    getUpcomingContests(),
    getTimeZone(),
  ]);
  const stats = summarizeContests(contests);
  const now = nowMs();
  const upcoming = contests.filter((contest) => new Date(contest.startTime).getTime() > now);
  const next = upcoming[0] ?? contests[0];
  const nextKey = next ? `${next.platformKey}:${next.id}` : null;
  const rail = upcoming
    .filter((contest) => `${contest.platformKey}:${contest.id}` !== nextKey)
    .slice(0, 3);
  const tzLabel = timeZoneLabel(timeZone);

  return (
    <div className="overflow-hidden">
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="relative border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[54rem] w-[54rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_62%)] blur-2xl"
        />
        <div className="cr-container relative grid items-center gap-12 pb-16 pt-12 sm:pt-16 lg:grid-cols-[1.03fr_0.97fr] lg:gap-8 lg:pb-24 lg:pt-20">
          <div className="min-w-0">
            <p className="cr-kicker cr-rise">Live across five competitive platforms</p>

            <h1 className="display cr-rise cr-rise-1 mt-6 text-[clamp(2.85rem,5.8vw,5.35rem)] font-bold leading-[0.88] tracking-[-0.06em]">
              <span className="block whitespace-nowrap">Every contest.</span>
              <span className="block whitespace-nowrap text-signal">One signal.</span>
            </h1>

            <p className="cr-lede cr-rise cr-rise-2 mt-7">
              Five platforms. One live schedule. Zero noise.
            </p>

            <div className="cr-rise cr-rise-3 mt-8 flex flex-wrap items-center gap-3">
              <Link href="/contests" className="btn btn-signal h-12 px-6 text-sm">
                Browse the schedule
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/alerts" className="btn btn-outline h-12 px-6 text-sm">
                <Bell className="h-4 w-4" aria-hidden="true" />
                Get alerts
              </Link>
            </div>

            <dl className="cr-rise cr-rise-4 mt-10 flex items-start gap-8 sm:gap-10">
              <div>
                <dd className="display text-[1.7rem] font-bold leading-none tracking-[-0.04em]">5</dd>
                <dt className="mt-1.5 text-xs font-medium text-muted">platforms</dt>
              </div>
              <div>
                <dd className="display text-[1.7rem] font-bold leading-none tracking-[-0.04em]">
                  {stats.totalContests}
                </dd>
                <dt className="mt-1.5 text-xs font-medium text-muted">rounds tracked</dt>
              </div>
              <div>
                <dd className="display text-[1.7rem] font-bold leading-none tracking-[-0.04em]">0</dd>
                <dt className="mt-1.5 text-xs font-medium text-muted">paywalls</dt>
              </div>
            </dl>
          </div>

          <div className="relative flex min-w-0 flex-col items-center lg:block">
            <div className="cr-rise cr-rise-2 w-full">
              <RadarVisual />
            </div>

            <div className="cr-rise cr-rise-3 cr-surface-glass relative z-10 mt-4 w-full max-w-[370px] p-5 lg:absolute lg:bottom-1 lg:left-0 lg:mt-0">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-muted">
                  <span className="status-live text-xs font-semibold">Live</span>
                </span>
                {next && (
                  <span className="inline-flex items-center gap-2 text-[11px] font-medium text-muted">
                    <span
                      className="platform-dot"
                      data-platform={next.platformKey}
                      aria-hidden="true"
                    />
                    {next.platform}
                  </span>
                )}
              </div>

              {next ? (
                <>
                  <h2 className="display mt-3 text-[1.55rem] font-bold leading-[1.02] tracking-[-0.045em]">
                    {next.name}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    {formatDate(next.startTime, timeZone)} · {formatTime(next.startTime, timeZone)}{" "}
                    {tzLabel} · {formatDuration(next.duration)}
                  </p>

                  <div className="mt-4 flex items-end justify-between gap-4 border-t border-line pt-4">
                    <div>
                      <p className="text-[11px] font-medium text-muted">Starts in</p>
                      <Countdown
                        startTime={next.startTime}
                        className="mono mt-1 block text-2xl font-semibold tabular-nums text-signal"
                      />
                    </div>
                    <Link
                      href={`/contests/${next.platformKey}/${next.id}`}
                      className="btn btn-outline btn-sm"
                    >
                      View round
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </>
              ) : (
                <div className="mt-4">
                  <p className="display text-xl font-bold">Scanning sources…</p>
                  <p className="mt-2 text-sm text-muted">
                    Fresh rounds appear here as soon as sources respond.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Next up rail ─────────────────────────────────────────────── */}
      {rail.length > 0 && (
        <section aria-label="Coming up next" className="border-b border-line">
          <div className="cr-container grid md:grid-cols-3 md:divide-x md:divide-line">
            {rail.map((contest) => (
              <Link
                key={`${contest.platformKey}-${contest.id}`}
                href={`/contests/${contest.platformKey}/${contest.id}`}
                className="group flex min-w-0 flex-col gap-1.5 border-b border-line px-0 py-5 transition-colors last:border-b-0 hover:bg-panel/30 md:border-b-0 md:px-5 md:first:pl-0 md:last:pr-0"
              >
                <span className="flex items-center gap-2 text-[11px] font-medium text-muted">
                  <span
                    className="platform-dot"
                    data-platform={contest.platformKey}
                    aria-hidden="true"
                  />
                  {contest.platform}
                  <span className="ml-auto">
                    <Countdown
                      startTime={contest.startTime}
                      className="mono text-[11px] tabular-nums text-muted"
                    />
                  </span>
                </span>
                <span className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-signal">
                  {contest.name}
                </span>
                <span className="text-xs text-muted">
                  {formatDate(contest.startTime, timeZone)} · {formatTime(contest.startTime, timeZone)}{" "}
                  {tzLabel}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Three tools ──────────────────────────────────────────────── */}
      <section className="cr-container py-24 sm:py-32">
        <div className="max-w-2xl">
          <p className="cr-kicker">Around the round</p>
          <h2 className="cr-section-title mt-5">
            Everything around <span className="text-signal">the round.</span>
          </h2>
        </div>

        <div className="mt-12 grid border-y border-line md:grid-cols-3 md:divide-x md:divide-line">
          {TOOLS.map((tool) => (
            <article
              key={tool.index}
              className="flex flex-col py-7 md:px-7 md:first:pl-0 md:last:pr-0"
            >
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="font-mono text-[11px]">{tool.index}</span>
                <span className="font-medium">{tool.stage}</span>
              </div>
              <h3 className="display mt-8 text-[2rem] font-bold leading-none tracking-[-0.045em]">
                {tool.title}
              </h3>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
                {tool.copy}
              </p>
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2">
                {tool.links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="group inline-flex items-center gap-1.5 text-sm font-semibold text-ink"
                  >
                    {link.label}
                    <ArrowUpRight
                      className="h-3.5 w-3.5 text-signal transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ── Closing signal ───────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-t border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[38rem] w-[38rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-line"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[24rem] w-[24rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-line"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[52rem] w-[52rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_62%)] blur-2xl"
        />
        <div className="cr-container relative flex flex-col items-center py-24 text-center sm:py-32">
          <p className="cr-kicker">Free forever · No paywalls</p>
          <h2 className="display mt-6 max-w-3xl text-[clamp(2.8rem,6.4vw,5.8rem)] font-bold leading-[0.88]">
            Stop refreshing <span className="text-signal">five tabs.</span>
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-muted">
            The schedule, reminders, and tools stay free. Just show up and compete.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/contests" className="btn btn-signal h-12 px-6 text-sm">
              Open the schedule
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/companion" className="btn btn-outline h-12 px-6 text-sm">
              Open contest day
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
