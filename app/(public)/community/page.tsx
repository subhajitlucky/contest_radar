import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Download,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { getTimeZone } from "@/lib/timezoneServer";
import CommunityBoard from "./CommunityBoard";

export const metadata: Metadata = {
  title: "Community & College Contests - ContestRadar",
  description:
    "A free, moderated community board for hackathons, college fests, ICPC prelims, and unofficial coding contests. Upvote events, submit your own, and subscribe to a calendar feed with reminders.",
  openGraph: {
    title: "Community & College Contests - ContestRadar",
    description:
      "Beyond the big five: discover and share moderated community hackathons, fests, and contests with calendar reminders.",
    type: "website",
  },
};

const HIGHLIGHTS: Array<{
  icon: LucideIcon;
  title: string;
  copy: string;
}> = [
  {
    icon: ShieldCheck,
    title: "Moderated, not gated",
    copy: "Every listing is reviewed before publishing. Free to browse, submit, and upvote.",
  },
  {
    icon: Sparkles,
    title: "Community signal",
    copy: "Upvote the events worth showing up for. One vote per browser or account, toggleable anytime.",
  },
  {
    icon: CalendarDays,
    title: "Calendar-ready",
    copy: "Subscribers get approved events with a one-hour reminder built into every .ics entry.",
  },
  {
    icon: GraduationCap,
    title: "Beyond the big five",
    copy: "Hackathons, college fests, ICPC prelims, workshops, and unofficial community rounds.",
  },
  {
    icon: Download,
    title: "No paywall",
    copy: "No paid placement, no tracking pixels. Official links straight to the organizer.",
  },
];

export default async function CommunityPage() {
  const timeZone = await getTimeZone();

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          className="landing-grid pointer-events-none absolute inset-0 opacity-70"
          aria-hidden="true"
        />
        <div className="relative px-4 pb-10 pt-10 sm:px-6 sm:pb-14 sm:pt-14 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <GraduationCap className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Community &amp; College Contests
          </p>
          <div className="mt-5 grid gap-8 lg:grid-cols-[1.12fr_0.88fr] lg:items-end lg:gap-12">
            <div>
              <h1 className="display max-w-2xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl lg:text-6xl">
                <span className="block">Beyond the</span>{" "}
                <span className="serif-accent block">big five.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
                A free, moderated community board for hackathons, college fests,
                ICPC prelims, and unofficial contests. Discover what&apos;s next,
                upvote the events worth showing up for, and subscribe to a
                calendar feed with built-in reminders.
              </p>

              <div className="mt-6 flex flex-wrap gap-2">
                <Link href="/community/submit" className="btn btn-signal">
                  Submit a contest
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <a href="/api/community/calendar.ics" className="btn btn-outline">
                  Subscribe .ics
                </a>
                <Link href="/community/moderation" className="btn btn-ghost">
                  Moderation
                </Link>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Free forever · No account needed to submit or upvote · Moderated
                before publishing
              </p>
            </div>

            <ul
              className="hidden gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid sm:grid-cols-2"
              aria-label="Community board highlights"
            >
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Icon
                        className="h-3.5 w-3.5 shrink-0 text-signal"
                        aria-hidden="true"
                      />
                      <p className="mono text-[11px] font-medium uppercase leading-[1.4] tracking-[0.1em]">
                        {item.title}
                      </p>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      {item.copy}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      <section className="px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <CommunityBoard timeZone={timeZone} />
      </section>
    </div>
  );
}
