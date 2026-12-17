import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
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

export default async function CommunityPage() {
  const timeZone = await getTimeZone();

  return (
    <div className="cr-page">
      <section className="border-b border-line pb-8 sm:pb-10">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="min-w-0">
            <p className="cr-kicker cr-rise">Community board</p>
            <h1 className="display cr-rise cr-rise-1 mt-5 text-[clamp(2.7rem,5.6vw,4.9rem)]">
              Beyond the <span className="cr-title-accent">big five.</span>
            </h1>
            <p className="cr-lede cr-rise cr-rise-2 mt-5">
              Hackathons, college fests, and community rounds — moderated and free.
            </p>
          </div>

          <div className="cr-rise cr-rise-2 flex flex-wrap items-center gap-2.5 lg:justify-end">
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
        </div>
      </section>

      <section className="pt-6 sm:pt-8" aria-label="Community board">
        <CommunityBoard timeZone={timeZone} />
      </section>
    </div>
  );
}
