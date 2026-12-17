import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, Send, ShieldCheck } from "lucide-react";
import SubmitContestForm from "./SubmitContestForm";

export const metadata: Metadata = {
  title: "Submit a community contest - ContestRadar",
  description:
    "Submit a hackathon, college fest, ICPC prelim, or community coding contest to the free ContestRadar community board. Moderated before publishing; no account needed.",
};

const GUIDELINES = [
  "Real events only — hackathons, college fests, ICPC prelims, workshops, and community contests.",
  "Clear details: what it is, who can join, when it runs, and what participants can win.",
  "Use the official organizer link (https://). No shortened redirects or private-network links.",
  "Moderated before publishing — a moderator reviews every submission before it appears.",
  "No spam, paid promotions, affiliate links, or scraped listings.",
];

export default function CommunitySubmitPage() {
  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          className="landing-grid pointer-events-none absolute inset-0 opacity-60"
          aria-hidden="true"
        />
        <div className="relative px-4 py-10 sm:px-6 lg:px-8">
          <Link
            href="/community"
            className="mono inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Community board
          </Link>
          <p className="eyebrow mt-6 flex items-center gap-2">
            <Send className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Community submission
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Put your contest <span className="serif-accent">on the radar.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Know a hackathon, college fest, ICPC prelim, or unofficial contest
            that deserves a bigger crowd? Share the details for free. A
            moderator reviews every entry before it goes live on the board and
            calendar feed.
          </p>
        </div>
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <div className="min-w-0">
            <SubmitContestForm />
          </div>

          <aside className="panel p-5 lg:sticky lg:top-24" aria-label="Submission guidelines">
            <p className="eyebrow flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Guidelines
            </p>
            <h2 className="mt-2 text-lg font-semibold tracking-tight">
              What gets approved
            </h2>
            <ul className="mt-4 space-y-3">
              {GUIDELINES.map((item) => (
                <li key={item} className="flex gap-2.5 text-xs leading-relaxed text-muted">
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line bg-panel-2 text-signal">
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-xs leading-relaxed text-muted">
                Submissions start as <span className="mono text-[10px] uppercase tracking-[0.08em] text-ink">pending</span>.
                Approved events appear on the{" "}
                <Link href="/community" className="font-medium text-signal hover:underline">
                  community board
                </Link>{" "}
                and in the{" "}
                <a href="/api/community/calendar.ics" className="font-medium text-signal hover:underline">
                  community .ics feed
                </a>
                . No email is collected or sent.
              </p>
            </div>
            <div className="mt-4 rounded-lg border border-line bg-panel-2 p-3">
              <p className="mono text-[10px] uppercase tracking-[0.1em] text-muted">
                Already submitted?
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Duplicate links for the same start time are rejected. If a
                listing needs changes, a moderator can archive it from the
                review queue.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
