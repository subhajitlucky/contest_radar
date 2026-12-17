import type { Metadata } from "next";
import {
  Compass,
  ListChecks,
  ShieldCheck,
  Smartphone,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { getTimeZone } from "@/lib/timezoneServer";
import CompanionClient from "./CompanionClient";

export const metadata: Metadata = {
  title: "Contest Day Companion - ContestRadar",
  description:
    "A free contest-day companion: live countdown to the next round, a today and next-7-days agenda in your timezone, a tailored pre-contest checklist, and an offline snapshot once loaded. No login required.",
};

export const dynamic = "force-dynamic";

const HIGHLIGHTS: Array<{
  icon: LucideIcon;
  title: string;
  copy: string;
}> = [
  {
    icon: Timer,
    title: "Live + next countdown",
    copy: "A seconds-accurate clock to the next start, plus a ticking end timer while a round is live.",
  },
  {
    icon: ListChecks,
    title: "Platform-aware checklist",
    copy: "Defaults tuned to Codeforces, AtCoder, LeetCode, CodeChef, or HackerRank, plus your own custom items.",
  },
  {
    icon: ShieldCheck,
    title: "Offline snapshot",
    copy: "The latest schedule is saved on-device, so contest day still works if the network drops.",
  },
  {
    icon: Smartphone,
    title: "Installable app",
    copy: "Add ContestRadar to your home screen for one-tap access — free, no login.",
  },
];

export default async function CompanionPage() {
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
            <Compass className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Contest Day Companion
          </p>
          <div className="mt-5 grid gap-8 lg:grid-cols-[1.12fr_0.88fr] lg:items-end lg:gap-12">
            <div className="min-w-0">
              <h1 className="display max-w-2xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl lg:text-6xl">
                <span className="block">Ready when</span>{" "}
                <span className="serif-accent block">the clock starts.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
                One calm page for contest day: a live countdown to what&apos;s
                next, a seven-day agenda in your timezone, a tailored pre-round
                checklist, and a saved offline snapshot. Free, works offline
                once loaded, and no login required.
              </p>
              <p className="mono mt-5 text-[11px] uppercase tracking-[0.12em] text-muted">
                Free · No login · Works offline once loaded
              </p>
            </div>

            <ul
              className="hidden gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid sm:grid-cols-2"
              aria-label="Companion highlights"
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
        <CompanionClient initialTimeZone={timeZone} />
      </section>
    </div>
  );
}
