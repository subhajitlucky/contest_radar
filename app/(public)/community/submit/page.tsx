import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, ShieldCheck } from "lucide-react";
import SubmitContestForm from "./SubmitContestForm";

export const metadata: Metadata = {
  title: "Submit a community contest - ContestRadar",
  description:
    "Submit a hackathon, college fest, ICPC prelim, or community coding contest to the free ContestRadar community board. Moderated before publishing; no account needed.",
};

const GUIDELINES = [
  "Real events: hackathons, college fests, ICPC prelims, workshops, and community contests.",
  "Concrete details: what it is, who can join, when it runs, and prizes.",
  "Official https:// organizer link — no shorteners or private hosts.",
  "Every submission is reviewed before publishing.",
  "No spam, paid placements, affiliate links, or scraped listings.",
];

export default function CommunitySubmitPage() {
  return (
    <div className="cr-page">
      <section className="border-b border-line pb-8 sm:pb-10">
        <Link
          href="/community"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Community board
        </Link>
        <p className="cr-kicker mt-6">Community submission</p>
        <h1 className="display mt-5 text-[clamp(2.6rem,5.4vw,4.6rem)]">
          Put your contest <span className="cr-title-accent">on the radar.</span>
        </h1>
        <p className="cr-lede mt-4">
          Free to submit. A moderator reviews every entry before it goes live.
        </p>
      </section>

      <section className="grid gap-8 pt-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-10">
        <div className="min-w-0">
          <SubmitContestForm />
        </div>

        <aside
          className="panel p-5 sm:p-6 lg:sticky lg:top-24"
          aria-label="Submission guidelines"
        >
          <p className="flex items-center gap-2 text-[11px] font-semibold text-signal">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Guidelines
          </p>
          <h2 className="display mt-2.5 text-2xl">What gets approved</h2>
          <ul className="mt-4 space-y-3">
            {GUIDELINES.map((item) => (
              <li key={item} className="flex gap-2.5 text-xs leading-relaxed text-muted">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-muted">
            Submissions start as{" "}
            <span className="mono text-[11px] text-[var(--ink)]">pending</span>. Approved
            events appear on the{" "}
            <Link href="/community" className="font-semibold text-signal hover:underline">
              community board
            </Link>{" "}
            and in the{" "}
            <a
              href="/api/community/calendar.ics"
              className="font-semibold text-signal hover:underline"
            >
              community .ics feed
            </a>
            .
          </div>
        </aside>
      </section>
    </div>
  );
}
