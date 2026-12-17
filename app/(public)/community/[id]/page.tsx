import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Download,
  ExternalLink,
  Globe,
  GraduationCap,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import {
  COMMUNITY_MODE_LABELS,
  COMMUNITY_REGION_LABELS,
  VOTER_COOKIE,
  buildAnonVoterKey,
  buildCommunityCalendarPath,
  buildCommunityGoogleCalendarUrl,
  buildUserVoterKey,
  isCommunityContestUpcoming,
  isCommunityUuid,
  normalizeVoterUuid,
  truncateCommunityText,
  type CommunityContestPublic,
} from "@/lib/community";
import {
  getApprovedCommunityContest,
  isCommunityStoreUnavailableError,
} from "@/lib/communityStore";
import { timeZoneLabel } from "@/lib/timezone";
import { getTimeZone } from "@/lib/timezoneServer";
import CommunityVoteButton from "../CommunityVoteButton";
import CopyLinkButton from "./CopyLinkButton";

export const dynamic = "force-dynamic";

type DetailResult =
  | { status: "ok"; contest: CommunityContestPublic }
  | { status: "not_found" }
  | { status: "unavailable" };

async function loadCommunityContest(id: string): Promise<DetailResult> {
  if (!isCommunityUuid(id)) return { status: "not_found" };

  let voterKey: string | null = null;
  try {
    const user = await getSessionUser();
    if (user) voterKey = buildUserVoterKey(user.id);
  } catch {
    voterKey = null;
  }

  if (!voterKey) {
    try {
      const store = await cookies();
      const uuid = normalizeVoterUuid(store.get(VOTER_COOKIE)?.value);
      if (uuid) voterKey = buildAnonVoterKey(uuid);
    } catch {
      voterKey = null;
    }
  }

  try {
    const contest = await getApprovedCommunityContest(id, voterKey);
    return contest ? { status: "ok", contest } : { status: "not_found" };
  } catch (error) {
    if (isCommunityStoreUnavailableError(error)) {
      return { status: "unavailable" };
    }
    console.error(
      "[community/detail] failed:",
      error instanceof Error ? error.message : error,
    );
    return { status: "unavailable" };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const result = await loadCommunityContest(id);

  if (result.status !== "ok") {
    return {
      title: "Community contest - ContestRadar",
      description: "Approved community and college contests on ContestRadar.",
      robots: { index: false, follow: false },
    };
  }

  const contest = result.contest;
  const description = truncateCommunityText(contest.description, 155);
  return {
    title: `${contest.title} - ContestRadar Community`,
    description,
    openGraph: {
      title: contest.title,
      description,
      type: "article",
      siteName: "ContestRadar",
    },
    twitter: {
      card: "summary",
      title: contest.title,
      description,
    },
  };
}

function formatDetailDates(
  startIso: string,
  endIso: string,
  timeZone: string,
): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return "Date to be announced";
  }

  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  const zone = timeZoneLabel(timeZone);
  const startDate = dateFormatter.format(start);
  const endDate = dateFormatter.format(end);
  const startTime = timeFormatter.format(start);
  const endTime = timeFormatter.format(end);

  if (startDate === endDate) {
    return `${startDate} · ${startTime} – ${endTime} ${zone}`;
  }
  return `${startDate}, ${startTime} – ${endDate}, ${endTime} ${zone}`;
}

function splitParagraphs(description: string): string[] {
  const paragraphs = description
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  return paragraphs.length > 0 ? paragraphs : [description];
}

export default async function CommunityContestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadCommunityContest(id);

  if (result.status === "not_found") notFound();

  if (result.status === "unavailable") {
    return (
      <div>
        <section className="border-b border-line">
          <div className="px-4 py-10 sm:px-6 lg:px-8">
            <Link
              href="/community"
              className="mono inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              More community contests
            </Link>
            <p className="eyebrow mt-6 flex items-center gap-2">
              <GraduationCap className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Community contest
            </p>
            <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
              Temporarily <span className="serif-accent">off the air.</span>
            </h1>
          </div>
        </section>
        <section className="px-4 py-8 sm:px-6 lg:px-8">
          <div className="panel max-w-2xl p-6 sm:p-8">
            <p className="text-sm leading-relaxed text-muted">
              The community board database is unavailable right now, so this
              contest cannot be loaded. Please try again in a moment — the
              community calendar feed keeps serving a valid empty calendar while
              the database recovers.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <a
                href={`/community/${encodeURIComponent(id)}`}
                className="btn btn-signal"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Try again
              </a>
              <Link href="/community" className="btn btn-outline">
                Back to community board
              </Link>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const contest = result.contest;
  const timeZone = await getTimeZone();
  const dateLine = formatDetailDates(contest.startTime, contest.endTime, timeZone);
  const ended = !isCommunityContestUpcoming(contest);
  const paragraphs = splitParagraphs(contest.description);
  const googleCalendarUrl = buildCommunityGoogleCalendarUrl(contest);
  const icsPath = buildCommunityCalendarPath({ contestId: contest.id });

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          className="landing-grid pointer-events-none absolute inset-0 opacity-60"
          aria-hidden="true"
        />
        <div className="relative px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <Link
            href="/community"
            className="mono inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            More community contests
          </Link>

          <div className="mt-5 flex flex-wrap items-center gap-1.5">
            <span className="chip">
              {contest.mode === "online" ? (
                <Globe className="h-3 w-3 text-signal" aria-hidden="true" />
              ) : (
                <MapPin className="h-3 w-3 text-signal" aria-hidden="true" />
              )}
              {COMMUNITY_MODE_LABELS[contest.mode]}
            </span>
            <span className="chip">
              {COMMUNITY_REGION_LABELS[contest.region] ?? contest.region}
            </span>
            {contest.verified && (
              <span className="chip border-signal/40 bg-signal/10 text-signal">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Verified
              </span>
            )}
            {ended && <span className="chip">Ended</span>}
          </div>

          <h1 className="display mt-4 max-w-4xl break-words text-3xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            {contest.title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted">
            <span className="break-words">
              Organized by{" "}
              <span className="font-medium text-ink">
                {contest.organizer ?? "Community organizer"}
              </span>
            </span>
            {contest.verified && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-signal">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Verified by moderators
              </span>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <CalendarDays className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
              <span className="break-words">{dateLine}</span>
            </span>
            {contest.location && (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <MapPin className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
                <span className="break-words">{contest.location}</span>
              </span>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-start gap-2.5">
            <CommunityVoteButton
              contestId={contest.id}
              contestTitle={contest.title}
              initialCount={contest.upvoteCount}
              initialVoted={contest.hasVoted}
              size="detail"
            />
            <a
              href={googleCalendarUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-outline"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              Add to Google Calendar
            </a>
            <a href={icsPath} className="btn btn-outline">
              <Download className="h-4 w-4" aria-hidden="true" />
              Download .ics
            </a>
            <CopyLinkButton />
          </div>
        </div>
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <div className="min-w-0 space-y-5">
            <div className="panel p-5 sm:p-6">
              <p className="eyebrow">About this contest</p>
              <div className="mt-4 space-y-3 text-sm leading-relaxed text-ink/90">
                {paragraphs.map((paragraph, index) => (
                  <p key={index} className="whitespace-pre-line break-words">
                    {paragraph}
                  </p>
                ))}
              </div>

              {contest.tags.length > 0 && (
                <ul className="mt-5 flex flex-wrap gap-1.5 border-t border-line pt-4" aria-label="Tags">
                  {contest.tags.map((tag) => (
                    <li
                      key={tag}
                      className="mono rounded border border-line px-1.5 py-0.5 text-[10px] uppercase tracking-[0.06em] text-muted"
                    >
                      #{tag}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {(contest.eligibility || contest.prize) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {contest.eligibility && (
                  <div className="panel p-5">
                    <p className="eyebrow flex items-center gap-2">
                      <Users className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                      Eligibility
                    </p>
                    <p className="mt-2 break-words text-sm leading-relaxed text-ink">
                      {contest.eligibility}
                    </p>
                  </div>
                )}
                {contest.prize && (
                  <div className="panel p-5">
                    <p className="eyebrow flex items-center gap-2">
                      <Trophy className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                      Prize
                    </p>
                    <p className="mt-2 break-words text-sm leading-relaxed text-ink">
                      {contest.prize}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="panel p-5 sm:p-6">
              <p className="eyebrow flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                Keep exploring
              </p>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Browse more hackathons, college fests, ICPC prelims, and
                community contests — or subscribe to the feed and get a one-hour
                reminder for every approved event.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/community" className="btn btn-outline btn-sm">
                  More community contests
                </Link>
                <a href="/api/community/calendar.ics" className="btn btn-ghost btn-sm">
                  Subscribe .ics
                </a>
              </div>
            </div>
          </div>

          <aside className="space-y-4" aria-label="Contest details">
            <div className="panel p-5">
              <p className="eyebrow">When &amp; where</p>
              <dl className="mt-4 space-y-4 text-sm">
                <div>
                  <dt className="mono text-[10px] uppercase tracking-[0.1em] text-muted">
                    Date &amp; time
                  </dt>
                  <dd className="mt-1 break-words leading-relaxed text-ink">
                    {dateLine}
                  </dd>
                </div>
                <div>
                  <dt className="mono text-[10px] uppercase tracking-[0.1em] text-muted">
                    Mode
                  </dt>
                  <dd className="mt-1 leading-relaxed text-ink">
                    {COMMUNITY_MODE_LABELS[contest.mode]}
                    {contest.location ? ` · ${contest.location}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="mono text-[10px] uppercase tracking-[0.1em] text-muted">
                    Region
                  </dt>
                  <dd className="mt-1 leading-relaxed text-ink">
                    {COMMUNITY_REGION_LABELS[contest.region] ?? contest.region}
                  </dd>
                </div>
              </dl>
              <a
                href={contest.url}
                target="_blank"
                rel="noreferrer"
                className="btn btn-signal mt-5 w-full"
              >
                Open official page
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
              <p className="mt-3 break-all text-[11px] leading-relaxed text-muted">
                {contest.url}
              </p>
            </div>

            <div className="panel p-5">
              <p className="eyebrow">Add to your calendar</p>
              <div className="mt-3 space-y-2">
                <a
                  href={googleCalendarUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-outline btn-sm w-full"
                >
                  Google Calendar
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <a href={icsPath} className="btn btn-outline btn-sm w-full">
                  Download .ics
                </a>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Includes a reminder one hour before the start time. Times shown
                in {timeZoneLabel(timeZone)}.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
