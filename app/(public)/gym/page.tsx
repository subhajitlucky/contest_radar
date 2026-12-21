import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, CheckCircle2, Code2, Flame, Sparkles } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getTimeZone } from "@/lib/timezoneServer";
import MasteryGymClient from "./MasteryGymClient";

export const metadata: Metadata = {
  title: "Mastery Gym & Daily Radar - ContestRadar",
  description:
    "Original, interactive programming exercises owned by ContestRadar: a three-exercise Daily Radar, debug/predict/complexity/edge-case/fix drills, streaks, topic mastery, and signed completion receipts. No code execution required.",
};

export const dynamic = "force-dynamic";

const HOW_IT_WORKS = [
  {
    icon: Sparkles,
    title: "Daily Radar",
    body: "Three original exercises every day — a warm-up, a core question, and a stretch — chosen deterministically and frozen for the day. Same set for everyone in your timezone.",
  },
  {
    icon: Code2,
    title: "Five exercise kinds",
    body: "Predict output, find the bug, fix the line, analyze complexity, and spot edge cases. Every answer is checked server-side with a clear explanation.",
  },
  {
    icon: Flame,
    title: "Habit + mastery",
    body: "Signed-in attempts build your streak, accuracy, solved count, and per-topic mastery. Hints are optional and recorded with each attempt.",
  },
  {
    icon: CheckCircle2,
    title: "Owned content",
    body: "No external links, no copied statements. This library is ContestRadar's own and will power Radar Arena contests next.",
  },
] as const;

export default async function GymPage() {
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
            <BookOpen className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Mastery Gym &amp; Daily Radar
          </p>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <h1 className="display cr-rise cr-rise-1 text-[clamp(2.6rem,8.5vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              <span className="block sm:inline">Three exercises.</span>{" "}
              <span className="block text-signal sm:inline">A sharper you.</span>
            </h1>
            <p className="cr-lede cr-rise cr-rise-2 max-w-md text-[0.98rem] leading-relaxed lg:pb-2 lg:text-right">
              ContestRadar&apos;s own interactive practice library: daily radar sets, debugging
              drills, prediction questions, and signed practice receipts.
            </p>
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            <span className="chip">48 original exercises</span>
            <span className="chip">Beginner → elite</span>
            <span className="chip">No code execution needed</span>
            <span className="chip">Signed Daily Radar receipts</span>
          </div>
          {!signedIn && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Link href="/login" className="btn btn-signal btn-sm">
                Sign in to save progress
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link href="/guide" className="btn btn-outline btn-sm">
                Read the guide
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11 lg:py-11">
        <MasteryGymClient signedIn={signedIn} timeZone={timeZone} />

        <div className="mt-12 grid gap-4 border-t border-line pt-10 md:grid-cols-2 xl:grid-cols-4">
          {HOW_IT_WORKS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="panel p-5">
                <Icon className="h-4 w-4 text-signal" aria-hidden="true" />
                <h2 className="display mt-4 text-xl font-bold leading-tight tracking-[-0.035em]">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">{item.body}</p>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
