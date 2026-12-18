import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Bell, CalendarDays } from "lucide-react";
import {
  PLATFORM_META,
  formatDate,
  formatDuration,
  formatTime,
  getContestStatus,
  getGoogleCalendarUrl,
  type PlatformKey,
} from "@/lib/contestService";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { getTimeZone } from "@/lib/timezoneServer";
import { timeZoneLabel } from "@/lib/timezone";
import Countdown from "@/app/components/Countdown";
import FavoriteButton from "@/app/components/FavoriteButton";
import { contestKey } from "@/lib/favorites";
import { AI_POLICY_META, effectiveAiPolicy, readAiPolicies } from "@/lib/aiPolicy";

export const revalidate = 300;

async function findContest(platform: string, id: string) {
  const contests = await getUpcomingContests();
  return contests.find(
    (contest) => contest.platformKey === platform && String(contest.id) === String(id)
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ platform: string; id: string }>;
}): Promise<Metadata> {
  const { platform, id } = await params;
  const [contest, timeZone] = await Promise.all([findContest(platform, id), getTimeZone()]);

  if (!contest) return { title: "Contest not found - ContestRadar" };

  const start = `${formatDate(contest.startTime, timeZone)} at ${formatTime(
    contest.startTime,
    timeZone,
  )} ${timeZoneLabel(timeZone)}`;

  return {
    title: `${contest.name} (${contest.platform}) - ContestRadar`,
    description: `${contest.name} starts ${start}. ${contest.platform}, ${formatDuration(contest.duration)}.`,
    openGraph: {
      title: `${contest.name} (${contest.platform})`,
      description: `${start} · ${formatDuration(contest.duration)}`,
      type: "website",
    },
  };
}

export default async function ContestDetailPage({
  params,
}: {
  params: Promise<{ platform: string; id: string }>;
}) {
  const { platform, id } = await params;
  const [contest, timeZone, aiPolicyRows] = await Promise.all([
    findContest(platform, id),
    getTimeZone(),
    readAiPolicies(),
  ]);

  if (!contest) notFound();

  const platformKey = contest.platformKey as PlatformKey;
  const status = getContestStatus(contest.startTime, contest.endTime);
  const aiPolicy = effectiveAiPolicy(aiPolicyRows, contest.platformKey, contest.id);
  const aiPolicyMeta = AI_POLICY_META[aiPolicy.policy];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: contest.name,
    startDate: contest.startTime,
    endDate: contest.endTime,
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
    description: contest.description ?? `${contest.platform} contest`,
    url: contest.url,
    organizer: {
      "@type": "Organization",
      name: contest.platform,
      url: PLATFORM_META[platformKey].url,
    },
    location: {
      "@type": "VirtualLocation",
      url: contest.url,
    },
  };

  return (
    <div className="cr-container py-10 sm:py-14">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <Link
        href="/contests"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to schedule
      </Link>

      <header className="mt-8 grid gap-8 border-b border-line pb-10 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-12">
        <div className="cr-rise min-w-0">
          <div className="flex flex-wrap items-center gap-2" data-platform={platformKey}>
            <span className="chip">
              <span className="platform-dot" aria-hidden="true" />
              {contest.platform}
            </span>
            <span className="chip">{contest.type}</span>
            {contest.difficulty && contest.difficulty !== "Unknown" && (
              <span
                className="chip"
                title="Estimated from the contest name; not official"
                aria-label={`Estimated level: ${contest.difficulty}. Inferred from the contest name, not official.`}
              >
                Est. level: {contest.difficulty}
              </span>
            )}
            <span
              className="chip"
              title={aiPolicyMeta.description}
              aria-label={`AI policy: ${aiPolicyMeta.label}`}
            >
              AI policy: {aiPolicyMeta.label}
            </span>
            {status === "live" && (
              <span className="status-live px-1 text-[11px] font-semibold uppercase tracking-[0.1em]">
                LIVE
              </span>
            )}
          </div>

          <h1
            className="cr-title mt-5 max-w-4xl"
            style={{ fontSize: "clamp(2.4rem, 5vw, 4.4rem)", lineHeight: 0.94 }}
          >
            {contest.name}
          </h1>
        </div>

        <div className="cr-rise cr-rise-2 lg:pb-1 lg:text-right">
          <p className="text-xs font-medium text-muted">Starts in</p>
          <Countdown
            startTime={contest.startTime}
            className="mono mt-2 block text-4xl font-medium tabular-nums text-signal"
          />
        </div>
      </header>

      <div className="grid gap-10 py-10 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="min-w-0">
          <div className="grid grid-cols-2 gap-x-6 gap-y-6 border-b border-line pb-8 sm:grid-cols-4">
            <Meta label="Date" value={formatDate(contest.startTime, timeZone)} />
            <Meta
              label="Start"
              value={`${formatTime(contest.startTime, timeZone)} ${timeZoneLabel(timeZone)}`}
            />
            <Meta label="Duration" value={formatDuration(contest.duration)} />
            <Meta label="Status" value={status} />
          </div>

          {contest.description && (
            <p className="mt-8 max-w-2xl text-[15px] leading-relaxed text-muted">
              {contest.description}
            </p>
          )}

          <div className="mt-8 flex flex-wrap gap-2.5">
            <a
              href={contest.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-signal"
            >
              Open contest
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href={getGoogleCalendarUrl(contest)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-outline"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              Add to calendar
            </a>
            <Link href="/alerts" className="btn btn-outline">
              <Bell className="h-4 w-4" aria-hidden="true" />
              Set a reminder
            </Link>
          </div>
        </div>

        <aside className="cr-surface-glass h-fit p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <p className="eyebrow">Contest actions</p>
            <FavoriteButton contestKey={contestKey(contest)} />
          </div>
          <dl className="mt-4 divide-y divide-line border-y border-line">
            <DetailRow label="Platform" value={contest.platform} />
            <DetailRow label="Type" value={contest.type} />
            <DetailRow label="Duration" value={formatDuration(contest.duration)} />
            <DetailRow label="AI policy" value={aiPolicyMeta.label} title={aiPolicyMeta.description} />
            {contest.participants ? (
              <DetailRow
                label="Est. participants"
                value={`~${contest.participants.toLocaleString()}`}
                title="Estimated from the contest name; not official"
              />
            ) : null}
          </dl>
          {(contest.participants || (contest.difficulty && contest.difficulty !== "Unknown")) && (
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              Level and participant figures are estimates inferred from the contest name, not official data.
            </p>
          )}
          <div className="mt-3 rounded-lg border border-line bg-panel-2 px-3 py-2.5">
            <p className="text-[11px] font-semibold text-ink">AI policy · {aiPolicyMeta.label}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">{aiPolicyMeta.description}</p>
            {aiPolicy.notes && (
              <p className="mt-1.5 border-t border-line pt-1.5 text-[11px] leading-relaxed text-muted">
                {aiPolicy.notes}
              </p>
            )}
            {aiPolicy.sourceUrl && (
              <a
                href={aiPolicy.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-signal"
              >
                Official rules source
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
          <a
            href={PLATFORM_META[platformKey].url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-signal"
          >
            More on {contest.platform}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </aside>
      </div>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="mt-1.5 text-[13px] font-medium capitalize text-foreground">{value}</p>
    </div>
  );
}

function DetailRow({
  label,
  value,
  title,
}: {
  label: string;
  value: string;
  title?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3" title={title}>
      <dt className="eyebrow">{label}</dt>
      <dd className="text-[13px] font-medium text-foreground">{value}</dd>
    </div>
  );
}
