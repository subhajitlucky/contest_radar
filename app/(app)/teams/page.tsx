import type { Metadata } from "next";
import { Users } from "lucide-react";
import TeamsHub from "./TeamsHub";

export const metadata: Metadata = {
  title: "Teams & clubs - ContestRadar",
  description:
    "Create a private team, club, or college space, share an invite link, and compare Codeforces ratings and weekly streaks with your squad.",
};

export const dynamic = "force-dynamic";

export default function TeamsPage() {
  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <Users className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Teams · Clubs · College spaces
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Better contests, <span className="serif-accent">together</span>.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Spin up a private space for your squad, club, or college batch. Share
            one invite link, compare Codeforces ratings and weekly streaks, and
            keep the next round on everyone&apos;s calendar.
          </p>
        </div>
      </section>

      <TeamsHub />
    </div>
  );
}
