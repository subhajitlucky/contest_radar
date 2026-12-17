import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Download,
  ExternalLink,
  Globe,
  MapPin,
  RefreshCw,
  ShieldCheck,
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
      <div className="cr-page">
        <section className="border-b border-line pb-8 sm:pb-10">
          <Link
            href="/community"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            More community contests
          </Link>
          <p className="cr-kicker mt-6">Community contest</p>
          <h1 className="display mt-5 max-w-3xl text-[clamp(2.5rem,5.4vw,4.4rem)]">
            Temporarily <span className="cr-title-accent">off the air.</span>
          </h1>
        </section>
        <section className="pt-8">
          <div className="panel max-w-2xl p-6 sm:p-8">
            <p className="text-sm leading-relaxed text-muted">
              The community board database is unavailable right now, so this
              contest cannot be loaded. Try again in a moment — the community
              calendar feed keeps serving while it recovers.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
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
    <div className="cr-page">
      <section className="border-b border-line pb-8 sm:pb-10">
        <Link
          href="/community"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          More community contests
        </Link>

        <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-muted">
          <span className="inline-flex items-center gap-1.5">
            {contest.mode === "online" ? (
              <Globe className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            ) : (
              <MapPin className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            )}
            {COMMUNITY_MODE_LABELS[contest.mode]}
          </span>
          <span>{COMMUNITY_REGION_LABELS[contest.region] ?? contest.region}</span>
          {contest.verified && (
            <span className="inline-flex items-center gap-1 text-signal">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Verified
            </span>
          )}
          {ended && <span>Ended</span>}
        </div>

        <h1 className="display mt-4 max-w-4xl break-words text-[clamp(2.4rem,5.8vw,4.9rem)]">
          {contest.title}
        </h1>

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span className="break-words">
            Organized by{" "}
            <span className="font-semibold text-[var(--ink)]">
              {contest.organizer ?? "Community organizer"}
            </span>
          </span>
          {contest.verified && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-signal">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Verified by moderators
            </span>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
          <span className="inline-flex min-w-0 items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
            <span className="break-words">{dateLine}</span>
          </span>
          {contest.location && (
            <span className="inline-flex min-w-0 items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
              <span className="break-words">{contest.location}</span>
            </span>
          )}
        </div>

        <div className="mt-7 flex flex-wrap items-start gap-2.5">
          <CommunityVoteButton
            contestId={contest.id}
            contestTitle={contest.title}
            initialCount={contest.upvoteCount}
            initialVoted={contest.hasVoted}
            size="detail"
          />
          <a
            href={contest.url}
            target="_blank"
            rel="noreferrer"
            className="btn btn-signal"
          >
            Open official page
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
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
      </section>

      <section className="grid gap-8 pt-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-10">
        <div className="min-w-0 space-y-8">
          <div>
            <h2 className="display text-2xl sm:text-3xl">About this contest</h2>
            <div className="mt-4 space-y-3.5 text-[0.95rem] leading-relaxed text-[var(--ink)]">
              {paragraphs.map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line break-words">
                  {paragraph}
                </p>
              ))}
            </div>

            {contest.tags.length > 0 && (
              <ul
                className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-4"
                aria-label="Tags"
              >
                {contest.tags.map((tag) => (
                  <li key={tag} className="text-[11px] font-medium text-muted">
                    #{tag}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {(contest.eligibility || contest.prize) && (
            <dl className="grid gap-6 border-y border-line py-5 sm:grid-cols-2">
              {contest.eligibility && (
                <div>
                  <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                    <Users className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                    Eligibility
                  </dt>
                  <dd className="mt-1.5 break-words text-sm font-medium leading-relaxed text-[var(--ink)]">
                    {contest.eligibility}
                  </dd>
                </div>
              )}
              {contest.prize && (
                <div>
                  <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                    <Trophy className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
                    Prize
                  </dt>
                  <dd className="mt-1.5 break-words text-sm font-medium leading-relaxed text-[var(--ink)]">
                    {contest.prize}
                  </dd>
                </div>
              )}
            </dl>
          )}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/community" className="btn btn-outline btn-sm">
              More community contests
            </Link>
            <a
              href="/api/community/calendar.ics"
              className="text-xs font-semibold text-muted transition-colors hover:text-[var(--ink)]"
            >
              Subscribe .ics
            </a>
          </div>
        </div>

        <aside className="space-y-4" aria-label="Contest details">
          <div className="panel p-5 sm:p-6">
            <p className="text-[11px] font-semibold text-signal">When &amp; where</p>
            <dl className="mt-4 space-y-4 text-sm">
              <div>
                <dt className="text-[11px] font-medium text-muted">Date &amp; time</dt>
                <dd className="mt-1 break-words leading-relaxed text-[var(--ink)]">
                  {dateLine}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-muted">Mode</dt>
                <dd className="mt-1 leading-relaxed text-[var(--ink)]">
                  {COMMUNITY_MODE_LABELS[contest.mode]}
                  {contest.location ? ` · ${contest.location}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-muted">Region</dt>
                <dd className="mt-1 leading-relaxed text-[var(--ink)]">
                  {COMMUNITY_REGION_LABELS[contest.region] ?? contest.region}
                </dd>
              </div>
            </dl>
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-[11px] font-medium text-muted">Official page</p>
              <a
                href={contest.url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 block break-all text-xs font-semibold text-signal hover:underline"
              >
                {contest.url}
              </a>
            </div>
            <p className="mt-3 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
              Times in {timeZoneLabel(timeZone)} · calendar reminders fire one hour
              before start.
            </p>
          </div>
        </aside>
      </section>
    </div>
  );
}
