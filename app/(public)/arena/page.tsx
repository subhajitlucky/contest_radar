import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarDays, CheckCircle2, Flag, ShieldCheck, Trophy, Users } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getTimeZone } from "@/lib/timezoneServer";
import ArenaHubClient from "./ArenaHubClient";

export const metadata: Metadata = {
  title: "Radar Arena — Owned Contests & Club Rounds - ContestRadar",
  description:
    "Compete on ContestRadar's own exercises: a daily UTC Arena Sprint, club-hosted contests with scheduled windows, server-side scoring, leaderboards, and signed result receipts.",
};

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    icon: CalendarDays,
    title: "Daily Arena Sprint",
    body: "A new automatic contest every UTC day using the frozen Daily Radar trio — join anytime and climb the day's leaderboard.",
  },
  {
    icon: Users,
    title: "Club-hosted rounds",
    body: "Any signed-in user can host a 3–6 exercise contest with its own start/end window, difficulty mix, and AI policy label.",
  },
  {
    icon: Trophy,
    title: "Server-side scoring",
    body: "Points by difficulty, first correct submission only, and a 60-second penalty per wrong answer — all computed from server timestamps.",
  },
  {
    icon: ShieldCheck,
    title: "Signed result receipts",
    body: "When a contest ends, joined participants can fetch an Ed25519-signed credential with rank, score, solved list, and penalty.",
  },
] as const;

export default async function ArenaPage() {
  let signedIn = false;
  let timeZone = "Asia/Kolkata";
  try {
    const [user, tz] = await Promise.all([getSessionUser(), getTimeZone()]);
    signedIn = Boolean(user);
    timeZone = tz;
  } catch {
    signedIn = false;
  }

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-56 right-[-12%] h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_64%)] blur-2xl"
        />
        <div className="relative mx-auto w-full max-w-[1320px] px-5 pb-9 pt-9 sm:px-8 sm:pb-11 sm:pt-12 lg:px-11">
          <p className="cr-kicker cr-rise flex items-center gap-2">
            <Flag className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Radar Arena
          </p>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <h1 className="display cr-rise cr-rise-1 text-[clamp(2.6rem,8.5vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              <span className="block sm:inline">Own the round.</span>{" "}
              <span className="block text-signal sm:inline">Climb the Arena.</span>
            </h1>
            <p className="cr-lede cr-rise cr-rise-2 max-w-md text-[0.98rem] leading-relaxed lg:pb-2 lg:text-right">
              Daily sprint contests, club-hosted windows, real leaderboards, and signed
              result receipts — all on exercises ContestRadar owns.
            </p>
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            <span className="chip">Daily Arena Sprint</span>
            <span className="chip">Club-hosted contests</span>
            <span className="chip">Live leaderboards</span>
            <span className="chip">Signed result receipts</span>
          </div>
          {!signedIn && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Link href="/login" className="btn btn-signal btn-sm">
                Sign in to compete
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link href="/arena/problems" className="btn btn-outline btn-sm">
                Browse code problem archive
              </Link>
              <Link href="/guide" className="btn btn-ghost btn-sm">
                Read the guide
              </Link>
            </div>
          )}
          {signedIn && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Link href="/arena/problems" className="btn btn-outline btn-sm">
                Browse code problem archive
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11 lg:py-11">
        <ArenaHubClient signedIn={signedIn} timeZone={timeZone} />

        <div className="mt-12 grid gap-4 border-t border-line pt-10 md:grid-cols-2 xl:grid-cols-4">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <article key={feature.title} className="panel p-5">
                <Icon className="h-4 w-4 text-signal" aria-hidden="true" />
                <h2 className="display mt-4 text-xl font-bold leading-tight tracking-[-0.035em]">
                  {feature.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">{feature.body}</p>
              </article>
            );
          })}
        </div>

        <p className="mt-8 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
          <span>
            Looking for solo practice? Try{" "}
            <Link href="/gym" className="font-semibold text-signal underline-offset-4 hover:underline">
              Mastery Gym &amp; Daily Radar
            </Link>{" "}
            — same owned exercise library, self-paced.
          </span>
        </p>
      </section>
    </div>
  );
}
